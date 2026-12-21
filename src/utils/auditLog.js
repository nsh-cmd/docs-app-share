/**
 * 결재 감사 기록 (ER-022)
 *
 * 왜 만드나 — 2026-09 조사에서 결재권자들이 "분명히 승인했는데 안 되어 있다"고 했지만,
 * **누른 사실 자체를 확인할 기록이 어디에도 없었다.** 슬랙 알림은 저장에 성공한 결재만 남기고,
 * 정작 필요한 "눌렀는데 실패했다"는 아무 데도 남지 않는다. 슬랙을 안 쓰는 시설은 그마저도 없다.
 *
 * 그래서 앱 안에 남긴다. **성공도 실패도 똑같이** 남긴다 — 실패한 시도가 나중에 가장 중요한 기록이다.
 * 기록은 한 번 쌓이면 고칠 수도 지울 수도 없다 (규칙에서 update·delete 금지). 그래야 감사 자료가 된다.
 *
 * 규율: 이 기록을 남기다 실패해도 **업무를 막지 않는다**. 조용히 콘솔에만 남긴다.
 */
import { collection, addDoc, getDocs, query, where, limit as fsLimit } from 'firebase/firestore'
import { db } from '../firebase/config'

/** 무엇을 했는가 */
export const AUDIT_ACTION = {
  SUBMIT: '상신',
  REQUEST_REVIEW: '검토요청',
  APPROVE: '승인',
  APPROVE_CANCEL: '승인취소',   // R094 — 다음 결재자 승인 전에 내 승인을 되돌림 (지운 승인 코멘트는 message 에)
  REJECT: '반려',
  RECALL: '회수',
  CANCEL: '취소',
  SEND: '발송확정',
  READ: '열람',                 // ER-026 — 결재 차례가 된 뒤 처음 연 때 (대리인이 열면 delegatedFor 에 본인)
  BACKDATE_GRANT: '소급허용',    // ER-026 — 관리자가 이 문서에 소급 결재일 입력을 허용함
  BACKDATE_REVOKE: '소급허용해제',
  GAP_RECORD: '결번기록',       // 결번 사유를 처음 적음 (numberGaps/{id}/auditLog — 결번에는 문서가 없다)
  GAP_EDIT: '결번수정',         // 관리자가 결번 사유를 고침 (직전 사유는 기록 자체의 history 에도 남는다)
  RETENTION_SET: '보존기간변경',      // v2.1.62 — 관리자가 문서의 보존기간을 바꿈 (message: '3년 → 10년')
  RETENTION_FILL: '보존기간일괄채움'  // v2.1.62 — 「분류 기본값으로 일괄 채우기」가 미지정 문서에 기본값을 넣음
}

/**
 * 결재 행위 한 건을 기록합니다. 실패해도 예외를 던지지 않습니다.
 * @param {{
 *   docId: string, facilityId: string, action: string,
 *   by: string, byName?: string,
 *   result: 'ok'|'denied'|'error',
 *   stepIndex?: number, stepTitle?: string, stepEmail?: string,
 *   fromStatus?: string, toStatus?: string,
 *   errorCode?: string, message?: string, delegatedFor?: string,
 *   parent?: 'documents'|'numberGaps'
 * }} p  parent — 기록을 매달 컬렉션 (기본 documents. 결번은 문서가 없어 numberGaps/{결번 ID}/auditLog 에 남긴다)
 */
/** 감사 기록 한 줄의 저장 모양 — writeAuditLog 와, 문서 쓰기와 같은 일괄 쓰기에 기록을 함께 넣는 곳(보존기간 일괄 채우기)이 쓴다 */
export const auditRecord = (p) => ({
  at: new Date(),
  facilityId: p.facilityId,
  by: p.by,
  byName: p.byName || '',
  action: p.action || '',
  result: p.result || 'ok',
  stepIndex: Number.isInteger(p.stepIndex) ? p.stepIndex : -1,
  stepTitle: p.stepTitle || '',
  stepEmail: p.stepEmail || '',
  fromStatus: p.fromStatus || '',
  toStatus: p.toStatus || '',
  errorCode: p.errorCode || '',
  message: String(p.message || '').slice(0, 500),
  delegatedFor: p.delegatedFor || ''
})

export const writeAuditLog = async (p) => {
  try {
    if (!p?.docId || !p?.facilityId || !p?.by) return
    const parent = p.parent === 'numberGaps' ? 'numberGaps' : 'documents'
    await addDoc(collection(db, parent, p.docId, 'auditLog'), auditRecord(p))
  } catch (e) {
    // 기록 실패가 결재를 막으면 안 된다 — 본래 목적(업무)이 우선이다
    console.warn('감사 기록 저장 실패(업무는 계속):', e?.code || e?.message || e)
  }
}

/**
 * 한 문서의 처리 기록을 최신순으로 읽습니다.
 * ER-026 — 읽기 실패를 "기록 없음"으로 삼키지 않는다. 둘을 구분하지 못하면 화면이 고장인지 기록이 없는지 알 수 없다.
 * @returns {Promise<{ rows: object[], error: string }>}
 */
export const readAuditLog = async (docId, facilityId, max = 200) => {
  try {
    // ER-026 — **시설 조건이 반드시 있어야 한다.** 규칙은 기록마다의 facilityId 를 보는데,
    // 목록 조회는 규칙이 "모든 결과가 통과함"을 조회 조건만으로 증명할 수 있어야 허용된다.
    // 시설 조건이 없던 예전 조회는 통째로 거부됐고, 그 실패가 "기록 없음"으로 보였다 (규칙 검사 AU-6).
    // 정렬은 화면에서 한다 — 조건+정렬을 함께 쓰면 복합 색인이 따로 필요하다.
    const snap = await getDocs(query(
      collection(db, 'documents', docId, 'auditLog'),
      where('facilityId', '==', facilityId || ''), fsLimit(max)
    ))
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    const ms = (v) => (v?.toDate ? v.toDate().getTime() : (v?.seconds != null ? v.seconds * 1000 : new Date(v || 0).getTime()))
    rows.sort((a, b) => ms(b.at) - ms(a.at))
    return { rows, error: '' }
  } catch (e) {
    console.warn('감사 기록 읽기 실패:', e?.code || e)
    return { rows: [], error: e?.code || e?.message || 'unknown' }
  }
}

/** 화면 표시용 한 줄 */
export const auditLine = (r) => {
  const who = r.byName || r.by || '-'
  const step = r.stepTitle ? ` · ${r.stepTitle}` : ''
  const res = r.result === 'ok' ? '성공' : (r.result === 'denied' ? '권한 거부' : '실패')
  const why = r.errorCode ? ` (${r.errorCode})` : ''
  return `${who}${step} — ${r.action} ${res}${why}`
}
