import { doc, getDoc, runTransaction } from 'firebase/firestore'
import { db } from '../firebase/config'
import { INBOUND_NO_PREFIX } from './receiptReserve'

// 기안번호(내부문서 '{분류이름}-{연번}'·외부발송 '{시설명}-{연번}')는 draftReserve.reserveDraftNo 가 매긴다 (ER-032).
//   옛 generateDraftNo·generateOutboundNo 는 카운터만 올리고 번호를 돌려줘, 문서에 붙기 전에 창이 닫히면 결번이 생겼다. 지금은 카운터 +1 과 문서 기록이 한 트랜잭션이라 두 함수는 없앴다 — 되살리지 말 것.

/**
 * 외부접수 연번을 만듭니다. 표시 형태는 '외부접수-{연번}' (예: '외부접수-1').
 *
 * 수신 공문의 접수번호(receiptNo, YYYYMMDD-NNN)는 문서 ID·드라이브 폴더 이름으로 그대로 남기고,
 * 그 위에 **시설 단일 연번**을 하나 더 얹는다 — 대장에서 "올해 몇 번째 접수인지"를 바로 읽기 위함.
 * 내부문서(분류별)·외부발송(OUTBOUND) 카운터와 **별개 ID**('INBOUND')라 번호가 섞이지 않는다.
 * 카운터는 counters/{facilityId}_INBOUND_{YYYY} — 규칙 정규식(`{시설}_[A-Za-z0-9]+_[0-9]{4}`) 그대로 통과.
 *
 * ⚠ ER-030(W7) — 접수 화면은 더 이상 이 함수를 쓰지 않는다. 문서 저장과 따로 번호를 소비하면 저장 실패 시
 *    결번이 생긴다. 접수는 receiptReserve(createInboundReceipt·acceptPortalInbound)가 번호와 문서를 한 트랜잭션으로 쓴다.
 *
 * @returns {Promise<{inboundNo: string, inboundSeq: number, inboundYear: number}>}
 */
// 접두어의 단일 출처는 receiptReserve (파이어베이스 앱 설정 없이 검사에서 불러 쓰기 위해 그쪽에 둔다)
export { INBOUND_NO_PREFIX }
export const generateInboundNo = async (facilityId, year = new Date().getFullYear()) => {
  if (!facilityId) throw new Error('시설 정보가 없어 외부접수 번호를 만들 수 없습니다.')
  const counterRef = doc(db, 'counters', `${facilityId}_INBOUND_${year}`)
  const seq = await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef)
    const next = snap.exists() ? (snap.data().seq || 0) + 1 : 1
    tx.set(counterRef, { seq: next })
    return next
  })
  return { inboundNo: `${INBOUND_NO_PREFIX}-${seq}`, inboundSeq: seq, inboundYear: year }
}

/**
 * 다음에 발급될 연번을 **소모하지 않고** 읽습니다 (상신 확인 창의 "부여될 번호" 표시용).
 * 카운터를 쓰지 않으므로 결번이 생기지 않는다. 같은 순간 다른 사람이 먼저 상신하면 실제 번호는 하나 뒤로
 * 밀릴 수 있어 화면은 '(예정)'으로 표기한다 — 확정 번호는 상신 완료 화면이 보여 준다.
 */
export const peekNextSeq = async (facilityId, categoryCode, year = new Date().getFullYear()) => {
  if (!facilityId || !/^[A-Za-z0-9]+$/.test(categoryCode || '')) return null
  try {
    const snap = await getDoc(doc(db, 'counters', `${facilityId}_${categoryCode}_${year}`))
    return (snap.exists() ? (snap.data().seq || 0) : 0) + 1
  } catch (e) { return null }
}

/**
 * 카운터의 시작 번호를 설정합니다 (R062 — 수기 대장 이어받기, 관리자 전용).
 *
 * "마지막으로 쓴 번호"를 입력받아 카운터를 그 값으로 올립니다 → 다음 발급이 그 +1.
 * 예: 수기 대장 마지막이 47 → lastUsed=47 → 다음 외부발송이 '{시설명}-48'.
 *
 * 전진만 허용합니다 — 현재 값 이하로는 설정할 수 없습니다(번호를 되돌리면 같은 번호가
 * 두 번 발급될 수 있고, 보안 규칙도 같은 조건으로 거부합니다: firestore.rules counters 블록).
 * 연도별 카운터이므로 그 해에만 적용됩니다(내년엔 다시 1부터 — 수기 대장 관행과 동일).
 *
 * @param {string} facilityId 소속 시설 ID
 * @param {string} categoryCode 분류 코드 (외부발송은 'OUTBOUND')
 * @param {number} lastUsed 마지막으로 쓴 번호 (1 이상 정수)
 * @param {number} [year] 적용 연도 (기본: 올해)
 * @returns {Promise<number>} 설정된 seq (다음 발급은 이 값 +1)
 */
export const setCounterStart = async (facilityId, categoryCode, lastUsed, year = new Date().getFullYear()) => {
  if (!facilityId) throw new Error('시설 정보가 없어 시작 번호를 설정할 수 없습니다.')
  if (!/^[A-Za-z0-9]+$/.test(categoryCode || '')) {
    throw new Error('분류 코드가 올바르지 않습니다. 설정에서 분류를 다시 저장해 주세요.')
  }
  // 규칙(is int && >= 1)이 거부할 값을 먼저 걸러 원인 있는 메시지를 준다
  if (!Number.isInteger(lastUsed) || lastUsed < 1) {
    throw new Error('시작 번호는 1 이상의 정수여야 합니다.')
  }

  const counterRef = doc(db, 'counters', `${facilityId}_${categoryCode}_${year}`)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef)
    const current = snap.exists() ? (snap.data().seq || 0) : 0
    if (lastUsed <= current) {
      throw new Error(`이미 ${current}번까지 발급됐습니다. 번호는 앞으로만 갈 수 있어 ${current}보다 큰 값만 설정할 수 있습니다.`)
    }
    tx.set(counterRef, { seq: lastUsed })
  })
  return lastUsed
}
