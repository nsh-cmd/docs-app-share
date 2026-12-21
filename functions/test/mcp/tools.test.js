// 도구 6종 단위 시험 (SPEC-MCP-CONNECTOR-001 M5) — 가짜 사용자 자격 읽기(fakeReader)에 대고 도구를 직접 부른다.
// 확인: AC-MCP-015(1)·016·017·018·019·020·021·022·023 의 도구 부분 (조회 모양·가리기·건수·잘림·권한 없음·날짜 경계).
// 시험 파일은 TZ=UTC 와 TZ=Asia/Seoul 두 번 돌린다(B-timezone) — 날짜 경계는 +09:00 고정이라 결과가 같아야 한다.
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { createFakeReader } = require('./fakeReader')
const fx = require('./fixtures')

const searchDocuments = require('../../mcp/tools/searchDocuments')
const getDocument = require('../../mcp/tools/getDocument')
const approvalInbox = require('../../mcp/tools/approvalInbox')
const register = require('../../mcp/tools/register')
const numberGaps = require('../../mcp/tools/numberGaps')
const retentionExpiry = require('../../mcp/tools/retentionExpiry')
const { ToolArgError } = require('../../mcp/tools/common')

const NOW = Date.parse('2026-12-11T03:00:00.000Z') // 2026-12-11 12:00 KST
const ACC = {
  A: { uid: 'uA', email: fx.A, name: '에이', role: 'user', facilityId: 'F1', canReceive: false },
  B: { uid: 'uB', email: fx.B, name: '비', role: 'reviewer', facilityId: 'F1', canReceive: false },
  B2: { uid: 'uB2', email: fx.B2, name: '비투', role: 'user', facilityId: 'F1', canReceive: true },
  C: { uid: 'uC', email: fx.C, name: '씨', role: 'reviewer', facilityId: 'F1', canReceive: false },
  G: { uid: 'uG', email: fx.G, name: '지', role: 'reviewer', facilityId: 'F1', canReceive: false },
  S: { uid: 'uS', email: fx.S, name: '슈퍼', role: 'superadmin', facilityId: 'F1', canReceive: false }
}

// 고정 자료 + 검색용 등록일 + 다른 시설 문서 d4
const baseDocs = () => {
  const d = fx.docs()
  for (const k of Object.keys(d)) d[k].createdAt = '2026-12-01T00:00:00.000Z'
  d.d4 = { facilityId: 'F2', docType: 'internal', title: 'd4-다른시설공문', drafterEmail: 'o@f2.test', status: '완결', disclosure: '공개', createdAt: '2026-12-01T00:00:00.000Z' }
  return d
}
const userPaths = (over = {}) => {
  const p = {}
  fx.users().forEach((u, i) => { p[`users/u${i}`] = { ...u, facilityId: 'F1', ...(over[u.email] || {}) } })
  return p
}
const BASE_PATHS = () => ({
  'facilities/F1': { name: '에프원시설' },
  'documents/d1/content/main': { body: '<p>d1 본문 <a href="https://drive.google.com/file/d/SECRET-FILE">링크</a></p>' },
  'documents/d2/content/main': { body: '<p>d2 비공개 본문</p>' },
  'documents/d3/content/main': { body: '<p>d3 초안 본문</p>' },
  'documents/d6/content/main': { body: '<p>d6 본문</p>' },
  ...userPaths()
})
const setup = ({ docs = baseDocs(), paths = {}, deny } = {}) => createFakeReader({ docs, paths: { ...BASE_PATHS(), ...paths }, deny })
const ctxOf = (acc, reader, now = NOW) => ({ account: acc, reader, getIdToken: async () => `tok-${acc.uid}`, now: () => now })
const run = (tool, acc, reader, args = {}, now) => tool.run(args, ctxOf(acc, reader, now))
const ids = (list) => list.map(x => x.id).sort()
const filterOf = (call, field) => call.filters.filter(f => f.field === field)

// ───────────────────────── 문서 검색 ─────────────────────────

