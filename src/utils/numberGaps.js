// 결번 사유 기록 (ER-032 후속)
//
// 연번(기안번호·발송번호·외부접수 번호)은 법적 기록이다. 카운터가 올라갔는데 그 번호를 가진 문서가 없으면 "결번"이고,
// 결번마다 왜 비었는지 사유를 남겨 대장에서 볼 수 있어야 한다.
//
// 시리즈 = 카운터 하나 (counters/{시설}_{키}_{연도}):
//   · 내부문서 internal  — 키 = 업무 분류 코드(분류별 연번), 문서 칸 docNoCategory·docNoSeq·docNoYear
//   · 외부발송 outbound  — 키 = OUTBOUND(시설 단일 연번),   문서 칸 docNoCategory=='OUTBOUND'·docNoSeq·docNoYear
//   · 수신     inbound   — 키 = INBOUND(외부접수 번호),     문서 칸 inboundSeq·inboundYear
//
// ⚠ 결번은 대장 화면의 목록(기간·상태로 거른 것, 접수대장은 상한 2000건 — ER-031)에서 계산하면 안 된다.
//   기간 밖·상한 밖 문서가 결번처럼 보인다. 반드시 "그 시리즈·그 해의 번호를 가진 문서 전부"를 따로 조회해 계산한다
//   (fetchGapState — 등호 조건만 쓰는 조회라 복합 색인이 필요 없다).
// 결번이 아닌 것: 어느 상태든 번호를 쥔 문서(취소·반송도 번호를 그대로 가진다). 작성중 초안이 예약한 번호(ER-032)는
//   결번이 아니라 "작성중"으로 따로 보여 준다.
//
// 기록(numberGaps/{시설}_{키}_{연도}_{연번})은 지울 수 없고, 고치기는 관리자만 — 고칠 때마다 직전 사유가 history 에 쌓인다
// (firestore.rules numberGaps 블록이 강제한다). 검사: npm test(check-number-gaps) · npm run check:rules(NG-*) ·
// npm run check:number-gaps(에뮬레이터 흐름).
import { collection, doc, getDoc, getDocs, query, where, writeBatch, runTransaction } from 'firebase/firestore'

export const GAP_SERIES = { INTERNAL: 'internal', OUTBOUND: 'outbound', INBOUND: 'inbound' }
export const GAP_REASON_MAX = 500        // 규칙(firestore.rules numberGaps)과 같은 값 — 한쪽만 바꾸면 이유 모를 거부
export const GAP_BATCH_MAX = 400         // 한 번에 쓰는 기록 수 (Firestore 일괄 쓰기 한도 500 아래)
export const INBOUND_LABEL_PREFIX = '외부접수'

const isSeq = (v) => Number.isInteger(v) && v >= 1

/** 카운터 이름의 가운데 칸 — 내부문서는 분류 코드, 외부발송 OUTBOUND, 수신 INBOUND */
export const seriesKeyOf = (series, categoryCode = '') =>
  series === GAP_SERIES.OUTBOUND ? 'OUTBOUND' : (series === GAP_SERIES.INBOUND ? 'INBOUND' : categoryCode)

/** 결번 기록 문서 ID — 카운터 ID 뒤에 _{연번}. 같은 번호의 기록은 하나뿐이다. */
export const gapDocId = ({ facilityId, seriesKey, year, seq }) => `${facilityId}_${seriesKey}_${year}_${seq}`

/** 대장에 찍히는 번호 모양 — 기안번호와 같다('조직지원-24'·'외부접수-3') */
export const gapLabel = (prefix, seq) => `${prefix}-${seq}`

/** 문서가 쥔 연번 (없으면 null) */
export const seqOfDoc = (series, d) => {
  const v = series === GAP_SERIES.INBOUND ? d?.inboundSeq : d?.docNoSeq
  return v ?? null
}

/**
 * 1..카운터 중 어느 문서도 쥐지 않은 번호를 찾는다.
 * @param {number|null|undefined} counterSeq 카운터의 현재 값 (없거나 정수가 아니면 0 — 결번을 지어내지 않는다)
 * @param {{id: string, seq: any, status?: string}[]} entries 그 시리즈·그 해의 번호를 가진 문서들
 * @returns {{gaps: number[], drafting: object[], duplicates: {seq: number, ids: string[]}[], beyond: object[], invalid: object[]}}
 *   gaps 결번(오름차순) · drafting 번호를 예약한 작성중 초안 · duplicates 같은 번호 여러 문서 ·
 *   beyond 카운터보다 큰 번호(데이터 이상) · invalid 연번 칸이 정수가 아닌 문서
 */
