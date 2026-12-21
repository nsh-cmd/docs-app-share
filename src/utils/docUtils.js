import { db } from '../firebase/config'
import { localDateStr } from './kstDate'
import { findFreeReceiptNo } from './receiptReserve'

/**
 * 담당자가 검토 단계에 포함될 경우 그 이전 단계를 자동생략 처리합니다.
 * Receive.vue / Assign.vue 공통 사용
 */
export const applyAutoSkip = (reviewSteps, assigneeEmail, assigneeName, assigneeDept) => {
  if (!reviewSteps || reviewSteps.length === 0) return reviewSteps

  const steps = JSON.parse(JSON.stringify(reviewSteps))
  const email = (assigneeEmail || '').trim()
  const name = (assigneeName || '').trim()
  const dept = (assigneeDept || '').trim()

  let matchIdx = -1
  for (let i = steps.length - 1; i >= 0; i--) {
    const stepEmail = (steps[i].email || '').trim()
    const stepName = (steps[i].name || '').trim()
    const stepLabel = (steps[i].label || '').trim()
    if ((email && stepEmail === email) ||
        (name && stepName === name) ||
        (dept && stepLabel === dept)) {
      matchIdx = i
      break
    }
  }

  if (matchIdx > 0) {
    for (let i = 0; i < matchIdx; i++) {
      steps[i].isApproved = true
      steps[i].approvedAt = new Date()
      steps[i].name = (steps[i].name || '') + ' (자동생략)'
    }
  }

  return steps
}

/**
 * 시설별 접수번호(표시용 YYYYMMDD-NNN)와 문서 ID({facilityId}_{YYYYMMDD-NNN})를 **찾기만** 합니다(예약 아님).
 * 카운터는 시설 범위 내에서만 계산하여 시설 간 충돌을 원천 차단합니다.
 * ⚠ 수신 문서를 새로 만들 때는 이것 + setDoc 을 쓰지 말 것 — 동시 접수가 앞 문서를 덮어쓴다(ER-030).
 *    receiptReserve.createInboundReceipt(번호 확보와 문서 생성을 한 트랜잭션으로)를 쓴다.
 * @param {string} receiptDate 로컬 일시 'YYYY-MM-DDTHH:mm' (kstDate.localDateTimeStr — UTC 문자열 금지, ER-029)
 * @returns {Promise<{docId: string, receiptNo: string}>}
 */
export const generateReceiptNo = (receiptDate, facilityId = '') => findFreeReceiptNo(db, receiptDate, facilityId)

/**
 * 검토 단계에서 이메일 배열을 추출합니다 (중복 제거).
 * Firestore 쿼리 최적화를 위한 reviewerEmails 필드 생성에 사용합니다.
 */
export const extractReviewerEmails = (reviewSteps) => {
  if (!reviewSteps) return []
  return [...new Set(reviewSteps.filter(s => s.email).map(s => s.email))]
}

/**
 * 결재 단계의 직책 이름을 반환합니다 (문서 상세·검색·대장·대시보드 공통).
 *
 * ⚠️ 반드시 **저장된 label 이 우선**입니다. label 은 설정 화면에서 관리자가 직접 입력한 값이고,
 * 문서에는 상신 시점의 값이 스냅샷으로 함께 저장됩니다.
 *
 * 예전에는 순서가 반대(`{1:'실장',2:'국장',3:'원장'}[level] || label`)라
 * 단계가 1~3번뿐인 구조에서 고정 이름이 **항상** 이겨 label 이 한 번도 쓰이지 않았습니다.
 * 그래서 설정에서 직책을 바꿔도 문서·대장·인쇄에는 계속 '실장/국장/원장'으로 찍혔습니다
 * (시설마다 직책 체계가 다른 멀티테넌트에서는 더 심각한 문제).
 *
 * 아래 기본 이름은 **label 이 없는 옛 문서**를 위한 것입니다 — 지우면 그 문서들의 단계 이름이 사라집니다.
 */
const DEFAULT_STEP_TITLES = { 1: '실장', 2: '국장', 3: '원장' }

export const stepTitle = (step) => {
  const label = (step?.label || '').trim()
  return label || DEFAULT_STEP_TITLES[step?.level] || `${step?.level || ''}단계`.trim()
}