test('검색 — 기본 직원 A 는 배정 쿼리 + 내부·발송 기안 쿼리 두 개만, 시설 전체 쿼리 0건 (AC-MCP-023(1))', async () => {
  const rd = setup()
  const r = await run(searchDocuments, ACC.A, rd)
  const qs = rd.queries()
  assert.equal(qs.length, 2)
  assert.ok(qs.every(q => q.collection === 'documents' && filterOf(q, 'facilityId')[0]?.value === 'F1'))
  assert.ok(qs.some(q => filterOf(q, 'assigneeEmail')[0]?.value === fx.A))
  const drafted = qs.find(q => filterOf(q, 'drafterEmail').length)
  assert.deepEqual(filterOf(drafted, 'docType')[0], { field: 'docType', op: 'IN', value: ['internal', 'outbound'] })
  assert.equal(qs.filter(q => filterOf(q, 'createdAt').length).length, 0)
  assert.deepEqual(ids(r.documents), ['d1', 'd7'])
  assert.equal(r.truncated, false)
  assert.equal(r.count, 2)
  assert.ok(rd.calls.every(c => c.idToken === 'tok-uA'))
})

test('검색 — A 는 "공문" 검색에서 d2·d6(비공개, 당사자 아님)을 보지 못하고, C 는 d2 를 본다 (AC-MCP-016)', async () => {
  const a = await run(searchDocuments, ACC.A, setup(), { query: '공문' })
  assert.deepEqual(ids(a.documents), ['d1'])
  const c = await run(searchDocuments, ACC.C, setup(), { query: '공문' })
  assert.ok(ids(c.documents).includes('d2'))
  assert.ok(ids(c.documents).includes('d6'))
  assert.ok(!ids(c.documents).includes('d4'))
})

test('검색 — 남의 작성중 d3 은 B 에게 없고, 기안자 C 는 자기 d3 을 본다 (AC-MCP-018)', async () => {
  const b = await run(searchDocuments, ACC.B, setup(), {})
  assert.ok(!ids(b.documents).includes('d3'))
  assert.doesNotMatch(JSON.stringify(b), /d3-비밀제목/)
  const c = await run(searchDocuments, ACC.C, setup(), {})
  assert.ok(ids(c.documents).includes('d3'))
})

test('검색 — 시설 전체 쿼리는 기간 조건 + 등록일 내림차순 + 읽기 500 상한, 기간 없으면 하한이 90일 전 00:00 KST (AC-MCP-023(5))', async () => {
  const rd = setup()
  const r = await run(searchDocuments, ACC.B2, rd, {})
  const q = rd.queries()[0]
  assert.equal(rd.queries().length, 1)
  assert.equal(q.limit, 500)
  const lo = filterOf(q, 'createdAt').find(f => f.op === 'GREATER_THAN_OR_EQUAL')
  const hi = filterOf(q, 'createdAt').find(f => f.op === 'LESS_THAN')
  assert.equal(lo.value, new Date('2026-09-12T00:00:00+09:00').toISOString())
  assert.equal(hi.value, new Date('2026-12-12T00:00:00+09:00').toISOString())
  assert.deepEqual(r.period, { dateFrom: '2026-09-12', dateTo: '2026-12-11' })
})

test('검색 — 366일은 되고 367일은 하위 쿼리 없이 인자 오류 (AC-MCP-023(5))', async () => {
  const ok = setup()
  await run(searchDocuments, ACC.B2, ok, { dateFrom: '2025-12-11', dateTo: '2026-12-11' })
  assert.equal(ok.queries().length, 1)
  const bad = setup()
  await assert.rejects(run(searchDocuments, ACC.B2, bad, { dateFrom: '2025-12-10', dateTo: '2026-12-11' }), ToolArgError)
  assert.equal(bad.calls.length, 0)
  await assert.rejects(run(searchDocuments, ACC.B2, setup(), { dateFrom: '2026-02-30' }), ToolArgError)
  await assert.rejects(run(searchDocuments, ACC.B2, setup(), { dateFrom: '2026-12-11', dateTo: '2026-12-01' }), ToolArgError)
})

