// MCP 서버 시험 (SPEC-MCP-CONNECTOR-001 M5) — 실제 SDK(Streamable HTTP, 상태 없음·JSON 응답)를 내 컴퓨터 node http 서버로 띄워 부른다.
// 확인: AC-MCP-014(tools/list 6개·읽기 전용 표시·시설/경로 인자 없음) · 015(3)(동시 호출의 하위 요청 토큰 분리) ·
//       024(1)(uid 도구 호출 10분 60회, 초과분 도구 오류 + 거부 감사) · 025(1) 의 감사·로그 모양(검색어는 감사 100자·로그 길이만, expireAt=at+1년).
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('http')
const { createFakeFirestore } = require('./fakeFirestore')
const { createFakeReader } = require('./fakeReader')
const { createOAuthStore, COLLECTIONS, LIFETIMES } = require('../../mcp/oauth/store')
const { handleMcpRequest, TOOL_DEFINITIONS } = require('../../mcp/server')
const fx = require('./fixtures')

const ACC = {
  uA: { uid: 'uA', email: fx.A, name: '에이', role: 'user', facilityId: 'F1', canReceive: false },
  uB: { uid: 'uB', email: fx.B, name: '비', role: 'reviewer', facilityId: 'F1', canReceive: false },
  uB2: { uid: 'uB2', email: fx.B2, name: '비투', role: 'user', facilityId: 'F1', canReceive: true }
}
const docs = () => {
  const d = fx.docs()
  for (const k of Object.keys(d)) d[k].createdAt = '2026-12-01T00:00:00.000Z'
  return d
}

const start = async ({ tokenDelay = {}, readerOver } = {}) => {
  const clock = { t: Date.parse('2026-12-11T03:00:00.000Z') }
  const db = createFakeFirestore()
  const store = createOAuthStore({ db, now: () => clock.t })
  const reader = readerOver || createFakeReader({ docs: docs(), paths: { 'facilities/F1': { name: '에프원시설' } } })
  const tokenCalls = []
  const tokenProvider = {
    getIdToken: async (uid, email) => {
      tokenCalls.push([uid, email])
      if (tokenDelay[uid]) await new Promise(r => setTimeout(r, tokenDelay[uid]))
      return `tok-${uid}`
    },
    invalidate: () => {}
  }
  const logs = []
  const server = http.createServer((req, res) => {
    // 시험 장치: 어느 직원의 요청인지는 http.js 가 토큰으로 정해 ctx.account 로 넘긴다 — 여기서는 머리글로 흉내
    const account = ACC[req.headers['x-test-uid']]
    handleMcpRequest(req, res, { account, store, reader, tokenProvider, now: () => clock.t, log: (o) => logs.push(o) })
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  let id = 1
  const rpc = async (uid, method, params = {}, { headers = {} } = {}) => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-test-uid': uid, ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params })
    })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, headers: res.headers, text, json }
  }
  const call = (uid, name, args = {}) => rpc(uid, 'tools/call', { name, arguments: args })
  const audits = () => db.dump(COLLECTIONS.audit)
  return { base, rpc, call, audits, logs, tokenCalls, reader, db, clock, close: () => new Promise(r => server.close(r)) }
}
const resultOf = (r) => r.json?.result

