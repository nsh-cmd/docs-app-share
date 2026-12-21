// 범위 필터 — 문서 한 건 + 요청한 직원 → 보임(visible) / 숨김(hidden) / 자리표시(placeholder).
//
// 보안 규칙이 이미 허용한 문서(사용자 자격 읽기 결과)에 커넥터 쪽 **추가 제외**만 더한다 (SPEC-MCP-CONNECTOR-001 REQ-017·018):
//   · disclosure == '비공개' 이고 요청자가 당사자가 아님
//   · status == '작성중' 이고 요청자가 기안자가 아님 (남의 초안)
// 가린 문서는 검색·결재함·상세에서는 숨기고(상세는 "없는 문서"와 같은 응답), 대장·보존 만료·결번에서는 번호만 남긴 자리표시로 바꾼다.
// 이 모듈은 Admin SDK 를 쓰지 않는다(plan §C.4 경계 — policy/** 에서 firebase-admin require 금지).
'use strict'
const { isMyApprovalTurn } = require('../shared/approvalTurn')

const VIEWS = Object.freeze({
  SEARCH: 'search', INBOX: 'inbox', DETAIL: 'detail', REGISTER: 'register', RETENTION: 'retention', GAPS: 'gaps'
})
// 가린 문서를 행에서 빼는 view / 번호만 남기는 view
const HIDE_VIEWS = new Set([VIEWS.SEARCH, VIEWS.INBOX, VIEWS.DETAIL])
const PLACEHOLDER_VIEWS = new Set([VIEWS.REGISTER, VIEWS.RETENTION, VIEWS.GAPS])

const FACILITY_WIDE_ROLES = ['admin', 'superadmin', 'receiver', 'reviewer']
const APPROVER_ROLES = ['reviewer', 'admin', 'superadmin']

/** 시설 전체 읽기 권한 — 앱 Search.vue 와 같은 기준 (역할 또는 canReceive) */
const hasFacilityWideRead = (viewer) => FACILITY_WIDE_ROLES.includes(viewer?.role) || viewer?.canReceive === true

/** 결재 권한 — 보안 규칙 isReviewer() 를 통과하는 역할만 (앱 MyDocs.vue collectApprovalDocs 와 같음) */
const canApprove = (viewer) => APPROVER_ROLES.includes(viewer?.role)

const same = (a, email) => typeof a === 'string' && a !== '' && a === email

/**
 * 당사자 — 기안자, 결재선(reviewSteps[].email·approverEmails·currentApproverEmail), 배정 담당자,
 * 그리고 **지금 대결 차례인** 대결자(앱 isMyApprovalTurn 과 같은 판정, profileMap 은 한국 날짜로 만든 값).
 * 이메일 비교는 앱과 같이 정확 일치다(공백 등 표기 차이를 따로 맞추지 않는다 — 앱 판정과 어긋나지 않게).
 */
const isParty = (doc, email, profileMap = {}) => {
  if (!doc || typeof email !== 'string' || email === '') return false
  if (same(doc.drafterEmail, email) || same(doc.assigneeEmail, email) || same(doc.currentApproverEmail, email)) return true
  if (Array.isArray(doc.reviewSteps) && doc.reviewSteps.some(s => same(s?.email, email))) return true
  if (Array.isArray(doc.approverEmails) && doc.approverEmails.some(e => same(e, email))) return true
  return isMyApprovalTurn(doc, email, profileMap)
}

/** 커넥터 쪽 추가 제외에 걸리는지 (역할과 무관 — superadmin 도 같은 판정) */
const isRestricted = (doc, viewer, profileMap = {}) => {
  const email = viewer?.email || ''
  if (doc?.status === '작성중' && !same(doc.drafterEmail, email)) return true
  if (doc?.disclosure === '비공개' && !isParty(doc, email, profileMap)) return true
  return false
}

// @MX:ANCHOR: [AUTO] 커넥터 범위 판정의 단일 진입점 — 도구 6개(검색·상세·결재함·대장·결번·보존 만료)가 모두 이것으로 가린다
// @MX:REASON: 판정을 바꾸거나 우회하면 비공개·남의 작성중 문서가 AI 대화로 샌다. view 를 모르면 visible 로 흘리지 않고 예외를 던진다
/**
 * @param {object} doc 문서 데이터 ({ id, ...data })
 * @param {{email:string, role?:string, canReceive?:boolean}} viewer 요청한 직원
 * @param {{view: string, profileMap?: object}} ctx view 는 VIEWS 값, profileMap 은 absence.buildProfileMap 결과
 * @returns {'visible'|'hidden'|'placeholder'}
 */
const decide = (doc, viewer, ctx = {}) => {
  const { view, profileMap = {} } = ctx
  if (!HIDE_VIEWS.has(view) && !PLACEHOLDER_VIEWS.has(view)) throw new Error(`scope.decide: 알 수 없는 view '${view}'`)
  if (!isRestricted(doc, viewer, profileMap)) return 'visible'
  return HIDE_VIEWS.has(view) ? 'hidden' : 'placeholder'
}

module.exports = { VIEWS, decide, isParty, isRestricted, hasFacilityWideRead, canApprove }
