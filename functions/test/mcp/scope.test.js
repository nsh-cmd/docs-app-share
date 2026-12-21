// 범위 필터(functions/mcp/policy/scope.js) 단위 시험 — AC-MCP-016·017·018·019 의 판정 부분
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { A, B, C, G, viewers, users, docs } = require('./fixtures')
const { buildProfileMap } = require('../../mcp/shared/absence')
const { decide, isParty, isRestricted, hasFacilityWideRead, canApprove, VIEWS } = require('../../mcp/policy/scope')

const END_DAY_2300_KST = Date.parse('2026-12-20T23:00:00+09:00')
const NEXT_DAY_0500_KST = Date.parse('2026-12-21T05:00:00+09:00')
const v = viewers()

test('AC-MCP-016 — 당사자가 아닌 A 에게 비공개 d2·d6 은 검색·결재함·상세에서 숨김', () => {
  const all = docs()
  for (const view of [VIEWS.SEARCH, VIEWS.INBOX, VIEWS.DETAIL]) {
    assert.equal(decide(all.d2, v.A, { view }), 'hidden', `d2 ${view}`)
    assert.equal(decide(all.d6, v.A, { view }), 'hidden', `d6 ${view}`)
  }
  assert.equal(decide(all.d1, v.A, { view: VIEWS.SEARCH }), 'visible')
})

test('AC-MCP-016 — 결재선에 든 C 와 기안자 B 는 비공개 d2 를 본다', () => {
  const d2 = docs().d2
  assert.equal(decide(d2, v.C, { view: VIEWS.SEARCH }), 'visible')
  assert.equal(decide(d2, v.C, { view: VIEWS.DETAIL }), 'visible')
  assert.equal(decide(d2, v.B, { view: VIEWS.DETAIL }), 'visible')
})

test('당사자 — 기안자·결재선 단계·approverEmails·currentApproverEmail·담당자', () => {
  const base = { id: 'p', disclosure: '비공개', status: '결재중' }
  assert.equal(isParty({ ...base, drafterEmail: A }, A), true)
  assert.equal(isParty({ ...base, reviewSteps: [{ email: A }] }, A), true)
  assert.equal(isParty({ ...base, approverEmails: [A] }, A), true)
  assert.equal(isParty({ ...base, currentApproverEmail: A }, A), true)
  assert.equal(isParty({ ...base, assigneeEmail: A }, A), true)
  assert.equal(isParty(base, A), false)
  assert.equal(isParty({ ...base, drafterEmail: '' }, ''), false, '빈 이메일은 누구와도 일치하지 않는다')
})

test('AC-MCP-017 (1) 종료일 당일 23:00 KST — 대결자 G 는 d6 당사자', () => {
  const pm = buildProfileMap(users(), END_DAY_2300_KST)
  assert.equal(isParty(docs().d6, G, pm), true)
  assert.equal(decide(docs().d6, v.G, { view: VIEWS.DETAIL, profileMap: pm }), 'visible')
  assert.equal(decide(docs().d6, v.G, { view: VIEWS.INBOX, profileMap: pm }), 'visible')
})

test('AC-MCP-017 (2) 다음 날 05:00 KST(UTC 전날 20:00) — 부재 종료로 G 는 다시 가려짐', () => {
  const pm = buildProfileMap(users(), NEXT_DAY_0500_KST)
  assert.equal(decide(docs().d6, v.G, { view: VIEWS.DETAIL, profileMap: pm }), 'hidden')
})

test('AC-MCP-017 (3) E 의 isAbsent 가 false — G 는 가려짐', () => {
  const us = users().map(u => (u.email === 'e@f1.test' ? { ...u, isAbsent: false } : u))
  const pm = buildProfileMap(us, END_DAY_2300_KST)
  assert.equal(decide(docs().d6, v.G, { view: VIEWS.DETAIL, profileMap: pm }), 'hidden')
})

test('AC-MCP-017 (4) E 단계 승인으로 차례가 C 로 넘어감 — G 는 가려짐', () => {
  const d6 = docs().d6
  const moved = { ...d6, reviewSteps: [{ ...d6.reviewSteps[0], isApproved: true }, d6.reviewSteps[1]], currentApproverEmail: C }
  const pm = buildProfileMap(users(), END_DAY_2300_KST)
  assert.equal(decide(moved, v.G, { view: VIEWS.DETAIL, profileMap: pm }), 'hidden')
})

test('AC-MCP-018 — 남이 기안한 작성중 d3 은 B 에게 숨김, 기안자 C 에게는 보임', () => {
  const d3 = docs().d3
  assert.equal(decide(d3, v.B, { view: VIEWS.SEARCH }), 'hidden')
  assert.equal(decide(d3, v.B, { view: VIEWS.DETAIL }), 'hidden')
  assert.equal(decide(d3, v.C, { view: VIEWS.DETAIL }), 'visible')
})

test('작성중 판정은 기안자만 본다 — 결재선에 든 사람이라도 남의 작성중은 가린다', () => {
  const draft = { id: 'r', status: '작성중', drafterEmail: B, reviewSteps: [{ email: C }], disclosure: '공개' }
  assert.equal(isRestricted(draft, v.C), true)
  assert.equal(isRestricted(draft, v.B), false)
})

test('AC-MCP-019 — 대장·보존 만료·결번에서는 가린 문서가 자리표시가 된다', () => {
  const all = docs()
  for (const view of [VIEWS.REGISTER, VIEWS.RETENTION, VIEWS.GAPS]) {
    assert.equal(decide(all.d2, v.B2, { view }), 'placeholder', `d2 ${view}`)
    assert.equal(decide(all.d3, v.B2, { view }), 'placeholder', `d3 ${view}`)
    assert.equal(decide(all.d6, v.B2, { view }), 'placeholder', `d6 ${view}`)
    assert.equal(decide(all.d1, v.B2, { view }), 'visible', `d1 ${view}`)
    assert.equal(decide(all.d5, v.B2, { view }), 'visible', `d5 ${view}`)
  }
})

test('superadmin 도 당사자가 아니면 비공개 문서를 가린다(역할 예외 없음)', () => {
  assert.equal(decide(docs().d2, v.S, { view: VIEWS.SEARCH }), 'hidden')
})

test('알 수 없는 view 는 거부한다(조용히 visible 로 흘러가지 않게)', () => {
  assert.throws(() => decide(docs().d1, v.A, { view: 'nope' }), /view/)
  assert.throws(() => decide(docs().d1, v.A, {}), /view/)
})

test('시설 전체 읽기 권한·결재 권한 — 앱과 같은 기준', () => {
  assert.equal(hasFacilityWideRead(v.A), false)
  assert.equal(hasFacilityWideRead(v.B2), true)
  assert.equal(hasFacilityWideRead({ role: 'receiver' }), true)
  assert.equal(hasFacilityWideRead({ role: 'admin' }), true)
  assert.equal(canApprove(v.B2), false, 'canReceive 만으로는 결재 권한 없음')
  assert.equal(canApprove({ role: 'receiver' }), false)
  assert.equal(canApprove(v.B), true)
  assert.equal(canApprove(v.S), true)
})
