// 사용자 자격 Firestore REST 읽기(functions/mcp/data/firestoreRest.js) 단위 시험 — REQ-MCP-010·016·020, AC-MCP-010·015·022 의 부분
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { fakeIdToken, recordingFetch } = require('./jwt')
const { createFirestoreReader, assertReadablePath, isIdTokenShape, decodeValue, encodeValue, FirestoreRestError } = require('../../mcp/data/firestoreRest')

const BASE = 'http://127.0.0.1:8080/v1/projects/demo-mcp/databases/(default)/documents'
const env = Object.freeze({ projectId: 'demo-mcp', firestoreDocumentsUrl: BASE })
const ID_TOKEN = fakeIdToken({ sub: 'uA', email: 'a@f1.test' })
const MCP_TOKEN = 'mcp_at_' + 'q'.repeat(43)

const docResponse = (name, fields) => ({ name: `projects/demo-mcp/databases/(default)/documents/${name}`, fields })

test('문서 읽기 — 환경 표 주소 + 사용자 ID 토큰 Bearer 로만 부른다', async () => {
  const f = recordingFetch(() => ({ body: docResponse('documents/d1', { title: { stringValue: 'd1-공문' } }) }))
  const r = createFirestoreReader({ env, fetchImpl: f })
  const d = await r.getDocument(ID_TOKEN, 'documents/d1')
  assert.deepEqual(d, { id: 'd1', path: 'documents/d1', data: { title: 'd1-공문' } })
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].url, `${BASE}/documents/d1`)
  assert.equal(f.calls[0].init.method, 'GET')
  assert.equal(f.calls[0].init.headers.Authorization, `Bearer ${ID_TOKEN}`)
})

test('규칙 거부(403)와 없는 문서(404)는 똑같이 null — "존재하지 않음"과 같은 응답 (AC-MCP-015(1))', async () => {
  for (const status of [403, 404]) {
    const r = createFirestoreReader({ env, fetchImpl: recordingFetch(() => ({ status, body: { error: { status: 'X' } } })) })
    assert.equal(await r.getDocument(ID_TOKEN, 'documents/d8'), null)
  }
  const r = createFirestoreReader({ env, fetchImpl: recordingFetch(() => ({ status: 500, body: {} })) })
  await assert.rejects(r.getDocument(ID_TOKEN, 'documents/d8'), (e) => e instanceof FirestoreRestError && e.code === 'HTTP_ERROR' && e.status === 500)
})

test('ID 토큰 모양이 아닌 값(MCP 불투명 토큰·에뮬레이터 owner 우회 값)은 하위 호출 전에 막는다 (AC-MCP-010)', async () => {
  const f = recordingFetch(() => ({ body: {} }))
  const r = createFirestoreReader({ env, fetchImpl: f })
  for (const bad of [MCP_TOKEN, 'owner', '', undefined, 'a.b', 'Bearer x.y.z', 'a.b.c d']) {
    await assert.rejects(r.getDocument(bad, 'documents/d1'), (e) => e.code === 'BAD_ID_TOKEN')
    await assert.rejects(r.runQuery(bad, { from: [{ collectionId: 'documents' }] }), (e) => e.code === 'BAD_ID_TOKEN')
  }
  assert.equal(f.calls.length, 0)
  assert.equal(isIdTokenShape(ID_TOKEN), true)
  assert.equal(isIdTokenShape(MCP_TOKEN), false)
})

test('서명 없는 토큰(헤더.본문.)은 에뮬레이터 환경에서만 받는다 — Auth 에뮬레이터 토큰 모양', async () => {
  const unsigned = ID_TOKEN.replace(/\.sig$/, '.')
  const f = recordingFetch(() => ({ body: docResponse('documents/d1', {}) }))
  await assert.rejects(createFirestoreReader({ env, fetchImpl: f }).getDocument(unsigned, 'documents/d1'), (e) => e.code === 'BAD_ID_TOKEN')
  assert.equal(f.calls.length, 0)
  const emu = createFirestoreReader({ env: { ...env, isEmulator: true }, fetchImpl: f })
  assert.equal((await emu.getDocument(unsigned, 'documents/d1')).id, 'd1')
  for (const bad of [MCP_TOKEN, 'owner', 'a.b']) await assert.rejects(emu.getDocument(bad, 'documents/d1'), (e) => e.code === 'BAD_ID_TOKEN')
  assert.equal(f.calls.length, 1)
  assert.equal(isIdTokenShape(unsigned), false)
  assert.equal(isIdTokenShape(unsigned, { emulator: true }), true)
})

test('읽을 수 있는 경로만 — settings 는 시설 categories 하나, private·전역 settings·그 밖 컬렉션은 거부 (REQ-MCP-020)', async () => {
  const ok = ['documents/d1', 'documents/d1/content/main', 'users/uA', 'facilities/F1', 'facilities/F1/settings/categories', 'counters/F1_GEN_2026', 'numberGaps/g1']
  for (const p of ok) assert.doesNotThrow(() => assertReadablePath(p), p)
  const bad = ['settings/orgInfo', 'settings/driveOauth', 'facilities/F1/settings/orgInfo', 'facilities/F1/settings/retention',
    'facilities/F1/private/driveAuth', 'mcpTokens/x', 'pdfArchives/d1', 'signatures/uA', 'documents/d1/auditLog/l1',
    'documents/../settings/orgInfo', 'documents//d1', '/documents/d1', 'documents/d1/', 'documents', 'documents/d1/content',
    'documents/__x__', 'documents/d 1', 'facilities/F1/settings/categories/extra/y']
  const f = recordingFetch(() => ({ body: {} }))
  const r = createFirestoreReader({ env, fetchImpl: f })
  for (const p of bad) {
    assert.throws(() => assertReadablePath(p), (e) => e.code === 'PATH_NOT_ALLOWED', p)
    await assert.rejects(r.getDocument(ID_TOKEN, p), (e) => e.code === 'PATH_NOT_ALLOWED', p)
  }
  assert.equal(f.calls.length, 0)
})

