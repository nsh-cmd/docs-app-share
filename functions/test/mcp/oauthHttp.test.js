// OAuth 인가 서버 단위 시험 — 실제 node http 서버(127.0.0.1 임의 포트)에 라우터를 띄우고, Firestore·Auth 는 가짜로 바꿔 끼운다.
// SPEC-MCP-CONNECTOR-001 M4: AC-MCP-001~009 (+ 010·012·013·024 의 OAuth 부분). 시계는 주입해 실제 대기 없이 수명을 시험한다.
// 같은 흐름을 Auth·Firestore 에뮬레이터에 대고 돌리는 시험은 tools/mcp-connector/check-oauth-flow.mjs (npm run check:mcp-oauth).
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('http')
const crypto = require('crypto')
const { createMcpHttpHandler } = require('../../mcp/http')
const { resolveEnvironment } = require('../../mcp/config/environments')
const { createOAuthStore, LIFETIMES, COLLECTIONS } = require('../../mcp/oauth/store')
const { CLAUDE_CLIENT_ALLOWLIST } = require('../../mcp/oauth/clientMetadata')
const { createFakeFirestore } = require('./fakeFirestore')

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const MIN = 60 * 1000
const DAY = 24 * 60 * MIN
const b64url = (buf) => Buffer.from(buf).toString('base64url')
const newPkce = () => {
  const verifier = b64url(crypto.randomBytes(32))
  return { verifier, challenge: b64url(crypto.createHash('sha256').update(verifier).digest()) }
}
let ipSeq = 1
const freshIp = () => `10.0.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`

