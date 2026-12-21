// 운영 기록 모듈 시험 (SPEC-MCP-CONNECTOR-001 M5) — 감사 요약·감사 쓰기 실패·로그 모양·호출 한도 기본값·본문 읽기 경계.
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Readable } = require('stream')
const { createToolAuditor, summarizeArgs } = require('../../mcp/ops/audit')
const { logArgs, toLogEntry, defaultLog } = require('../../mcp/ops/log')
const { hitToolRateLimit, TOOL_BUCKET, TOOL_WINDOW_MS } = require('../../mcp/ops/rateLimit')
const { handleMcpRequest } = require('../../mcp/server')

test('감사 요약 — 입력 정의에 있는 이름의 짧은 값만, 글자는 100자, 객체·배열·모르는 이름은 버린다', () => {
  assert.deepEqual(summarizeArgs(null), {})
  assert.deepEqual(summarizeArgs('x'), {})
  const s = summarizeArgs({ query: 'q'.repeat(150), year: 2026, cumulative: false, id: 'd1', facilityId: 'F2', path: 'users/u', docType: ['x'], register: { a: 1 } })
  assert.deepEqual(s, { query: 'q'.repeat(100), id: 'd1', year: 2026, cumulative: false })
})

test('감사 — 쓰기가 실패해도 예외를 밖으로 내지 않고 실패를 로그로 남긴다(오류 내용 원문 없이)', async () => {
  const logs = []
  const audit = createToolAuditor({ store: { writeAudit: async () => { throw Object.assign(new Error('SECRET-DETAIL'), { code: 'unavailable' }) } }, log: (o) => logs.push(o), now: () => 0 })
  await audit({ account: { uid: 'u1', email: 'e', facilityId: 'F1' }, name: 'search_documents', args: { query: 'abc' }, outcome: 'ok' })
  assert.equal(logs.length, 2)
  assert.deepEqual(logs[0].argsSummary, { queryLength: 3 })
  assert.equal(logs[0].at, '1970-01-01T00:00:00.000Z')
  assert.deepEqual(logs[1], { kind: 'tool', name: 'audit_write_failed', errorCode: 'unavailable' })
  assert.doesNotMatch(JSON.stringify(logs), /SECRET-DETAIL|abc/)
})

test('감사 — 계정·이름이 비어도 null 로 채우고, 로그 함수가 던져도 감사는 쓴다', async () => {
  const rows = []
  const audit = createToolAuditor({ store: { writeAudit: async (e) => rows.push(e) }, log: () => { throw new Error('log down') } })
  await audit({ name: 42, outcome: 'error', denyReason: 'unknown_tool' })
  assert.deepEqual(rows, [{ kind: 'tool', name: '', uid: null, email: null, facilityId: null, argsSummary: {}, returnedDocIds: [], outcome: 'error', denyReason: 'unknown_tool' }])
})

test('로그 — 검색어는 길이만, 다른 인자는 그대로; 기본 로그는 JSON 한 줄', () => {
  assert.deepEqual(logArgs({ query: '공문', year: 2026 }), { queryLength: 2, year: 2026 })
  assert.deepEqual(logArgs({ query: 5 }), { queryLength: 0 })
  assert.deepEqual(logArgs(), {})
  const e = toLogEntry({ kind: 'tool', argsSummary: { query: 'q'.repeat(100) }, queryLength: 150 }, 0)
  assert.deepEqual(e.argsSummary, { queryLength: 150 })
  assert.equal('queryLength' in e, false)
  const orig = console.log
  const out = []
  console.log = (s) => out.push(s)
  try { defaultLog({ a: 1 }) } finally { console.log = orig }
  assert.deepEqual(out, ['{"a":1}'])
})

test('호출 한도 — tool-uid 칸·10분 창, 한도 값이 틀리면 기본 60', async () => {
  const calls = []
  const store = { hitRateLimit: async (...a) => { calls.push(a); return { allowed: true, retryAfterSec: 1 } } }
  await hitToolRateLimit(store, 'u1')
  await hitToolRateLimit(store, 'u1', 5)
  await hitToolRateLimit(store, 'u1', 0)
  assert.deepEqual(calls, [[TOOL_BUCKET, 'u1', 60, TOOL_WINDOW_MS], [TOOL_BUCKET, 'u1', 5, TOOL_WINDOW_MS], [TOOL_BUCKET, 'u1', 60, TOOL_WINDOW_MS]])
})

// ── 서버 본문 읽기 경계 (SDK 까지 가지 않는 경로) ──
const fakeRes = () => {
  const r = { statusCode: 200, headers: {}, body: '' }
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v }
  r.end = (b) => { r.body = b === undefined ? '' : String(b) }
  return r
}
const ctx = { account: { uid: 'u1' }, store: {}, reader: {}, tokenProvider: {} }

test('서버 — 64KB 넘는 본문은 413(흐름·rawBody 모두), JSON 이 객체가 아니면 400', async () => {
  const big = Buffer.alloc(64 * 1024 + 1, 0x20)
  for (const req of [
    Object.assign(Readable.from([big]), { method: 'POST', headers: {} }),
    { method: 'POST', headers: {}, rawBody: big }
  ]) {
    const res = fakeRes()
    await handleMcpRequest(req, res, ctx)
    assert.equal(res.statusCode, 413)
  }
  const res = fakeRes()
  await handleMcpRequest({ method: 'POST', headers: {}, rawBody: Buffer.from('"just a string"') }, res, ctx)
  assert.equal(res.statusCode, 400)
  assert.equal(JSON.parse(res.body).error.code, -32700)
})

test('서버 — rawBody(Cloud Functions 모양)의 JSON 본문도 받는다', async () => {
  const res = fakeRes()
  const body = JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
  await handleMcpRequest({ method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, rawBody: Buffer.from(body) }, res, ctx)
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).result.tools.length, 6)
})
