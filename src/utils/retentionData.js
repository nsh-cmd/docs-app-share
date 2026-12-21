/**
 * 보존기간 — Firestore 읽기·쓰기 (계산은 retention.js 순수 함수)
 *
 * db 를 인자로 받는다: 화면(firebase/config 의 db)과 별도 도구(관리자 로그인)가
 * **같은 함수**로 조회·일괄 채우기를 한다. 같은 일을 두 벌로 짜면 한쪽만 고쳐져 결과가 달라진다.
 */
import { collection, doc, getDoc, getDocs, query, where, writeBatch } from 'firebase/firestore'
import {
  RETENTION_TIERS, expiryBaseRange, kstYearStart, docRetention, planBulkFill, chunk, retentionLabel
} from './retention'
import { AUDIT_ACTION, auditRecord } from './auditLog'

const settingsRef = (db, fid, id) => doc(db, 'facilities', fid, 'settings', id)

/** 시설 기본값 { categories:[{code,name,retention}], outbound, inbound } — 분류 문서 + retention 문서 */
export const loadRetentionSettings = async (db, facilityId) => {
  const [cat, ret] = await Promise.all([
    getDoc(settingsRef(db, facilityId, 'categories')),
    getDoc(settingsRef(db, facilityId, 'retention'))
  ])
  const items = cat.exists() && Array.isArray(cat.data().items) ? cat.data().items : []
  const r = ret.exists() ? ret.data() : {}
  return { categories: items, outbound: r.outbound || '', inbound: r.inbound || '' }
}

/**
 * 보존기간 만료 문서 — 코드마다 완결(접수) 시각 범위로 조회한다. 색인(firestore.indexes.json):
 *   documents: facilityId ↑ · docType ↑ · retentionCode ↑ · completedAt ↑   (내부문서·외부발송 — 결재 완결 시각)
 *   documents: facilityId ↑ · retentionCode ↑ · receiptDate ↑               (수신 — 접수 일시. 옛 수신은 docType 이 없어 유형 조건을 걸지 않는다)
 * 영구·준영구는 만료가 없어 조회하지 않는다. 지우지 않는다 — 목록만 (폐기는 별도 결정).
 * @param {{ facilityId: string, year: number, cumulative?: boolean, register?: ''|'internal'|'outbound'|'inbound' }} p
 *   cumulative(기본 true) = year 년까지 만료된 것 전부, false = year 년에 만료되는 것만
 * @returns {Promise<object[]>} 문서 + _register·_retention(docRetention) — 만료 연도·대장·번호 순
 */
export const fetchExpiringDocs = async (db, { facilityId, year, cumulative = true, register = '' }) => {
  const col = collection(db, 'documents')
  const jobs = []
  for (const t of RETENTION_TIERS.filter(x => x.years)) {
    const r = expiryBaseRange(t.code, year, { cumulative })
    const range = (field) => [
      ...(r.from != null ? [where(field, '>=', kstYearStart(r.from))] : []),
      where(field, '<', kstYearStart(r.to))
    ]
    for (const kind of ['internal', 'outbound']) {
      if (register && register !== kind) continue
      jobs.push(getDocs(query(col, where('facilityId', '==', facilityId), where('docType', '==', kind),
        where('retentionCode', '==', t.code), ...range('completedAt'))).then(s => s.docs.map(d => ({ id: d.id, ...d.data(), _register: kind }))))
    }
    if (!register || register === 'inbound') {
      jobs.push(getDocs(query(col, where('facilityId', '==', facilityId),
        where('retentionCode', '==', t.code), ...range('receiptDate'))).then(s => s.docs.map(d => ({ id: d.id, ...d.data(), _register: 'inbound' }))))
    }
  }
  const rows = (await Promise.all(jobs)).flat()
    // 수신 조회는 유형 조건이 없다 — 결재 유형이 섞여 나오면(접수 일시가 있는 결재 문서는 없어야 하지만) 뺀다
    .filter(d => d._register !== 'inbound' || !d.docType || d.docType === 'inbound')
    .map(d => ({ ...d, _retention: docRetention(d, year) }))
  const order = { internal: 0, outbound: 1, inbound: 2 }
  return rows.sort((a, b) => (a._retention.expiryYear - b._retention.expiryYear) ||
    (order[a._register] - order[b._register]) || String(a.draftNo || a.receiptNo || '').localeCompare(String(b.draftNo || b.receiptNo || ''), 'ko', { numeric: true }))
}

/** 일괄 채우기 미리보기 — 시설 문서 전체를 읽어 계획만 만든다(쓰지 않는다) */
export const previewBulkFill = async (db, facilityId) => {
  const [snap, settings] = await Promise.all([
    getDocs(query(collection(db, 'documents'), where('facilityId', '==', facilityId))),
    loadRetentionSettings(db, facilityId)
  ])
  const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }))
  return { total: docs.length, settings, ...planBulkFill(docs, settings) }
}

/**
 * 「분류 기본값으로 일괄 채우기」 실행 — 계획(targets)대로 쓴다. 문서 하나 = 보존기간 쓰기 + 감사 기록 한 줄을 **같은 일괄 쓰기**에
 * 넣는다(둘 중 하나만 남지 않게). 일괄 쓰기 한 번에 쓰기 400개(= 문서 200건). 실행 직전에 다시 읽어 만든 계획을 넘길 것 —
 * 다시 돌려도 이미 채운 문서는 계획에서 빠진다(멱등).
 * @returns {Promise<{ written: number, batches: number }>}
 */
export const applyBulkFill = async (db, { facilityId, targets, by, byName = '', onProgress = () => {} }) => {
  const groups = chunk(targets || [], 200)
  let written = 0
  for (const g of groups) {
    const b = writeBatch(db)
    for (const t of g) {
      const ref = doc(db, 'documents', t.id)
      b.update(ref, { retentionCode: t.code })
      b.set(doc(collection(ref, 'auditLog')), auditRecord({
        facilityId, by, byName, action: AUDIT_ACTION.RETENTION_FILL, result: 'ok',
        message: `미지정 → ${retentionLabel(t.code)} (분류·유형 기본값으로 일괄 채움)`
      }))
    }
    await b.commit()
    written += g.length
    onProgress(written, targets.length)
  }
  return { written, batches: groups.length }
}
