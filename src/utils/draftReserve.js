// 기안번호 예약 (ER-032)
//
// 옛 흐름의 문제 — 번호를 "받기만" 하고 문서에 붙이지 않았다:
//   ① 트랜잭션으로 카운터만 +1 → 번호는 화면 메모리(pendingNumbering)에만 있다 ② 첨부를 올린다(드라이브 폴더 이름 = 번호)
//   ③ 마지막 쓰기에서 상태 결재중 + 번호. ①과 ③ 사이에 창이 닫히면 번호는 어느 문서에도 붙지 못하고,
//   이어쓰기는 그 문서를 번호 없는 초안으로 보고 다음 번호를 새로 받는다 → 앞 번호는 영구 결번(법적 연번에 구멍).
//
// 새 흐름 — 첨부를 올리기 **전에** 트랜잭션 하나로:
//   (문서 읽기) + (카운터 읽기) → (카운터 +1) + (작성중 문서에 번호 기록)
//   · 카운터와 문서가 한 번에 커밋되므로 번호가 소비되면 반드시 문서에 붙어 있다 (결번 없음).
//   · 문서에 이미 번호가 있으면(재시도·이어쓰기·반려 후 재상신) 카운터를 건드리지 않고 그 번호를 돌려준다 (멱등).
//     두 탭이 같은 초안을 동시에 예약해도 한쪽 커밋 뒤 다른 쪽은 재시도에서 "이미 있음"을 보고 같은 번호를 쓴다.
//   · 규칙(firestore.rules 기안자 문장)은 번호가 비어 있던 작성중 문서에만, 같은 요청의 카운터 +1 과 연번이 맞을 때만
//     번호를 붙이게 한다. 그 뒤로는 번호와 연번을 바꿀 수 없다.
//
// 파이어베이스 앱 설정(firebase/config)에 의존하지 않는다 — db 를 인자로 받아 에뮬레이터 검사에서 그대로 쓴다
//   (tools/draft-reserve/check-draft-reserve-flow.mjs, npm run check:draft-reserve).
import { doc, runTransaction } from 'firebase/firestore'
import { retryOnDenied } from './receiptReserve'

// 규칙의 분류코드 자리([A-Za-z0-9]+, counters 블록)와 반드시 같아야 한다 — 어긋나면 원인 모를 permission-denied 가 난다.
export const CATEGORY_CODE_RE = /^[A-Za-z0-9]+$/
export const OUTBOUND_CODE = 'OUTBOUND'

/**
 * 예약 전에 사람이 고칠 수 있는 원인을 먼저 걸러 한국어 문구로 돌려준다 (없으면 '').
 * 규칙이 거부할 값을 그대로 보내면 "권한 없음"만 떠서 무엇을 고쳐야 할지 알 수 없다.
 */
export const numberingInputError = ({ kind, facilityId, categoryCode, categoryName, orgName }) => {
  if (!facilityId) return kind === 'outbound' ? '시설 정보가 없어 발송번호를 만들 수 없습니다.' : '시설 정보가 없어 기안번호를 만들 수 없습니다.'
  if (kind === 'outbound') {
    // 시설명이 비면 '-1' 처럼 이름 없는 번호가 공문에 찍힌다 — 설정을 먼저 채우게 막는다
    return orgName ? '' : '시설명이 설정돼 있지 않아 발송번호를 만들 수 없습니다. 관리자에게 [설정 > 기관 정보]의 시설명 입력을 요청해 주세요.'
  }
  if (!CATEGORY_CODE_RE.test(categoryCode || '')) return '업무 분류 코드가 올바르지 않습니다. 설정에서 분류를 다시 저장해 주세요.'
  if (!categoryName) return '업무 분류를 선택해야 기안번호를 만들 수 있습니다.'
  return ''
}

