// 「AI 커넥터 연결 해제」 callable 처리기 — 직원이 앱에서 스스로 자기 커넥터 연결을 모두 끊는다 (SPEC-MCP-CONNECTOR-001 M6, plan §C.7a, REQ-MCP-013).
//
// 대상은 언제나 호출자 자신(request.auth.uid)이다. request.data 는 읽지 않는다 — 다른 직원의 uid 를 넣어도 무시된다(AC-MCP-013(3)).
// 폐기는 oauth/store.revokeAllForUid(자격 재확인 거부와 같은 경로)로 그 uid 의 토큰 계열을 모두 폐기한다 → 이후 /mcp 401, 갱신 거부.
// 감사 기록(mcpAuditLog)과 구조화 로그에는 uid·이메일·폐기 수·결과만 남긴다. 토큰 값은 이 처리기에 들어오지도 않는다.
// 함수 export(functions/index.js 의 mcprevokeself)는 M7 에서 붙인다: onCall((req) => require('./mcp/selfRevoke').handleSelfRevoke(req)).
'use strict'
const { HttpsError } = require('firebase-functions/v2/https')
const { createOAuthStore } = require('./oauth/store')
const { defaultLog } = require('./ops/log')

const AUDIT_NAME = 'self_revoke'

// @MX:WARN: [AUTO] 폐기 대상 uid 는 request.auth.uid 에서만 — request.data 에서 uid 를 읽게 바꾸면 남의 연결을 끊을 수 있다
// @MX:REASON: callable 은 로그인한 누구나 부를 수 있다. 인자로 대상을 받으면 같은 시설·다른 시설 직원의 커넥터를 마음대로 끊는 통로가 된다(AC-MCP-013(3))
/**
 * @param {{store:{revokeAllForUid:Function, writeAudit:Function}, log?:(o:object)=>void, now?:()=>number}} deps
 * @returns {(request:{auth?:{uid:string, token?:{email?:string}}, data?:any})=>Promise<{revoked:number}>}
 */
const createSelfRevokeHandler = ({ store, log = defaultLog, now = Date.now }) => async (request) => {
  const uid = request?.auth?.uid
  if (typeof uid !== 'string' || uid === '') throw new HttpsError('unauthenticated', '로그인이 필요합니다.')
  const email = typeof request.auth.token?.email === 'string' ? request.auth.token.email : null

  const record = async (outcome, revoked, denyReason = null) => {
    const entry = {
      kind: 'oauth', name: AUDIT_NAME, uid, email, facilityId: null,
      argsSummary: { revoked }, returnedDocIds: [], outcome, denyReason
    }
    try { log({ ...entry, at: new Date(now()).toISOString() }) } catch {}
    try {
      await store.writeAudit(entry)
    } catch (err) {
      try { log({ kind: 'oauth', name: 'audit_write_failed', errorCode: String(err?.code || err?.name || 'error') }) } catch {}
    }
  }

  let revoked
  try {
    revoked = await store.revokeAllForUid(uid, AUDIT_NAME)
  } catch (err) {
    await record('error', 0, 'internal')
    throw new HttpsError('internal', '연결 해제에 실패했습니다. 잠시 뒤 다시 시도하세요.')
  }
  await record('success', revoked)
  return { revoked }
}

// 운영 진입점 — Admin Firestore 저장소는 처음 인증된 호출 때 만든다(콜드 스타트·시험에서 Admin 을 불필요하게 깨우지 않는다)
let prodHandler = null
const handleSelfRevoke = async (request) => {
  if (!request?.auth?.uid) throw new HttpsError('unauthenticated', '로그인이 필요합니다.')
  if (!prodHandler) {
    const { adminFirestore } = require('./oauth/adminDeps')
    prodHandler = createSelfRevokeHandler({ store: createOAuthStore({ db: adminFirestore() }) })
  }
  return prodHandler(request)
}

module.exports = { createSelfRevokeHandler, handleSelfRevoke, AUDIT_NAME }