/**
 * Firestore Timestamp/Date/문자열을 밀리초로 통일 변환합니다.
 */
export const toMillis = (value) => {
  if (!value) return 0
  if (typeof value?.toDate === 'function') return value.toDate().getTime()
  if (value?.seconds != null) return value.seconds * 1000
  const d = new Date(value)
  return isNaN(d.getTime()) ? 0 : d.getTime()
}

/**
 * 코멘트를 쓴 사람이 나인가 — 대결 단계는 실제로 누른 사람(delegatedBy)이 저자다.
 */
const commentAuthorIs = (step, email) => !!email && (step.delegatedBy ? step.delegatedBy === email : step.email === email)

/**
 * "보는 사람" 기준으로 아직 확인하지 않은 코멘트 단계들을 돌려줍니다 (내 코멘트는 나에게 NEW 아님).
 * viewer = { email, reads } — reads 는 users/{uid}.commentReads(문서ID → 읽은 시각 millis, 본인만 씀).
 *   · 내가 쓴 코멘트(대결이면 delegatedBy)는 제외한다.
 *   · 읽은 시각 = 담당자면 문서의 assigneeCommentReadAt(기존 방식) 과 내 commentReads[docId] 중 큰 값.
 *     기안자·결재자는 문서를 못 고치는 상태(결재중)가 많아 문서가 아닌 **내 프로필**에 읽음을 남긴다.
 * viewer 를 안 넘기면 옛 동작(담당자 기준 assigneeCommentReadAt만)으로 판정한다 — 하위호환.
 */
export const unreadCommentSteps = (docData, viewer) => {
  if (!docData?.reviewSteps) return []
  const email = viewer?.email || ''
  let readAt = 0
  if (!viewer || (email && email === docData.assigneeEmail)) readAt = Math.max(readAt, toMillis(docData.assigneeCommentReadAt))
  if (viewer?.reads && docData.id) readAt = Math.max(readAt, Number(viewer.reads[docData.id]) || 0)
  return docData.reviewSteps.filter(s =>
    s.comment && s.approvedAt && !commentAuthorIs(s, email) && toMillis(s.approvedAt) > readAt)
}

/**
 * 아직 확인하지 않은 검토 코멘트가 있는지 (내 문서함·대시보드·사이드바 배지·상세 NEW 가 전부 이 하나를 쓴다).
 */
export const hasUnreadComment = (docData, viewer) => unreadCommentSteps(docData, viewer).length > 0

/**
 * 결재(내부문서·외부발송) 문서에서 지금 내 차례인지 — 내 단계이거나, 부재 결재자의 대리인(대결)인 단계가 차례일 때.
 * 내 문서함·사이드바 배지가 같은 판정을 쓴다 (한쪽만 다르면 배지 숫자와 목록이 어긋난다).
 * profileMap: { email: { isAbsent, delegateEmail } } — isEffectivelyAbsent 로 만든 값이어야 한다.
 */
// 끝난 문서는 누구의 차례도 아니다 (ER-020).
// 수신 공문 '완료' · 내부/외부 '완결·취소·발송완료·반송' — 여기 걸리면 결재 차례 판정을 하지 않는다.
export const CLOSED_STATUSES = ['완료', '완결', '취소', '발송완료', '반송']

/**
 * 기안자 본인 단계 — 기안과 동시에 결재된 것으로 처리한 단계 (ER-020).
 * 사람이 새로 결재한 것이 아니므로 회수 판정(approvedCount)에서는 세지 않는다.
 */
export const isDrafterStep = (s) => !!s?.isDrafterStep

/**
 * 기안자가 결재선에 포함돼 있으면 그 단계를 '기안과 동시에 결재됨'으로 표시합니다.
 * 표시하지 않으면 기안자 본인이 자기 차례가 되는데, 보안 규칙이 자기 문서 결재를 막아
 * 아무도 진행할 수 없는 문서가 된다 (실장·국장이 직접 기안한 경우).
 */
export const markDrafterStepApproved = (steps, drafterEmail) => {
  const email = (drafterEmail || '').trim()
  if (!Array.isArray(steps) || !email) return steps
  const idx = steps.findIndex(s => (s.email || '').trim() === email)
  if (idx === -1 || steps[idx].isApproved) return steps
  const out = steps.map(s => ({ ...s }))
  out[idx] = { ...out[idx], isApproved: true, approvedAt: new Date(), isDrafterStep: true }
  return out
}

