// 수신 접수번호·외부접수 번호 확보 (W3·W7 · ER-030)
//
// 옛 흐름의 문제 — 접수번호를 "계산"만 하고 예약하지 않았다:
//   ① 그날 문서 수를 세고 ② 그 번호의 문서가 없는지 getDoc 으로 확인한 뒤 ③ 첨부를 드라이브(수신/{접수번호})에 올리고
//   ④ 맨 끝에 setDoc 했다. ②~④ 사이(첨부 업로드 수 초)에 다른 직원도 같은 번호를 "비어 있음"으로 본다.
//   setDoc 은 이미 있는 문서에는 **수정**으로 평가되고, 규칙의 수신 문서 수정 문장이 이를 허용하므로
//   뒤에 저장한 쪽이 앞 문서를 **조용히 덮어썼다**(문서 하나가 사라지고 두 건의 첨부가 한 폴더에 섞임).
//   또 외부접수 번호는 저장 전에 따로 소비되고 실패를 .catch(()=>null) 로 삼켜 결번·번호 없는 문서가 생겼다.
//
// 새 흐름 — 첨부를 올리기 **전에** 트랜잭션 하나로:
//   (외부접수 카운터 읽기) + (후보 번호 문서가 없음을 읽기) → (카운터 +1) + (문서 생성)
//   · 트랜잭션의 쓰기는 "읽을 때 없던 문서"라는 전제로 커밋된다. 그 사이 누가 같은 ID 를 만들면 커밋이 거부되고
//     SDK 가 처음부터 다시 돌려(최대 5회) 이번엔 그 번호가 "있음"으로 보여 다음 번호로 넘어간다 → 덮어쓰기 불가.
//   · 카운터와 문서가 한 번에 커밋되므로 문서가 저장되지 않으면 번호도 소비되지 않는다(결번 없음).
//   · 번호를 못 받는 경우(규칙상 카운터 권한이 없음 — 예: 다른 시설에서 접수하는 최고관리자)는 접수를 막지 않되
//     inboundError 로 돌려줘 화면이 경고한다(조용히 넘기지 않음).
//   현재 배포된 firestore.rules 그대로 동작한다 — 없는 문서 읽기(resource == null 허용), 수신 생성 문장,
//   counters 의 +1 규칙을 그대로 쓴다. 규칙 변경 없음.
//
// 일자별 카운터(counters/{시설}_R{YYYYMMDD}_{YYYY})를 쓰지 않은 이유: 규칙상 일반 직원은 카운터를 seq 1 로만
//   만들 수 있는데, 그날 이미 접수된 문서(배포 전 접수·삭제로 빈 번호)가 있으면 1부터 다시 세어 기존 문서와
//   부딪힌다. 진짜 불변식은 "그 ID 의 문서가 없다"이므로 그것을 트랜잭션으로 직접 확인한다.
//
// 파이어베이스 앱 설정(firebase/config)에 의존하지 않는다 — db 를 인자로 받아 에뮬레이터 검사에서 그대로 쓴다
//   (tools/receipt-race/check-receipt-race.mjs, npm run check:receipt-race).
import { doc, collection, query, where, getDocs, getDoc, runTransaction } from 'firebase/firestore'

export const INBOUND_NO_PREFIX = '외부접수'
const MAX_PROBE = 20   // 한 번에 확인할 후보 번호 수 (옛 generateReceiptNo 와 같은 폭)

/** 'YYYY-MM-DDTHH:mm'(로컬 일시 문자열) → 'YYYYMMDD' */
export const receiptDayKey = (receiptDate) => String(receiptDate).split('T')[0].replace(/-/g, '')

const receiptIds = (facilityId, dayKey, seq) => {
  const receiptNo = `${dayKey}-${String(seq).padStart(3, '0')}`
  return { receiptNo, docId: facilityId ? `${facilityId}_${receiptNo}` : receiptNo }
}

// 그날 이 시설의 접수 문서 수 + 1 — 후보 번호의 출발점일 뿐 예약이 아니다(쿼리는 트랜잭션에 넣을 수 없다).
const firstCandidateSeq = async (db, facilityId, dayKey) => {
  const constraints = [where('receiptNo', '>=', dayKey), where('receiptNo', '<', dayKey + 'z')]
  if (facilityId) constraints.unshift(where('facilityId', '==', facilityId))
  const snap = await getDocs(query(collection(db, 'documents'), ...constraints))
  return snap.size + 1
}

