// CIMD(Client ID Metadata Document) 가져오기·검증 단위 시험 — REQ-MCP-003, plan §C.8
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { createClientResolver, CLAUDE_CLIENT_ALLOWLIST, validateCimdUrl, isRedirectAllowed } = require('../../mcp/oauth/clientMetadata')

const CB = 'https://claude.ai/api/mcp/auth_callback'
const URL1 = 'https://claude.ai/oauth/mcp-client-metadata'

const fakeFetch = (routes) => {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const r = routes[String(url)]
    if (typeof r === 'function') return r(init)
    if (!r) throw new Error('unrouted ' + url)
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status || 200, headers: r.headers || {} })
  }
  fn.calls = calls
  return fn
}

test('허용 목록은 한 상수 — CIMD 호스트 claude.ai·claude.com, DCR 콜백 두 개', () => {
  assert.deepEqual([...CLAUDE_CLIENT_ALLOWLIST.cimdHosts].sort(), ['claude.ai', 'claude.com'])
  assert.deepEqual([...CLAUDE_CLIENT_ALLOWLIST.dcrRedirectUris].sort(), ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'])
  assert.ok(Object.isFrozen(CLAUDE_CLIENT_ALLOWLIST))
})

test('CIMD 주소 검사 — https·허용 호스트·경로 필수·자격증명/포트/조각/IP 금지', () => {
  assert.equal(validateCimdUrl(URL1), null)
  for (const bad of [
    'http://claude.ai/x', 'https://evil.example/x', 'https://claude.ai', 'https://claude.ai/',
    'https://user:pw@claude.ai/x', 'https://claude.ai:8443/x', 'https://claude.ai/x#frag',
    'https://claude.ai.evil.example/x', 'https://127.0.0.1/x', 'https://xclaude.ai/x', 'not a url', 'https://claude.ai/../x/..'
  ]) assert.notEqual(validateCimdUrl(bad), null, bad)
})

test('리디렉션 주소는 등록값·허용 목록과 문자열 정확 일치일 때만', () => {
  assert.equal(isRedirectAllowed(CB, [CB]), true)
  assert.equal(isRedirectAllowed(CB + '/', [CB]), false)
  assert.equal(isRedirectAllowed(CB.toUpperCase(), [CB]), false)
  assert.equal(isRedirectAllowed('https://evil.example/cb', ['https://evil.example/cb']), false) // 등록돼 있어도 허용 목록 밖
  assert.equal(isRedirectAllowed(CB, []), false)
  assert.equal(isRedirectAllowed(undefined, [CB]), false)
})

test('정상 문서 — client_id 일치, 리디렉션 따라가지 않음, 3초 제한 신호, 1시간 캐시', async () => {
  let t = 1_000_000
  const f = fakeFetch({ [URL1]: { body: { client_id: URL1, client_name: 'Claude', redirect_uris: [CB] }, headers: { 'content-type': 'application/json' } } })
  const r = createClientResolver({ fetchImpl: f, now: () => t, getDcrClient: async () => null })
  const c = await r.resolve(URL1)
  assert.equal(c.ok, true)
  assert.deepEqual(c.client, { clientId: URL1, clientName: 'Claude', redirectUris: [CB], kind: 'cimd' })
  assert.equal(f.calls[0].init.redirect, 'manual')
  assert.ok(f.calls[0].init.signal instanceof AbortSignal)
  await r.resolve(URL1)
  assert.equal(f.calls.length, 1)
  t += 60 * 60 * 1000 + 1
  await r.resolve(URL1)
  assert.equal(f.calls.length, 2)
})

test('거부 — 허용 밖 호스트(요청 0)·3xx·비200·16KB 초과·JSON 아님·client_id 불일치·redirect_uris 없음·비밀 클라이언트', async () => {
  const big = JSON.stringify({ client_id: 'https://claude.ai/big', redirect_uris: [CB], pad: 'x'.repeat(17 * 1024) })
  const f = fakeFetch({
    'https://claude.ai/r': { status: 302, body: '', headers: { location: 'https://evil.example/' } },
    'https://claude.ai/500': { status: 500, body: '' },
    'https://claude.ai/big': { body: big },
    'https://claude.ai/text': { body: 'hello' },
    'https://claude.ai/mismatch': { body: { client_id: 'https://claude.ai/other', redirect_uris: [CB] } },
    'https://claude.ai/nouris': { body: { client_id: 'https://claude.ai/nouris' } },
    'https://claude.ai/secret': { body: { client_id: 'https://claude.ai/secret', redirect_uris: [CB], token_endpoint_auth_method: 'private_key_jwt' } },
    'https://claude.ai/throws': () => { throw new Error('timeout') }
  })
  const r = createClientResolver({ fetchImpl: f, now: () => 0, getDcrClient: async () => null })
  for (const u of ['https://evil.example/x', 'https://claude.ai/r', 'https://claude.ai/500', 'https://claude.ai/big', 'https://claude.ai/text', 'https://claude.ai/mismatch', 'https://claude.ai/nouris', 'https://claude.ai/secret', 'https://claude.ai/throws']) {
    const c = await r.resolve(u)
    assert.equal(c.ok, false, u)
  }
  assert.ok(!f.calls.some(c => c.url.includes('evil.example')))
  // 실패는 캐시하지 않는다
  await r.resolve('https://claude.ai/500')
  assert.equal(f.calls.filter(c => c.url === 'https://claude.ai/500').length, 2)
})

test('DCR client_id 는 저장소에서 찾는다, 모르면 거부', async () => {
  const r = createClientResolver({
    fetchImpl: async () => { throw new Error('no') },
    now: () => 0,
    getDcrClient: async (id) => (id === 'dcr_a' ? { clientId: 'dcr_a', clientName: 'A', redirectUris: [CB], kind: 'dcr' } : null)
  })
  assert.equal((await r.resolve('dcr_a')).ok, true)
  assert.equal((await r.resolve('dcr_b')).ok, false)
  assert.equal((await r.resolve('')).ok, false)
  assert.equal((await r.resolve(undefined)).ok, false)
})
