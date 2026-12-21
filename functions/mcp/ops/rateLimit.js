// 도구 호출 한도 — 한 직원(uid) 10분 60회 (REQ-MCP-024, AC-MCP-024(1)).
// 횟수 기록은 OAuth 한도와 같은 서버 전용 컬렉션(mcpRateLimits)·같은 창 계산을 쓴다 — oauth/store.hitRateLimit 를 그대로 부른다.
// 창 하나 = 고정 10분 칸(시각을 10분으로 내림). 기록에는 expireAt 이 붙어 TTL 로 지워진다.
'use strict'

const TOOL_BUCKET = 'tool-uid'
const TOOL_WINDOW_MS = 10 * 60 * 1000
const TOOL_LIMIT_DEFAULT = 60

/**
 * @param {{hitRateLimit:Function}} store createOAuthStore 결과
 * @param {string} uid
 * @param {number} [limit]
 * @returns {Promise<{allowed:boolean, retryAfterSec:number}>}
 */
const hitToolRateLimit = (store, uid, limit = TOOL_LIMIT_DEFAULT) =>
  store.hitRateLimit(TOOL_BUCKET, uid, Number.isInteger(limit) && limit > 0 ? limit : TOOL_LIMIT_DEFAULT, TOOL_WINDOW_MS)

module.exports = { hitToolRateLimit, TOOL_BUCKET, TOOL_WINDOW_MS, TOOL_LIMIT_DEFAULT }
