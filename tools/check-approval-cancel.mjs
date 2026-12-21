// R094 승인 취소 — 판정(canCancelApprovalOf)과 저장값(buildCancelApprovalUpdates) 검사.
// 사용법: node tools/check-approval-cancel.mjs   (npm test 에 포함)
//
// 무엇을 보는가:
//   ① 내 승인은 **다음 결재자가 승인하기 전까지만** 취소할 수 있다 (열람은 막지 않는다)
//   ② 끝난 문서(내부·외부 '완결' 이후, 수신 '완료')는 절대 취소할 수 없다
//   ③ 수신 공문·내부문서·외부발송 모두 적용
//   ④ 이번 업데이트 전에 승인한 문서(lastApprovedBy 없음)는 취소할 수 없다 — 버튼이 나오지 않는다
// 저장값은 보안 규칙(firestore.rules R094 문장)이 요구하는 모양과 같아야 한다 —
//   승인 수는 정확히 1 줄고, 차례는 되돌린 단계로, 되돌린 단계 말고는 결재선이 그대로다.
import './lib/src-import.mjs'

const { canCancelApprovalOf, buildCancelApprovalUpdates } = await import('../src/utils/docUtils.js')

const AT = new Date('2026-10-07T09:00:00+09:00')
const step = (email, extra = {}) => ({ email, name: email.split('@')[0], label: '결재', ...extra })
const approved = (email, extra = {}) => step(email, { isApproved: true, approvedAt: AT, ...extra })

// 내부문서: 실장(a) 승인 → 지금 차례 국장(b) → 원장(c)
const internalDoc = (over = {}) => ({
  id: 'd1', facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
  drafterEmail: 'drafter@a.kr', draftNo: '2026-0001',
  reviewSteps: [approved('a@a.kr', { comment: '확인했습니다', isRead: true }), step('b@a.kr'), step('c@a.kr')],
  approvedCount: 1, currentApproverEmail: 'b@a.kr',
  lastApprovedBy: 'a@a.kr', lastApprovedStepIndex: 0, lastDelegatedBy: '',
  ...over
})

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}

// ── 판정 ──
expect('C1 내 마지막 승인 → 취소 가능', canCancelApprovalOf(internalDoc(), 'a@a.kr'), true)
expect('C2 남의 승인 → 불가 (차례인 사람도)', canCancelApprovalOf(internalDoc(), 'b@a.kr'), false)
expect('C3 이메일 없음 → 불가', canCancelApprovalOf(internalDoc(), ''), false)

// 다음 결재자(b)가 승인한 뒤 — lastApprovedBy 가 b 로 바뀐다
const afterNext = internalDoc({
  reviewSteps: [approved('a@a.kr'), approved('b@a.kr'), step('c@a.kr')],
  approvedCount: 2, currentApproverEmail: 'c@a.kr', lastApprovedBy: 'b@a.kr', lastApprovedStepIndex: 1
})
expect('C4 다음 결재자가 승인함 → 앞 사람(a)은 불가', canCancelApprovalOf(afterNext, 'a@a.kr'), false)
expect('C5 다음 결재자가 승인함 → 그 사람(b)은 가능', canCancelApprovalOf(afterNext, 'b@a.kr'), true)

// 옛 화면(이번 업데이트 전 번들)이 b 의 승인을 저장하면 lastApprovedBy 가 a 로 남는다 — 그래도 막아야 한다
const legacyNext = internalDoc({
  reviewSteps: [approved('a@a.kr'), approved('b@a.kr'), step('c@a.kr')],
  approvedCount: 2, currentApproverEmail: 'c@a.kr', lastApprovedBy: 'a@a.kr', lastApprovedStepIndex: 0
})
expect('C6 뒤 단계가 승인돼 있으면(옛 화면 승인) → 불가', canCancelApprovalOf(legacyNext, 'a@a.kr'), false)

// 다음 결재자가 열어 보기만 했다 — 막지 않는다
const readByNext = internalDoc({
  reviewSteps: [approved('a@a.kr'), step('b@a.kr', { isRead: true, readAt: AT }), step('c@a.kr')]
})
expect('C7 다음 결재자가 열람만 함 → 취소 가능', canCancelApprovalOf(readByNext, 'a@a.kr'), true)

// 뒤에 자동생략 단계 — 사람이 결재한 것이 아니므로 막지 않는다
const autoSkipAfter = internalDoc({
  reviewSteps: [approved('a@a.kr'), approved('x@a.kr', { name: 'x (자동생략)' }), step('c@a.kr')],
  currentApproverEmail: 'c@a.kr'
})
expect('C8 뒤에 자동생략 단계 → 취소 가능', canCancelApprovalOf(autoSkipAfter, 'a@a.kr'), true)

// 뒤에 기안자 본인 단계(기안과 동시에 결재됨) — 막지 않는다
const drafterAfter = internalDoc({
  reviewSteps: [approved('a@a.kr'), approved('drafter@a.kr', { isDrafterStep: true }), step('c@a.kr')],
  approvedCount: 1, currentApproverEmail: 'c@a.kr'
})
expect('C9 뒤에 기안자 본인 단계 → 취소 가능', canCancelApprovalOf(drafterAfter, 'a@a.kr'), true)

