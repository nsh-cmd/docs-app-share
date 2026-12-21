// 도구 ③ 내 결재함 — 앱 MyDocs.vue collectApprovalDocs(524-570)의 "차례" 부분과 같은 조회 (REQ-MCP-022, plan §C.6).
//
// 결재 권한(role ∈ {reviewer, admin, superadmin})이 없으면 쿼리 없이 빈 결과 — 보안 규칙 isReviewer() 를 통과하지 못하는
// 역할이 차례 쿼리를 던지면 쿼리 전체가 거부되므로 시도하지 않는다(receiver·canReceive 직원 포함).
// 결재 권한이 있으면: 같은 시설 users → 부재자 프로필(한국 날짜) → 유형별(내부·발송) currentApproverEmail in [나 + 나에게 대결을 맡긴 부재자]
// → isMyApprovalTurn 으로 확인 → 범위 필터(비공개·남의 작성중 숨김) → 결재 요청 시각 순, 50건.
'use strict'
const { VIEWS, decide, canApprove } = require('../policy/scope')
const { redactDoc } = require('../policy/redact')
const { buildProfileMap } = require('../shared/absence')
const { isMyApprovalTurn, turnEmailsFor } = require('../shared/approvalTurn')
const { buildQuery, readerFor, flat, toMs, uniqueById } = require('./common')

const RETURN_CAP = 50
const READ_CAP = 500
const APPROVAL_TYPES = ['internal', 'outbound']

const empty = () => ({ count: 0, truncated: false, documents: [] })

const run = async (args, ctx) => {
  const { account } = ctx
  if (!canApprove(account)) return empty()
  const rd = readerFor(ctx)
  const fid = account.facilityId
  const me = account.email
  const users = await rd.query(buildQuery('users', [['facilityId', '==', fid]]))
  const profileMap = buildProfileMap(users.map(u => u.data), ctx.now())
  const emails = turnEmailsFor(me, profileMap)
  const lists = await Promise.all(APPROVAL_TYPES.map(t => rd.query(buildQuery('documents', [
    ['facilityId', '==', fid], ['docType', '==', t], ['currentApproverEmail', 'in', emails]
  ], { limit: READ_CAP }))))
  const readCapHit = lists.some(l => l.length >= READ_CAP)
  const kept = uniqueById(lists.map(l => l.map(flat)))
    .filter(d => d.facilityId === fid)
    .filter(d => isMyApprovalTurn(d, me, profileMap))
    .filter(d => d.status !== '취소' && !(d.status === '작성중' && !d.draftNo))
    .filter(d => decide(d, account, { view: VIEWS.INBOX, profileMap }) === 'visible')
    .sort((a, b) => (toMs(a.reviewRequestedAt) || 0) - (toMs(b.reviewRequestedAt) || 0))
  const documents = kept.slice(0, RETURN_CAP).map(d => redactDoc(d, VIEWS.INBOX))
  return { count: documents.length, truncated: readCapHit || kept.length > RETURN_CAP, documents }
}

module.exports = {
  name: 'approval_inbox',
  title: '내 결재함',
  description: '지금 내가 결재할 차례인 문서(부재자 대신 결재하는 대결 차례 포함)를 결재 요청 순으로 최대 50건 돌려줍니다. ' +
    '결재 권한이 없는 직원은 빈 결과입니다.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  run
}
