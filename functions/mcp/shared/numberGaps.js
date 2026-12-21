// 결번 계산 — 앱 src/utils/numberGaps.js (detectGaps·buildGapRows·gapSummary·fetchGapState) 의 이식본.
// 조회(I/O)는 빼고 순수 계산만 둔다: 부르는 쪽이 사용자 자격으로 읽은 문서·기록·카운터를 넘긴다.
'use strict'

// @MX:NOTE: [AUTO] 결번은 "그 시리즈·그 해의 번호를 가진 문서 **전부**"로 계산한다(앱 fetchGapState 의 ANCHOR 사유 그대로).
//   대장 목록(기간·상한으로 거른 것)이나 가리기(redact)를 마친 목록으로 계산하면 가짜 결번이 생긴다 —
//   그래서 computeGapState 는 가리기 **전** 전체 시리즈로 판정하고, 가리기는 policy/redact.js redactGapState 가 출력 단계에서 한다.
//   발송 머리글만 앱과 다르다: 앱은 settings/orgInfo.name 을 쓰지만 커넥터는 settings 를 읽지 않으므로 시설 마스터 이름을 쓴다(판정 무관).

const GAP_SERIES = { INTERNAL: 'internal', OUTBOUND: 'outbound', INBOUND: 'inbound' }
const INBOUND_LABEL_PREFIX = '외부접수'

const isSeq = (v) => Number.isInteger(v) && v >= 1

const seriesKeyOf = (series, categoryCode = '') =>
  series === GAP_SERIES.OUTBOUND ? 'OUTBOUND' : (series === GAP_SERIES.INBOUND ? 'INBOUND' : categoryCode)

const gapLabel = (prefix, seq) => `${prefix}-${seq}`

const seqOfDoc = (series, d) => {
  const v = series === GAP_SERIES.INBOUND ? d?.inboundSeq : d?.docNoSeq
  return v ?? null
}

/** 1..카운터 중 어느 문서도 쥐지 않은 번호 + 작성중·중복·범위 밖·형식 오류 (앱과 같은 규칙) */
const detectGaps = (counterSeq, entries = []) => {
  const top = Number.isInteger(counterSeq) && counterSeq > 0 ? counterSeq : 0
  const bySeq = new Map()
  const invalid = []
  for (const x of entries) {
    if (!isSeq(x.seq)) { invalid.push(x); continue }
    if (!bySeq.has(x.seq)) bySeq.set(x.seq, [])
    bySeq.get(x.seq).push(x)
  }
  const gaps = []
  for (let s = 1; s <= top; s++) if (!bySeq.has(s)) gaps.push(s)
  const sorted = [...bySeq.keys()].sort((a, b) => a - b)
  const held = sorted.flatMap(s => bySeq.get(s))
  return {
    gaps,
    drafting: held.filter(x => x.status === '작성중'),
    duplicates: sorted.filter(s => bySeq.get(s).length > 1).map(s => ({ seq: s, ids: bySeq.get(s).map(x => x.id) })),
    beyond: held.filter(x => x.seq > top),
    invalid
  }
}

/** 대장에 보일 행 — 번호 순, 기록 상태가 같은 연속 결번은 한 줄로 묶는다 */
const buildGapRows = ({ gaps, drafting = [], records = {}, prefix }) => {
  const items = [
    ...gaps.map(seq => ({ kind: 'gap', seq, record: records[seq] || null })),
    ...drafting.map(d => ({ kind: 'drafting', seq: d.seq, doc: d }))
  ].sort((a, b) => a.seq - b.seq)
  const sameGroup = (row, it) => row.kind === 'gap' && it.kind === 'gap' &&
    it.seq === row.seqs[row.seqs.length - 1] + 1 &&
    (row.record ? !!it.record && it.record.reason === row.record.reason : !it.record)
  const rows = []
  for (const it of items) {
    const last = rows[rows.length - 1]
    if (last && sameGroup(last, it)) { last.seqs.push(it.seq); last.records.push(it.record); continue }
    rows.push({ kind: it.kind, seqs: [it.seq], record: it.kind === 'gap' ? it.record : null,
      records: it.kind === 'gap' ? [it.record] : [], doc: it.doc || null })
  }
  for (const r of rows) {
    const a = r.seqs[0], b = r.seqs[r.seqs.length - 1]
    r.label = a === b ? gapLabel(prefix, a) : `${gapLabel(prefix, a)}~${b}`
  }
  return rows
}

