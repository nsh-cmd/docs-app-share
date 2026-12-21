// GET /oauth/authorize — 인가 요청 검사 후 로그인 화면 (REQ-MCP-003)
//
// 순서가 중요하다:
//   1) 클라이언트 확인(CIMD 허용 호스트 / 등록된 DCR) 2) redirect_uri 정확 일치
//   — 이 둘을 통과하기 전에는 어떤 주소로도 돌려보내지 않는다(오류도 화면으로만). 열린 리디렉션 방지.
//   3) 그다음 오류는 검증된 redirect_uri 로 error 를 붙여 돌려보낸다: response_type·PKCE S256·resource.
'use strict'
const { isRedirectAllowed } = require('./clientMetadata')
const { resourceOf } = require('./metadata')
const { renderLoginPage, renderErrorPage } = require('./loginPage')
const { CHALLENGE_SHAPE, redirectWith } = require('./util')

const STATE_MAX = 512

const handleAuthorize = async (req, res, ctx, p) => {
  const deny = async (reason, extra = {}) => ctx.audit({ name: 'authorize', outcome: 'denied', denyReason: reason, ...extra })

  const found = await ctx.resolver.resolve(p.client_id)
  if (!found.ok) {
    await deny(found.reason)
    return renderErrorPage(res, 400, '등록되지 않았거나 확인할 수 없는 클라이언트입니다')
  }
  const client = found.client
  const summary = { clientId: client.clientId }
  if (!isRedirectAllowed(p.redirect_uri, client.redirectUris)) {
    await deny('redirect_uri_mismatch', { argsSummary: summary })
    return renderErrorPage(res, 400, '돌아갈 주소가 등록된 값과 다릅니다')
  }

  summary.redirectHost = new URL(p.redirect_uri).host
  const back = async (error, reason) => {
    await deny(reason, { argsSummary: summary })
    redirectWith(res, p.redirect_uri, { error, state: p.state })
  }
  if (p.state !== undefined && String(p.state).length > STATE_MAX) return back('invalid_request', 'state_too_long')
  if (p.response_type !== 'code') return back('unsupported_response_type', 'response_type')
  if (p.code_challenge_method !== 'S256' || !CHALLENGE_SHAPE.test(p.code_challenge || '')) return back('invalid_request', 'pkce_s256_required')
  if (p.resource !== resourceOf(ctx.env)) return back('invalid_target', 'resource_mismatch')

  const stateId = await ctx.store.createState({
    clientId: client.clientId,
    clientName: client.clientName,
    redirectUri: p.redirect_uri,
    codeChallenge: p.code_challenge,
    resource: p.resource,
    clientState: p.state === undefined ? null : String(p.state)
  })
  renderLoginPage(res, { env: ctx.env, stateId, clientName: client.clientName })
}

module.exports = { handleAuthorize }
