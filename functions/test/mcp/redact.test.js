// 출력 허용 목록(functions/mcp/policy/redact.js) 단위 시험 — AC-MCP-019·020·021 의 출력 부분
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { viewers, docs } = require('./fixtures')
const { computeGapState, GAP_SERIES } = require('../../mcp/shared/numberGaps')
const { decide, VIEWS } = require('../../mcp/policy/scope')
const {
  redactDoc, pickAttachments, placeholderRow, pickCategories, pickGapRecord, redactGapState, toPlainBody, BODY_MAX, toIso
} = require('../../mcp/policy/redact')

const DRIVE_MARKERS = ['fileUrl', 'fileId', 'folderId', 'snapshotFileId', 'drive.google.com', 'docs.google.com', 'SECRET-']
const assertNoDriveIds = (value, label) => {
  const s = JSON.stringify(value)
  for (const m of DRIVE_MARKERS) assert.equal(s.includes(m), false, `${label}: '${m}' 가 출력에 있음`)
}

test('AC-MCP-021 — 첨부는 이름·형식·크기만, 드라이브 식별자 0건', () => {
  const list = pickAttachments(docs().d1.attachments)
  assert.deepEqual(list, [{ name: '붙임1.pdf', mimeType: 'application/pdf', size: 12345 }])
  assertNoDriveIds(list, 'pickAttachments')
})

test('AC-MCP-021 — 모든 view 의 문서 출력에 드라이브 식별자 0건, 첨부 개수 포함', () => {
  const d1 = docs().d1
  for (const view of Object.values(VIEWS)) {
    if (view === VIEWS.GAPS) continue
    const out = redactDoc(d1, view, { body: '<p>본문 <a href="https://drive.google.com/x">링크</a></p>' })
    assertNoDriveIds(out, view)
    assert.equal(out.id, 'd1', view)
  }
  const detail = redactDoc(d1, VIEWS.DETAIL, { body: '<p>본문</p>' })
  assert.equal(detail.attachmentCount, 1)
  assert.equal(detail.attachments.length, 1)
})

test('허용 목록 방식 — 문서에 모르는 필드가 새로 생겨도 출력에 나오지 않는다', () => {
  const doc = { ...docs().d1, someNewSecretField: 'LEAK-ME', snapshotFileId: 'SECRET-SNAP2', drafterEmail: 'a@f1.test' }
  for (const view of [VIEWS.SEARCH, VIEWS.INBOX, VIEWS.DETAIL, VIEWS.REGISTER, VIEWS.RETENTION]) {
    const s = JSON.stringify(redactDoc(doc, view, {}))
    assert.equal(s.includes('LEAK-ME'), false, view)
    assert.equal(s.includes('SECRET-'), false, view)
  }
})

test('상세 — 결재선은 정해 둔 칸만, 본문은 글자만 20,000자에서 자르고 잘림 표시', () => {
  const d2 = docs().d2
  const long = '<p>' + '가'.repeat(BODY_MAX + 50) + '</p>'
  const out = redactDoc(d2, VIEWS.DETAIL, { body: long })
  assert.equal(out.body.length, BODY_MAX)
  assert.equal(out.bodyTruncated, true)
  assert.deepEqual(Object.keys(out.reviewSteps[0]).sort(), ['isApproved', 'name'])
  const noBody = redactDoc(d2, VIEWS.DETAIL, {})
  assert.equal(noBody.body, null)
  assert.equal(noBody.bodyTruncated, false)
})

test('toPlainBody — 태그를 걷고 줄바꿈·기본 개체를 살린다', () => {
  assert.equal(toPlainBody('<p>가&amp;나</p><p>다&nbsp;라</p>'), '가&나\n다 라')
  assert.equal(toPlainBody(null), null)
})

test('AC-MCP-019 — 자리표시 행은 번호와 "열람 제한"만, 제목·기안자·ID 없음', () => {
  const d3 = docs().d3
  const row = placeholderRow(d3)
  assert.deepEqual(row, { number: '일반-3', restricted: true, note: '열람 제한' })
  const inbound = placeholderRow({ ...docs().d8, disclosure: '비공개' })
  assert.deepEqual(inbound, { number: '접수-8', restricted: true, note: '열람 제한' })
})

test('AC-MCP-019 — 대장 출력: 가린 문서는 자리표시, 응답 전체에 "d3-비밀제목" 0건', () => {
  const all = docs()
  const B2 = viewers().B2
  const rows = [all.d1, all.d2, all.d3, all.d5, all.d6].map(d =>
    decide(d, B2, { view: VIEWS.REGISTER }) === 'placeholder' ? placeholderRow(d) : redactDoc(d, VIEWS.REGISTER))
  const s = JSON.stringify(rows)
  assert.equal(s.includes('d3-비밀제목'), false)
  assert.equal(s.includes('d2-비공개공문'), false)
  assert.equal(rows[0].title, 'd1-공문')
  assert.equal(rows[3].title, 'd5-공문')
  assert.equal(rows.filter(r => r.restricted).length, 3)
})

test('보존 만료 행 — 보존 상태 계산값을 담는다', () => {
  const out = redactDoc(docs().d5, VIEWS.RETENTION, { nowYear: 2027 })
  assert.equal(out.retention.code, '1')
  assert.equal(out.retention.expiryYear, 2027)
  assert.equal(out.retention.state, 'expiringThisYear')
})

test('AC-MCP-020 — 분류는 code·name 만(retention 등 버림)', () => {
  const cats = pickCategories({ items: [{ code: 'GEN', name: '일반', retention: '5년', active: false }, { code: 'HR', name: '인사', retention: '10년' }], other: 'x' })
  assert.deepEqual(cats, [{ code: 'GEN', name: '일반' }, { code: 'HR', name: '인사' }])
  assert.deepEqual(pickCategories(null), [])
  assert.deepEqual(pickCategories({}), [])
})