test('검색 — 기간 안 600건 시설은 읽기 500건에서 멈추고 30건 + 잘림 (AC-MCP-023(5)·(3))', async () => {
  const docs = {}
  for (let i = 0; i < 600; i++) {
    docs[`m${i}`] = { facilityId: 'F1', docType: 'internal', title: `공문${i}`, drafterEmail: fx.B, status: '완결', disclosure: '공개', createdAt: new Date(Date.parse('2026-11-01T00:00:00Z') + i * 60000).toISOString() }
  }
  const rd = setup({ docs })
  const r = await run(searchDocuments, ACC.B2, rd, {})
  assert.equal(rd.queries()[0].returned, 500)
  assert.equal(r.documents.length, 30)
  assert.equal(r.count, 30)
  assert.equal(r.truncated, true)
})

test('검색 — 30건·잘림은 가린 뒤에 센다: 숨김 문서는 빈자리를 만들지 않는다 (AC-MCP-023(3))', async () => {
  const mk = (hidden, visible) => {
    const docs = {}
    const t0 = Date.parse('2026-11-01T00:00:00Z')
    for (let i = 0; i < visible; i++) docs[`v${i}`] = { facilityId: 'F1', docType: 'internal', title: `보임${i}`, drafterEmail: fx.B, status: '완결', disclosure: '공개', createdAt: new Date(t0 + i * 60000).toISOString() }
    for (let i = 0; i < hidden; i++) docs[`h${i}`] = { facilityId: 'F1', docType: 'internal', title: `숨김${i}`, drafterEmail: fx.B, status: '결재중', disclosure: '비공개', createdAt: new Date(t0 + 86400000 + i * 60000).toISOString() }
    return docs
  }
  const r1 = await run(searchDocuments, ACC.B2, setup({ docs: mk(20, 25) }), {})
  assert.equal(r1.documents.length, 25)
  assert.equal(r1.truncated, false)
  assert.ok(r1.documents.every(d => d.title.startsWith('보임')))
  const r2 = await run(searchDocuments, ACC.B2, setup({ docs: mk(20, 31) }), {})
  assert.equal(r2.documents.length, 30)
  assert.equal(r2.truncated, true)
  assert.ok(r2.documents.every(d => d.title.startsWith('보임')))
})

test('검색 — 취소·포털도착 문서는 빠지고, inbound 유형 거르기는 docType 없는 옛 수신을 남긴다', async () => {
  const docs = baseDocs()
  docs.x1 = { facilityId: 'F1', docType: 'internal', title: '취소된공문', drafterEmail: fx.B, status: '취소', disclosure: '공개', createdAt: '2026-12-01T00:00:00.000Z' }
  docs.x2 = { facilityId: 'F1', title: '포털공문', status: '포털도착', createdAt: '2026-12-01T00:00:00.000Z' }
  docs.x3 = { facilityId: 'F1', title: '옛수신', status: '완료', receiptNo: '접수-9', createdAt: '2026-12-01T00:00:00.000Z' }
  const r = await run(searchDocuments, ACC.B2, setup({ docs }), {})
  assert.ok(!ids(r.documents).includes('x1') && !ids(r.documents).includes('x2'))
  const inb = await run(searchDocuments, ACC.B2, setup({ docs }), { docType: 'inbound' })
  assert.deepEqual(ids(inb.documents), ['d7', 'd8', 'x3'])
})

test('검색 — 시설 전체 직원의 번호 검색은 기간 밖 문서도 번호 등호 쿼리로 찾는다 (앱 ER-024)', async () => {
  const docs = baseDocs()
  docs.old = { facilityId: 'F1', title: '옛날수신', status: '완료', receiptNo: '20250101-001', createdAt: '2025-01-01T00:00:00.000Z' }
  const rd = setup({ docs })
  const r = await run(searchDocuments, ACC.B2, rd, { query: '20250101-001' })
  assert.deepEqual(ids(r.documents), ['old'])
  assert.ok(rd.queries().every(q => filterOf(q, 'facilityId')[0].value === 'F1'))
})

test('검색 — superadmin 도 자기 시설(F1) 조건만, 다른 시설 문서 0건 (AC-MCP-022)', async () => {
  const rd = setup()
  const r = await run(searchDocuments, ACC.S, rd, { query: '공문' })
  assert.ok(rd.queries().every(q => filterOf(q, 'facilityId')[0].value === 'F1'))
  assert.ok(!ids(r.documents).includes('d4'))
  assert.doesNotMatch(JSON.stringify(r), /d4-다른시설/)
})