export const isMyApprovalTurn = (data, userEmail, profileMap = {}) => {
  if (!data?.reviewSteps || !data.reviewRequestedAt) return false
  if (CLOSED_STATUSES.includes(data.status)) return false
  // R089 — 회수·반려로 작성중이 된 내부·외부발송은 기안자 손에 있다. 결재자 누구의 차례도 아니다
  // (전에는 결재선이 초기화된 채 검토요청 기록이 남아 1단계 결재자에게 "내 차례"로 보였다)
  if (data.status === '작성중') return false
  const myIdx = data.reviewSteps.findIndex(s => s.email === userEmail)
  if (myIdx !== -1 && data.reviewSteps.slice(0, myIdx).every(s => s.isApproved)) return !data.reviewSteps[myIdx].isApproved
  const dIdx = data.reviewSteps.findIndex(s => {
    if (s.isApproved || !s.email) return false
    const p = profileMap[s.email]
    return p?.isAbsent && p.delegateEmail === userEmail
  })
  if (dIdx === -1) return false
  return data.reviewSteps.slice(0, dIdx).every(s => s.isApproved)
}

// 나 + 나를 대리인으로 지정하고 부재 중인 사람들 — 이들 중 누구의 차례든 내가 처리할 문서다 (Firestore 'in' 은 30개까지)
// 내 문서함(MyDocs) 결재 차례 쿼리가 쓰고, AI 커넥터 대조 시험(tools/mcp-connector/check-parity.mjs)이 이것을 기준으로 삼는다.
export const turnEmailsFor = (me, profileMap) =>
  [me, ...Object.entries(profileMap).filter(([, p]) => p.isAbsent && p.delegateEmail === me).map(([e]) => e)].slice(0, 30)

/**
 * ER-026 — 결재 단계 i 의 "차례가 시작된 시각"(ms). 아직 차례가 오지 않았으면 0.
 * 차례는 검토 요청(첫 단계) 또는 앞 단계 승인으로 시작된다 — 둘 중 늦은 쪽.
 * 검토 요청 기록이 없는 옛 문서는 앞 단계에 사람이 한 승인이 있으면 시작된 것으로 본다 (ER-024 와 같은 기준).
 */
export const stepTurnStartMs = (docData, i) => {
  const steps = docData?.reviewSteps || []
  if (i < 0 || i >= steps.length) return 0
  const before = steps.slice(0, i)
  if (!before.every(s => s.isApproved)) return 0
  const req = toMillis(docData.reviewRequestedAt)
  const human = before.filter(s => !isAutoSkipped(s))
  if (!req && human.length === 0) return 0
  return Math.max(req, ...human.map(s => toMillis(s.approvedAt)))
}

/**
 * ER-026 — 이 단계의 '읽음'이 진짜 읽음인가.
 * 읽음은 "자기 차례가 된 뒤 열어 봤다"여야 한다. 차례가 오기 전에 문서를 연 기록
 * (v2.1.46~47 에서 대시보드 최근 문서를 누르기만 해도 결재선의 모든 사람에게 찍혔다)은 읽음으로 보이지 않는다.
 * 내부·외부발송은 단계별 읽음을 쓰지 않으므로 저장된 값을 그대로 쓴다.
 */
export const isStepRead = (docData, step) => {
  if (!step?.isRead) return false
  if (['internal', 'outbound'].includes(docData?.docType)) return true
  const i = (docData?.reviewSteps || []).indexOf(step)
  const start = stepTurnStartMs(docData, i)
  return start > 0 && toMillis(step.readAt) >= start
}

