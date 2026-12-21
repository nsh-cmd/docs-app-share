// 앱 순수 로직 이식분(functions/mcp/shared/*) 단위 시험 — node:test
// 시각이 들어가는 판정은 시계(now)를 인자로 주입한다. 실행 환경 TZ 와 무관해야 한다(Cloud Functions 는 UTC).
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { A, C, E, G, users, docs } = require('./fixtures')

const { kstDateStr, kstMidnight, kstDaysBefore } = require('../../mcp/shared/kstDate')
const { isEffectivelyAbsent, buildProfileMap } = require('../../mcp/shared/absence')
const { isMyApprovalTurn, turnEmailsFor, CLOSED_STATUSES } = require('../../mcp/shared/approvalTurn')
const { kstYear, kstYearStart, docRetention, expiryBaseRange, RETENTION_CODES } = require('../../mcp/shared/retention')
const { detectGaps, buildGapRows, computeGapState, GAP_SERIES } = require('../../mcp/shared/numberGaps')

// AC-MCP-017 경계 시각
const END_DAY_2300_KST = Date.parse('2026-12-20T23:00:00+09:00')   // 종료일 당일 밤
const NEXT_DAY_0500_KST = Date.parse('2026-12-21T05:00:00+09:00')  // = 2026-12-20 20:00 UTC

test('kstDateStr — UTC 로는 전날이어도 한국 날짜를 돌려준다', () => {
  assert.equal(kstDateStr(NEXT_DAY_0500_KST), '2026-12-21')
  assert.equal(kstDateStr(END_DAY_2300_KST), '2026-12-20')
  assert.equal(kstDateStr(Date.parse('2027-01-01T00:30:00+09:00')), '2027-01-01')
})

test('kstMidnight — 한국 자정(+09:00) 시각을 만든다', () => {
  assert.equal(kstMidnight('2026-12-21').toISOString(), '2026-12-20T15:00:00.000Z')
})

test('kstDaysBefore — 한국 날짜 기준 n일 전 날짜 문자열', () => {
  assert.equal(kstDaysBefore(90, Date.parse('2026-12-11T01:00:00+09:00')), '2026-09-12')
  assert.equal(kstDaysBefore(0, NEXT_DAY_0500_KST), '2026-12-21')
})

test('isEffectivelyAbsent — 종료일 당일 23:00 KST 는 부재, 다음 날 05:00 KST 는 복귀', () => {
  const e = { isAbsent: true, delegateEmail: G, absentUntil: '2026-12-20' }
  assert.equal(isEffectivelyAbsent(e, END_DAY_2300_KST), true)
  assert.equal(isEffectivelyAbsent(e, NEXT_DAY_0500_KST), false)
})

test('isEffectivelyAbsent — isAbsent 가 없으면 부재 아님, 종료일이 없으면 무기한 부재', () => {
  assert.equal(isEffectivelyAbsent({ isAbsent: false, absentUntil: '2099-01-01' }, END_DAY_2300_KST), false)
  assert.equal(isEffectivelyAbsent(null, END_DAY_2300_KST), false)
  assert.equal(isEffectivelyAbsent({ isAbsent: true }, END_DAY_2300_KST), true)
})

test('buildProfileMap — 앱 MyDocs 와 같은 모양 {email: {isAbsent, delegateEmail}}', () => {
  const map = buildProfileMap(users(), END_DAY_2300_KST)
  assert.deepEqual(map[E], { isAbsent: true, delegateEmail: G })
  assert.deepEqual(map[A], { isAbsent: false, delegateEmail: '' })
  const later = buildProfileMap(users(), NEXT_DAY_0500_KST)
  assert.deepEqual(later[E], { isAbsent: false, delegateEmail: G })
})

test('isMyApprovalTurn — 대결자 G 는 부재 중인 E 의 차례에만 자기 차례', () => {
  const d6 = docs().d6
  assert.equal(isMyApprovalTurn(d6, G, buildProfileMap(users(), END_DAY_2300_KST)), true)
  assert.equal(isMyApprovalTurn(d6, G, buildProfileMap(users(), NEXT_DAY_0500_KST)), false)
  const passed = { ...d6, reviewSteps: [{ ...d6.reviewSteps[0], isApproved: true }, d6.reviewSteps[1]] }
  assert.equal(isMyApprovalTurn(passed, G, buildProfileMap(users(), END_DAY_2300_KST)), false)
  assert.equal(isMyApprovalTurn(passed, C, {}), true)
})

test('isMyApprovalTurn — 끝난 문서·작성중·검토 요청 없는 문서는 누구의 차례도 아님', () => {
  const d6 = docs().d6
  for (const status of CLOSED_STATUSES) assert.equal(isMyApprovalTurn({ ...d6, status }, E, {}), false)
  assert.equal(isMyApprovalTurn({ ...d6, status: '작성중' }, E, {}), false)
  assert.equal(isMyApprovalTurn({ ...d6, reviewRequestedAt: null }, E, {}), false)
  assert.equal(isMyApprovalTurn(d6, E, {}), true)
})