test('검색 — 입력 정의에 시설·경로 인자가 없고, 알 수 없는 인자는 받지 않는다', async () => {
  const props = Object.keys(searchDocuments.inputSchema.properties)
  assert.ok(props.every(p => !/facility|path|collection|storage/i.test(p)), props.join(','))
  assert.equal(searchDocuments.inputSchema.additionalProperties, false)
  await assert.rejects(run(searchDocuments, ACC.B2, setup(), { query: 'x'.repeat(201) }), ToolArgError)
})

// ───────────────────────── 문서 상세 ─────────────────────────

const NOT_FOUND = (r) => JSON.stringify(r)

test('상세 — 규칙 거부(d8)·숨김(d2·d6)은 없는 ID 와 같은 응답 (AC-MCP-015(1)·016)', async () => {
  const deny = (c) => c.kind === 'get' && c.idToken === 'tok-uA' && c.path === 'documents/d8'
  const none = await run(getDocument, ACC.A, setup({ deny }), { id: 'nope' })
  assert.equal(none.found, false)
  for (const id of ['d8', 'd2', 'd6']) {
    const r = await run(getDocument, ACC.A, setup({ deny }), { id })
    assert.equal(NOT_FOUND(r), NOT_FOUND(none), id)
  }
})

test('상세 — 당사자 C 는 d2 를 본문(글자만)·결재선과 함께 본다, 남의 작성중 d3 은 B 에게 없음 (AC-MCP-016·018)', async () => {
  const c = await run(getDocument, ACC.C, setup(), { id: 'd2' })
  assert.equal(c.found, true)
  assert.equal(c.document.id, 'd2')
  assert.equal(c.document.body, 'd2 비공개 본문')
  assert.equal(c.document.reviewSteps.length, 1)
  const none = await run(getDocument, ACC.B, setup(), { id: 'nope' })
  const b3 = await run(getDocument, ACC.B, setup(), { id: 'd3' })
  assert.equal(JSON.stringify(b3), JSON.stringify(none))
  const c3 = await run(getDocument, ACC.C, setup(), { id: 'd3' })
  assert.equal(c3.document.title, 'd3-비밀제목')
})

test('상세 — 첨부는 이름·형식·크기·개수만, 드라이브 식별자 0건 (AC-MCP-021)', async () => {
  const rd = setup()
  const r = await run(getDocument, ACC.A, rd, { id: 'd1' })
  assert.deepEqual(r.document.attachments, [{ name: '붙임1.pdf', mimeType: 'application/pdf', size: 12345 }])
  assert.equal(r.document.attachmentCount, 1)
  assert.doesNotMatch(JSON.stringify(r), /SECRET|fileUrl|fileId|folderId|snapshotFileId|drive\.google\.com|docs\.google\.com/)
  assert.deepEqual(rd.gets().map(g => g.path), ['documents/d1', 'documents/d1/content/main'])
})

test('상세 — 수신 문서는 본문을 읽지 않고, 다른 시설 문서(d4)는 superadmin 에게도 없는 문서 (AC-MCP-022)', async () => {
  const rd = setup()
  const r = await run(getDocument, ACC.A, rd, { id: 'd7' })
  assert.equal(r.found, true)
  assert.equal(r.document.body, null)
  assert.deepEqual(rd.gets().map(g => g.path), ['documents/d7'])
  const none = await run(getDocument, ACC.S, setup(), { id: 'nope' })
  const s = await run(getDocument, ACC.S, setup(), { id: 'd4' })
  assert.equal(JSON.stringify(s), JSON.stringify(none))
})

test('상세 — 문서 ID 에 경로 문자(/ 등)를 넣으면 하위 읽기 없이 인자 오류', async () => {
  for (const id of ['d1/content/main', '../users/uA', '', 'a'.repeat(200)]) {
    const rd = setup()
    await assert.rejects(run(getDocument, ACC.A, rd, { id }), ToolArgError, id)
    assert.equal(rd.calls.length, 0)
  }
})

