// POST /oauth/revoke — 토큰 폐기(RFC 7009) (REQ-MCP-013)
// 접근 토큰은 그 토큰만, 갱신 토큰은 계열 전체. 모르는 값·다른 클라이언트의 토큰이어도 200 (토큰 존재 여부를 알려 주지 않는다).
'use strict'
const { sendJson } = require('./util')

const handleRevoke = async (req, res, ctx, p) => {
  if (!p.token) return sendJson(res, 400, { error: 'invalid_request' })
  const r = await ctx.store.revokeToken(String(p.token), p.client_id)
  if (r.revoked) {
    await ctx.audit({ name: 'revoke', outcome: 'success', uid: r.uid, argsSummary: { clientId: r.clientId, kind: r.kind } })
  }
  res.statusCode = 200
  res.end()
}

module.exports = { handleRevoke }
