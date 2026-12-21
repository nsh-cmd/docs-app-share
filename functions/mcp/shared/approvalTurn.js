// 결재 차례 판정 — 앱 src/utils/docUtils.js isMyApprovalTurn·CLOSED_STATUSES·turnEmailsFor 의 이식본.
// 앱과 한 글자라도 다르면 대결자에게 보이는 범위가 어긋난다 — 고칠 때는 앱 쪽과 함께 고치고 대조 시험을 돌린다
// (tools/mcp-connector/check-parity.mjs).
'use strict'

// 끝난 문서는 누구의 차례도 아니다 (앱 ER-020)
const CLOSED_STATUSES = ['완료', '완결', '취소', '발송완료', '반송']

/**
 * 지금 내 결재 차례인지 — 내 단계이거나, 부재 결재자의 대리인(대결)인 단계가 차례일 때.
 * profileMap: { email: { isAbsent, delegateEmail } } — absence.buildProfileMap 으로 만든 값이어야 한다.
 */
const isMyApprovalTurn = (data, userEmail, profileMap = {}) => {
  if (!data?.reviewSteps || !data.reviewRequestedAt) return false
  if (CLOSED_STATUSES.includes(data.status)) return false
  // 회수·반려로 작성중이 된 문서는 기안자 손에 있다 (앱 R089)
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

/** 나 + 나를 대리인으로 지정하고 부재 중인 사람들 (Firestore 'in' 은 30개까지 — 앱과 같이 자른다) */
const turnEmailsFor = (me, profileMap) =>
  [me, ...Object.entries(profileMap).filter(([, p]) => p.isAbsent && p.delegateEmail === me).map(([e]) => e)].slice(0, 30)

module.exports = { CLOSED_STATUSES, isMyApprovalTurn, turnEmailsFor }