test('initialize — 상태 없는 서버가 초기화에 답하고 tools 기능을 알린다', async () => {
  const s = await start()
  try {
    const r = await s.rpc('uA', 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    assert.equal(r.status, 200)
    assert.ok(resultOf(r).capabilities.tools)
    assert.equal(resultOf(r).serverInfo.name, 'facility-docs')
    assert.equal(r.headers.get('mcp-session-id'), null)
  } finally { await s.close() }
})

test('tools/list — 정확히 6개, 모두 읽기 전용·비파괴·닫힌 세계 표시, 입력에 시설·경로 인자 없음 (AC-MCP-014)', async () => {
  const s = await start()
  try {
    const r = await s.rpc('uA', 'tools/list')
    assert.equal(r.status, 200)
    const tools = resultOf(r).tools
    assert.equal(tools.length, 6)
    assert.deepEqual(tools.map(t => t.name).sort(), ['approval_inbox', 'get_document', 'get_register', 'number_gaps', 'retention_expiry', 'search_documents'])
    for (const t of tools) {
      assert.equal(t.annotations.readOnlyHint, true, t.name)
      assert.equal(t.annotations.destructiveHint, false, t.name)
      assert.equal(t.annotations.openWorldHint, false, t.name)
      assert.ok(Object.keys(t.inputSchema.properties || {}).every(p => !/facility|path|collection|storage/i.test(p)), t.name)
    }
    assert.equal(TOOL_DEFINITIONS.length, 6)
  } finally { await s.close() }
})

test('tools/call — 검색 결과가 글자(JSON)와 구조화 결과로 오고, 하위 읽기는 그 직원 ID 토큰으로 (AC-MCP-015)', async () => {
  const s = await start()
  try {
    const r = await s.call('uA', 'search_documents', { query: '공문' })
    assert.equal(r.status, 200)
    const res = resultOf(r)
    assert.notEqual(res.isError, true)
    assert.deepEqual(res.structuredContent.documents.map(d => d.id), ['d1'])
    assert.deepEqual(JSON.parse(res.content[0].text), res.structuredContent)
    assert.ok(s.reader.calls.length > 0 && s.reader.calls.every(c => c.idToken === 'tok-uA'))
    assert.deepEqual(s.tokenCalls, [['uA', fx.A]])
  } finally { await s.close() }
})

test('감사·로그 — 도구 감사 한 줄(expireAt=at+1년), 검색어는 감사 100자·로그는 길이만, 제목·본문 없음 (AC-MCP-024(5)·025(1))', async () => {
  const s = await start()
  try {
    const q = '공문' + 'ㄱ'.repeat(150)
    await s.call('uB', 'search_documents', { query: q })
    const [a] = s.audits()
    assert.equal(a.kind, 'tool')
    assert.equal(a.name, 'search_documents')
    assert.equal(a.uid, 'uB')
    assert.equal(a.email, fx.B)
    assert.equal(a.facilityId, 'F1')
    assert.equal(a.outcome, 'ok')
    assert.equal(a.denyReason, null)
    assert.equal(a.argsSummary.query, q.slice(0, 100))
    assert.deepEqual(a.returnedDocIds, [])
    assert.equal(a.expireAt.getTime() - a.at.getTime(), LIFETIMES.auditMs)
    const log = s.logs.find(l => l.kind === 'tool' && l.name === 'search_documents')
    assert.equal(log.argsSummary.queryLength, q.length)
    assert.equal('query' in log.argsSummary, false)
    assert.doesNotMatch(JSON.stringify(s.logs), /공문/)
    assert.equal(log.outcome, 'ok')

    await s.call('uB', 'get_document', { id: 'd5' })
    const d = s.audits().find(x => x.name === 'get_document')
    assert.deepEqual(d.returnedDocIds, ['d5'])
    assert.deepEqual(d.argsSummary, { id: 'd5' })
    assert.doesNotMatch(JSON.stringify(s.audits()) + JSON.stringify(s.logs), /d5-공문|본문/)
  } finally { await s.close() }
})

test('감사 — 권한 없음은 denied/no_permission, 인자 오류는 error/invalid_argument, 없는 도구는 error/unknown_tool', async () => {
  const s = await start()
  try {
    const denied = resultOf(await s.call('uA', 'number_gaps', { series: 'internal' }))
    assert.deepEqual(denied.structuredContent, { allowed: false, message: '권한 없음' })
    const bad = resultOf(await s.call('uB', 'search_documents', { dateFrom: '2025-01-01', dateTo: '2026-12-11' }))
    assert.equal(bad.isError, true)
    assert.match(bad.content[0].text, /기간은 최대 366일/)
    const unknown = resultOf(await s.call('uB', 'delete_document', { id: 'd1' }))
    assert.equal(unknown.isError, true)
    const rows = s.audits().map(a => [a.name, a.outcome, a.denyReason])
    assert.deepEqual(rows, [
      ['number_gaps', 'denied', 'no_permission'],
      ['search_documents', 'error', 'invalid_argument'],
      ['delete_document', 'error', 'unknown_tool']
    ])
  } finally { await s.close() }
})

test('감사 — 도구 안 예외는 내부 내용 없이 일반 오류로, 감사는 error/internal', async () => {
  const reader = { getDocument: async () => { throw new Error('INTERNAL-DETAIL') }, runQuery: async () => { throw new Error('INTERNAL-DETAIL') } }
  const s = await start({ readerOver: reader })
  try {
    const r = resultOf(await s.call('uB', 'get_document', { id: 'd1' }))
    assert.equal(r.isError, true)
    assert.doesNotMatch(r.content[0].text, /INTERNAL-DETAIL/)
    assert.deepEqual(s.audits().map(a => [a.outcome, a.denyReason]), [['error', 'internal']])
    assert.ok(s.logs.some(l => l.name === 'get_document' && l.outcome === 'error'))
  } finally { await s.close() }
})

test('호출 한도 — 한 직원 10분 61번째 호출은 도구를 돌리지 않고 한도 초과 오류 + denied 감사 (AC-MCP-024(1))', async () => {
  const s = await start()
  try {
    for (let i = 0; i < 60; i++) {
      const r = resultOf(await s.call('uA', 'approval_inbox'))
      assert.notEqual(r.isError, true, `호출 ${i + 1}`)
    }
    const before = s.reader.calls.length
    const r61 = resultOf(await s.call('uA', 'search_documents', {}))
    assert.equal(r61.isError, true)
    assert.match(r61.content[0].text, /한도/)
    assert.equal(s.reader.calls.length, before)
    const last = s.audits().at(-1)
    assert.deepEqual([last.name, last.outcome, last.denyReason], ['search_documents', 'denied', 'tool_rate_limited'])
    // 다른 직원은 영향 없음, 창이 지나면 다시 된다
    assert.notEqual(resultOf(await s.call('uB', 'approval_inbox')).isError, true)
    s.clock.t += 10 * 60 * 1000
    assert.notEqual(resultOf(await s.call('uA', 'approval_inbox')).isError, true)
    // 호출 횟수 기록에도 expireAt 이 있다
    assert.ok(s.db.dump(COLLECTIONS.rateLimits).every(x => x.expireAt instanceof Date && x.bucket === 'tool-uid'))
  } finally { await s.close() }
})

test('tools/list·initialize 는 호출 한도를 쓰지 않는다 (도구 실행만 센다)', async () => {
  const s = await start()
  try {
    for (let i = 0; i < 65; i++) await s.rpc('uA', 'tools/list')
    assert.notEqual(resultOf(await s.call('uA', 'approval_inbox')).isError, true)
  } finally { await s.close() }
})

test('동시 호출 — 서로 다른 두 직원의 하위 요청은 각자의 ID 토큰을 쓴다 (AC-MCP-015(3))', async () => {
  const s = await start({ tokenDelay: { uA: 30, uB2: 5 } })
  try {
    await Promise.all([
      s.call('uA', 'search_documents', {}), s.call('uB2', 'search_documents', {}),
      s.call('uA', 'get_document', { id: 'd1' }), s.call('uB2', 'register', {}).catch(() => null),
      s.call('uB2', 'get_register', { register: 'internal', year: 2026 })
    ])
    const byToken = (tok) => s.reader.calls.filter(c => c.idToken === tok)
    assert.ok(byToken('tok-uA').length > 0 && byToken('tok-uB2').length > 0)
    // A 의 토큰으로 간 요청에는 시설 전체 쿼리가 없다(A 는 기본 직원) — 섞였으면 B2 의 시설 쿼리가 A 토큰으로 나간다
    assert.ok(byToken('tok-uA').filter(c => c.kind === 'query').every(c => c.filters.some(f => ['assigneeEmail', 'drafterEmail'].includes(f.field))))
    assert.equal(s.reader.calls.length, byToken('tok-uA').length + byToken('tok-uB2').length)
  } finally { await s.close() }
})

test('전송 — GET·DELETE 는 405(Allow: POST), Accept 가 모자라면 406, 깨진 JSON 은 400', async () => {
  const s = await start()
  try {
    for (const method of ['GET', 'DELETE']) {
      const r = await fetch(`${s.base}/mcp`, { method, headers: { 'x-test-uid': 'uA' } })
      assert.equal(r.status, 405)
      assert.equal(r.headers.get('allow'), 'POST')
    }
    const r406 = await fetch(`${s.base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-test-uid': 'uA' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
    assert.equal(r406.status, 406)
    const r400 = await fetch(`${s.base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-test-uid': 'uA' }, body: '{not json' })
    assert.equal(r400.status, 400)
    assert.equal(s.audits().length, 0)
  } finally { await s.close() }
})

// ── http.js 연결: deps.handleMcp 를 주지 않으면 이 서버가 /mcp 를 처리한다 (M7 export 가 쓸 기본값) ──
test('http.js 기본 처리기 — 토큰이 맞으면 미리 풀린 JSON 본문(Express 모양)의 tools/list 에 6개 도구로 답한다', async () => {
  const { createMcpHttpHandler } = require('../../mcp/http')
  const { resolveEnvironment } = require('../../mcp/config/environments')
  const { pkceS256 } = require('../../mcp/oauth/util')
  const env = resolveEnvironment({ GCLOUD_PROJECT: 'demo-mcp', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', MCP_EMULATOR_BASE_URL: 'http://127.0.0.1:5999' })
  const db = createFakeFirestore()
  const store = createOAuthStore({ db })
  const code = await store.createCode({ clientId: 'dcr_x', redirectUri: 'r', codeChallenge: pkceS256('v'.repeat(43)), resource: `${env.appOrigin}/mcp`, uid: 'u1', email: 'u1@f.test', facilityId: 'F1', authTime: Math.floor(Date.now() / 1000) })
  const out = await store.exchangeCode(code, () => null)
  const reader = createFakeReader({ docs: docs(), paths: { 'facilities/F1': { name: '에프원시설' } } })
  const h = createMcpHttpHandler({
    env,
    db,
    verifyIdToken: async () => { throw new Error('x') },
    accountDeps: {
      getAuthUser: async () => ({ uid: 'u1', email: 'u1@f.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }),
      getUserDoc: async () => ({ name: 'U', role: 'reviewer', active: true, facilityId: 'F1' })
    },
    reader,
    tokenProvider: { getIdToken: async (uid) => `tok-${uid}`, invalidate: () => {} },
    log: () => {}
  })
  const res = { statusCode: 200, headers: {}, body: '', headersSent: false }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
  res.end = (b) => { res.body = b === undefined ? '' : String(b); res.headersSent = true }
  const req = {
    method: 'POST', url: '/mcp', socket: { remoteAddress: '127.0.0.1' },
    headers: { authorization: `Bearer ${out.accessToken}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-forwarded-for': '198.51.100.7' },
    body: { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'search_documents', arguments: { query: '공문' } } }
  }
  await h(req, res)
  assert.equal(res.statusCode, 200)
  const body = JSON.parse(res.body)
  assert.equal(body.id, 7)
  assert.ok(body.result.structuredContent.documents.length > 0)
  assert.equal(res.headers['cache-control'], 'no-store')
  // 도구 감사가 서버 전용 감사 컬렉션에 남는다 (uid·시설은 재확인한 계정 값)
  const a = db.dump(COLLECTIONS.audit).find(x => x.kind === 'tool')
  assert.deepEqual([a.uid, a.facilityId, a.name], ['u1', 'F1', 'search_documents'])
  assert.ok(reader.calls.every(c => c.idToken === 'tok-u1'))
})