// AC-MCP-017 — 부재자 E(종료일 12-20)·대결자 G
const E_STEP_APPROVED = () => {
  const docs = baseDocs()
  docs.d6.reviewSteps[0].isApproved = true
  docs.d6.currentApproverEmail = fx.C
  return docs
}
const CASES = [
  { name: '(1) 종료일 당일 23:00 KST', now: Date.parse('2026-12-20T23:00:00+09:00'), sees: true },
  { name: '(2) 다음 날 05:00 KST(= 전날 20:00 UTC)', now: Date.parse('2026-12-21T05:00:00+09:00'), sees: false },
  { name: '(3) E 의 isAbsent=false', now: Date.parse('2026-12-20T23:00:00+09:00'), sees: false, paths: userPaths({ [fx.E]: { isAbsent: false } }) },
  { name: '(4) E 단계 승인 → 차례 C', now: Date.parse('2026-12-20T23:00:00+09:00'), sees: false, docs: E_STEP_APPROVED() }
]
for (const k of CASES) {
  test(`대결 — G 의 결재함·상세(d6) ${k.name} (AC-MCP-017)`, async () => {
    const inbox = await run(approvalInbox, ACC.G, setup({ docs: k.docs, paths: k.paths }), {}, k.now)
    assert.equal(ids(inbox.documents).includes('d6'), k.sees)
    const detail = await run(getDocument, ACC.G, setup({ docs: k.docs, paths: k.paths }), { id: 'd6' }, k.now)
    assert.equal(detail.found, k.sees)
  })
}

// ───────────────────────── 내 결재함 ─────────────────────────

test('결재함 — 기본 직원 A·접수 담당 B2 는 쿼리 0건·빈 결과 (AC-MCP-023(1)·(3))', async () => {
  for (const acc of [ACC.A, ACC.B2]) {
    const rd = setup()
    const r = await run(approvalInbox, acc, rd)
    assert.deepEqual(r.documents, [])
    assert.equal(r.count, 0)
    assert.equal(rd.calls.length, 0, acc.uid)
  }
})

test('결재함 — C 는 자기 차례 d2 를 받고 차례 아닌 d6 은 없다; 쿼리는 users(시설) + 유형별 차례 쿼리 (AC-MCP-016)', async () => {
  const rd = setup()
  const r = await run(approvalInbox, ACC.C, rd)
  assert.deepEqual(ids(r.documents), ['d2'])
  const [users, ...docQs] = rd.queries()
  assert.equal(users.collection, 'users')
  assert.deepEqual(users.filters, [{ field: 'facilityId', op: 'EQUAL', value: 'F1' }])
  assert.deepEqual(docQs.map(q => filterOf(q, 'docType')[0].value).sort(), ['internal', 'outbound'])
  assert.ok(docQs.every(q => filterOf(q, 'currentApproverEmail')[0].op === 'IN' && filterOf(q, 'facilityId')[0].value === 'F1'))
})

test('결재함 — 50건 상한과 잘림', async () => {
  const docs = {}
  for (let i = 0; i < 55; i++) {
    docs[`t${i}`] = { facilityId: 'F1', docType: 'internal', title: `차례${i}`, drafterEmail: fx.B, status: '결재중', disclosure: '공개',
      reviewSteps: [{ email: fx.C, isApproved: false }], currentApproverEmail: fx.C, reviewRequestedAt: new Date(Date.parse('2026-12-01T00:00:00Z') + i * 1000).toISOString() }
  }
  const r = await run(approvalInbox, ACC.C, setup({ docs }))
  assert.equal(r.documents.length, 50)
  assert.equal(r.truncated, true)
})

// ───────────────────────── 대장 ─────────────────────────

test('내부 대장 — B2(시설 전체)는 d1·d5 정상 행, d2·d3·d6 은 번호+열람 제한 자리표시 (AC-MCP-019)', async () => {
  const rd = setup()
  const r = await run(register, ACC.B2, rd, { register: 'internal', year: 2026 })
  const q = rd.queries()[0]
  assert.equal(rd.queries().length, 1)
  assert.deepEqual(q.filters.map(f => f.field).sort(), ['docType', 'facilityId'])
  const normal = r.rows.filter(x => !x.restricted)
  const ph = r.rows.filter(x => x.restricted)
  assert.deepEqual(ids(normal), ['d1', 'd5'])
  assert.deepEqual(ph.map(x => x.number).sort(), ['일반-2', '일반-3', '일반-6'])
  for (const p of ph) assert.deepEqual(Object.keys(p).sort(), ['note', 'number', 'restricted'])
  const s = JSON.stringify(r)
  assert.doesNotMatch(s, /d3-비밀제목|d2-비공개공문|d6-대결공문/)
  assert.equal(r.count, 5)
})

