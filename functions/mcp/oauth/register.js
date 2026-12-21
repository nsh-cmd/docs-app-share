// POST /oauth/register — 동적 클라이언트 등록(RFC 7591) (REQ-MCP-003·024)
// MCP 명세에서는 CIMD 가 우선이고 DCR 은 하위 호환용이다. 공개 클라이언트(비밀 없음)·Claude 콜백 주소만 받는다.
// IP 마다 1시간 10건, 만료 안 된 등록 500개가 넘으면 429.
'use strict'
const { CLAUDE_CLIENT_ALLOWLIST, cleanName } = require('./clientMetadata')
const { sendJson } = require('./util')

const GRANTS = ['authorization_code', 'refresh_token']
const HOUR = 60 * 60 * 1000

const subsetOf = (v, allowed) => v === undefined || (Array.isArray(v) && v.length > 0 && v.every(x => allowed.includes(x)))

const handleRegister = async (req, res, ctx, p, meta) => {
  const bad = async (error, reason) => {
    await ctx.audit({ name: 'register', outcome: 'denied', denyReason: reason })
    sendJson(res, 400, { error })
  }
  const limited = async (reason, retryAfterSec) => {
    await ctx.audit({ name: 'register', outcome: 'denied', denyReason: reason })
    sendJson(res, 429, { error: 'rate_limited' }, { 'Retry-After': String(retryAfterSec) })
  }

  const hit = await ctx.store.hitRateLimit('dcr-ip', meta.ip, ctx.limits.dcrPerIpPerHour, HOUR)
  if (!hit.allowed) return limited('dcr_ip_limit', hit.retryAfterSec)
  if (!meta.json || meta.bodyError) return bad('invalid_client_metadata', 'body_not_json')

  const uris = p.redirect_uris
  if (!Array.isArray(uris) || !uris.length || !uris.every(u => typeof u === 'string' && CLAUDE_CLIENT_ALLOWLIST.dcrRedirectUris.includes(u))) {
    return bad('invalid_redirect_uri', 'redirect_uri_not_allowed')
  }
  if (p.token_endpoint_auth_method !== undefined && p.token_endpoint_auth_method !== 'none') return bad('invalid_client_metadata', 'auth_method')
  if (!subsetOf(p.grant_types, GRANTS)) return bad('invalid_client_metadata', 'grant_types')
  if (!subsetOf(p.response_types, ['code'])) return bad('invalid_client_metadata', 'response_types')

  if ((await ctx.store.countActiveClients()) >= ctx.limits.dcrActiveMax) return limited('dcr_active_cap', 3600)

  const c = await ctx.store.registerClient({ clientName: cleanName(p.client_name), redirectUris: [...new Set(uris)] })
  await ctx.audit({ name: 'register', outcome: 'success', argsSummary: { clientId: c.clientId } })
  sendJson(res, 201, {
    client_id: c.clientId,
    client_id_issued_at: Math.floor(c.createdAt / 1000),
    client_name: c.clientName,
    redirect_uris: c.redirectUris,
    token_endpoint_auth_method: 'none',
    grant_types: GRANTS,
    response_types: ['code']
  })
}

module.exports = { handleRegister }