export const detectGaps = (counterSeq, entries = []) => {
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

/**
 * 대장에 보일 행. 번호 순이고, 기록 상태가 같은 **연속** 결번은 한 줄로 묶는다
 * (시작 번호 이어받기(R062)처럼 한꺼번에 비는 번호가 수십 줄로 늘어지지 않게 — 사유도 한 번에 적는다).
 * @param {{gaps: number[], drafting: object[], records: Object<number, object>, prefix: string}} p
 */
export const buildGapRows = ({ gaps, drafting = [], records = {}, prefix }) => {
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

/** 결번 건수 (번호 개수 기준 — 묶인 행은 펼쳐 센다). 작성중은 결번이 아니다. */
export const gapSummary = (rows) => {
  const gapRows = rows.filter(r => r.kind === 'gap')
  return {
    total: gapRows.reduce((n, r) => n + r.seqs.length, 0),
    unrecorded: gapRows.filter(r => !r.record).reduce((n, r) => n + r.seqs.length, 0)
  }
}

/** 사유 검사 — 규칙이 거부할 값을 먼저 걸러 한국어로 이유를 말한다 (없으면 '') */
export const gapReasonError = (reason) => {
  const t = String(reason ?? '').trim()
  if (!t) return '결번 사유를 입력해 주세요.'
  if (t.length > GAP_REASON_MAX) return `사유는 ${GAP_REASON_MAX}자까지 쓸 수 있어요. (지금 ${t.length}자)`
  return ''
}

/**
 * 처음 기록하는 저장값. 규칙의 create 조건과 칸이 정확히 같다 (history 는 빈 목록, 작성자 = 수정자 = 나).
 * @param {object} s 시리즈 {facilityId, series, seriesKey, categoryName, year, seq, prefix}
 * @param {string} reason
 * @param {{email: string, name?: string}} me
 * @param {any} ts serverTimestamp() — 규칙이 request.time 과 같은지 본다
 */
export const buildGapRecord = (s, reason, me, ts) => ({
  facilityId: s.facilityId,
  series: s.series,
  seriesKey: s.seriesKey,
  categoryName: s.series === GAP_SERIES.INTERNAL ? (s.categoryName || '') : '',
  year: s.year,
  seq: s.seq,
  label: gapLabel(s.prefix, s.seq),
  reason: String(reason).trim(),
  createdBy: me.email,
  createdByName: me.name || '',
  createdAt: ts,
  updatedBy: me.email,
  updatedByName: me.name || '',
  updatedAt: ts,
  history: []
})

/** 관리자 수정 저장값 — 직전 사유(누가·언제 적은 것)를 history 끝에 한 줄 붙인다. 다른 칸은 건드리지 않는다. */
export const buildGapEdit = (old, reason, me, ts) => ({
  reason: String(reason).trim(),
  history: [...(old.history || []), { reason: old.reason, by: old.updatedBy, byName: old.updatedByName || '', at: old.updatedAt }],
  updatedBy: me.email,
  updatedByName: me.name || '',
  updatedAt: ts
})

/** 결번을 확인할 연도 — 대장 기간의 끝 → 시작 → 올해 (카운터가 연도별이라 한 번에 한 해씩 본다) */
export const defaultGapYear = ({ dateFrom = '', dateTo = '' } = {}, now = new Date()) => {
  const y = (s) => (/^\d{4}-/.test(s || '') ? Number(s.slice(0, 4)) : null)
  return y(dateTo) ?? y(dateFrom) ?? now.getFullYear()
}

// ────────────────────────── Firestore (db 를 인자로 받아 에뮬레이터 검사에서 그대로 쓴다) ──────────────────────────

// 그 시리즈·그 해의 번호를 가진 문서 **전부** — 대장의 기간·상태 거르기와 무관하다.
// 등호 조건만 쓴다(정렬·범위 없음) → 단일 필드 색인 병합으로 처리돼 복합 색인이 필요 없다.
// 규칙: documents read 의 시설 조건(facilityId)이 쿼리에 있고, 나머지는 요청자 판정(canReceive·isReviewer)이라 목록 조회가 증명된다.
const seriesDocsQuery = (db, facilityId, series, year) => {
  const col = collection(db, 'documents')
  if (series === GAP_SERIES.INBOUND) return query(col, where('facilityId', '==', facilityId), where('inboundYear', '==', year))
  if (series === GAP_SERIES.OUTBOUND) {
    return query(col, where('facilityId', '==', facilityId), where('docNoCategory', '==', 'OUTBOUND'), where('docNoYear', '==', year))
  }
  return query(col, where('facilityId', '==', facilityId), where('docType', '==', 'internal'), where('docNoYear', '==', year))
}

const denied = (e) => e?.code === 'permission-denied'

/**
 * 한 대장의 결번 상태를 읽는다 (시리즈 키마다 카운터 + 번호 가진 문서 + 결번 기록).
 * @param {import('firebase/firestore').Firestore} db
 * @param {object} p
 * @param {string} p.facilityId
 * @param {'internal'|'outbound'|'inbound'} p.series
 * @param {number} p.year
 * @param {{code: string, name: string}[]} [p.categories] 내부문서 분류 (비활성 포함 — 카운터는 남아 있다)
 * @param {string} [p.orgName] 외부발송 번호 머리(시설명)
 * @returns {Promise<{keys: object[]}>} 키마다 {seriesKey, prefix, categoryName, counterSeq, counterError, rows, summary, beyond, duplicates, invalid}
 */
// @MX:ANCHOR: [AUTO] 결번 계산의 단일 진입점 — 세 대장(내부·발송·접수)과 에뮬레이터 검사가 모두 이것을 쓴다
// @MX:REASON: 대장 목록(기간·상한으로 거른 것)에서 계산하면 가짜 결번이 생긴다 (ER-031 계열) — 시리즈·연도 조회를 바꾸지 말 것
export const fetchGapState = async (db, { facilityId, series, year, categories = [], orgName = '' }) => {
  const [docsSnap, recSnap] = await Promise.all([
    getDocs(seriesDocsQuery(db, facilityId, series, year)),
    getDocs(query(collection(db, 'numberGaps'), where('facilityId', '==', facilityId), where('series', '==', series), where('year', '==', year)))
  ])
  const docs = docsSnap.docs.map(d => ({ id: d.id, ...d.data() }))
  const records = recSnap.docs.map(d => ({ id: d.id, ...d.data() }))

  // 시리즈 키 목록: 설정의 분류 ∪ 문서에 찍힌 코드 ∪ 기록에 있는 키 (분류를 지워도 그 해의 번호는 남아 있다)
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
    // 번호 머리: 내부=분류 이름(설정 → 문서의 기안번호 앞부분 → 코드), 발송=시설명, 수신='외부접수'
    const fromDoc = (mine.find(d => d.draftNo)?.draftNo || '').replace(/-\d+$/, '')
    const prefix = series === GAP_SERIES.INBOUND ? INBOUND_LABEL_PREFIX
      : series === GAP_SERIES.OUTBOUND ? (orgName || fromDoc || '발송')
        : (cat?.name || fromDoc || seriesKey)
    let counterSeq = 0
    let counterError = ''
    try {
      const c = await getDoc(doc(db, 'counters', `${facilityId}_${seriesKey}_${year}`))
      counterSeq = c.exists() ? c.data().seq : 0
    } catch (e) {
      // 카운터는 그 시설 소속 직원만 읽는다(규칙 myCounter) — 다른 시설을 보는 최고관리자는 결번을 확인할 수 없다
      if (!denied(e)) throw e
      counterError = 'denied'
    }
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

/**
 * 결번 사유를 처음 기록한다 (묶인 행이면 그 번호들 모두 같은 사유로). 일괄 쓰기 — 하나라도 거부되면 아무것도 안 쓰인다.
 * 이미 누가 기록한 번호가 섞이면 그 쓰기는 규칙상 "수정"이 되어 거부된다(덮어쓰기 불가) → 화면이 다시 읽는다.
 * @returns {Promise<string[]>} 기록한 문서 ID
 */
export const recordGaps = async (db, { series, seqs, reason, me, ts }) => {
  const bad = gapReasonError(reason)
  if (bad) throw new Error(bad)
  const ids = []
  for (let i = 0; i < seqs.length; i += GAP_BATCH_MAX) {
    const b = writeBatch(db)
    for (const seq of seqs.slice(i, i + GAP_BATCH_MAX)) {
      const id = gapDocId({ ...series, seq })
      b.set(doc(db, 'numberGaps', id), buildGapRecord({ ...series, seq }, reason, me, ts))
      ids.push(id)
    }
    await b.commit()
  }
  return ids
}

/**
 * 관리자가 사유를 고친다 — 트랜잭션으로 지금 값을 다시 읽어 그 사유를 history 에 붙인다 (동시 수정이 이력을 지우지 않게).
 * @returns {Promise<string[]>}
 */
export const editGaps = async (db, { ids, reason, me, ts }) => {
  const bad = gapReasonError(reason)
  if (bad) throw new Error(bad)
  for (let i = 0; i < ids.length; i += GAP_BATCH_MAX) {
    const part = ids.slice(i, i + GAP_BATCH_MAX)
    await runTransaction(db, async (tx) => {
      const refs = part.map(id => doc(db, 'numberGaps', id))
      const snaps = []
      for (const r of refs) snaps.push(await tx.get(r))   // ⚠ 읽기를 모두 마친 뒤에 쓴다
      snaps.forEach((s, k) => {
        if (!s.exists()) throw new Error('기록을 찾을 수 없어요. 목록을 다시 불러와 주세요.')
        tx.update(refs[k], buildGapEdit(s.data(), reason, me, ts))
      })
    })
  }
  return ids
}
