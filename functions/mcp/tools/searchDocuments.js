// 도구 ① 문서 검색 — 앱 src/views/Search.vue(302-440)와 같은 조회 모양·거르기 (REQ-MCP-022, plan §C.6).
//
// 시설 전체 권한(역할 admin·superadmin·receiver·reviewer 또는 canReceive): 기간 조건 시설 쿼리(등록일 내림차순), 읽기 500건에서 멈춤.
//   검색어가 있으면 앱처럼 번호 등호 쿼리(receiptNo·draftNo·inboundNo·inboundNoPrev)로 기간 밖 문서도 집어 온다.
// 기본 직원: 배정 쿼리(assigneeEmail == 나) + 내부·발송 기안 쿼리(drafterEmail == 나). 시설 전체 쿼리는 시도하지 않는다(규칙 거부).
// 기간: 없으면 오늘(한국 날짜)부터 90일 전 00:00 KST 까지, 양 끝 포함 366일을 넘으면 하위 쿼리 없이 인자 오류.
// 반환 30건·"잘림"은 범위 필터(scope.decide)로 숨긴 문서를 뺀 **뒤**에 센다.
'use strict'
const { VIEWS, decide, hasFacilityWideRead } = require('../policy/scope')
const { redactDoc } = require('../policy/redact')
const { kstDateStr, kstDaysBefore, kstMidnight } = require('../shared/kstDate')
const {
  ToolArgError, buildQuery, readerFor, flat, toMs, parseDateArg, kstPeriod, parseEnumArg, uniqueById
} = require('./common')

const DEFAULT_DAYS = 90
const MAX_DAYS = 366
const READ_CAP = 500
const RETURN_CAP = 30
const NUMBER_LOOKUP_CAP = 20
const QUERY_MAX = 200
const APPROVAL_TYPES = ['internal', 'outbound']
const NUMBER_FIELDS = ['receiptNo', 'draftNo', 'inboundNo', 'inboundNoPrev']

const isApprovalDoc = (d) => APPROVAL_TYPES.includes(d.docType)

/** 기간 인자 → 한국 날짜 기간 (기본 90일) */
const resolvePeriod = (args, nowMs) => {
  const to = parseDateArg(args.dateTo, 'dateTo') || kstDateStr(nowMs)
  const from = parseDateArg(args.dateFrom, 'dateFrom') || kstDaysBefore(DEFAULT_DAYS, kstMidnight(to).getTime())
  return kstPeriod(from, to, MAX_DAYS)
}

const keywordHit = (d, kw) => ['title', 'senderOrg', 'receiptNo', 'senderDocNo', 'draftNo', 'drafterName']
  .some(f => String(d[f] || '').toLowerCase().includes(kw))

const typeFilter = (docType) => (d) => {
  if (docType === 'internal') return d.docType === 'internal'
  if (docType === 'outbound') return d.docType === 'outbound'
  if (docType === 'inbound') return !isApprovalDoc(d) // docType 없는 옛 수신은 남긴다 (앱과 같음)
  return true
}

const run = async (args, ctx) => {
  const { account } = ctx
  const query = args.query === undefined || args.query === null ? '' : args.query
  if (typeof query !== 'string' || query.length > QUERY_MAX) throw new ToolArgError(`query 는 ${QUERY_MAX}자 이하 글자여야 합니다`)
  const docType = parseEnumArg(args.docType, ['internal', 'outbound', 'inbound'], 'docType', '')
  const period = resolvePeriod(args, ctx.now())
  const kwRaw = query.trim()
  const fid = account.facilityId
  const me = account.email
  const rd = readerFor(ctx)
  const facilityWide = hasFacilityWideRead(account)

  let fetched = []
  let readCapHit = false
  let byNumberIds = []
  if (facilityWide) {
    const rows = await rd.query(buildQuery('documents', [
      ['facilityId', '==', fid], ['createdAt', '>=', new Date(period.startMs)], ['createdAt', '<', new Date(period.endMs)]
    ], { orderBy: ['createdAt', 'desc'], limit: READ_CAP }))
    readCapHit = rows.length >= READ_CAP
    fetched = rows.map(flat)
    if (kwRaw) {
      const extra = await Promise.all(NUMBER_FIELDS.map(field =>
        rd.query(buildQuery('documents', [['facilityId', '==', fid], [field, '==', kwRaw]], { limit: NUMBER_LOOKUP_CAP }))))
      const found = extra.flat().map(flat)
      byNumberIds = found.map(d => d.id)
      fetched = uniqueById([fetched, found])
    }
  } else {
    const lists = [await rd.query(buildQuery('documents', [['assigneeEmail', '==', me], ['facilityId', '==', fid]], { limit: READ_CAP }))]
    if (docType !== 'inbound') {
      lists.push(await rd.query(buildQuery('documents', [
        ['facilityId', '==', fid], ['docType', 'in', APPROVAL_TYPES], ['drafterEmail', '==', me]
      ], { limit: READ_CAP })))
    }
    readCapHit = lists.some(l => l.length >= READ_CAP)
    fetched = uniqueById(lists.map(l => l.map(flat)))
    // 기본 직원 쿼리에는 기간 조건이 없다 — 앱처럼 여기서 기간을 맞춘다
    fetched = fetched.filter(d => { const t = toMs(d.createdAt); return t >= period.startMs && t < period.endMs })
  }

  const kw = kwRaw.toLowerCase()
  const kept = fetched
    .filter(d => d.facilityId === fid)
    .filter(typeFilter(docType))
    .filter(d => d.status !== '취소' && d.status !== '포털도착')
    .filter(d => !kw || keywordHit(d, kw) || byNumberIds.includes(d.id))
    .filter(d => decide(d, account, { view: VIEWS.SEARCH }) === 'visible')
    .sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0))

  const documents = kept.slice(0, RETURN_CAP).map(d => redactDoc(d, VIEWS.SEARCH))
  return {
    period: { dateFrom: period.from, dateTo: period.to },
    count: documents.length,
    truncated: readCapHit || kept.length > RETURN_CAP,
    documents
  }
}

module.exports = {
  name: 'search_documents',
  title: '문서 검색',
  description: '내 시설의 공문서를 제목·발신기관·번호·기안자로 검색합니다. 기간을 주지 않으면 최근 90일(최대 366일)을 찾고, 최대 30건을 돌려줍니다. ' +
    '시설 전체 권한이 없는 직원은 본인이 기안했거나 배정받은 문서에서만 찾습니다. 결과가 상한에 걸리면 truncated 가 true 입니다.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', maxLength: QUERY_MAX, description: '찾을 말 (제목·발신기관·접수번호·문서번호·기안자). 비우면 기간 안 전체' },
      dateFrom: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: '등록일 시작 (YYYY-MM-DD, 한국 날짜)' },
      dateTo: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: '등록일 끝 (YYYY-MM-DD, 한국 날짜, 그날 포함)' },
      docType: { type: 'string', enum: ['internal', 'outbound', 'inbound'], description: '문서 종류: internal(내부문서)·outbound(외부발송)·inbound(수신)' }
    },
    additionalProperties: false
  },
  run
}
