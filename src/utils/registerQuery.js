// 문서접수대장 조회 (W5 · ER-031)
//
// 옛 조회는 시설 문서 **전체 유형**(수신·내부문서·외부발송·포털도착)을 createdAt 최신순 500건만 가져온 뒤 화면에서
// 수신·기간을 걸렀다. 시설 문서가 500건을 넘으면 고른 기간 안의 오래된 수신 공문이 대장·인쇄에서 **안내 없이** 빠졌다.
//
// 지금은 접수일시(receiptDate) 기간을 서버 쿼리에 건다:
//   · receiptDate 는 수신 문서만 가진다 — 접수 화면·포털 접수 확정이 Timestamp 로 쓰고, 규칙의 수신 생성 문장이
//     receiptDate != null 을 요구한다. 내부문서·외부발송·포털도착(접수 전)에는 이 필드가 없어 orderBy 에서 저절로 빠진다.
//   · ⚠ receiptDate 가 없는 수신 문서는 이 조회에 나오지 않는다. 옛 화면도 기간을 고르면 같은 문서를 뺐으므로
//     (d.receiptDate && …) 기간 조회의 결과는 같고, "기간 미지정"일 때만 차이가 난다 — 현재 쓰는 경로는 모두
//     receiptDate 를 채우므로 그런 문서는 없어야 한다(문자열로 저장된 옛 값도 Timestamp 범위 비교에서 빠진다).
//   · 상한(cap)은 남긴다(기간 미지정 "전체" 조회의 읽기 사용량 보호). 상한+1 건을 읽어 넘쳤는지 정확히 알고,
//     넘치면 truncated 로 돌려줘 화면·인쇄 머리글이 "일부만 표시 — 기간을 좁혀 주세요"를 띄운다(조용한 잘림 금지).
//
// 필요한 복합 색인(firestore.indexes.json — 화면 배포 **전에** 색인부터 배포·생성 완료할 것):
//   documents: facilityId ASC, receiptDate DESC
//   documents: assigneeEmail ASC, facilityId ASC, receiptDate DESC   (일반 직원 — 본인 담당분)
//
// 파이어베이스 앱 설정에 의존하지 않는다 — 검사: tools/register-range (npm run check:register-range)
import { collection, query, getDocs, orderBy, limit, where } from 'firebase/firestore'

export const REGISTER_CAP = 2000

/**
 * @param {import('firebase/firestore').Firestore} db
 * @param {object} p
 * @param {string} p.facilityId 현재 시설
 * @param {string} [p.assigneeEmail] 주면 본인 담당분만 (규칙상 일반 직원은 이 조건이 있어야 읽힌다)
 * @param {string} [p.dateFrom] 'YYYY-MM-DD' (그날 00:00 로컬부터)
 * @param {string} [p.dateTo] 'YYYY-MM-DD' (그날 23:59:59.999 로컬까지)
 * @param {number} [p.cap]
 * @returns {Promise<{docs: object[], truncated: boolean}>} receiptDate 최신순. Timestamp 는 Date 로 바꿔 돌려준다.
 */
export const fetchInboundRegister = async (db, { facilityId, assigneeEmail = '', dateFrom = '', dateTo = '', cap = REGISTER_CAP }) => {
  const constraints = []
  if (assigneeEmail) constraints.push(where('assigneeEmail', '==', assigneeEmail))
  constraints.push(where('facilityId', '==', facilityId))
  // 'YYYY-MM-DD' 를 로컬 자정으로 읽는다 (new Date('YYYY-MM-DD') 는 UTC 자정이라 시간대에 따라 하루 밀릴 수 있다)
  if (dateFrom) constraints.push(where('receiptDate', '>=', new Date(`${dateFrom}T00:00:00`)))
  if (dateTo) constraints.push(where('receiptDate', '<=', new Date(`${dateTo}T23:59:59.999`)))
  constraints.push(orderBy('receiptDate', 'desc'), limit(cap + 1))

  const snap = await getDocs(query(collection(db, 'documents'), ...constraints))
  const docs = snap.docs.slice(0, cap).map(d => {
    const data = d.data()
    return {
      id: d.id,
      ...data,
      receiptDate: data.receiptDate?.toDate?.() || data.receiptDate,
      createdAt: data.createdAt?.toDate?.() || data.createdAt
    }
  })
  return { docs, truncated: snap.size > cap }
}
