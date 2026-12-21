// POST /oauth/login — 로그인 화면이 보낸 ID 토큰 검증 → 자격 확인 → 동의 화면 (REQ-MCP-005·011)
//
//   · verifyIdToken(토큰, checkRevoked=true) — 서명·만료·폐기 확인
//   · aud/iss 가 이 함수의 프로젝트와 같아야 한다(다른 프로젝트 토큰 거부)
//   · auth_time 이 5분 이내 — 방금 비밀번호를 입력한 경우만
//   · 자격은 M3 checkEligibility. 시설명은 보낸 ID 토큰으로 사용자 자격 읽기(REQ-016) — Admin 으로 읽지 않는다
//   · 실패는 개시표를 소모하지 않는다(비밀번호 다시 입력 가능). 성공하면 개시표가 동의 단계로 넘어가 두 번 쓸 수 없다.
'use strict'
const { checkEligibility, denyMessage } = require('../auth/eligibility')
const { renderConsentPage, renderErrorPage } = require('./loginPage')

const AUTH_TIME_MAX_AGE_MS = 5 * 60 * 1000
const CLOCK_SKEW_MS = 60 * 1000

const handleLogin = async (req, res, ctx, p) => {
  const st = await ctx.store.peekState(p.state_id)
  const summaryOf = (s) => (s ? { clientId: s.clientId, redirectHost: new URL(s.redirectUri).host } : {})
  const fail = async (status, reason, message, extra = {}) => {
    await ctx.audit({ name: 'login', outcome: 'denied', denyReason: reason, argsSummary: summaryOf(st.ok ? st.state : null), ...extra })
    renderErrorPage(res, status, message)
  }
  if (!st.ok) return fail(400, st.reason, '로그인 요청이 만료됐거나 올바르지 않습니다')
  if (st.state.stage !== 'login') return fail(400, 'state_used', '이미 처리된 로그인 요청입니다')

  let decoded
  try {
    decoded = await ctx.verifyIdToken(String(p.id_token || ''), true)
  } catch (e) {
    const revoked = e?.code === 'auth/id-token-revoked' || e?.code === 'auth/user-disabled'
    return fail(401, revoked ? 'id_token_revoked' : 'id_token_invalid', '로그인을 확인하지 못했습니다')
  }
  const projectId = ctx.env.projectId
  if (decoded.aud !== projectId || decoded.iss !== `https://securetoken.google.com/${projectId}`) {
    return fail(401, 'wrong_project', '로그인을 확인하지 못했습니다')
  }
  const authTimeMs = Number(decoded.auth_time) * 1000
  const t = ctx.now()
  if (!Number.isFinite(authTimeMs) || t - authTimeMs > AUTH_TIME_MAX_AGE_MS || authTimeMs > t + CLOCK_SKEW_MS) {
    return fail(401, 'stale_auth_time', '비밀번호를 다시 입력해 주세요')
  }

  let facilityName = ''
  const elig = await checkEligibility(decoded.uid, {
    getAuthUser: ctx.accountDeps.getAuthUser,
    getUserDoc: ctx.accountDeps.getUserDoc,
    facilityExists: async ({ facilityId }) => {
      const doc = await ctx.reader.getDocument(String(p.id_token), `facilities/${facilityId}`)
      if (doc) facilityName = typeof doc.data?.name === 'string' ? doc.data.name : ''
      return doc !== null
    }
  })
  const who = { uid: decoded.uid }
  if (!elig.ok) return fail(403, elig.reason, denyMessage(elig.reason), who)

  const a = elig.account
  const r = await ctx.store.beginConsent(p.state_id, {
    uid: a.uid, email: a.email, name: a.name, facilityId: a.facilityId, facilityName, authTime: Number(decoded.auth_time)
  })
  if (!r.ok) return fail(400, r.reason, '로그인 요청이 만료됐거나 올바르지 않습니다', who)

  await ctx.audit({ name: 'login', outcome: 'success', uid: a.uid, email: a.email, facilityId: a.facilityId, argsSummary: summaryOf(st.state) })
  renderConsentPage(res, {
    stateId: p.state_id,
    consentToken: r.consentToken,
    clientName: r.state.clientName,
    redirectUri: r.state.redirectUri,
    account: a,
    facilityName
  })
}

module.exports = { handleLogin, AUTH_TIME_MAX_AGE_MS }