test('내부 대장 — 기본 직원 A 는 drafterEmail 조건으로 d1 만, 수신 대장은 assigneeEmail 조건으로 d7 만 (AC-MCP-023(1))', async () => {
  const rd = setup()
  const r = await run(register, ACC.A, rd, { register: 'internal', year: 2026 })
  assert.equal(filterOf(rd.queries()[0], 'drafterEmail')[0].value, fx.A)
  assert.deepEqual(ids(r.rows), ['d1'])
  const rd2 = setup()
  const inb = await run(register, ACC.A, rd2, { register: 'inbound', dateFrom: '2026-01-01', dateTo: '2026-12-11' })
  assert.equal(filterOf(rd2.queries()[0], 'assigneeEmail')[0].value, fx.A)
  assert.deepEqual(ids(inb.rows), ['d7'])
})

test('수신 대장 — dateTo=오늘이면 오늘 23:30 KST 접수 문서가 들어온다(UTC 런타임에서도) (AC-MCP-023(4))', async () => {
  const docs = baseDocs()
  docs.late = { facilityId: 'F1', docType: 'inbound', title: '늦은접수', status: '접수', receiptNo: '20261211-009', receiptDate: '2026-12-11T14:30:00.000Z' }
  const now = Date.parse('2026-12-11T14:45:00.000Z') // 23:45 KST
  const rd = setup({ docs })
  const r = await run(register, ACC.B2, rd, { register: 'inbound', dateTo: '2026-12-11' }, now)
  assert.ok(ids(r.rows).includes('late'))
  const q = rd.queries()[0]
  assert.equal(filterOf(q, 'receiptDate').find(f => f.op === 'LESS_THAN').value, new Date('2026-12-12T00:00:00+09:00').toISOString())
  assert.equal(q.limit, 201)
})

test('수신 대장 — 367일 기간은 인자 오류, 결재 유형 문서는 섞이지 않는다', async () => {
  const bad = setup()
  await assert.rejects(run(register, ACC.B2, bad, { register: 'inbound', dateFrom: '2025-01-01', dateTo: '2026-01-02' }), ToolArgError)
  assert.equal(bad.calls.length, 0)
  const docs = baseDocs()
  docs.d1.receiptDate = '2026-04-03T00:00:00.000Z'
  const r = await run(register, ACC.B2, setup({ docs }), { register: 'inbound', dateFrom: '2026-01-01', dateTo: '2026-12-11' })
  assert.deepEqual(ids(r.rows), ['d7', 'd8'])
})

test('발송 대장 — docType outbound 쿼리, 200건 상한과 잘림', async () => {
  const docs = {}
  for (let i = 1; i <= 205; i++) docs[`o${i}`] = { facilityId: 'F1', docType: 'outbound', title: `발송${i}`, drafterEmail: fx.B, status: '발송완료', disclosure: '공개', draftNo: `에프원시설-${i}`, docNoYear: 2026, docNoCategory: 'OUTBOUND', docNoSeq: i }
  const rd = setup({ docs })
  const r = await run(register, ACC.B2, rd, { register: 'outbound', year: 2026 })
  assert.equal(filterOf(rd.queries()[0], 'docType')[0].value, 'outbound')
  assert.equal(r.rows.length, 200)
  assert.equal(r.truncated, true)
  assert.equal(r.rows[0].draftNo, '에프원시설-1')
})

test('대장 — register 인자가 없거나 틀리면 인자 오류', async () => {
  await assert.rejects(run(register, ACC.B2, setup(), {}), ToolArgError)
  await assert.rejects(run(register, ACC.B2, setup(), { register: 'documents' }), ToolArgError)
  await assert.rejects(run(register, ACC.B2, setup(), { register: 'internal', year: 26 }), ToolArgError)
})

// ───────────────────────── 결번 ─────────────────────────