/** 결번 건수 (묶인 행은 펼쳐 센다). 작성중은 결번이 아니다 */
const gapSummary = (rows) => {
  const gapRows = rows.filter(r => r.kind === 'gap')
  return {
    total: gapRows.reduce((n, r) => n + r.seqs.length, 0),
    unrecorded: gapRows.filter(r => !r.record).reduce((n, r) => n + r.seqs.length, 0)
  }
}

/** 카운터 값 해석 — 숫자(seq), { seq }, { error: 'denied' }, 없음(0) */
const readCounter = (c) => {
  if (c && typeof c === 'object') return c.error ? { seq: 0, error: c.error } : { seq: c.seq, error: '' }
  return { seq: c ?? 0, error: '' }
}

/**
 * 한 대장의 결번 상태 — 앱 fetchGapState 와 같은 계산, 같은 모양({ keys: [...] }).
 * @param {object} p
 * @param {'internal'|'outbound'|'inbound'} p.series
 * @param {number} p.year
 * @param {{code:string,name:string}[]} [p.categories] 내부문서 분류(비활성 포함)
 * @param {string} [p.facilityName] 발송 번호 머리 — 시설 마스터 이름(앱의 orgName 자리)
 * @param {object[]} p.docs 그 시리즈·그 해의 번호를 가진 문서 **전부** ({ id, ...data })
 * @param {object[]} p.records 결번 기록 ({ id, ...data })
 * @param {Object<string, number|{seq:number}|{error:string}>} p.counters 시리즈 키 → 카운터
 */
const computeGapState = ({ series, year, categories = [], facilityName = '', docs = [], records = [], counters = {} }) => {
  const keySet = new Set()
  if (series === GAP_SERIES.INTERNAL) {
    for (const c of categories) if (c?.code) keySet.add(c.code)
    for (const d of docs) if (d.docNoCategory) keySet.add(d.docNoCategory)
  } else keySet.add(seriesKeyOf(series))
  for (const r of records) keySet.add(r.seriesKey)

  const keys = []
  for (const seriesKey of keySet) {
    const mine = series === GAP_SERIES.INTERNAL ? docs.filter(d => d.docNoCategory === seriesKey) : docs
    const cat = categories.find(c => c.code === seriesKey)
    const fromDoc = (mine.find(d => d.draftNo)?.draftNo || '').replace(/-\d+$/, '')
    const prefix = series === GAP_SERIES.INBOUND ? INBOUND_LABEL_PREFIX
      : series === GAP_SERIES.OUTBOUND ? (facilityName || fromDoc || '발송')
        : (cat?.name || fromDoc || seriesKey)
    const { seq: counterSeq, error: counterError } = readCounter(counters[seriesKey])
    const entries = mine.map(d => ({ id: d.id, seq: seqOfDoc(series, d), status: d.status, drafterName: d.drafterName || '', title: d.title || '' }))
    const found = detectGaps(counterError ? 0 : counterSeq, entries)
    const recBySeq = {}
    for (const r of records) if (r.seriesKey === seriesKey) recBySeq[r.seq] = r
    const rows = counterError ? [] : buildGapRows({ gaps: found.gaps, drafting: found.drafting, records: recBySeq, prefix })
    keys.push({
      seriesKey, prefix, categoryName: series === GAP_SERIES.INTERNAL ? (cat?.name || fromDoc || '') : '',
      counterSeq, counterError, rows, summary: gapSummary(rows),
      beyond: found.beyond, duplicates: found.duplicates, invalid: found.invalid
    })
  }
  keys.sort((a, b) => a.prefix.localeCompare(b.prefix, 'ko'))
  return { keys }
}

module.exports = {
  GAP_SERIES, INBOUND_LABEL_PREFIX, seriesKeyOf, gapLabel, seqOfDoc, detectGaps, buildGapRows, gapSummary, computeGapState
}
