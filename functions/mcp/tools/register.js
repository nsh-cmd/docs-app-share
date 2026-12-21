// 도구 ④ 대장 조회 — 내부·발송(한 연도)·수신(기간) (REQ-MCP-022, plan §C.6).
//
// 내부·발송: 앱 InternalRegister.vue(293-296)·OutboundRegister.vue(344-347)와 같은 쿼리 — 시설·유형 등호(+ 기본 직원은 drafterEmail == 나).
//   한 연도는 번호를 받은 해(docNoYear, 없으면 제출·발송 시각의 한국 연도)로 고른다. 번호가 없는 초안(작성중)과 취소는 뺀다.
//   번호를 쥔 작성중 문서(회수·반려)는 번호 자리를 차지하므로 남기되, 남의 것이면 범위 필터가 자리표시로 바꾼다(AC-MCP-019).
// 수신: 앱 registerQuery.js fetchInboundRegister(34-54)와 같은 쿼리 — [assigneeEmail == 나] + 시설 + 접수 일시 범위 + 내림차순.
//   기간 경계는 +09:00 고정(그날 00:00 KST ~ 다음 날 00:00 KST 미만), 양 끝 포함 366일까지.
// 반환 200건. 가린 문서는 빼지 않고 번호와 "열람 제한"만 있는 자리표시 행으로 센다.
'use strict'
const { VIEWS, decide, hasFacilityWideRead } = require('../policy/scope')
const { redactDoc, placeholderRow } = require('../policy/redact')
const { kstYear } = require('../shared/retention')
const { kstDateStr } = require('../shared/kstDate')
const {
  buildQuery, readerFor, flat, toMs, byNumber, parseEnumArg, parseYearArg, parseDateArg, kstPeriod
} = require('./common')

const RETURN_CAP = 200
const MAX_DAYS = 366
const APPROVAL_TYPES = ['internal', 'outbound']

const yearOf = (d, kind) => {
  if (Number.isInteger(d.docNoYear)) return d.docNoYear
  return kstYear(kind === 'outbound' ? (d.sentAt || d.submittedAt) : d.submittedAt)
}

const toRow = (account) => (d) => (decide(d, account, { view: VIEWS.REGISTER }) === 'placeholder'
  ? placeholderRow(d)
  : redactDoc(d, VIEWS.REGISTER))

const approvalRegister = async (kind, args, ctx) => {
  const { account } = ctx
  const year = parseYearArg(args.year, kstYear(ctx.now()))
  const filters = [['facilityId', '==', account.facilityId], ['docType', '==', kind]]
  if (!hasFacilityWideRead(account)) filters.push(['drafterEmail', '==', account.email])
  const rows = (await readerFor(ctx).query(buildQuery('documents', filters))).map(flat)
  const kept = rows
    .filter(d => d.facilityId === account.facilityId && d.docType === kind)
    .filter(d => !(d.status === '작성중' && !d.draftNo))
    .filter(d => d.status !== '취소')
    .filter(d => yearOf(d, kind) === year)
    .sort((a, b) => byNumber(a.draftNo, b.draftNo))
  const out = kept.slice(0, RETURN_CAP).map(toRow(account))
  return { register: kind, year, count: out.length, truncated: kept.length > RETURN_CAP, rows: out }
}

const inboundRegister = async (args, ctx) => {
  const { account } = ctx
  const to = parseDateArg(args.dateTo, 'dateTo') || kstDateStr(ctx.now())
  const from = parseDateArg(args.dateFrom, 'dateFrom') || `${to.slice(0, 4)}-01-01`
  const period = kstPeriod(from, to, MAX_DAYS)
  const filters = []
  if (!hasFacilityWideRead(account)) filters.push(['assigneeEmail', '==', account.email])
  filters.push(['facilityId', '==', account.facilityId],
    ['receiptDate', '>=', new Date(period.startMs)], ['receiptDate', '<', new Date(period.endMs)])
  const rows = (await readerFor(ctx).query(buildQuery('documents', filters, { orderBy: ['receiptDate', 'desc'], limit: RETURN_CAP + 1 }))).map(flat)
  // 수신 쿼리에는 유형 조건이 없다(옛 수신은 docType 이 없다) — 결재 유형이 섞여 나오면 뺀다
  const kept = rows
    .filter(d => d.facilityId === account.facilityId && !APPROVAL_TYPES.includes(d.docType))
    .sort((a, b) => (toMs(b.receiptDate) || 0) - (toMs(a.receiptDate) || 0))
  const out = kept.slice(0, RETURN_CAP).map(toRow(account))
  return {
    register: 'inbound', period: { dateFrom: period.from, dateTo: period.to }, count: out.length, truncated: kept.length > RETURN_CAP, rows: out
  }
}

const run = async (args, ctx) => {
  const kind = parseEnumArg(args.register, ['internal', 'outbound', 'inbound'], 'register')
  return kind === 'inbound' ? inboundRegister(args, ctx) : approvalRegister(kind, args, ctx)
}

module.exports = {
  name: 'get_register',
  title: '대장 조회',
  description: '내부문서·외부발송 대장(한 연도) 또는 수신 대장(기간, 최대 366일)을 번호 순으로 최대 200건 돌려줍니다. ' +
    '시설 전체 권한이 없는 직원은 본인 기안분(내부·발송) 또는 본인 배정분(수신)만 봅니다. 열람이 제한된 문서는 번호와 "열람 제한"만 나옵니다.',
  inputSchema: {
    type: 'object',
    properties: {
      register: { type: 'string', enum: ['internal', 'outbound', 'inbound'], description: '대장: internal(내부문서)·outbound(외부발송)·inbound(수신)' },
      year: { type: 'integer', minimum: 1900, maximum: 2999, description: '내부·발송 대장의 연도 (기본: 올해, 한국 시간)' },
      dateFrom: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: '수신 대장 접수일 시작 (YYYY-MM-DD, 기본: 그해 1월 1일)' },
      dateTo: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: '수신 대장 접수일 끝 (YYYY-MM-DD, 그날 포함, 기본: 오늘)' }
    },
    required: ['register'],
    additionalProperties: false
  },
  run
}