test('AC-MCP-020 — 결번 기록은 번호·사유·기록 시각만(기록자 이메일 없음)', () => {
  const rec = { seq: 4, reason: '오발급', createdBy: 'admin@f1.test', createdByName: '관리', updatedBy: 'admin@f1.test',
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', history: [{ by: 'x@f1.test' }], facilityId: 'F1' }
  assert.deepEqual(pickGapRecord(rec), { seq: 4, reason: '오발급', recordedAt: '2026-11-02T00:00:00.000Z' })
  assert.equal(pickGapRecord(null), null)
})

test('AC-MCP-020 — 결번 결과: 전체 시리즈로 판정한 뒤 모든 하위 목록에서 가린 문서는 번호만', () => {
  const all = docs()
  const B2 = viewers().B2
  const seriesDocs = [all.d1, all.d2, all.d3, all.d5, all.d6,
    // 하위 목록용 — d3 를 본뜬 비공개(취소) 문서. 작성중이 아니라 drafting 에는 들지 않는다
    { ...all.d3, id: 'd3dup', docNoSeq: 1, status: '취소', disclosure: '비공개' },     // 중복(번호 1) — 가린 문서 섞임
    { ...all.d3, id: 'd3beyond', docNoSeq: 9, status: '취소', disclosure: '비공개' },  // 카운터 밖
    { ...all.d3, id: 'd3bad', docNoSeq: 'x', status: '취소', disclosure: '비공개' }]   // 형식 오류
  const records = [{ seriesKey: 'GEN', seq: 4, reason: '오발급', createdBy: 'admin@f1.test', createdAt: '2026-11-01T00:00:00.000Z' }]
  const state = computeGapState({
    series: GAP_SERIES.INTERNAL, year: 2026, categories: [{ code: 'GEN', name: '일반' }, { code: 'HR', name: '인사' }],
    docs: seriesDocs, records, counters: { GEN: 6, HR: 2 }
  })
  const byId = new Map(seriesDocs.map(d => [d.id, d]))
  const out = redactGapState(state, { isRestrictedId: (id) => decide(byId.get(id), B2, { view: VIEWS.GAPS }) === 'placeholder' })

  const gen = out.keys.find(k => k.seriesKey === 'GEN')
  // 판정은 가리기 전과 같다
  assert.deepEqual(gen.rows.filter(r => r.kind === 'gap').flatMap(r => r.seqs), [4])
  assert.deepEqual(gen.rows.filter(r => r.kind === 'drafting').map(r => r.seqs[0]), [3])
  assert.deepEqual(gen.rows.find(r => r.kind === 'drafting').doc, { seq: 3, restricted: true, note: '열람 제한' })
  assert.deepEqual(gen.duplicates, [{ seq: 1, ids: ['d1', ''] }])
  assert.deepEqual(gen.beyond, [{ seq: 9, restricted: true, note: '열람 제한' }])
  assert.deepEqual(gen.invalid, [{ seq: 'x', restricted: true, note: '열람 제한' }])
  assert.deepEqual(gen.rows.find(r => r.kind === 'gap').records, [{ seq: 4, reason: '오발급', recordedAt: '2026-11-01T00:00:00.000Z' }])
  const s = JSON.stringify(out)
  for (const leak of ['d3-비밀제목', '"d3"', 'd3dup', 'd3beyond', 'd3bad', 'admin@f1.test', '씨']) {
    assert.equal(s.includes(leak), false, `'${leak}' 가 결번 출력에 있음`)
  }
  assert.equal(out.keys.find(k => k.seriesKey === 'HR').summary.total, 2)
})

test('결번 결과 — 보이는 문서의 하위 목록 행은 허용 칸(id·seq·status·title·drafterName)만', () => {
  const state = computeGapState({ series: GAP_SERIES.INTERNAL, year: 2026, categories: [],
    docs: [{ id: 'z', docNoCategory: 'GEN', docNoSeq: 2, docNoYear: 2026, status: '작성중', title: 'Z', drafterName: '제트', drafterEmail: 'z@x' }],
    records: [], counters: { GEN: 2 } })
  const out = redactGapState(state, { isRestrictedId: () => false })
  assert.deepEqual(out.keys[0].rows.find(r => r.kind === 'drafting').doc, { id: 'z', seq: 2, status: '작성중', title: 'Z', drafterName: '제트' })
})

test('toIso — Firestore Timestamp·Date·{seconds}·밀리초를 ISO 로, 그 밖은 null', () => {
  const iso = '2026-12-11T00:00:00.000Z'
  const ms = Date.parse(iso)
  assert.equal(toIso({ toDate: () => new Date(ms) }), iso)
  assert.equal(toIso(new Date(ms)), iso)
  assert.equal(toIso({ seconds: ms / 1000, nanoseconds: 0 }), iso)
  assert.equal(toIso(ms), iso)
  assert.equal(toIso('2026-12-11'), '2026-12-11')
  assert.equal(toIso(null), null)
  assert.equal(toIso({ foo: 1 }), null)
  // 문서의 시각 칸이 Timestamp 여도 출력은 ISO 문자열, 객체 값은 버린다
  const out = redactDoc({ id: 't', submittedAt: { toDate: () => new Date(ms) }, title: { nested: 'x' } }, VIEWS.SEARCH)
  assert.equal(out.submittedAt, iso)
  assert.equal('title' in out, false)
})

test('redactDoc — 결번·모르는 view 는 거부(결번은 redactGapState 로)', () => {
  assert.throws(() => redactDoc(docs().d1, VIEWS.GAPS), /view/)
  assert.throws(() => redactDoc(docs().d1, 'nope'), /view/)
})