const inboundCounterRef = (db, facilityId, year) => doc(db, 'counters', `${facilityId}_INBOUND_${year}`)
const inboundFields = (seq, year) => ({ inboundNo: `${INBOUND_NO_PREFIX}-${seq}`, inboundSeq: seq, inboundYear: year })

// 이 사람이 이 시설의 외부접수 카운터를 쓸 수 있는가 — 규칙의 counters read 조건(isActive·myCounter)은
// create/update 조건에서 seq 검사만 뺀 것과 같다. 읽기가 거부되면 번호를 받을 수 없는 사람이다(예: 다른 시설에서
// 접수하는 최고관리자). 그때만 번호 없이 접수하고 그 사실(inboundError)을 돌려준다.
const counterDenied = async (ref) => {
  try { await getDoc(ref); return null } catch (e) { if (e?.code === 'permission-denied') return e; throw e }
}

// 동시 접수가 몰리면 카운터 쓰기가 "읽은 값 + 1" 규칙에 permission-denied 로 거부될 수 있다(남이 먼저 올린 값과
// 비교되므로 — 에뮬레이터 실측: 5건 동시에 1건). 카운터 권한이 있는 사람의 이 거부는 경합이므로 잠깐 쉬고 다시 한다.
// 문서 쪽이 정말 거부된 경우(권한 없음)는 몇 번 더 해도 같은 오류로 끝나 그대로 화면에 올라간다.
// @MX:NOTE: [AUTO] permission-denied 재시도는 카운터 +1 규칙 경합 때문이다 — 지우면 동시 접수 때 번호 없는 문서가 다시 생긴다 (check-receipt-race S2)
// 기안번호 예약(draftReserve.reserveDraftNo)도 같은 카운터 규칙을 쓰므로 함께 쓴다 (ER-032)
export const retryOnDenied = async (fn, attempts = 5) => {
  for (let i = 1; ; i++) {
    try { return await fn() } catch (e) {
      if (e?.code !== 'permission-denied' || i >= attempts) throw e
      await new Promise(r => setTimeout(r, 40 * i + Math.random() * 120))
    }
  }
}

/**
 * 비어 있는 접수번호를 **찾기만** 한다(예약하지 않음). 포털 접수처럼 문서 ID 가 접수번호가 아닌 경우에 쓴다.
 * docUtils.generateReceiptNo 가 이것을 감싼다.
 * @returns {Promise<{docId: string, receiptNo: string}>}
 */
export const findFreeReceiptNo = async (db, receiptDate, facilityId = '') => {
  const dayKey = receiptDayKey(receiptDate)
  const start = await firstCandidateSeq(db, facilityId, dayKey)
  for (let seq = start; seq < start + MAX_PROBE; seq++) {
    const ids = receiptIds(facilityId, dayKey, seq)
    if (!(await getDoc(doc(db, 'documents', ids.docId))).exists()) return ids
  }
  throw new Error('접수번호 생성 실패: 동시 접수 충돌이 발생했습니다. 잠시 후 다시 시도하세요.')
}

// 트랜잭션 한 번: (카운터) + (빈 번호) 읽기 → (카운터 +1) + (문서 생성)
const createOnce = async (db, { facilityId, dayKey, start, buildDoc, withInbound, inboundYear }) =>
  runTransaction(db, async (tx) => {
    // ⚠ 트랜잭션은 읽기를 모두 마친 뒤에 써야 한다 — 카운터와 후보 문서를 먼저 전부 읽는다.
    let inbound = null
    let counterRef = null
    if (withInbound) {
      counterRef = inboundCounterRef(db, facilityId, inboundYear)
      const c = await tx.get(counterRef)
      inbound = inboundFields((c.exists() ? (c.data().seq || 0) : 0) + 1, inboundYear)
    }
    let found = null
    for (let seq = start; seq < start + MAX_PROBE && !found; seq++) {
      const ids = receiptIds(facilityId, dayKey, seq)
      const ref = doc(db, 'documents', ids.docId)
      if (!(await tx.get(ref)).exists()) found = { ...ids, ref }
    }
    if (!found) throw new Error('접수번호 생성 실패: 동시 접수 충돌이 발생했습니다. 잠시 후 다시 시도하세요.')
    if (counterRef) tx.set(counterRef, { seq: inbound.inboundSeq })
    // tx.set — 읽을 때 없던 문서이므로 "없을 때만" 커밋된다(그 사이 생기면 SDK 가 처음부터 재시도).
    tx.set(found.ref, buildDoc({ receiptNo: found.receiptNo, inbound }))
    return { docId: found.docId, receiptNo: found.receiptNo, inbound }
  })