// 끝난 문서
for (const status of ['완결', '발송완료', '반송', '취소', '작성중']) {
  expect(`C10 ${status} 문서 → 불가`, canCancelApprovalOf(internalDoc({ status }), 'a@a.kr'), false)
}
expect('C11 외부발송 결재중 → 가능', canCancelApprovalOf(internalDoc({ docType: 'outbound', docForm: 'official' }), 'a@a.kr'), true)

// 이번 업데이트 전에 승인한 문서 — 기록이 없다
const legacy = internalDoc()
delete legacy.lastApprovedBy
delete legacy.lastApprovedStepIndex
expect('C12 lastApprovedBy 없는 옛 문서 → 불가', canCancelApprovalOf(legacy, 'a@a.kr'), false)
expect('C13 lastApprovedStepIndex 범위 밖 → 불가', canCancelApprovalOf(internalDoc({ lastApprovedStepIndex: 7 }), 'a@a.kr'), false)
expect('C14 가리키는 단계가 미승인 → 불가',
  canCancelApprovalOf(internalDoc({ reviewSteps: [step('a@a.kr'), step('b@a.kr')] }), 'a@a.kr'), false)
expect('C15 가리키는 단계가 다른 사람 단계 → 불가 (결재선이 바뀐 경우)',
  canCancelApprovalOf(internalDoc({ reviewSteps: [approved('z@a.kr'), step('b@a.kr')] }), 'a@a.kr'), false)

// 대결 — 부재자(p) 단계를 대리인(d)이 승인. 취소할 수 있는 사람은 실제로 누른 대리인이다
const delegated = internalDoc({
  reviewSteps: [approved('p@a.kr', { delegatedBy: 'd@a.kr', delegatedByName: '대리인' }), step('b@a.kr')],
  lastApprovedBy: 'd@a.kr', lastDelegatedBy: 'd@a.kr'
})
expect('C16 대결 승인 → 누른 대리인(d)은 가능', canCancelApprovalOf(delegated, 'd@a.kr'), true)
expect('C17 대결 승인 → 부재자 본인(p)은 불가', canCancelApprovalOf(delegated, 'p@a.kr'), false)

// 수신 공문 — 검토중(승인 진행) / 처리중(ER-024: 검토요청 없이 승인된 뒤 관리자가 상태를 고친 경우 등)
const inboundDoc = (over = {}) => ({
  id: 'r1', facilityId: 'alpha', docType: 'inbound', status: '검토중', receiptNo: '20261007-001',
  assigneeEmail: 'staff@a.kr', reviewRequestedAt: AT,
  reviewSteps: [approved('a@a.kr'), step('b@a.kr')], currentApproverEmail: 'b@a.kr',
  lastApprovedBy: 'a@a.kr', lastApprovedStepIndex: 0, ...over
})
expect('C18 수신 검토중 → 가능', canCancelApprovalOf(inboundDoc(), 'a@a.kr'), true)
expect('C19 수신 처리중 → 가능', canCancelApprovalOf(inboundDoc({ status: '처리중' }), 'a@a.kr'), true)
expect('C20 수신 완료 → 불가', canCancelApprovalOf(inboundDoc({ status: '완료' }), 'a@a.kr'), false)
expect('C21 수신 docType 없는 레거시도 같은 기준', canCancelApprovalOf(inboundDoc({ docType: undefined }), 'a@a.kr'), true)