/**
 * R089 결재 색인 — 결재선에서 **다시 계산할 수 있는** 값만 문서 겉에 따로 적어 둔다.
 * 결재선은 배열 안의 객체라 "내가 결재한 문서", "지금 내 차례인 문서"를 데이터베이스에 바로 물을 수 없다.
 * 그래서 전에는 시설 문서를 **전부 읽고** 화면에서 걸렀다(문서가 쌓일수록 사용량이 늘었다).
 *   approverEmails : 실제로 결재한 사람(대결이면 누른 사람). 자동생략은 사람이 본 것이 아니라 빼고, 기안자 본인 단계는 넣는다.
 *   lastApprovedAt : 그 문서의 가장 늦은 결재 시각 — 「내가 결재한 문서」 기간 조회의 1차 거름망
 * 결재선을 쓰는 모든 곳이 이 함수로 함께 쓴다. 서버(functions/index.js approvalIndexOf)에 같은 규칙이 있다 — 바꾸면 둘 다.
 */
export const approvalIndexOf = (data) => {
  const done = (data?.reviewSteps || []).filter(s => s.isApproved && !isAutoSkipped(s))
  const approverEmails = [...new Set(done.map(s => s.delegatedBy || s.email).filter(Boolean))]
  const last = Math.max(0, ...done.map(s => toMillis(s.approvedAt)))
  return { approverEmails, lastApprovedAt: last ? new Date(last) : null }
}

/**
 * R089 — 수신 공문의 "지금 차례인 사람"(currentApproverEmail). 내부·외부발송은 보안 규칙이 이미 이 칸을 쓴다.
 * isMyApprovalTurn 과 같은 기준: 검토 요청 뒤, 끝나지 않은 문서의 첫 미결 단계. 부재면 그 사람 이메일 그대로 둔다
 * (대리인은 "부재자 이메일로" 찾는다 — 부재는 문서가 아니라 사람에 붙은 정보이기 때문).
 */
export const turnEmailOf = (data) => {
  if (!data?.reviewSteps || !data.reviewRequestedAt || CLOSED_STATUSES.includes(data.status) || data.status === '작성중') return ''
  return data.reviewSteps.find(s => !s.isApproved)?.email || ''
}

/**
 * R094 승인 취소 — 국장이 승인한 뒤 오류를 발견해도 반려는 "지금 차례인 사람"만 할 수 있어
 * 되돌릴 길이 없었다. 그래서 **내가 마지막으로 승인한 단계**를, **다음 결재자가 승인하기 전까지만** 되돌릴 수 있게 한다.
 * 되돌리면 차례가 나에게 돌아오고, 이후는 기존 반려·승인 흐름을 그대로 쓴다.
 *   · 근거는 승인 때 함께 저장하는 lastApprovedBy(실제로 누른 사람 — 대결이면 대리인)·lastApprovedStepIndex 다.
 *     다음 사람이 승인하면 lastApprovedBy 가 그 사람으로 바뀌므로 "다음 승인 전까지"가 구조적으로 성립한다.
 *   · 그래도 뒤 단계에 사람 승인이 있으면 막는다 — 옛 화면(이번 업데이트 전 번들)은 lastApprovedBy 를 바꾸지 않기 때문이다.
 *   · 열람은 막지 않는다. 끝난 문서는 절대 안 된다.
 *   · 이번 업데이트 전에 승인한 문서에는 기록이 없어 취소할 수 없다 (버튼이 나오지 않는다).
 * 보안 규칙(firestore.rules R094 문장)이 내부·외부발송에 같은 조건을 서버에서 다시 본다.
 */
// 수신 공문에서 "검토(결재)가 진행 중"인 상태 — 반려 버튼(canReject)과 같은 목록이다.
// 승인하면 '검토중'이 되지만, 관리자가 상태를 손으로 '처리중'으로 고친 문서도 있다(ER-024 계열).
export const INBOUND_REVIEW_STATUSES = ['처리중', '검토중']
const isApprovalTypeDoc = (d) => ['internal', 'outbound'].includes(d?.docType)
const isHumanApproval = (s) => !!s?.isApproved && !isAutoSkipped(s) && !s.isDrafterStep

/**
 * 취소할 수 있는 내 단계의 위치. 없으면 -1.
 * @MX:NOTE: [AUTO] R094 승인 취소 판정의 단일 기준 — 버튼(canCancelApproval)·트랜잭션 재확인·저장값이 전부 이것을 쓴다.
 *   규칙(firestore.rules R094)과 조건이 어긋나면 "버튼은 보이는데 저장이 거부되는" 문서가 생긴다 — 바꾸면 둘 다.
 */
