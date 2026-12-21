// POST /oauth/consent — 「허용」이면 인가 코드, 「거부」면 access_denied (REQ-MCP-006·007)
// 동의 값은 로그인 성공 때만 만들어진다 — 개시표 ID 만 아는 사람은 동의할 수 없다. 쓰고 나면 개시표를 지운다.
'use strict'
const { renderErrorPage } = require('./loginPage')
const { redirectWith } = require('./util')

const handleConsent = async (req, res, ctx, p) => {
  const r = await ctx.store.takeConsent(p.state_id, p.consent)
  if (!r.ok) {
    await ctx.audit({ name: 'consent', outcome: 'denied', denyReason: r.reason })
    return renderErrorPage(res, 400, '동의 요청이 만료됐거나 올바르지 않습니다')
  }
  const s = r.state
  const who = { uid: s.uid, email: s.email, facilityId: s.facilityId, argsSummary: { clientId: s.clientId, redirectHost: new URL(s.redirectUri).host } }
  if (p.decision !== 'allow') {
    await ctx.audit({ name: 'consent', outcome: 'denied', denyReason: 'user_denied', ...who })
    return redirectWith(res, s.redirectUri, { error: 'access_denied', state: s.clientState })
  }
  const code = await ctx.store.createCode({
    clientId: s.clientId,
    redirectUri: s.redirectUri,
    codeChallenge: s.codeChallenge,
    resource: s.resource,
    uid: s.uid,
    email: s.email,
    facilityId: s.facilityId,
    authTime: s.authTime
  })
  await ctx.audit({ name: 'consent', outcome: 'success', ...who })
  redirectWith(res, s.redirectUri, { code, state: s.clientState })
}

module.exports = { handleConsent }