// ── 시험 계정 ──
const ACCOUNTS = {
  uB: { auth: { uid: 'uB', email: 'b@f1.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '비', role: 'reviewer', active: true, facilityId: 'F1' } },
  uC: { auth: { uid: 'uC', email: 'c@f1.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '씨', role: 'reviewer', active: true, facilityId: 'F1' } },
  uP: { auth: { uid: 'uP', email: 'p@f1.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '대기', role: 'pending', active: false, facilityId: 'F1' } },
  uN: { auth: { uid: 'uN', email: 'n@f1.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '필드없음', role: 'user', facilityId: 'F1' } },
  uI: { auth: { uid: 'uI', email: 'i@f1.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '비활성', role: 'user', active: false, facilityId: 'F1' } },
  uX: { auth: { uid: 'uX', email: 'x@f1.test', disabled: true, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '중지', role: 'user', active: true, facilityId: 'F1' } },
  uS0: { auth: { uid: 'uS0', email: 's0@f1.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '슈퍼', role: 'superadmin', active: true, facilityId: '' } },
  uZ: { auth: { uid: 'uZ', email: 'z@f1.test', disabled: false, tokensValidAfterTime: new Date(0).toUTCString() }, doc: { name: '없는시설', role: 'user', active: true, facilityId: 'F9' } }
}

const startServer = async ({ envOverride, envSource } = {}) => {
  const clock = { t: Date.UTC(2026, 11, 11, 3, 0, 0) }
  const now = () => clock.t
  const db = createFakeFirestore()
  const accounts = JSON.parse(JSON.stringify(ACCOUNTS))
  const idTokens = new Map() // 화면이 보낸 ID 토큰 문자열 → 해독 결과
  const verifyCalls = []
  const readerCalls = []
  const cimdCalls = []
  const mcpCalls = []
  const logs = []
  const cimdRoutes = new Map() // URL → { status, body, headers }
  const tokenProviderCalls = []
  let handler = null
  const server = http.createServer((req, res) => handler(req, res))
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const env = envOverride === undefined
    ? resolveEnvironment({ GCLOUD_PROJECT: 'demo-mcp', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', MCP_EMULATOR_BASE_URL: base })
    : envOverride

  handler = createMcpHttpHandler({
    env,
    envSource,
    db,
    now,
    verifyIdToken: async (token, checkRevoked) => {
      verifyCalls.push({ token, checkRevoked })
      const d = idTokens.get(token)
      if (!d) { const e = new Error('bad token'); e.code = 'auth/argument-error'; throw e }
      if (d.revoked && checkRevoked) { const e = new Error('revoked'); e.code = 'auth/id-token-revoked'; throw e }
      return d.decoded
    },
    accountDeps: {
      getAuthUser: async (uid) => (accounts[uid] ? { ...accounts[uid].auth } : null),
      getUserDoc: async (uid) => (accounts[uid] ? { ...accounts[uid].doc } : null)
    },
    reader: {
      getDocument: async (idToken, path) => {
        readerCalls.push({ idToken, path })
        return path === 'facilities/F1' ? { id: 'F1', path, data: { name: '에프원시설' } } : null
      }
    },
    tokenProvider: {
      getIdToken: async (uid, email) => { tokenProviderCalls.push(uid); return `h.${b64url(JSON.stringify({ sub: uid, email }))}.s` },
      invalidate: () => {}
    },
    cimdFetch: async (url, init = {}) => {
      cimdCalls.push({ url: String(url), redirect: init.redirect })
      const r = cimdRoutes.get(String(url))
      if (!r) throw new Error('가로채지 않은 주소: ' + url)
      const text = typeof r.body === 'string' ? r.body : JSON.stringify(r.body)
      return new Response(text, { status: r.status || 200, headers: r.headers || { 'content-type': 'application/json' } })
    },
    handleMcp: async (req, res, ctx) => {
      mcpCalls.push({ uid: ctx.account.uid, facilityId: ctx.account.facilityId })
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { ok: true } }))
    },
    log: (o) => logs.push(o)
  })

  // 로그인 화면이 Firebase Auth 에서 받아 오는 ID 토큰 흉내 — 서버는 verifyIdToken 으로만 본다
  const loginToken = (uid, { authTimeAgoSec = 10, aud = 'demo-mcp', revoked = false } = {}) => {
    const tok = `idtok-${uid}-${crypto.randomBytes(6).toString('hex')}`
    const at = Math.floor(clock.t / 1000) - authTimeAgoSec
    idTokens.set(tok, {
      revoked,
      decoded: { uid, sub: uid, aud, iss: `https://securetoken.google.com/${aud}`, auth_time: at, email: accounts[uid]?.auth.email }
    })
    return tok
  }

  const request = async (path, { method = 'GET', form, json, headers = {}, ip = freshIp(), raw } = {}) => {
    const h = { 'x-forwarded-for': `${ip}, 130.211.0.1`, ...headers }
    let body
    if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString() }
    if (json) { h['content-type'] = 'application/json'; body = JSON.stringify(json) }
    if (raw !== undefined) body = raw
    const res = await fetch(base + path, { method, headers: h, body, redirect: 'manual' })
    const text = await res.text()
    let parsed = null
    try { parsed = JSON.parse(text) } catch {}
    return { status: res.status, headers: res.headers, text, json: parsed, location: res.headers.get('location') }
  }

  const registerClient = async (redirectUris = [CALLBACK], name = 'Claude') => {
    const r = await request('/oauth/register', { method: 'POST', json: { client_name: name, redirect_uris: redirectUris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] } })
    assert.equal(r.status, 201, r.text)
    return r.json
  }

  const resource = `${base}/mcp`
  const authorizePath = (p) => '/oauth/authorize?' + new URLSearchParams(Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined))).toString()
  const goodAuthorize = (clientId, pk, extra = {}) => authorizePath({ response_type: 'code', client_id: clientId, redirect_uri: CALLBACK, code_challenge: pk.challenge, code_challenge_method: 'S256', resource, state: 'st-123', ...extra })
  const hidden = (html, name) => (new RegExp(`name="${name}" value="([^"]*)"`).exec(html) || [])[1]

  /** 인가 → 로그인 → 동의(허용) → 코드. 단계별 응답도 돌려준다 */
  const obtainCode = async (uid = 'uB', { client, pk = newPkce(), decision = 'allow' } = {}) => {
    client = client || await registerClient()
    const a = await request(goodAuthorize(client.client_id, pk))
    assert.equal(a.status, 200, a.text)
    const stateId = hidden(a.text, 'state_id')
    const l = await request('/oauth/login', { method: 'POST', form: { state_id: stateId, id_token: loginToken(uid) } })
    const consent = hidden(l.text, 'consent')
    const c = await request('/oauth/consent', { method: 'POST', form: { state_id: stateId, consent: consent || '', decision } })
    const loc = c.location ? new URL(c.location) : null
    return { client, pk, authorize: a, login: l, consentRes: c, stateId, code: loc ? loc.searchParams.get('code') : null, loc }
  }

  const exchange = (code, client, pk, extra = {}) => request('/oauth/token', {
    method: 'POST',
    form: { grant_type: 'authorization_code', code, redirect_uri: CALLBACK, client_id: client.client_id, code_verifier: pk.verifier, resource, ...extra }
  })
  const refresh = (rt, client, extra = {}) => request('/oauth/token', {
    method: 'POST', form: { grant_type: 'refresh_token', refresh_token: rt, client_id: client.client_id, resource, ...extra }
  })
  const callMcp = (token) => request('/mcp', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    json: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_documents', arguments: {} } }
  })
  const tokensFor = async (uid = 'uB') => {
    const o = await obtainCode(uid)
    const t = await exchange(o.code, o.client, o.pk)
    assert.equal(t.status, 200, t.text)
    return { ...o, tokens: t.json, tokenRes: t }
  }

  return {
    base, resource, clock, db, env, accounts, verifyCalls, readerCalls, cimdCalls, cimdRoutes, mcpCalls, logs, tokenProviderCalls,
    request, registerClient, goodAuthorize, authorizePath, hidden, obtainCode, exchange, refresh, callMcp, tokensFor, loginToken,
    close: () => new Promise(r => server.close(r))
  }
}

// ─────────────────────────────── AC-MCP-001 ───────────────────────────────
test('AC-001 토큰 없는 /mcp → 401 + WWW-Authenticate 가 보호 자원 메타데이터를 가리킨다, 메타데이터 두 문서', async () => {
  const s = await startServer()
  try {
    const r = await s.callMcp(null)
    assert.equal(r.status, 401)
    const wa = r.headers.get('www-authenticate')
    const m = /resource_metadata="([^"]+)"/.exec(wa || '')
    assert.ok(wa.startsWith('Bearer ') && m, wa)
    assert.equal(m[1], `${s.base}/.well-known/oauth-protected-resource/mcp`)
    assert.equal(s.mcpCalls.length, 0)

    const prm = await s.request(new URL(m[1]).pathname)
    assert.equal(prm.status, 200)
    assert.equal(prm.json.resource, s.resource)
    assert.deepEqual(prm.json.authorization_servers, [s.base])
    const prmRoot = await s.request('/.well-known/oauth-protected-resource')
    assert.deepEqual(prmRoot.json, prm.json)

    const as = await s.request('/.well-known/oauth-authorization-server')
    assert.equal(as.status, 200)
    assert.equal(as.json.issuer, s.base)
    assert.deepEqual(as.json.code_challenge_methods_supported, ['S256'])
    assert.ok(!as.json.grant_types_supported.includes('implicit') && !as.json.grant_types_supported.includes('password'))
    assert.deepEqual(as.json.response_types_supported, ['code'])
    assert.equal(as.json.authorization_endpoint, `${s.base}/oauth/authorize`)
    assert.equal(as.json.token_endpoint, `${s.base}/oauth/token`)
    assert.equal(as.json.registration_endpoint, `${s.base}/oauth/register`)
    assert.equal(as.json.revocation_endpoint, `${s.base}/oauth/revoke`)
    assert.equal(as.json.client_id_metadata_document_supported, true)
    for (const x of [r, prm, prmRoot, as]) assert.equal(x.headers.get('cache-control'), 'no-store')
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-002 ───────────────────────────────
test('AC-002 잘못된 인가 요청 10가지는 로그인 화면 없이 거부되고, CIMD 는 허용 목록 밖·리디렉션 대상에 요청하지 않는다', async () => {
  const s = await startServer()
  try {
    const client = await s.registerClient()
    const pk = newPkce()
    const good = { response_type: 'code', client_id: client.client_id, redirect_uri: CALLBACK, code_challenge: pk.challenge, code_challenge_method: 'S256', resource: s.resource, state: 'x' }
    const isLogin = (r) => r.status === 200 && /mcp-login/.test(r.text)
    const cimdUrl = 'https://claude.ai/oauth/mcp-client-metadata'
    s.cimdRoutes.set('https://claude.ai/redirecting-client', { status: 302, body: '', headers: { location: 'https://evil.example/meta' } })
    s.cimdRoutes.set('https://claude.ai/mismatch-client', { body: { client_id: 'https://claude.ai/other', client_name: 'X', redirect_uris: [CALLBACK] } })
    const cases = [
      ['(1) PKCE 없음', { ...good, code_challenge: undefined, code_challenge_method: undefined }],
      ['(2) plain', { ...good, code_challenge: pk.verifier, code_challenge_method: 'plain' }],
      ['(3) 모르는 client_id', { ...good, client_id: 'dcr_unknown' }],
      ['(4) 경로 덧붙인 redirect_uri', { ...good, redirect_uri: CALLBACK + '/extra' }],
      ['(5) 접두만 같은 주소', { ...good, redirect_uri: 'https://claude.ai/api/mcp/auth_callbackX' }],
      ['(6) resource 없음', { ...good, resource: undefined }],
      ['(7) 다른 resource', { ...good, resource: 'https://other.example/mcp' }],
      ['(8) 허용 목록 밖 CIMD', { ...good, client_id: 'https://evil.example/client.json' }],
      ['(9) 리디렉션하는 CIMD', { ...good, client_id: 'https://claude.ai/redirecting-client' }],
      ['(10) client_id 다른 CIMD', { ...good, client_id: 'https://claude.ai/mismatch-client' }]
    ]
    for (const [label, p] of cases) {
      const r = await s.request(s.authorizePath(p))
      assert.ok(!isLogin(r), `${label} 는 로그인 화면이 아니어야 함 (status ${r.status})`)
      assert.ok([302, 400, 401].includes(r.status), `${label} status ${r.status}`)
      if (r.status === 302) {
        const loc = new URL(r.location)
        assert.equal(loc.origin + loc.pathname, CALLBACK, label) // 검증된 주소로만 오류를 돌려보낸다
        assert.ok(loc.searchParams.get('error'), label)
        assert.equal(loc.searchParams.get('code'), null, label)
      }
      assert.equal(r.headers.get('cache-control'), 'no-store', label)
    }
    // (8) 은 요청 0건, (9) 는 허용 호스트에 1건만 — 리디렉션 대상(evil.example)에는 0건, redirect: 'manual'
    assert.deepEqual(s.cimdCalls.map(c => c.url), ['https://claude.ai/redirecting-client', 'https://claude.ai/mismatch-client'])
    assert.ok(s.cimdCalls.every(c => c.redirect === 'manual'))
    assert.equal(s.db.dump(COLLECTIONS.states).length, 0, '거부된 요청은 개시표를 만들지 않는다')

    // 정상 CIMD 클라이언트는 로그인 화면까지 간다
    s.cimdRoutes.set(cimdUrl, { body: { client_id: cimdUrl, client_name: 'Claude', redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none' } })
    const ok = await s.request(s.authorizePath({ ...good, client_id: cimdUrl }))
    assert.ok(isLogin(ok), ok.text.slice(0, 200))
    // 같은 문서는 1시간 캐시 — 두 번째 인가는 다시 가져오지 않는다
    const n = s.cimdCalls.length
    await s.request(s.authorizePath({ ...good, client_id: cimdUrl }))
    assert.equal(s.cimdCalls.length, n)
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-003 ───────────────────────────────
test('AC-003 로그인 화면 — 별도 앱 이름·메모리 보관·서버 환경 설정·빈 입력란·프레임 금지 헤더', async () => {
  const s = await startServer()
  try {
    const client = await s.registerClient()
    const r = await s.request(s.goodAuthorize(client.client_id, newPkce()))
    assert.equal(r.status, 200)
    const html = r.text
    assert.match(html, /initializeApp\([^)]*'mcp-login'\)/)
    assert.match(html, /inMemoryPersistence/)
    assert.match(html, /initializeAuth\(/)
    assert.doesNotMatch(html, /localStorage|sessionStorage|indexedDB|getAuth\(/)
    assert.doesNotMatch(html, /\[DEFAULT\]/)
    const cfg = JSON.parse(/<script type="application\/json" id="mcp-config">([^<]*)<\/script>/.exec(html)[1])
    assert.deepEqual(cfg.firebase, s.env.webConfig)
    assert.equal(cfg.authEmulator, 'http://127.0.0.1:9099') // demo- 행에서만
    // 입력란은 비어 있다 (value 속성 없음)
    assert.match(html, /<input[^>]*id="email"[^>]*>/)
    assert.doesNotMatch(/<input[^>]*id="email"[^>]*>/.exec(html)[0], /value=/)
    assert.doesNotMatch(/<input[^>]*id="password"[^>]*>/.exec(html)[0], /value=/)
    const csp = r.headers.get('content-security-policy')
    assert.match(csp, /frame-ancestors 'none'/)
    assert.match(csp, /script-src [^;]*'nonce-/)
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/)
    assert.equal(r.headers.get('x-frame-options'), 'DENY')
    assert.equal(r.headers.get('cache-control'), 'no-store')
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
  } finally { await s.close() }
})

test('AC-003 표에 없는 프로젝트로 띄운 서버는 모든 요청을 거부한다', async () => {
  const s = await startServer({ envOverride: null, envSource: { GCLOUD_PROJECT: 'evil-project' } })
  try {
    for (const p of ['/.well-known/oauth-authorization-server', '/oauth/authorize?client_id=x', '/mcp']) {
      const r = await s.request(p, { method: p === '/mcp' ? 'POST' : 'GET' })
      assert.equal(r.status, 500, p)
      assert.equal(r.headers.get('cache-control'), 'no-store')
      assert.doesNotMatch(r.text, /evil-project/)
    }
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-004·005·006 ───────────────────────────────
test('AC-004 동의 화면 내용 — 클라이언트 이름(스스로 밝힌 값)·리디렉션 호스트·읽기 전용·직원 이름·이메일·시설명·경고·허용/거부', async () => {
  const s = await startServer()
  try {
    const client = await s.registerClient([CALLBACK], '<b>Claude</b>')
    const o = await s.obtainCode('uB', { client, decision: 'deny' })
    const html = o.login.text
    assert.equal(o.login.status, 200)
    assert.match(html, /&lt;b&gt;Claude&lt;\/b&gt;/) // 이스케이프됨
    assert.doesNotMatch(html, /<b>Claude<\/b>/)
    assert.match(html, /클라이언트가 스스로 밝힌 이름/)
    assert.match(html, /claude\.ai/)
    assert.match(html, /읽기 전용/)
    assert.match(html, /비/) // 이름
    assert.match(html, /b@f1\.test/)
    assert.match(html, /에프원시설/)
    assert.match(html, /이 연결을 지금 직접 시작한 경우에만 허용하세요/)
    assert.match(html, /name="decision" value="allow"/)
    assert.match(html, /name="decision" value="deny"/)
    assert.match(o.login.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.match(o.login.headers.get('content-security-policy'), /form-action 'self' https:\/\/claude\.ai/)
    // 시설명은 화면이 보낸(검증된) ID 토큰으로 사용자 자격 읽기
    const fr = s.readerCalls.find(c => c.path === 'facilities/F1')
    assert.ok(fr && fr.idToken.startsWith('idtok-uB-'))
    // 거부 → access_denied, 코드 0건
    assert.equal(o.consentRes.status, 302)
    assert.equal(o.loc.origin + o.loc.pathname, CALLBACK)
    assert.equal(o.loc.searchParams.get('error'), 'access_denied')
    assert.equal(o.loc.searchParams.get('state'), 'st-123')
    assert.equal(o.code, null)
    assert.equal(s.db.dump(COLLECTIONS.codes).length, 0)
    // 허용 → 코드
    const ok = await s.obtainCode('uB', { client })
    assert.equal(ok.consentRes.status, 302)
    assert.ok(ok.code && ok.code.length >= 43)
    assert.equal(ok.loc.searchParams.get('state'), 'st-123')
    assert.equal(s.db.dump(COLLECTIONS.codes).length, 1)
    // 개시표는 동의 뒤 지워진다(재사용 불가)
    const again = await s.request('/oauth/consent', { method: 'POST', form: { state_id: ok.stateId, consent: s.hidden(ok.login.text, 'consent'), decision: 'allow' } })
    assert.equal(again.status, 400)
  } finally { await s.close() }
})

test('AC-005 로그인 ID 토큰 검증 — 다른 프로젝트·auth_time 6분·폐기·쓴 개시표는 거부(감사 기록), 정상만 동의 화면', async () => {
  const s = await startServer()
  try {
    const client = await s.registerClient()
    const start = async () => s.hidden((await s.request(s.goodAuthorize(client.client_id, newPkce()))).text, 'state_id')
    const isConsent = (r) => r.status === 200 && /name="consent"/.test(r.text)
    const st1 = await start()
    const r1 = await s.request('/oauth/login', { method: 'POST', form: { state_id: st1, id_token: s.loginToken('uB', { aud: 'other-project' }) } })
    const st2 = await start()
    const r2 = await s.request('/oauth/login', { method: 'POST', form: { state_id: st2, id_token: s.loginToken('uB', { authTimeAgoSec: 6 * 60 }) } })
    const st3 = await start()
    const r3 = await s.request('/oauth/login', { method: 'POST', form: { state_id: st3, id_token: s.loginToken('uB', { revoked: true }) } })
    const st4 = await start()
    const ok = await s.request('/oauth/login', { method: 'POST', form: { state_id: st4, id_token: s.loginToken('uB') } })
    const r4 = await s.request('/oauth/login', { method: 'POST', form: { state_id: st4, id_token: s.loginToken('uB') } })
    for (const [label, r] of [['(1) 다른 프로젝트', r1], ['(2) auth_time 6분', r2], ['(3) 폐기', r3], ['(4) 쓴 개시표', r4]]) {
      assert.ok(!isConsent(r), label)
      assert.ok(r.status >= 400, `${label} ${r.status}`)
      assert.equal(r.headers.get('cache-control'), 'no-store')
    }
    assert.ok(isConsent(ok), '(5) 정상은 동의 화면')
    assert.ok(s.verifyCalls.every(c => c.checkRevoked === true), '폐기 확인 포함 검증')
    const audit = s.db.dump(COLLECTIONS.audit).filter(a => a.name === 'login')
    const reasons = audit.filter(a => a.outcome === 'denied').map(a => a.denyReason)
    for (const want of ['wrong_project', 'stale_auth_time', 'id_token_revoked', 'state_used']) assert.ok(reasons.includes(want), `${want} in ${reasons}`)
    assert.equal(audit.filter(a => a.outcome === 'success').length, 1)
    // 거부된 개시표(1)~(3)는 다시 정상 토큰으로 쓸 수 있다(비밀번호 재입력 허용) — 소모되지 않았음
    const retry = await s.request('/oauth/login', { method: 'POST', form: { state_id: st1, id_token: s.loginToken('uB') } })
    assert.ok(isConsent(retry))
    // 10분 지난 개시표는 거부
    const st5 = await start()
    s.clock.t += 10 * MIN + 1000
    const r5 = await s.request('/oauth/login', { method: 'POST', form: { state_id: st5, id_token: s.loginToken('uB') } })
    assert.ok(!isConsent(r5))
  } finally { await s.close() }
})

test('AC-006 공격자 시작 인가 — 비밀번호 전엔 동의 불가, 거부 시 코드·토큰 0, 허용은 감사 기록(클라이언트·호스트)에 남는다', async () => {
  const s = await startServer()
  try {
    const attacker = await s.registerClient([CALLBACK], 'Totally Claude')
    const pk = newPkce()
    // 로그인 없이 바로 동의 POST — 개시표만으로는 동의할 수 없다
    const a = await s.request(s.goodAuthorize(attacker.client_id, pk))
    const stateId = s.hidden(a.text, 'state_id')
    const direct = await s.request('/oauth/consent', { method: 'POST', form: { state_id: stateId, consent: 'guess', decision: 'allow' } })
    assert.equal(direct.status, 400)
    assert.equal(s.db.dump(COLLECTIONS.codes).length, 0)
    const denied = await s.obtainCode('uB', { client: attacker, decision: 'deny' })
    assert.equal(denied.code, null)
    assert.equal(s.db.dump(COLLECTIONS.codes).length + s.db.dump(COLLECTIONS.tokens).length, 0)
    const allowed = await s.obtainCode('uB', { client: attacker })
    assert.ok(allowed.code)
    const ev = s.db.dump(COLLECTIONS.audit).find(x => x.name === 'consent' && x.outcome === 'success')
    assert.equal(ev.uid, 'uB')
    assert.equal(ev.argsSummary.clientId, attacker.client_id)
    assert.equal(ev.argsSummary.redirectHost, 'claude.ai')
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-007 ───────────────────────────────
test('AC-007 인가 코드 — 값 하나라도 다르면 거부, 61초 뒤 거부, 재사용 시 계열 폐기, 기록은 해시만', async () => {
  const s = await startServer()
  try {
    const o = await s.obtainCode('uB')
    const other = await s.registerClient()
    const bad = [
      ['(1) code_verifier', { code_verifier: newPkce().verifier }],
      ['(2) redirect_uri', { redirect_uri: 'https://claude.com/api/mcp/auth_callback' }],
      ['(3) client_id', { client_id: other.client_id }],
      ['(4) resource', { resource: 'https://other.example/mcp' }]
    ]
    for (const [label, extra] of bad) {
      const r = await s.exchange(o.code, o.client, o.pk, extra)
      assert.equal(r.status, 400, label)
      assert.equal(r.json.error, 'invalid_grant', label)
      assert.equal(r.json.access_token, undefined, label)
    }
    const noRes = await s.exchange(o.code, o.client, o.pk, { resource: '' })
    assert.equal(noRes.status, 400)
    assert.equal(noRes.json.error, 'invalid_request')
    // 코드 기록에는 원문 없음
    const codeDocs = s.db.dump(COLLECTIONS.codes)
    assert.equal(codeDocs.length, 1)
    assert.ok(!JSON.stringify(codeDocs).includes(o.code))
    assert.equal(codeDocs[0].id, crypto.createHash('sha256').update(o.code).digest('hex'))
    // (6) 정상 교환 → 재사용
    const t1 = await s.exchange(o.code, o.client, o.pk)
    assert.equal(t1.status, 200, t1.text)
    assert.equal((await s.callMcp(t1.json.access_token)).status, 200)
    const t2 = await s.exchange(o.code, o.client, o.pk)
    assert.equal(t2.status, 400)
    assert.equal(t2.json.error, 'invalid_grant')
    assert.equal((await s.callMcp(t1.json.access_token)).status, 401, '재사용 감지 뒤 첫 교환 접근 토큰 폐기')
    assert.equal((await s.refresh(t1.json.refresh_token, o.client)).status, 400, '갱신 토큰도 폐기')
    // (5) 61초 뒤
    const late = await s.obtainCode('uB')
    s.clock.t += 61 * 1000
    const r5 = await s.exchange(late.code, late.client, late.pk)
    assert.equal(r5.status, 400)
    assert.equal(r5.json.error, 'invalid_grant')
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-008 ───────────────────────────────
test('AC-008 토큰 — no-store, 해시 저장·resource 결속, 갱신 회전·재사용 시 계열 폐기, 유휴 14일·절대 30일·접근 1시간', async () => {
  const s = await startServer()
  try {
    const { client, tokens, tokenRes } = await s.tokensFor('uB')
    assert.equal(tokenRes.headers.get('cache-control'), 'no-store')
    assert.equal(tokenRes.json.token_type, 'Bearer')
    assert.equal(tokenRes.json.expires_in, 3600)
    const mcp = await s.callMcp(tokens.access_token)
    assert.equal(mcp.status, 200)
    assert.equal(mcp.headers.get('cache-control'), 'no-store')
    // (2) 토큰 기록 — 원문 없음, 해시·resource
    const recs = s.db.dump(COLLECTIONS.tokens)
    assert.equal(recs.length, 2)
    const all = JSON.stringify(recs) + JSON.stringify(s.db.dump(COLLECTIONS.families)) + JSON.stringify(s.db.dump(COLLECTIONS.audit)) + JSON.stringify(s.logs)
    assert.ok(!all.includes(tokens.access_token) && !all.includes(tokens.refresh_token))
    assert.ok(recs.every(r => /^[0-9a-f]{64}$/.test(r.id) && r.resource === s.resource))
    // (3) 회전 + 재사용
    const r2 = await s.refresh(tokens.refresh_token, client)
    assert.equal(r2.status, 200, r2.text)
    assert.notEqual(r2.json.refresh_token, tokens.refresh_token)
    assert.equal(r2.headers.get('cache-control'), 'no-store')
    assert.equal((await s.callMcp(r2.json.access_token)).status, 200)
    const reuse = await s.refresh(tokens.refresh_token, client)
    assert.equal(reuse.status, 400)
    assert.equal(reuse.json.error, 'invalid_grant')
    assert.equal((await s.callMcp(r2.json.access_token)).status, 401, 'r2 로 받은 접근 토큰도 폐기')
    assert.equal((await s.refresh(r2.json.refresh_token, client)).status, 400, 'r2 도 폐기')

    // (4) 유휴 14일 1분
    const idle = await s.tokensFor('uB')
    s.clock.t += 14 * DAY + MIN
    assert.equal((await s.refresh(idle.tokens.refresh_token, idle.client)).status, 400)
    // (6) 접근 토큰 1시간 1분
    const acc = await s.tokensFor('uB')
    s.clock.t += 60 * MIN + MIN
    assert.equal((await s.callMcp(acc.tokens.access_token)).status, 401)
    // (5) 절대 30일 — 13일마다 갱신하며 버티다 30일 1분에 거부
    const abs = await s.tokensFor('uB')
    let rt = abs.tokens.refresh_token
    for (let i = 0; i < 2; i++) {
      s.clock.t += 13 * DAY
      const r = await s.refresh(rt, abs.client)
      assert.equal(r.status, 200, `갱신 ${i}: ${r.text}`)
      rt = r.json.refresh_token
    }
    s.clock.t += 4 * DAY + MIN // 최초 인가 후 30일 1분
    assert.equal((await s.refresh(rt, abs.client)).status, 400)
    // 다른 client_id·resource 로 갱신 거부
    const z = await s.tokensFor('uB')
    const other = await s.registerClient()
    assert.equal((await s.refresh(z.tokens.refresh_token, other)).status, 400)
    assert.equal((await s.refresh(z.tokens.refresh_token, z.client, { resource: 'https://other.example/mcp' })).status, 400)
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-009 ───────────────────────────────
test('AC-009 다른 resource·발급 안 한 값·폐기·만료 토큰 → 401, 도구 실행 0건', async () => {
  const s = await startServer()
  try {
    // 다른 resource 용으로 발급된 토큰 — 저장소에 직접 만들어 둔다
    const store = createOAuthStore({ db: s.db, now: () => s.clock.t })
    const pk = newPkce()
    const code = await store.createCode({ clientId: 'dcr_x', redirectUri: CALLBACK, codeChallenge: pk.challenge, resource: 'https://other.example/mcp', uid: 'uB', email: 'b@f1.test', facilityId: 'F1', authTime: Math.floor(s.clock.t / 1000) })
    const ex = await store.exchangeCode(code, () => null)
    assert.ok(ex.ok)
    const revoked = await s.tokensFor('uB')
    assert.equal((await s.request('/oauth/revoke', { method: 'POST', form: { token: revoked.tokens.access_token, client_id: revoked.client.client_id } })).status, 200)
    const expired = await s.tokensFor('uB')
    const live = await s.tokensFor('uB')
    s.clock.t += 61 * MIN
    const fresh = await s.tokensFor('uB')
    s.mcpCalls.length = 0
    for (const [label, tok] of [['다른 resource', ex.accessToken], ['발급 안 한 값', 'mcp_at_' + b64url(crypto.randomBytes(32))], ['폐기', revoked.tokens.access_token], ['만료', expired.tokens.access_token], ['빈 값', ''], ['Bearer 아님', null]]) {
      const r = tok === null
        ? await s.request('/mcp', { method: 'POST', headers: { authorization: 'Basic abc' }, json: {} })
        : await s.callMcp(tok)
      assert.equal(r.status, 401, label)
      assert.match(r.headers.get('www-authenticate'), /resource_metadata=/)
    }
    assert.equal(s.mcpCalls.length, 0)
    assert.equal((await s.callMcp(live.tokens.access_token)).status, 401) // 1시간 지남
    assert.equal((await s.callMcp(fresh.tokens.access_token)).status, 200)
    assert.deepEqual(s.mcpCalls, [{ uid: 'uB', facilityId: 'F1' }])
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-011 (인가 단계) ───────────────────────────────
test('AC-011 자격 없는 여섯 계정은 동의 화면·코드 없음, 시설 없는 계정은 안내 문구', async () => {
  const s = await startServer()
  try {
    for (const uid of ['uP', 'uN', 'uI', 'uX', 'uS0', 'uZ']) {
      const o = await s.obtainCode(uid)
      assert.doesNotMatch(o.login.text, /name="consent"/, uid)
      assert.equal(o.login.status, 403, uid)
      assert.equal(o.code, null, uid)
      if (uid === 'uS0' || uid === 'uZ') assert.match(o.login.text, /소속 시설이 없어 연결할 수 없습니다/, uid)
    }
    assert.equal(s.db.dump(COLLECTIONS.codes).length, 0)
    const reasons = s.db.dump(COLLECTIONS.audit).filter(a => a.name === 'login' && a.outcome === 'denied').map(a => a.denyReason)
    assert.deepEqual(reasons.sort(), ['auth_disabled', 'facility_not_found', 'inactive', 'inactive', 'inactive', 'no_facility'])
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-012 (OAuth·라우터 부분) ───────────────────────────────
test('AC-012 매 호출 재확인 — 자격이 바뀌면 /mcp 거부 + 그 uid 의 계열 전부 폐기(갱신도 거부), 다른 직원은 무영향', async () => {
  const s = await startServer()
  try {
    const b1 = await s.tokensFor('uB')
    const b2 = await s.tokensFor('uB')
    const c1 = await s.tokensFor('uC')
    s.accounts.uB.doc.active = false
    s.mcpCalls.length = 0
    assert.equal((await s.callMcp(b1.tokens.access_token)).status, 401)
    assert.equal(s.mcpCalls.length, 0)
    s.accounts.uB.doc.active = true // 되살려도 이미 폐기된 계열은 돌아오지 않는다
    assert.equal((await s.callMcp(b2.tokens.access_token)).status, 401)
    assert.equal((await s.refresh(b2.tokens.refresh_token, b2.client)).status, 400)
    assert.ok(s.db.dump(COLLECTIONS.families).filter(f => f.uid === 'uB').every(f => f.revoked === true))
    assert.equal((await s.callMcp(c1.tokens.access_token)).status, 200)
    // 갱신 때도 재확인 — 비밀번호 변경(토큰 무효화 시각) 뒤 갱신 거부
    const c2 = await s.tokensFor('uC')
    s.accounts.uC.auth.tokensValidAfterTime = new Date(s.clock.t + 5000).toUTCString()
    assert.equal((await s.refresh(c2.tokens.refresh_token, c2.client)).status, 400)
    assert.ok(s.db.dump(COLLECTIONS.families).filter(f => f.uid === 'uC').every(f => f.revoked === true))
  } finally { await s.close() }
})

// ─────────────────────────────── AC-MCP-013 (1) ───────────────────────────────
test('AC-013(1) RFC 7009 폐기 — 접근 토큰은 그 토큰만, 갱신 토큰은 계열, 모르는 값도 200, 다른 직원 무영향', async () => {
  const s = await startServer()
  try {
    const b = await s.tokensFor('uB')
    const b2 = await s.tokensFor('uB')
    const c = await s.tokensFor('uC')
    const r = await s.request('/oauth/revoke', { method: 'POST', form: { token: b.tokens.access_token, token_type_hint: 'access_token', client_id: b.client.client_id } })
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    assert.equal((await s.callMcp(b.tokens.access_token)).status, 401)
    assert.equal((await s.callMcp(b2.tokens.access_token)).status, 200)
    assert.equal((await s.callMcp(c.tokens.access_token)).status, 200)
    assert.equal((await s.request('/oauth/revoke', { method: 'POST', form: { token: 'nope', client_id: b.client.client_id } })).status, 200)
    // 다른 클라이언트 이름으로는 폐기되지 않는다
    const other = await s.registerClient()
    await s.request('/oauth/revoke', { method: 'POST', form: { token: c.tokens.access_token, client_id: other.client_id } })
    assert.equal((await s.callMcp(c.tokens.access_token)).status, 200)
    // 갱신 토큰 폐기 → 계열 전부
    await s.request('/oauth/revoke', { method: 'POST', form: { token: b2.tokens.refresh_token, client_id: b2.client.client_id } })
    assert.equal((await s.callMcp(b2.tokens.access_token)).status, 401)
    assert.equal((await s.refresh(b2.tokens.refresh_token, b2.client)).status, 400)
    assert.ok(s.db.dump(COLLECTIONS.audit).some(a => a.name === 'revoke' && a.outcome === 'success'))
  } finally { await s.close() }
})

// ─────────────────────────────── DCR · 한도 · TTL (AC-024 OAuth 부분) ───────────────────────────────
test('DCR — 허용 목록의 Claude 콜백만, 공개 클라이언트만', async () => {
  const s = await startServer()
  try {
    assert.ok(CLAUDE_CLIENT_ALLOWLIST.dcrRedirectUris.includes('https://claude.ai/api/mcp/auth_callback'))
    assert.ok(CLAUDE_CLIENT_ALLOWLIST.dcrRedirectUris.includes('https://claude.com/api/mcp/auth_callback'))
    const reg = (json) => s.request('/oauth/register', { method: 'POST', json })
    const bad = [
      { client_name: 'x', redirect_uris: ['https://evil.example/cb'] },
      { client_name: 'x', redirect_uris: [CALLBACK, 'https://evil.example/cb'] },
      { client_name: 'x', redirect_uris: [] },
      { client_name: 'x', redirect_uris: [CALLBACK + '/'] },
      { client_name: 'x', redirect_uris: [CALLBACK], token_endpoint_auth_method: 'client_secret_basic' },
      { client_name: 'x', redirect_uris: [CALLBACK], grant_types: ['implicit'] }
    ]
    for (const b of bad) {
      const r = await reg(b)
      assert.equal(r.status, 400, JSON.stringify(b))
      assert.match(r.json.error, /^invalid_(redirect_uri|client_metadata)$/)
    }
    const ok = await reg({ client_name: 'Claude', redirect_uris: [CALLBACK] })
    assert.equal(ok.status, 201)
    assert.match(ok.json.client_id, /^dcr_/)
    assert.equal(ok.json.token_endpoint_auth_method, 'none')
    assert.equal(ok.json.client_secret, undefined)
    assert.equal(ok.headers.get('cache-control'), 'no-store')
    const notJson = await s.request('/oauth/register', { method: 'POST', raw: '{oops', headers: { 'content-type': 'application/json' } })
    assert.equal(notJson.status, 400)
  } finally { await s.close() }
})

test('AC-024(2)(3)(4) IP 1분 30회 · DCR IP 1시간 10건 · 활성 DCR 500개 → 429', async () => {
  const s = await startServer()
  try {
    const ip = '203.0.113.7'
    const results = []
    for (let i = 0; i < 31; i++) results.push((await s.request('/oauth/authorize?client_id=dcr_none', { ip })).status)
    assert.ok(results.slice(0, 30).every(x => x !== 429), JSON.stringify(results))
    assert.equal(results[30], 429)
    // 다음 1분 창은 다시 열린다
    s.clock.t += MIN
    assert.notEqual((await s.request('/oauth/authorize?client_id=dcr_none', { ip })).status, 429)
    // 토큰·폐기·로그인도 같은 IP 한도
    const ip2 = '203.0.113.8'
    for (let i = 0; i < 30; i++) await s.request('/oauth/token', { method: 'POST', form: { grant_type: 'x' }, ip: ip2 })
    assert.equal((await s.request('/oauth/revoke', { method: 'POST', form: { token: 'x' }, ip: ip2 })).status, 429)

    const ip3 = '203.0.113.9'
    const regs = []
    for (let i = 0; i < 11; i++) regs.push((await s.request('/oauth/register', { method: 'POST', json: { client_name: 'c', redirect_uris: [CALLBACK] }, ip: ip3 })).status)
    assert.deepEqual(regs, [...Array(10).fill(201), 429])

    // 활성 클라이언트 500개
    const now = s.clock.t
    const batch = s.db.batch()
    const existing = s.db.dump(COLLECTIONS.clients).length
    for (let i = existing; i < 500; i++) batch.set(s.db.collection(COLLECTIONS.clients).doc(`dcr_fill${i}`), { kind: 'dcr', clientName: 'f', redirectUris: [CALLBACK], createdAt: now, expireAt: new Date(now + 30 * DAY) })
    await batch.commit()
    const over = await s.request('/oauth/register', { method: 'POST', json: { client_name: 'c', redirect_uris: [CALLBACK] } })
    assert.equal(over.status, 429)
    assert.equal(s.db.dump(COLLECTIONS.clients).length, 500)
  } finally { await s.close() }
})

test('AC-024(5) 서버 전용 컬렉션 7종 모두 expireAt(Date) — 값이 REQ-008 수명과 맞는다', async () => {
  const s = await startServer()
  try {
    const t0 = s.clock.t
    const { client } = await s.tokensFor('uB')
    await s.obtainCode('uB', { client }) // 코드 하나는 교환하지 않고 남긴다
    await s.request(s.goodAuthorize(client.client_id, newPkce())) // 개시표 하나 남긴다
    const at = (d) => (d.expireAt instanceof Date ? d.expireAt.getTime() : NaN)
    const states = s.db.dump(COLLECTIONS.states)
    assert.ok(states.length >= 1 && states.every(d => at(d) === t0 + LIFETIMES.stateMs))
    const codes = s.db.dump(COLLECTIONS.codes)
    assert.ok(codes.length === 2 && codes.every(d => at(d) === t0 + LIFETIMES.codeMs))
    const clients = s.db.dump(COLLECTIONS.clients)
    assert.ok(clients.length === 1 && clients.every(d => at(d) === t0 + LIFETIMES.clientIdleMs))
    const toks = s.db.dump(COLLECTIONS.tokens)
    assert.equal(at(toks.find(d => d.kind === 'access')), t0 + LIFETIMES.accessMs)
    assert.equal(at(toks.find(d => d.kind === 'refresh')), t0 + LIFETIMES.refreshIdleMs)
    const fams = s.db.dump(COLLECTIONS.families)
    assert.ok(fams.length === 1 && at(fams[0]) === t0 + LIFETIMES.refreshAbsoluteMs)
    const rl = s.db.dump(COLLECTIONS.rateLimits)
    assert.ok(rl.length > 0 && rl.every(d => Number.isFinite(at(d)) && at(d) > t0 + LIFETIMES.rateExtraMs - 1))
    const audit = s.db.dump(COLLECTIONS.audit)
    assert.ok(audit.length > 0 && audit.every(d => at(d) === at(d) && at(d) - (d.at instanceof Date ? d.at.getTime() : d.at) === LIFETIMES.auditMs))
    assert.equal(LIFETIMES.stateMs, 10 * MIN)
    assert.equal(LIFETIMES.codeMs, 60 * 1000)
    assert.equal(LIFETIMES.clientIdleMs, 30 * DAY)
    assert.equal(LIFETIMES.accessMs, 60 * MIN)
    assert.equal(LIFETIMES.refreshIdleMs, 14 * DAY)
    assert.equal(LIFETIMES.refreshAbsoluteMs, 30 * DAY)
    assert.equal(LIFETIMES.auditMs, 365 * DAY)
    assert.deepEqual(Object.values(COLLECTIONS).sort(), ['mcpAuditLog', 'mcpOAuthClients', 'mcpOAuthCodes', 'mcpOAuthStates', 'mcpRateLimits', 'mcpTokenFamilies', 'mcpTokens'])
  } finally { await s.close() }
})

test('모든 응답 no-store · 감사 기록과 로그에 토큰·ID 토큰 문자열 0건 · 모르는 경로 404', async () => {
  const s = await startServer()
  try {
    const o = await s.tokensFor('uB')
    const seen = [o.authorize, o.login, o.consentRes, o.tokenRes]
    seen.push(await s.request('/nope'))
    seen.push(await s.request('/oauth/token', { method: 'GET' }))
    seen.push(await s.request('/oauth/token', { method: 'POST', form: { grant_type: 'password' } }))
    for (const r of seen) assert.equal(r.headers.get('cache-control'), 'no-store', r.status + ' ' + r.text.slice(0, 80))
    assert.equal(seen[4].status, 404)
    assert.equal(seen[5].status, 405)
    assert.equal(seen[6].json.error, 'unsupported_grant_type')
    const blob = JSON.stringify(s.db.dump(COLLECTIONS.audit)) + JSON.stringify(s.logs)
    for (const secret of [o.tokens.access_token, o.tokens.refresh_token, o.code, s.hidden(o.login.text, 'consent'), o.stateId]) assert.ok(!blob.includes(secret))
    assert.ok(!/idtok-/.test(blob))
    // 로그는 감사 기록과 같은 항목을 구조화해 남긴다
    assert.ok(s.logs.some(l => l.kind === 'oauth' && l.name === 'token' && l.outcome === 'success' && l.uid === 'uB'))
  } finally { await s.close() }
})