export const cancelApprovalStepOf = (data, email) => {
  if (!data || !email || data.lastApprovedBy !== email) return -1
  const steps = Array.isArray(data.reviewSteps) ? data.reviewSteps : []
  const i = data.lastApprovedStepIndex
  if (!Number.isInteger(i) || i < 0 || i >= steps.length) return -1
  if (CLOSED_STATUSES.includes(data.status)) return -1
  if (isApprovalTypeDoc(data) ? data.status !== '결재중' : !INBOUND_REVIEW_STATUSES.includes(data.status)) return -1
  const s = steps[i]
  // 그 자리가 정말 "내가 누른 승인"인가 — 그 사이 결재선이 바뀌었을 수 있다 (대결이면 누른 사람은 delegatedBy)
  if (!isHumanApproval(s) || (s.delegatedBy || s.email) !== email) return -1
  // 뒤 단계에 사람 승인이 있으면 이미 다음 결재자가 승인한 것이다 (자동생략·기안자 본인 단계는 사람이 결재한 것이 아니다)
  if (steps.slice(i + 1).some(isHumanApproval)) return -1
  return i
}

export const canCancelApprovalOf = (data, email) => cancelApprovalStepOf(data, email) !== -1

/**
 * R094 — 승인 취소 저장값. **트랜잭션 안에서 다시 읽은 문서(fresh)** 로만 계산한다 (ER-021 과 같은 원칙).
 * 되돌린 단계에서 승인·일시·대결·소급 표시와 **코멘트**를 지운다 — 승인을 취소했는데 승인 코멘트가 남으면
 * 그 사람이 승인한 것처럼 읽힌다. 지운 코멘트는 감사 기록(removedComment)으로 남긴다. 읽음 기록은 사실이므로 둔다.
 * @returns {{ok: true, updates: object, stepIndex: number, step: object, removedComment: string, lostTurnEmail: string}
 *          | {ok: false, reason: 'not-allowed'|'count'}}
 */
export const buildCancelApprovalUpdates = (fresh, email) => {
  const i = cancelApprovalStepOf(fresh, email)
  if (i === -1) return { ok: false, reason: 'not-allowed' }
  const reviewSteps = fresh.reviewSteps.map(s => ({ ...s }))
  const old = reviewSteps[i]
  const { isApproved, approvedAt, delegatedBy, delegatedByName, comment,
    backdated, backdatedAt, backdatedBy, backdatedReason, backdateGrantedBy, ...rest } = old
  reviewSteps[i] = rest
  // 차례를 잃는 사람 = 내 단계 뒤의 첫 미결 단계 (알림 대상)
  const lostTurnEmail = fresh.reviewSteps.slice(i + 1).find(s => !s.isApproved)?.email || ''
  const updates = { reviewSteps, lastApprovedBy: '', lastApprovedStepIndex: null }
  if (isApprovalTypeDoc(fresh)) {
    // 승인 때(buildApproveUpdates)와 같은 식으로 다시 센다. 규칙은 "정확히 1 감소"를 요구한다 —
    // 저장된 값과 결재선이 어긋난 문서(옛 화면·복구 도구가 손댄 문서)는 저장하지 않고 알린다.
    updates.approvedCount = reviewSteps.filter(isHumanApproval).length
    if (fresh.approvedCount !== updates.approvedCount + 1) return { ok: false, reason: 'count' }
    updates.currentApproverEmail = old.email || ''
    updates.lastDelegatedBy = ''
  } else if (!reviewSteps.some(isHumanApproval)) {
    // 수신: 사람 승인이 하나도 남지 않으면 "검토 요청은 됐고 아무도 승인하지 않은" 상태 = 처리중 (requestReview 가 만드는 상태).
    // 검토요청 기록(reviewRequestedAt)은 지우지 않는다 — 지우면 1단계 검토자의 "내 차례"·반려 버튼이 사라진다.
    updates.status = '처리중'
  }
  Object.assign(updates, approvalIndexOf({ ...fresh, ...updates }))
  if (!isApprovalTypeDoc(fresh)) updates.currentApproverEmail = turnEmailOf({ ...fresh, ...updates })
  return { ok: true, updates, stepIndex: i, step: old, removedComment: comment || '', lostTurnEmail }
}

