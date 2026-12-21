// POST /oauth/token — 인가 코드 교환과 갱신 토큰 회전 (REQ-MCP-007·008·012)
//
//   authorization_code: code·code_verifier·client_id·redirect_uri·resource 가 코드 발급 때 묶은 값과 모두 같아야 한다.
//     틀리면 invalid_grant(코드는 소모하지 않음). 이미 쓴 코드가 오면 그 코드로 만든 계열 전체를 폐기한다.
//   refresh_token: client_id·resource 결속 확인 + 직원 자격 재확인(M3 recheckForCall). 자격이 없으면 그 uid 의 계열 전부 폐기.
//   응답은 언제나 Cache-Control: no-store (라우터가 모든 응답에 붙인다).
'use strict'
const { recheckForCall } = require('../auth/eligibility')
const { pkceS256, VERIFIER_SHAPE, safeEqual, sendJson } = require('./util')
const { LIFETIMES } = require('./store')

const oauthError = (res, error, status = 400) => sendJson(res, status, { error })

const tokenBody = (out) => ({
  access_token: out.accessToken,
  token_type: 'Bearer',
  expires_in: Math.round(LIFETIMES.accessMs / 1000),
  refresh_token: out.refreshToken
})

const familyWho = (f) => ({ uid: f.uid, email: f.email, facilityId: f.facilityId })

// @MX:WARN: [AUTO] 토큰 발급 경계 — 결속값 비교·PKCE·자격 재확인 중 하나라도 빠지면 훔친 코드·토큰으로 접근 토큰이 나간다
// @MX:REASON: 코드 교환과 갱신은 직원 비밀번호 없이 토큰을 만드는 유일한 길이다. 비교를 느슨하게(접두·정규화) 하거나 재확인을 건너뛰면 퇴사·권한 변경 뒤에도 연결이 살아남는다
const handleAuthorizationCode = async (res, ctx, p) => {
  const { code, code_verifier: verifier, client_id: clientId, redirect_uri: redirectUri, resource } = p
  if (!code || !verifier || !clientId || !redirectUri || !resource) return oauthError(res, 'invalid_request')
  if (!VERIFIER_SHAPE.test(verifier)) return oauthError(res, 'invalid_grant')
  const out = await ctx.store.exchangeCode(code, (c) => {
    if (c.clientId !== clientId) return 'client_mismatch'
    if (c.redirectUri !== redirectUri) return 'redirect_uri_mismatch'
    if (c.resource !== resource) return 'resource_mismatch'
    if (!safeEqual(pkceS256(verifier), c.codeChallenge)) return 'pkce_mismatch'
    return null
  })
  if (!out.ok) {
    await ctx.audit({ name: 'token', outcome: 'denied', denyReason: out.reason, argsSummary: { clientId } })
    return oauthError(res, 'invalid_grant')
  }
  await ctx.store.touchClient(clientId)
  await ctx.audit({ name: 'token', outcome: 'success', ...familyWho(out.family), argsSummary: { clientId, grant: 'authorization_code' } })
  sendJson(res, 200, tokenBody(out))
}

const handleRefresh = async (res, ctx, p) => {
  const { refresh_token: refreshToken, client_id: clientId, resource } = p
  if (!refreshToken || !clientId || !resource) return oauthError(res, 'invalid_request')
  const denied = async (reason, family) => {
    await ctx.audit({ name: 'token', outcome: 'denied', denyReason: reason, ...(family ? familyWho(family) : {}), argsSummary: { clientId, grant: 'refresh_token' } })
    return oauthError(res, 'invalid_grant')
  }
  const look = await ctx.store.lookupRefresh(refreshToken)
  if (!look.ok) return denied(look.reason)
  // 이미 폐기·사용된 토큰은 재확인 없이 회전 단계에서 거부(재사용이면 계열 폐기)된다
  if (!look.family.revoked && !look.token.used) {
    const re = await recheckForCall(look.family, ctx.recheckDeps)
    if (!re.ok) return denied(re.reason, look.family)
  }
  const out = await ctx.store.rotateRefresh(refreshToken, (tok, family) => {
    if (tok.clientId !== clientId) return 'client_mismatch'
    if (family.resource !== resource || tok.resource !== resource) return 'resource_mismatch'
    return null
  })
  if (!out.ok) return denied(out.reason, look.family)
  await ctx.store.touchClient(clientId)
  await ctx.audit({ name: 'token', outcome: 'success', ...familyWho(out.family), argsSummary: { clientId, grant: 'refresh_token' } })
  sendJson(res, 200, tokenBody(out))
}

const handleToken = async (req, res, ctx, p) => {
  if (p.grant_type === 'authorization_code') return handleAuthorizationCode(res, ctx, p)
  if (p.grant_type === 'refresh_token') return handleRefresh(res, ctx, p)
  return oauthError(res, p.grant_type ? 'unsupported_grant_type' : 'invalid_request')
}

module.exports = { handleToken }