// ── 저장값 ──
{
  const r = buildCancelApprovalUpdates(internalDoc(), 'a@a.kr')
  expect('B1 성공', r.ok, true)
  expect('B1 되돌린 단계 위치', r.stepIndex, 0)
  expect('B1 되돌린 단계 — 승인·일시·코멘트가 빠지고 읽음은 남는다',
    r.updates.reviewSteps[0], { email: 'a@a.kr', name: 'a', label: '결재', isRead: true })
  expect('B1 다른 단계는 그대로', r.updates.reviewSteps.slice(1), internalDoc().reviewSteps.slice(1))
  expect('B1 승인 수 1 → 0', r.updates.approvedCount, 0)
  expect('B1 차례는 되돌린 단계로', r.updates.currentApproverEmail, 'a@a.kr')
  expect('B1 다시 취소 못 하게 비움', [r.updates.lastApprovedBy, r.updates.lastApprovedStepIndex, r.updates.lastDelegatedBy], ['', null, ''])
  expect('B1 결재 색인 재계산', [r.updates.approverEmails, r.updates.lastApprovedAt], [[], null])
  expect('B1 내부문서는 상태를 쓰지 않는다(결재중 유지)', 'status' in r.updates, false)
  expect('B1 쓰는 칸 목록 (규칙의 hasOnly 와 같아야 한다)', Object.keys(r.updates).sort(),
    ['approvedCount', 'approverEmails', 'currentApproverEmail', 'lastApprovedAt', 'lastApprovedBy', 'lastApprovedStepIndex', 'lastDelegatedBy', 'reviewSteps'])
  expect('B1 지운 코멘트는 감사 기록용으로 돌려준다', r.removedComment, '확인했습니다')
  expect('B1 차례를 잃은 사람', r.lostTurnEmail, 'b@a.kr')
}
{
  const r = buildCancelApprovalUpdates(afterNext, 'b@a.kr')
  expect('B2 2단계 취소 — 승인 수 2 → 1', r.updates.approvedCount, 1)
  expect('B2 앞 단계 승인은 그대로', r.updates.reviewSteps[0].isApproved, true)
  expect('B2 차례 b', r.updates.currentApproverEmail, 'b@a.kr')
  expect('B2 결재 색인에 a 만 남는다', r.updates.approverEmails, ['a@a.kr'])
  expect('B2 차례를 잃은 사람 c', r.lostTurnEmail, 'c@a.kr')
}
{
  const r = buildCancelApprovalUpdates(drafterAfter, 'a@a.kr')
  expect('B3 기안자 단계는 세지 않는다 — 승인 수 1 → 0', r.updates.approvedCount, 0)
  expect('B3 기안자 단계는 그대로 승인 상태', r.updates.reviewSteps[1].isApproved, true)
  expect('B3 차례를 잃은 사람 (기안자 단계 건너뜀)', r.lostTurnEmail, 'c@a.kr')
}
{
  const back = internalDoc({
    reviewSteps: [approved('a@a.kr', { backdated: true, backdatedAt: AT, backdatedBy: 'a@a.kr', backdatedReason: '오류', backdateGrantedBy: 'admin@a.kr' }), step('b@a.kr')]
  })
  const r = buildCancelApprovalUpdates(back, 'a@a.kr')
  expect('B4 소급 결재 표시도 함께 지운다', Object.keys(r.updates.reviewSteps[0]).sort(), ['email', 'label', 'name'])
}
{
  const r = buildCancelApprovalUpdates(delegated, 'd@a.kr')
  expect('B5 대결 표시를 지운다', Object.keys(r.updates.reviewSteps[0]).sort(), ['email', 'label', 'name'])
  expect('B5 차례는 부재자 단계로(대리인이 다시 대결할 수 있다)', r.updates.currentApproverEmail, 'p@a.kr')
}
{
  const r = buildCancelApprovalUpdates(internalDoc({ approvedCount: 3 }), 'a@a.kr')
  expect('B6 저장된 승인 수와 결재선이 어긋나면 저장하지 않는다', [r.ok, r.reason], [false, 'count'])
  expect('B7 취소할 수 없는 문서 → 실패', buildCancelApprovalUpdates(afterNext, 'a@a.kr').ok, false)
}
{
  const r = buildCancelApprovalUpdates(inboundDoc(), 'a@a.kr')
  expect('B8 수신 — 사람 승인이 남지 않으면 처리중(검토 요청된 상태)으로', r.updates.status, '처리중')
  expect('B8 수신 — 차례는 되돌린 단계(검토요청 기록 유지)', r.updates.currentApproverEmail, 'a@a.kr')
  expect('B8 수신 — 내부문서 전용 칸은 쓰지 않는다', ['approvedCount', 'lastDelegatedBy'].filter(k => k in r.updates), [])
  expect('B8 수신 — 검토요청 기록은 건드리지 않는다', 'reviewRequestedAt' in r.updates, false)
}
{
  const two = inboundDoc({
    reviewSteps: [approved('a@a.kr'), approved('b@a.kr'), step('c@a.kr')],
    currentApproverEmail: 'c@a.kr', lastApprovedBy: 'b@a.kr', lastApprovedStepIndex: 1
  })
  const r = buildCancelApprovalUpdates(two, 'b@a.kr')
  expect('B9 수신 — 사람 승인이 남으면 상태는 그대로(쓰지 않음)', 'status' in r.updates, false)
  expect('B9 수신 — 차례 b', r.updates.currentApproverEmail, 'b@a.kr')
}
{
  const skipFirst = inboundDoc({
    reviewSteps: [approved('x@a.kr', { name: 'x (자동생략)' }), approved('a@a.kr'), step('b@a.kr')],
    lastApprovedStepIndex: 1
  })
  const r = buildCancelApprovalUpdates(skipFirst, 'a@a.kr')
  expect('B10 수신 — 앞의 자동생략은 사람 승인이 아니다 → 처리중', r.updates.status, '처리중')
  expect('B10 수신 — 자동생략 단계는 그대로', r.updates.reviewSteps[0].isApproved, true)
}

if (failures.length) {
  console.error(`❌ 승인 취소 판정·저장값 검사 실패 ${failures.length}/${count}건`)
  failures.forEach(f => console.error('  · ' + f))
  process.exit(1)
}
console.log(`✅ 승인 취소 판정·저장값 ${count}개 기대대로 (R094)`)
