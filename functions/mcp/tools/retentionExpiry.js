// 도구 ⑥ 보존 만료 목록 — 앱 src/utils/retentionData.js fetchExpiringDocs 와 같은 조회 (REQ-MCP-019·022, plan §C.6).
//
// 시설 전체 권한이 없으면 하위 조회 없이 "권한 없음".
// 년 단위 보존 코드(30·10·5·3·1년)마다, 고른 대장마다 쿼리 하나:
//   내부·발송 — 시설 + docType + retentionCode + 결재 완결 시각(completedAt) 기준 연도 범위
//   수신 — 시설 + retentionCode + 접수 일시(receiptDate) 기준 연도 범위 (옛 수신은 docType 이 없어 유형 조건을 걸지 않는다)
// 기준 연도 경계는 한국 시간 1월 1일 0시(+09:00 고정). 누적(기본)이면 그해까지 만료된 것 전부, 아니면 그해 만료분만.
// 가린 문서는 빼지 않고 번호와 "열람 제한"만 있는 자리표시 행으로 센다.
'use strict'
const { VIEWS, decide, hasFacilityWideRead } = require('../policy/scope')
const { redactDoc, placeholderRow } = require('../policy/redact')
const { RETENTION_TIERS, expiryBaseRange, kstYear, kstYearStart, docRetention } = require('../shared/retention')
const { ToolArgError, buildQuery, readerFor, flat, byNumber, parseEnumArg, parseYearArg, noPermission } = require('./common')

const RETURN_CAP = 200
const REGISTERS = ['internal', 'outbound', 'inbound']
const APPROVAL_TYPES = ['internal', 'outbound']
const registerOf = (d) => (APPROVAL_TYPES.includes(d.docType) ? d.docType : 'inbound')

const queryFor = (fid, kind, code, range) => {
  const dateField = kind === 'inbound' ? 'receiptDate' : 'completedAt'
  const filters = [['facilityId', '==', fid]]
  if (kind !== 'inbound') filters.push(['docType', '==', kind])
  filters.push(['retentionCode', '==', code])
  if (range.from !== null) filters.push([dateField, '>=', kstYearStart(range.from)])
  filters.push([dateField, '<', kstYearStart(range.to)])
  return buildQuery('documents', filters)
}

const run = async (args, ctx) => {
  const { account } = ctx
  const year = parseYearArg(args.year, kstYear(ctx.now()))
  const only = parseEnumArg(args.register, REGISTERS, 'register', '')
  if (args.cumulative !== undefined && typeof args.cumulative !== 'boolean') throw new ToolArgError('cumulative 는 true 또는 false 여야 합니다')
  const cumulative = args.cumulative !== false
  if (!hasFacilityWideRead(account)) return noPermission()
  const fid = account.facilityId
  const rd = readerFor(ctx)
  const kinds = only ? [only] : REGISTERS

  const jobs = []
  for (const tier of RETENTION_TIERS) {
    const range = expiryBaseRange(tier.code, year, { cumulative })
    if (!range) continue // 영구·준영구는 만료가 없다
    for (const kind of kinds) jobs.push({ kind, rows: rd.query(queryFor(fid, kind, tier.code, range)) })
  }
  const lists = await Promise.all(jobs.map(async j => (await j.rows).map(flat).filter(d => d.facilityId === fid && registerOf(d) === j.kind)))
  const nowYear = kstYear(ctx.now())
  const kept = lists.flat()
    .map(d => ({ d, r: docRetention(d, nowYear) }))
    .sort((a, b) => (a.r.expiryYear - b.r.expiryYear) ||
      (REGISTERS.indexOf(registerOf(a.d)) - REGISTERS.indexOf(registerOf(b.d))) ||
      byNumber(a.d.draftNo || a.d.receiptNo, b.d.draftNo || b.d.receiptNo))
  const rows = kept.slice(0, RETURN_CAP).map(({ d }) => (decide(d, account, { view: VIEWS.RETENTION }) === 'placeholder'
    ? placeholderRow(d)
    : redactDoc(d, VIEWS.RETENTION, { nowYear })))
  return { year, cumulative, register: only || 'all', count: rows.length, truncated: kept.length > RETURN_CAP, rows }
}

module.exports = {
  name: 'retention_expiry',
  title: '보존 만료 목록',
  description: '보존기간이 끝났거나 그해 끝나는 문서 목록(내부문서·외부발송·수신)을 만료 연도 순으로 최대 200건 돌려줍니다. ' +
    '기본은 그해까지 만료된 것 누적입니다. 시설 전체 권한이 있는 직원만 쓸 수 있고, 열람이 제한된 문서는 번호와 "열람 제한"만 나옵니다.',
  inputSchema: {
    type: 'object',
    properties: {
      year: { type: 'integer', minimum: 1900, maximum: 2999, description: '기준 연도 (기본: 올해, 한국 시간)' },
      register: { type: 'string', enum: REGISTERS, description: '대장 하나만 볼 때: internal·outbound·inbound (기본: 셋 다)' },
      cumulative: { type: 'boolean', description: 'true(기본)면 그해까지 만료된 것 전부, false 면 그해 만료분만' }
    },
    additionalProperties: false
  },
  run
}
