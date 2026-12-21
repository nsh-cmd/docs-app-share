// 라우터가 Cloud Functions(Express) 모양 요청도 받는지 — req.body 가 미리 풀려 있거나 req.rawBody 만 있을 때 (M7 이 붙일 모양)
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Readable } = require('stream')
const { createMcpHttpHandler } = require('../../mcp/http')
const { resolveEnvironment } = require('../../mcp/config/environments')
const { createFakeFirestore } = require('./fakeFirestore')

const env = resolveEnvironment({ GCLOUD_PROJECT: 'demo-mcp', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', MCP_EMULATOR_BASE_URL: 'http://127.0.0.1:5999' })
const logs = []
const make = (over = {}) => createMcpHttpHandler({
  env,
  db: createFakeFirestore(),
  verifyIdToken: async () => { throw new Error('x') },
  accountDeps: { getAuthUser: async () => null, getUserDoc: async () => null },
  reader: { getDocument: async () => null },
  tokenProvider: { getIdToken: async () => 'h.e.s', invalidate: () => {} },
  log: (o) => logs.push(o),
  ...over
})

const fakeRes = () => {
  const r = { statusCode: 200, headers: {}, body: '', headersSent: false }
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v }
  r.end = (b) => { r.body = b === undefined ? '' : String(b); r.headersSent = true }
  return r
}
const expressReq = ({ method = 'POST', url, headers = {}, body, rawBody, stream }) => {
  const req = stream ? Readable.from([stream]) : {}
  Object.assign(req, { method, url, headers: { 'x-forwarded-for': '198.51.100.9', ...headers }, body, rawBody, socket: { remoteAddress: '127.0.0.1' } })
  return req
}
const json = (res) => JSON.parse(res.body || 'null')

test('미리 풀린 form 본문(req.body) — 토큰 요청이 해석된다', async () => {
  const h = make()
  const res = fakeRes()
  await h(expressReq({ url: '/oauth/token', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: { grant_type: 'authorization_code', code: 'c', code_verifier: 'v'.repeat(43), client_id: 'dcr_x', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', resource: `${env.appOrigin}/mcp` } }), res)
  assert.equal(res.statusCode, 400)
  assert.equal(json(res).error, 'invalid_grant') // 본문을 못 읽었으면 invalid_request
  assert.equal(res.headers['cache-control'], 'no-store')
})

test('미리 풀린 form 본문에 같은 이름이 두 번(배열) → 400 invalid_request, 중첩 객체 값은 버린다', async () => {
  const h = make()
  const r1 = fakeRes()
  await h(expressReq({ url: '/oauth/token', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: { grant_type: ['refresh_token', 'authorization_code'] } }), r1)
  assert.equal(r1.statusCode, 400)
  assert.equal(json(r1).error, 'invalid_request')
  const r2 = fakeRes()
  await h(expressReq({ url: '/oauth/token', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: { grant_type: { a: 'b' } } }), r2)
  assert.equal(json(r2).error, 'invalid_request')
})

test('미리 풀린 JSON 본문 — 동적 등록이 해석된다', async () => {
  const h = make()
  const res = fakeRes()
  await h(expressReq({ url: '/oauth/register', headers: { 'content-type': 'application/json' }, body: { client_name: 'C', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] } }), res)
  assert.equal(res.statusCode, 201)
  assert.match(json(res).client_id, /^dcr_/)
})

test('rawBody 만 있을 때 — 읽고, 64KB 넘으면 413', async () => {
  const h = make()
  const res = fakeRes()
  await h(expressReq({ url: '/oauth/revoke', headers: { 'content-type': 'application/x-www-form-urlencoded' }, rawBody: Buffer.from('token=nope') }), res)
  assert.equal(res.statusCode, 200)
  const big = fakeRes()
  await h(expressReq({ url: '/oauth/revoke', headers: { 'content-type': 'application/x-www-form-urlencoded' }, rawBody: Buffer.alloc(64 * 1024 + 1, 97) }), big)
  assert.equal(big.statusCode, 413)
  const bigStream = fakeRes()
  await h(expressReq({ url: '/oauth/revoke', headers: { 'content-type': 'application/x-www-form-urlencoded' }, stream: Buffer.alloc(64 * 1024 + 1, 97) }), bigStream)
  assert.equal(bigStream.statusCode, 413)
})

test('JSON 이 객체가 아니면 등록 거부, 인가 요청의 같은 이름 두 번 → 400, 잘못된 메서드 → 405 + Allow', async () => {
  const h = make()
  const r1 = fakeRes()
  await h(expressReq({ url: '/oauth/register', headers: { 'content-type': 'application/json' }, stream: Buffer.from('[1,2]') }), r1)
  assert.equal(r1.statusCode, 400)
  assert.equal(json(r1).error, 'invalid_client_metadata')
  const r2 = fakeRes()
  await h(expressReq({ method: 'GET', url: '/oauth/authorize?client_id=a&client_id=b' }), r2)
  assert.equal(r2.statusCode, 400)
  const r3 = fakeRes()
  await h(expressReq({ method: 'GET', url: '/oauth/login' }), r3)
  assert.equal(r3.statusCode, 405)
  assert.equal(r3.headers.allow, 'POST')
  const r4 = fakeRes()
  await h(expressReq({ method: 'POST', url: '/oauth/authorize' }), r4)
  assert.equal(r4.headers.allow, 'GET')
})

test('처리 중 예외 → 500 server_error, 메시지는 로그에만(응답에 내부 내용 없음)', async () => {
  const boom = createFakeFirestore()
  boom.runTransaction = async () => { throw new Error('INTERNAL-DETAIL') }
  const h = make({ db: boom })
  const res = fakeRes()
  await h(expressReq({ method: 'GET', url: '/oauth/authorize?client_id=x' }), res)
  assert.equal(res.statusCode, 500)
  assert.doesNotMatch(res.body, /INTERNAL-DETAIL/)
  assert.ok(logs.some(l => l.name === 'unhandled' && /INTERNAL-DETAIL/.test(l.message)))
})

test('/mcp — 토큰이 맞아도 MCP 처리기를 null 로 끄면 503 (M5 부터 기본값은 MCP 서버)', async () => {
  const db = createFakeFirestore()
  const { createOAuthStore } = require('../../mcp/oauth/store')
  const store = createOAuthStore({ db })
  const { pkceS256 } = require('../../mcp/oauth/util')
  const code = await store.createCode({ clientId: 'dcr_x', redirectUri: 'r', codeChallenge: pkceS256('v'.repeat(43)), resource: `${env.appOrigin}/mcp`, uid: 'u1', email: 'u1@f.test', facilityId: 'F1', authTime: Math.floor(Date.now() / 1000) })
  const out = await store.exchangeCode(code, () => null)
  const h = make({
    db,
    accountDeps: {
      getAuthUser: async () => ({ uid: 'u1', email: 'u1@f.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }),
      getUserDoc: async () => ({ name: 'U', role: 'user', active: true, facilityId: 'F1' })
    },
    reader: { getDocument: async () => ({ id: 'F1', path: 'facilities/F1', data: {} }) },
    handleMcp: null
  })
  const res = fakeRes()
  await h(expressReq({ url: '/mcp', headers: { authorization: `Bearer ${out.accessToken}` } }), res)
  assert.equal(res.statusCode, 503)
  assert.equal(json(res).error, 'mcp_not_ready')
})
