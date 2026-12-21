// 도구 ⑤ 결번 조회 — 앱 src/utils/numberGaps.js fetchGapState(164-230)와 같은 조회·계산 (REQ-MCP-017·019·020·022).
//
// 시설 전체 권한이 없으면 하위 조회 없이 "권한 없음".
// 조회: 그 시리즈·그 해의 번호 가진 문서 **전부**(등호 조건만) + 결번 기록 + 시리즈 키마다 카운터 counters/{fid}_{key}_{year}.
// 내부 시리즈는 분류 설정 facilities/{fid}/settings/categories 의 code·name 만 쓴다(비활성 포함 — 카운터는 남아 있다).
// 발송 시리즈 번호 머리는 orgInfo 대신 시설 마스터 이름(facilities/{fid}.name) → 문서 번호 앞부분 → "발송".
// 결번 판정은 가리기 **전** 전체 문서로 하고(computeGapState), 출력 단계에서 가린 문서를 번호와 "열람 제한"만 남긴다(redactGapState).
'use strict'
const { VIEWS, decide, hasFacilityWideRead } = require('../policy/scope')
const { pickCategories, redactGapState } = require('../policy/redact')
const { GAP_SERIES, seriesKeyOf, computeGapState } = require('../shared/numberGaps')
const { kstYear } = require('../shared/retention')
const { buildQuery, readerFor, flat, parseEnumArg, parseYearArg, noPermission } = require('./common')

const SERIES = [GAP_SERIES.INTERNAL, GAP_SERIES.OUTBOUND, GAP_SERIES.INBOUND]

/** 앱 seriesDocsQuery 와 같은 등호 조건 (정렬·범위 없음) */
const seriesDocFilters = (fid, series, year) => {
  if (series === GAP_SERIES.INBOUND) return [['facilityId', '==', fid], ['inboundYear', '==', year]]
  if (series === GAP_SERIES.OUTBOUND) return [['facilityId', '==', fid], ['docNoCategory', '==', 'OUTBOUND'], ['docNoYear', '==', year]]
  return [['facilityId', '==', fid], ['docType', '==', 'internal'], ['docNoYear', '==', year]]
}

const run = async (args, ctx) => {
  const { account } = ctx
  const series = parseEnumArg(args.series, SERIES, 'series')
  const year = parseYearArg(args.year, kstYear(ctx.now()))
  if (!hasFacilityWideRead(account)) return noPermission()
  const fid = account.facilityId
  const rd = readerFor(ctx)

  const [docRows, recRows, settings, facility] = await Promise.all([
    rd.query(buildQuery('documents', seriesDocFilters(fid, series, year))),
    rd.query(buildQuery('numberGaps', [['facilityId', '==', fid], ['series', '==', series], ['year', '==', year]])),
    series === GAP_SERIES.INTERNAL ? rd.get(`facilities/${fid}/settings/categories`) : null,
    series === GAP_SERIES.OUTBOUND ? rd.get(`facilities/${fid}`) : null
  ])
  const docs = docRows.map(flat).filter(d => d.facilityId === fid)
  const records = recRows.map(flat)
  const categories = pickCategories(settings?.data)
  const facilityName = typeof facility?.data?.name === 'string' ? facility.data.name : ''

  // 시리즈 키 목록: 분류 ∪ 문서의 분류 코드 ∪ 기록의 키 (computeGapState 와 같은 규칙) — 키마다 카운터를 읽는다
  const keys = []
  const addKey = (k) => { if (k && !keys.includes(k)) keys.push(k) }
  if (series === GAP_SERIES.INTERNAL) {
    categories.forEach(c => addKey(c.code))
    docs.forEach(d => addKey(d.docNoCategory))
  } else addKey(seriesKeyOf(series))
  records.forEach(r => addKey(r.seriesKey))
  const counters = {}
  await Promise.all(keys.map(async (k) => {
    // 읽기 결과가 없으면(없음·규칙 거부) 0 — 앱의 "카운터 없음"과 같다
    const c = await rd.get(`counters/${fid}_${k}_${year}`)
    counters[k] = Number.isInteger(c?.data?.seq) ? c.data.seq : 0
  }))

  const state = computeGapState({ series, year, categories, facilityName, docs, records, counters })
  const byId = {}
  docs.forEach(d => { byId[d.id] = d })
  const isRestrictedId = (id) => !byId[id] || decide(byId[id], account, { view: VIEWS.GAPS }) === 'placeholder'
  return { series, year, ...redactGapState(state, { isRestrictedId }) }
}

module.exports = {
  name: 'number_gaps',
  title: '결번 조회',
  description: '한 대장 시리즈(internal 내부문서·outbound 외부발송·inbound 외부접수)의 한 해 결번(쓰이지 않은 번호)과 작성 중인 번호를 돌려줍니다. ' +
    '시설 전체 권한이 있는 직원만 쓸 수 있습니다.',
  inputSchema: {
    type: 'object',
    properties: {
      series: { type: 'string', enum: SERIES, description: '시리즈: internal(내부문서)·outbound(외부발송)·inbound(외부접수)' },
      year: { type: 'integer', minimum: 1900, maximum: 2999, description: '연도 (기본: 올해, 한국 시간)' }
    },
    required: ['series'],
    additionalProperties: false
  },
  run
}