test('turnEmailsFor — 나 + 나를 대리인으로 둔 부재자, 30개에서 자른다', () => {
  const map = buildProfileMap(users(), END_DAY_2300_KST)
  assert.deepEqual(turnEmailsFor(G, map), [G, E])
  const many = {}
  for (let i = 0; i < 40; i++) many[`p${i}@x`] = { isAbsent: true, delegateEmail: G }
  const out = turnEmailsFor(G, many)
  assert.equal(out.length, 30)
  assert.equal(out[0], G)
})

test('retention — 한국 시간 연도·다음 해 기산·만료 상태 (UTC 런타임 안전)', () => {
  assert.equal(kstYear('2026-12-31T15:30:00.000Z'), 2027)
  assert.equal(kstYear(null), null)
  assert.equal(kstYearStart(2026).toISOString(), '2025-12-31T15:00:00.000Z')
  assert.ok(RETENTION_CODES.includes('PERM'))
  const r = docRetention({ docType: 'internal', retentionCode: '1', completedAt: '2025-03-01T00:00:00.000Z' }, 2026)
  assert.equal(r.expiryYear, 2026)
  assert.equal(r.state, 'expiringThisYear')
  assert.equal(docRetention({ docType: 'inbound', retentionCode: 'PERM', receiptDate: '2020-01-01' }, 2026).state, 'permanent')
  assert.equal(docRetention({ retentionCode: 'XX' }, 2026).state, 'unassigned')
  assert.deepEqual(expiryBaseRange('5', 2026), { from: null, to: 2022 })
  assert.equal(expiryBaseRange('PERM', 2026), null)
})

test('detectGaps — 1..카운터 중 아무도 쥐지 않은 번호, 작성중·중복·범위 밖·형식 오류 분리', () => {
  const found = detectGaps(5, [
    { id: 'x1', seq: 1, status: '완결' }, { id: 'x3', seq: 3, status: '작성중' },
    { id: 'x5a', seq: 5 }, { id: 'x5b', seq: 5 }, { id: 'x9', seq: 9 }, { id: 'xbad', seq: '2' }
  ])
  assert.deepEqual(found.gaps, [2, 4])
  assert.deepEqual(found.drafting.map(x => x.id), ['x3'])
  assert.deepEqual(found.duplicates, [{ seq: 5, ids: ['x5a', 'x5b'] }])
  assert.deepEqual(found.beyond.map(x => x.id), ['x9'])
  assert.deepEqual(found.invalid.map(x => x.id), ['xbad'])
})

test('buildGapRows — 연속 결번은 같은 기록 상태끼리 한 줄로 묶는다', () => {
  const rows = buildGapRows({ gaps: [4, 5, 7], drafting: [{ seq: 3, id: 'd3' }], records: {}, prefix: '일반' })
  assert.deepEqual(rows.map(r => r.label), ['일반-3', '일반-4~5', '일반-7'])
  assert.deepEqual(rows.map(r => r.kind), ['drafting', 'gap', 'gap'])
})

test('computeGapState — 고정 자료(AC-MCP-020): GEN 결번 4, d3 는 작성중, HR 은 1·2 결번', () => {
  const all = docs()
  const state = computeGapState({
    series: GAP_SERIES.INTERNAL, year: 2026,
    categories: [{ code: 'GEN', name: '일반' }, { code: 'HR', name: '인사' }],
    docs: [all.d1, all.d2, all.d3, all.d5, all.d6],
    records: [],
    counters: { GEN: 6, HR: 2 }
  })
  const gen = state.keys.find(k => k.seriesKey === 'GEN')
  const hr = state.keys.find(k => k.seriesKey === 'HR')
  assert.deepEqual(gen.rows.filter(r => r.kind === 'gap').flatMap(r => r.seqs), [4])
  assert.deepEqual(gen.rows.filter(r => r.kind === 'drafting').map(r => r.doc.id), ['d3'])
  assert.deepEqual(hr.rows.flatMap(r => r.seqs), [1, 2])
  assert.equal(gen.prefix, '일반')
})

test('computeGapState — 발송 머리글은 시설 이름 → 기안번호 앞부분 → "발송"', () => {
  const out = [{ id: 'o1', docNoCategory: 'OUTBOUND', docNoSeq: 1, docNoYear: 2026, draftNo: '예시빌리지-1', status: '발송완료' }]
  const named = computeGapState({ series: GAP_SERIES.OUTBOUND, year: 2026, facilityName: '예시', docs: out, records: [], counters: { OUTBOUND: 2 } })
  assert.equal(named.keys[0].prefix, '예시')
  const fromDoc = computeGapState({ series: GAP_SERIES.OUTBOUND, year: 2026, docs: out, records: [], counters: { OUTBOUND: 2 } })
  assert.equal(fromDoc.keys[0].prefix, '예시빌리지')
  const bare = computeGapState({ series: GAP_SERIES.OUTBOUND, year: 2026, docs: [], records: [], counters: { OUTBOUND: 1 } })
  assert.equal(bare.keys[0].prefix, '발송')
  assert.deepEqual(bare.keys[0].rows.flatMap(r => r.seqs), [1])
})

test('computeGapState — 카운터를 못 읽은 키(denied)는 결번을 지어내지 않는다', () => {
  const state = computeGapState({ series: GAP_SERIES.INBOUND, year: 2026, docs: [], records: [], counters: { INBOUND: { error: 'denied' } } })
  assert.equal(state.keys[0].counterError, 'denied')
  assert.deepEqual(state.keys[0].rows, [])
})