/**
 * 수신 문서를 **첨부 업로드 전에** 만들어 접수번호(=문서 ID·드라이브 폴더 이름)와 외부접수 번호를 확보한다.
 * 같은 순간 다른 직원이 접수해도 앞 문서를 덮어쓰지 않고 다음 번호를 받는다.
 *
 * @param {import('firebase/firestore').Firestore} db
 * @param {object} p
 * @param {string} p.facilityId 접수 시설
 * @param {string} p.receiptDate 접수 일시 'YYYY-MM-DDTHH:mm' (로컬) — 접수번호 날짜의 원천
 * @param {(x: {receiptNo: string, inbound: object|null}) => object} p.buildDoc 저장할 문서 내용
 * @param {boolean} [p.withInbound=true] 외부접수 번호도 함께 발급
 * @param {number} [p.inboundYear] 외부접수 연도 (기본: 올해 — draftUtils.generateInboundNo 와 같은 기준)
 * @returns {Promise<{docId: string, receiptNo: string, inbound: object|null, inboundError: Error|null}>}
 */
// @MX:NOTE: [AUTO] 수신 접수번호 예약의 단일 진입점 — tx.get→tx.set "없을 때만 생성" 전제가 깨지면 동시 접수 덮어쓰기(ER-030)가 되살아난다 (npm run check:receipt-race)
export const createInboundReceipt = async (db, { facilityId, receiptDate, buildDoc, withInbound = true, inboundYear = new Date().getFullYear() }) => {
  const dayKey = receiptDayKey(receiptDate)
  const start = await firstCandidateSeq(db, facilityId, dayKey)
  // 카운터 권한이 없으면(규칙 myCounter — 소속 시설 카운터만) 번호 없이 접수하고 inboundError 로 알린다.
  const inboundError = withInbound ? await counterDenied(inboundCounterRef(db, facilityId, inboundYear)) : null
  const r = await retryOnDenied(() =>
    createOnce(db, { facilityId, dayKey, start, buildDoc, inboundYear, withInbound: withInbound && !inboundError }))
  return { ...r, inboundError }
}

/**
 * 포털로 도착한 문서를 접수 확정한다 — 외부접수 번호 발급과 문서 갱신을 한 트랜잭션으로.
 * 같은 포털 문서를 두 직원이 동시에 접수하면 뒤 사람은 code 'already-accepted' 오류를 받는다(덮어쓰기·이중 소비 없음).
 *
 * @param {import('firebase/firestore').Firestore} db
 * @param {object} p
 * @param {import('firebase/firestore').DocumentReference} p.docRef 포털 문서
 * @param {string} p.facilityId 받는 시설
 * @param {(inbound: object|null) => object} p.buildUpdate 갱신할 필드
 * @param {number} [p.inboundYear]
 * @returns {Promise<{inbound: object|null, inboundError: Error|null}>}
 */
export const acceptPortalInbound = async (db, { docRef, facilityId, buildUpdate, inboundYear = new Date().getFullYear() }) => {
  const once = (withInbound) => runTransaction(db, async (tx) => {
    let inbound = null
    let counterRef = null
    if (withInbound) {
      counterRef = inboundCounterRef(db, facilityId, inboundYear)
      const c = await tx.get(counterRef)
      inbound = inboundFields((c.exists() ? (c.data().seq || 0) : 0) + 1, inboundYear)
    }
    const fresh = await tx.get(docRef)
    if (!fresh.exists() || fresh.data().status !== '포털도착') {
      const err = new Error('이미 다른 직원이 접수한 문서입니다. 목록을 새로 고쳐 주세요.')
      err.code = 'already-accepted'
      throw err
    }
    if (counterRef) tx.set(counterRef, { seq: inbound.inboundSeq })
    tx.update(docRef, buildUpdate(inbound))
    return { inbound }
  })
  const inboundError = await counterDenied(inboundCounterRef(db, facilityId, inboundYear))
  const r = await retryOnDenied(() => once(!inboundError))
  return { ...r, inboundError }
}