/** R089 — 내가 결재한 시각 (대결이면 내가 누른 단계). 없으면 0 */
export const myApprovedAtMs = (data, email) => {
  const s = (data?.reviewSteps || []).filter(x => x.isApproved && !isAutoSkipped(x) && (x.delegatedBy || x.email) === email)
  return Math.max(0, ...s.map(x => toMillis(x.approvedAt)))
}

/** ER-026 — 부재자 대신 대리인이 연 기록이 이번 차례의 것인가. */
export const isStepDelegateRead = (docData, step) => {
  if (!step?.delegateReadBy || step.isApproved) return false
  const i = (docData?.reviewSteps || []).indexOf(step)
  const start = stepTurnStartMs(docData, i)
  return start > 0 && toMillis(step.delegateReadAt) >= start
}

/**
 * applyAutoSkip이 추가한 '(자동생략)' 마커로 자동생략 단계를 식별합니다.
 * 실제 검토자 승인과 자동 생략을 UI에서 구분할 때 사용합니다.
 */
/**
 * R087 — '2/3단계' 처럼 결재가 어디까지 왔는지 한 마디로. 알림 문구에서
 * "얼마나 남았나"를 알려 준다 (자동생략 단계도 승인으로 세어 실제 진행과 맞춘다).
 */
export const stepLabel = (steps) => {
  const arr = Array.isArray(steps) ? steps : []
  if (!arr.length) return ''
  const done = arr.filter(s => s.isApproved).length
  return `${Math.min(done + 1, arr.length)}/${arr.length}단계`
}

export const isAutoSkipped = (step) => {
  return !!(step?.name && step.name.includes('(자동생략)'))
}

/**
 * 사용자가 "지금 실제로" 부재 중인지 판단합니다 (대결 기능의 단일 진실 공급원).
 * absentUntil(YYYY-MM-DD, 날짜만)이 설정돼 있고 이미 지났으면 isAbsent가 true여도 부재 아님으로 간주합니다(자동 복귀).
 * 종료일 당일까지는 부재로 유지되고 다음 날부터 해제됩니다. 날짜만 비교해 시간대 오차를 없앱니다.
 * absentUntil이 없으면 무기한 부재로 간주합니다.
 * 문서 상세·내 문서함·사용자 관리·Slack 멘션 등 부재 여부를 확인하는 모든 곳은 반드시 이 함수를 사용해야 합니다
 * (판단 로직이 흩어지면 화면마다 다르게 보이는 불일치가 생깁니다).
 */
export const isEffectivelyAbsent = (userProfile) => {
  if (!userProfile?.isAbsent) return false
  if (!userProfile.absentUntil) return true
  // ER-029 — "오늘"은 로컬(한국) 날짜. toISOString(UTC)이면 종료일 다음 날 09시까지 부재가 이어졌다.
  const todayStr = localDateStr()
  return todayStr <= userProfile.absentUntil
}

/**
 * HTML 본문 끝에 '끝.' 표기를 붙입니다 (행정업무운영편람 — R069).
 * 붙임이 없을 때만 호출하는 쪽에서 판단해 부릅니다 (붙임이 있으면 '끝.'은 마지막 붙임 줄에 붙음).
 * 마지막 글에서 두 칸 띄우고 같은 줄에 '끝.' — 본문이 표로 끝나면 표 아래 새 줄에 '끝.'.
 * Print(인쇄)와 DocDetailModal(포털 접수 공문 카드)이 같은 함수를 씁니다 (표기 불일치 방지).
 */
export const appendEndMarkHtml = (html) => {
  const src = (html || '').trim()
  if (!src) return src
  const parsed = new DOMParser().parseFromString(src, 'text/html')
  let last = null
  parsed.body.querySelectorAll('p, li, h1, h2, h3, blockquote, div').forEach(el => {
    if (el.textContent.trim() && !el.querySelector('p, li, h1, h2, h3, blockquote, div')) last = el
  })
  if (last && !last.closest('table')) {
    last.appendChild(parsed.createTextNode('  끝.'))
  } else {
    const p = parsed.createElement('p')
    p.textContent = '끝.'
    parsed.body.appendChild(p)
  }
  return parsed.body.innerHTML
}