/**
 * 문서에 남길 번호 칸. 내부문서 '{분류이름}-{연번}'(분류별 카운터), 외부발송 '{시설명}-{연번}'(시설 단일 카운터, R061).
 * docNoCategory 는 분류 "코드"다 (이름은 draftNo 안에 박혀 있고, 코드는 이름을 바꿔도 안 변함 — 카운터 ID 의 재료).
 */
export const buildNumbering = ({ kind, categoryCode, categoryName, orgName }, seq, year) => ({
  draftNo: `${kind === 'outbound' ? orgName : categoryName}-${seq}`,
  docNoCategory: kind === 'outbound' ? OUTBOUND_CODE : categoryCode,
  docNoSeq: seq,
  docNoYear: year
})

/** 문서에 이미 붙은 번호 (없으면 null). 옛 문서는 연번 칸이 없을 수 있다 — 번호 글자만 있어도 "있음"이다. */
export const existingNumbering = (data) => (data?.draftNo
  ? { draftNo: data.draftNo, docNoCategory: data.docNoCategory ?? null, docNoSeq: data.docNoSeq ?? null, docNoYear: data.docNoYear ?? null }
  : null)

/**
 * 작성중 문서에 기안번호를 예약한다 — 카운터 +1 과 문서 기록을 한 트랜잭션으로. 이미 번호가 있으면 그것을 돌려준다.
 *
 * @param {import('firebase/firestore').Firestore} db
 * @param {object} p
 * @param {import('firebase/firestore').DocumentReference} p.docRef 이미 저장된(작성중) 기안 문서
 * @param {'internal'|'outbound'} p.kind
 * @param {string} p.facilityId
 * @param {string} [p.categoryCode] 내부문서 분류 코드
 * @param {string} [p.categoryName] 내부문서 분류 이름
 * @param {string} [p.orgName] 외부발송 시설명
 * @param {number} [p.year] 채번 연도 (기본: 올해)
 * @returns {Promise<{draftNo: string, docNoCategory: string, docNoSeq: number, docNoYear: number, reused: boolean}>}
 */
// @MX:ANCHOR: [AUTO] 기안번호 발급의 단일 진입점 — 번호는 이 트랜잭션에서만 문서에 붙는다 (규칙 draftReserveOk 와 짝)
// @MX:REASON: 카운터와 문서를 따로 쓰면 상신 중 창이 닫힐 때 결번이 다시 생긴다 (ER-032, npm run check:draft-reserve)
export const reserveDraftNo = async (db, { docRef, kind, facilityId, categoryCode, categoryName, orgName, year = new Date().getFullYear() }) => {
  const input = { kind, facilityId, categoryCode, categoryName, orgName }
  const bad = numberingInputError(input)
  if (bad) throw new Error(bad)
  const code = kind === 'outbound' ? OUTBOUND_CODE : categoryCode
  const counterRef = doc(db, 'counters', `${facilityId}_${code}_${year}`)
  // 동시 예약이 몰리면 카운터 "+1" 규칙이 남이 먼저 올린 값과 비교돼 permission-denied 로 거부될 수 있다 — 잠깐 쉬고 다시
  return retryOnDenied(() => runTransaction(db, async (tx) => {
    // ⚠ 트랜잭션은 읽기를 모두 마친 뒤에 써야 한다
    const fresh = await tx.get(docRef)
    if (!fresh.exists()) throw new Error('기안 문서를 찾을 수 없어 번호를 매기지 못했어요. 임시저장 후 다시 상신해 주세요.')
    const had = existingNumbering(fresh.data())
    if (had) return { ...had, reused: true }
    if (fresh.data().status !== '작성중') throw new Error('작성 중인 문서만 번호를 받을 수 있어요. 목록을 새로 고쳐 주세요.')
    const c = await tx.get(counterRef)
    const seq = (c.exists() ? (c.data().seq || 0) : 0) + 1
    const numbering = buildNumbering(input, seq, year)
    tx.set(counterRef, { seq })
    tx.update(docRef, numbering)
    return { ...numbering, reused: false }
  }))
}