const gapPaths = () => ({
  'facilities/F1/settings/categories': { items: [{ code: 'GEN', name: '일반', retention: '5', active: true }, { code: 'HR', name: '인사', retention: '10', active: false }] },
  'counters/F1_GEN_2026': { seq: 6 },
  'counters/F1_HR_2026': { seq: 2 }
})

test('결번 — 기본 직원 A 는 "권한 없음", 하위 조회 0건 (AC-MCP-023(2))', async () => {
  const rd = setup()
  const r = await run(numberGaps, ACC.A, rd, { series: 'internal', year: 2026 })
  assert.deepEqual(r, { allowed: false, message: '권한 없음' })
  assert.equal(rd.calls.length, 0)
})

test('결번 — 번호 3(작성중 d3)은 결번 아님, 4 는 결번, HR 1·2 결번; d3 의 제목·기안자·ID 없음 (AC-MCP-020)', async () => {
  const docs = baseDocs()
  docs.d6.status = '작성중' // drafting 하위 목록에도 가린 문서가 들도록
  const paths = { ...gapPaths(), 'numberGaps/g1': { facilityId: 'F1', series: 'internal', year: 2026, seriesKey: 'GEN', seq: 4, reason: '오기', recordedByEmail: 'x@f1.test', recordedByName: '기록자' } }
  const rd = setup({ docs, paths })
  const r = await run(numberGaps, ACC.B2, rd, { series: 'internal', year: 2026 })
  const gen = r.keys.find(k => k.seriesKey === 'GEN')
  const hr = r.keys.find(k => k.seriesKey === 'HR')
  const gapSeqs = (k) => k.rows.filter(x => x.kind !== 'drafting').flatMap(x => x.seqs)
  assert.deepEqual(gapSeqs(gen), [4])
  assert.deepEqual(gapSeqs(hr), [1, 2])
  const s = JSON.stringify(r)
  assert.doesNotMatch(s, /d3-비밀제목|"d3"|recordedBy|x@f1\.test|retention/)
  assert.ok(gen.drafting.some(e => e.seq === 3 && e.restricted === true))
  assert.equal(r.series, 'internal')
  assert.equal(r.year, 2026)
  // 하위 조회: 설정은 categories 하나, 카운터는 키마다
  const gets = rd.gets().map(g => g.path).sort()
  assert.deepEqual(gets, ['counters/F1_GEN_2026', 'counters/F1_HR_2026', 'facilities/F1/settings/categories'])
  const qs = rd.queries()
  assert.ok(qs.every(q => filterOf(q, 'facilityId')[0].value === 'F1'))
  assert.deepEqual(qs.map(q => q.collection).sort(), ['documents', 'numberGaps'])
})

test('결번 — 발송 시리즈 번호 머리는 시설 마스터 이름, orgInfo 경로는 읽지 않는다 (AC-MCP-022)', async () => {
  const docs = { o1: { facilityId: 'F1', docType: 'outbound', title: '발송1', drafterEmail: fx.B, status: '발송완료', disclosure: '공개', draftNo: 'X-1', docNoCategory: 'OUTBOUND', docNoYear: 2026, docNoSeq: 1 } }
  const rd = setup({ docs, paths: { 'counters/F1_OUTBOUND_2026': { seq: 3 } } })
  const r = await run(numberGaps, ACC.B, rd, { series: 'outbound', year: 2026 })
  assert.equal(r.keys[0].prefix, '에프원시설')
  assert.deepEqual(r.keys[0].rows.flatMap(x => x.seqs), [2, 3])
  assert.ok(rd.gets().every(g => !/settings\/(?!categories)|private/.test(g.path)))
  const dq = rd.queries().find(q => q.collection === 'documents')
  assert.deepEqual(dq.filters.map(f => [f.field, f.value]), [['facilityId', 'F1'], ['docNoCategory', 'OUTBOUND'], ['docNoYear', 2026]])
})

test('결번 — 접수 시리즈 쿼리 모양 (inboundYear)', async () => {
  const rd = setup({ paths: { 'counters/F1_INBOUND_2026': { seq: 0 } } })
  await run(numberGaps, ACC.B2, rd, { series: 'inbound', year: 2026 })
  const dq = rd.queries().find(q => q.collection === 'documents')
  assert.deepEqual(dq.filters.map(f => [f.field, f.value]), [['facilityId', 'F1'], ['inboundYear', 2026]])
})