test('경로 조각은 인코딩해 주소에 넣는다', async () => {
  const f = recordingFetch(() => ({ body: docResponse('documents/%ED%95%9C', {}) }))
  await createFirestoreReader({ env, fetchImpl: f }).getDocument(ID_TOKEN, 'documents/한')
  assert.equal(f.calls[0].url, `${BASE}/documents/%ED%95%9C`)
})

test('runQuery — 최상위 컬렉션 쿼리, 결과 문서만 풀어 돌려준다', async () => {
  const body = [
    { document: docResponse('documents/d1', { n: { integerValue: '3' } }), readTime: 't' },
    { document: docResponse('documents/d5', { n: { integerValue: '5' } }), readTime: 't' },
    { readTime: 't' }
  ]
  const f = recordingFetch(() => ({ body }))
  const q = { from: [{ collectionId: 'documents' }], where: { fieldFilter: { field: { fieldPath: 'facilityId' }, op: 'EQUAL', value: encodeValue('F1') } }, limit: 10 }
  const rows = await createFirestoreReader({ env, fetchImpl: f }).runQuery(ID_TOKEN, q)
  assert.deepEqual(rows, [{ id: 'd1', path: 'documents/d1', data: { n: 3 } }, { id: 'd5', path: 'documents/d5', data: { n: 5 } }])
  assert.equal(f.calls[0].url, `${BASE}:runQuery`)
  assert.equal(f.calls[0].init.method, 'POST')
  assert.equal(f.calls[0].init.headers.Authorization, `Bearer ${ID_TOKEN}`)
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { structuredQuery: q })
})

test('runQuery — 허용 밖 컬렉션·컬렉션 그룹(allDescendants)·하위 parent 경로는 거부, 403 은 PERMISSION_DENIED', async () => {
  const f = recordingFetch(() => ({ body: [] }))
  const r = createFirestoreReader({ env, fetchImpl: f })
  for (const from of [[{ collectionId: 'settings' }], [{ collectionId: 'private' }], [{ collectionId: 'documents', allDescendants: true }], [], [{ collectionId: 'documents' }, { collectionId: 'users' }]]) {
    await assert.rejects(r.runQuery(ID_TOKEN, { from }), (e) => e.code === 'QUERY_NOT_ALLOWED', JSON.stringify(from))
  }
  await assert.rejects(r.runQuery(ID_TOKEN, { from: [{ collectionId: 'documents' }] }, { parentPath: 'facilities/F1' }), (e) => e.code === 'QUERY_NOT_ALLOWED')
  assert.equal(f.calls.length, 0)
  const denied = createFirestoreReader({ env, fetchImpl: recordingFetch(() => ({ status: 403, body: { error: { status: 'PERMISSION_DENIED' } } })) })
  await assert.rejects(denied.runQuery(ID_TOKEN, { from: [{ collectionId: 'documents' }] }), (e) => e instanceof FirestoreRestError && e.code === 'PERMISSION_DENIED')
})

test('Firestore 값 풀기 — 문자열·정수·실수·불·null·시각(ISO 문자열)·배열·맵·참조', () => {
  const v = decodeValue({ mapValue: { fields: {
    s: { stringValue: 'x' }, i: { integerValue: '42' }, d: { doubleValue: 1.5 }, b: { booleanValue: true }, n: { nullValue: null },
    t: { timestampValue: '2026-12-01T00:00:00.123456Z' }, a: { arrayValue: { values: [{ stringValue: 'a' }, { integerValue: '1' }] } },
    e: { arrayValue: {} }, m: { mapValue: {} }, r: { referenceValue: 'projects/p/databases/(default)/documents/users/u' }, g: { geoPointValue: { latitude: 1, longitude: 2 } }
  } } })
  assert.deepEqual(v, { s: 'x', i: 42, d: 1.5, b: true, n: null, t: '2026-12-01T00:00:00.123456Z', a: ['a', 1], e: [], m: {}, r: 'projects/p/databases/(default)/documents/users/u', g: { latitude: 1, longitude: 2 } })
  assert.equal(decodeValue({ bytesValue: 'AA==' }), 'AA==')
  assert.equal(decodeValue({ unknownValue: 1 }), undefined)
})

test('쿼리 값 만들기 — 문자열·정수·실수·불·null·Date·배열', () => {
  assert.deepEqual(encodeValue('x'), { stringValue: 'x' })
  assert.deepEqual(encodeValue(7), { integerValue: '7' })
  assert.deepEqual(encodeValue(1.5), { doubleValue: 1.5 })
  assert.deepEqual(encodeValue(false), { booleanValue: false })
  assert.deepEqual(encodeValue(null), { nullValue: null })
  assert.deepEqual(encodeValue(new Date('2026-12-01T00:00:00+09:00')), { timestampValue: '2026-11-30T15:00:00.000Z' })
  assert.deepEqual(encodeValue(['a', 1]), { arrayValue: { values: [{ stringValue: 'a' }, { integerValue: '1' }] } })
  assert.throws(() => encodeValue({ a: 1 }), (e) => e.code === 'BAD_VALUE')
})

test('환경에 Firestore 주소가 없으면 만들지 않는다', () => {
  assert.throws(() => createFirestoreReader({ env: { projectId: 'p' } }), (e) => e instanceof FirestoreRestError && e.code === 'ENV_INVALID')
})