// ───────────────────────── 보존 만료 ─────────────────────────

const retentionDocs = () => ({
  ...baseDocs(),
  r1: { facilityId: 'F1', docType: 'internal', title: '만료공문', drafterEmail: fx.B, status: '완결', disclosure: '공개', draftNo: '일반-11', retentionCode: '1', completedAt: '2024-06-01T00:00:00.000Z' },
  r2: { facilityId: 'F1', docType: 'internal', title: 'r2-비밀만료', drafterEmail: fx.B, status: '완결', disclosure: '비공개', draftNo: '일반-12', retentionCode: '3', completedAt: '2022-03-01T00:00:00.000Z' },
  r3: { facilityId: 'F1', title: '옛수신만료', status: '완료', receiptNo: '20250301-001', retentionCode: '1', receiptDate: '2025-03-01T00:00:00.000Z' },
  r4: { facilityId: 'F1', docType: 'outbound', title: '발송만료', drafterEmail: fx.B, status: '발송완료', disclosure: '공개', draftNo: '에프원시설-1', retentionCode: '1', completedAt: '2025-12-31T15:30:00.000Z' }
})

test('보존 만료 — 기본 직원 A 는 "권한 없음", 하위 조회 0건 (AC-MCP-023(2))', async () => {
  const rd = setup()
  assert.deepEqual(await run(retentionExpiry, ACC.A, rd, { year: 2026 }), { allowed: false, message: '권한 없음' })
  assert.equal(rd.calls.length, 0)
})

test('보존 만료 — 2026 누적: r1·r3 정상, r2 자리표시, r4(완결 2026-01-01 00:30 KST → 2027 만료)는 없음 (AC-MCP-019)', async () => {
  const rd = setup({ docs: retentionDocs() })
  const r = await run(retentionExpiry, ACC.B2, rd, { year: 2026 })
  const normal = r.rows.filter(x => !x.restricted)
  assert.deepEqual(ids(normal), ['r1', 'r3'])
  assert.deepEqual(r.rows.filter(x => x.restricted), [{ number: '일반-12', restricted: true, note: '열람 제한' }])
  assert.equal(normal.find(x => x.id === 'r3').retention.state, 'expiringThisYear')
  assert.equal(normal.find(x => x.id === 'r1').retention.state, 'expired')
  assert.doesNotMatch(JSON.stringify(r), /r2-비밀만료/)
  // 코드 5개(년 단위) × (내부·발송·수신) = 15 쿼리, 모두 F1
  assert.equal(rd.queries().length, 15)
  assert.ok(rd.queries().every(q => filterOf(q, 'facilityId')[0].value === 'F1'))
  assert.equal(r.count, 3)
})

test('보존 만료 — 대장 하나만(register=inbound), 해당 연도만(cumulative=false)', async () => {
  const rd = setup({ docs: retentionDocs() })
  const r = await run(retentionExpiry, ACC.B2, rd, { year: 2026, register: 'inbound', cumulative: false })
  assert.equal(rd.queries().length, 5)
  assert.deepEqual(ids(r.rows), ['r3'])
  await assert.rejects(run(retentionExpiry, ACC.B2, setup(), { year: 2026, cumulative: 'yes' }), ToolArgError)
})

// ───────────────────────── 공통 ─────────────────────────

test('도구 6개 — 이름·제목·설명·입력 정의가 있고 입력에 시설·경로 인자가 없다 (AC-MCP-014)', () => {
  const tools = [searchDocuments, getDocument, approvalInbox, register, numberGaps, retentionExpiry]
  assert.deepEqual(tools.map(t => t.name).sort(), ['approval_inbox', 'get_document', 'get_register', 'number_gaps', 'retention_expiry', 'search_documents'])
  for (const t of tools) {
    assert.ok(t.title && t.description, t.name)
    assert.equal(t.inputSchema.type, 'object')
    assert.equal(t.inputSchema.additionalProperties, false)
    assert.ok(Object.keys(t.inputSchema.properties || {}).every(p => !/facility|path|collection|storage|uid|email/i.test(p)), t.name)
    assert.equal(typeof t.run, 'function')
  }
})
