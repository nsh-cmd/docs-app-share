// 커넥터 OAuth 인가 서버 에뮬레이터 시험 (SPEC-MCP-CONNECTOR-001 M4) — Auth·Firestore 에뮬레이터 전용, 클라우드 접속 없음
// 사용: npm run check:mcp-oauth
//   = firebase emulators:exec --project demo-mcp --only auth,firestore "node tools/mcp-connector/check-oauth-flow.mjs"
//
// 실제 라우터(functions/mcp/http.js)를 내 컴퓨터(127.0.0.1)의 node http 서버로 띄우고, 운영과 같은 기본 의존성
// (oauth/adminDeps — Admin Firestore·verifyIdToken·adminAccountDeps, 사용자 ID 토큰 REST 읽기)을 그대로 쓴다.
// 바꿔 끼우는 것은 셋뿐: CIMD 가져오기(가짜 — 외부 접속 금지), MCP 처리(M5 전 — 기록만), 시계(수명 시험용 앞당김).
// 로그인은 Auth 에뮬레이터 비밀번호 로그인 REST 로 받은 진짜 ID 토큰을 쓴다(로그인 화면 JS 가 하는 일과 같은 결과).
// 확인하는 것: AC-MCP-001~009 · 011 · 012 · 013(1)~(3) · 024(2)~(5) 의 OAuth 부분 (013(2)(3) 은 「연결 해제」 callable 처리기 — M6).
import fs from 'fs'
import http from 'http'
import crypto from 'crypto'
import { createRequire } from 'module'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'

// ── 0. 격리 확인 — demo- 프로젝트 + 에뮬레이터 주소가 없으면 멈춘다 ──
const PROJECT = process.env.GCLOUD_PROJECT || ''
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || ''
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || ''
if (!PROJECT.startsWith('demo-') || !AUTH_HOST || !FS_HOST) {
  console.error(`✗ 에뮬레이터 전용 시험입니다 — GCLOUD_PROJECT=${PROJECT || '(없음)'} FIREBASE_AUTH_EMULATOR_HOST=${AUTH_HOST || '(없음)'} FIRESTORE_EMULATOR_HOST=${FS_HOST || '(없음)'}`)
  console.error('  npm run check:mcp-oauth 로 실행하세요 (firebase emulators:exec --project demo-mcp --only auth,firestore).')
  process.exit(1)
}

const require = createRequire(new URL('../../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore, Timestamp } = require('firebase-admin/firestore')
const { createMcpHttpHandler } = require('./mcp/http')
const { resolveEnvironment } = require('./mcp/config/environments')
const { COLLECTIONS, LIFETIMES } = require('./mcp/oauth/store')

const failures = []
let passed = 0
const check = (label, ok, detail = '') => {
  if (ok) { passed++; console.log(`  ✅ ${label}`) } else { failures.push(`${label} ${detail}`); console.log(`  ❌ ${label} ${detail}`) }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const MIN = 60 * 1000
const DAY = 24 * 60 * MIN
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const PASSWORD = 'emu-only-pass-1'
const b64url = (b) => Buffer.from(b).toString('base64url')
const newPkce = () => { const verifier = b64url(crypto.randomBytes(32)); return { verifier, challenge: b64url(crypto.createHash('sha256').update(verifier).digest()) } }

// ── 1. 서버 — 주소를 먼저 잡고, 그 주소를 시험 주소(MCP_EMULATOR_BASE_URL)로 환경 표에 넣는다 ──
let handler = null
const server = http.createServer((req, res) => handler(req, res))
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
process.env.MCP_EMULATOR_BASE_URL = BASE
const env = resolveEnvironment(process.env)
check('환경 표 — demo-mcp 행, appOrigin 은 시험 서버(loopback)', env.isEmulator && env.appOrigin === BASE)

// ── 2. 고정 자료 (보안 규칙은 저장소 firestore.rules 그대로) ──
const [fsHost, fsPort] = FS_HOST.split(':')
const testEnv = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: fs.readFileSync('firestore.rules', 'utf8'), host: fsHost, port: Number(fsPort) } })
await testEnv.clearFirestore()
initializeApp({ projectId: PROJECT })
const adminAuth = getAuth()
const db = getFirestore()
const ACCOUNTS = {
  uB: { email: 'b@f1.test', user: { name: '비', role: 'reviewer', active: true, facilityId: 'F1' } },
  uC: { email: 'c@f1.test', user: { name: '씨', role: 'user', active: true, facilityId: 'F1' } },
  uR: { email: 'r@f1.test', user: { name: '폐기시험', role: 'user', active: true, facilityId: 'F1' } },
  uD: { email: 'd@f1.test', user: { name: '비활성될직원', role: 'user', active: true, facilityId: 'F1' } },
  uE: { email: 'e@f1.test', user: { name: '비밀번호바꿀직원', role: 'user', active: true, facilityId: 'F1' } },
  uP: { email: 'p@f1.test', user: { name: '대기', role: 'pending', active: false, facilityId: 'F1' } },
  uN: { email: 'n@f1.test', user: { name: '필드없음', role: 'user', facilityId: 'F1' } },
  uI: { email: 'i@f1.test', user: { name: '비활성', role: 'user', active: false, facilityId: 'F1' } },
  uX: { email: 'x@f1.test', user: { name: '중지될직원', role: 'user', active: true, facilityId: 'F1' } },
  uS0: { email: 's0@f1.test', user: { name: '시설없는슈퍼', role: 'superadmin', active: true, facilityId: '' } },
  uZ: { email: 'z@f1.test', user: { name: '없는시설', role: 'user', active: true, facilityId: 'F9' } }
}
for (const [uid, a] of Object.entries(ACCOUNTS)) {
  await adminAuth.createUser({ uid, email: a.email, password: PASSWORD })
  await db.doc(`users/${uid}`).set({ email: a.email, ...a.user })
}
await db.doc('facilities/F1').set({ name: '에프원시설', kind: 'internal' })

// ── 3. 라우터 조립 — 운영 기본값 + 가짜 CIMD·MCP 처리·앞당길 수 있는 시계 ──
let skewMs = 0
const now = () => Date.now() + skewMs
const cimdRoutes = new Map()
const cimdCalls = []
const mcpCalls = []
const logs = []
handler = createMcpHttpHandler({
  env,
  now,
  cimdFetch: async (url, init = {}) => {
    cimdCalls.push({ url: String(url), redirect: init.redirect })
    const r = cimdRoutes.get(String(url))
    if (!r) throw new Error('외부 주소 요청 차단: ' + url)
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status || 200, headers: r.headers || {} })
  },
  handleMcp: async (req, res, ctx) => {
    mcpCalls.push({ uid: ctx.account.uid, facilityId: ctx.account.facilityId })
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json')
    res.end('{"jsonrpc":"2.0","id":1,"result":{}}')
  },
  log: (o) => logs.push(o)
})

// ── 4. 요청 도구 ──
let ipSeq = 1
const freshIp = () => `10.9.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`
const request = async (path, { method = 'GET', form, json, headers = {}, ip = freshIp() } = {}) => {
  const h = { 'x-forwarded-for': ip, ...headers }
  let body
  if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString() }
  if (json) { h['content-type'] = 'application/json'; body = JSON.stringify(json) }
  const res = await fetch(BASE + path, { method, headers: h, body, redirect: 'manual' })
  const text = await res.text()
  let parsed = null
  try { parsed = JSON.parse(text) } catch {}
  return { status: res.status, headers: res.headers, text, json: parsed, location: res.headers.get('location') }
}
const RESOURCE = `${BASE}/mcp`
const hidden = (html, name) => (new RegExp(`name="${name}" value="([^"]*)"`).exec(html) || [])[1]
const authorizePath = (p) => '/oauth/authorize?' + new URLSearchParams(Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined))).toString()
const goodParams = (clientId, pk) => ({ response_type: 'code', client_id: clientId, redirect_uri: CALLBACK, code_challenge: pk.challenge, code_challenge_method: 'S256', resource: RESOURCE, state: 'st-1' })
const register = async (name = 'Claude') => (await request('/oauth/register', { method: 'POST', json: { client_name: name, redirect_uris: [CALLBACK] } })).json
/** Auth 에뮬레이터 비밀번호 로그인 → 진짜 ID 토큰 (로그인 화면의 signInWithEmailAndPassword 와 같은 REST) */
const passwordIdToken = async (uid) => {
  const r = await fetch(`${env.identityToolkitUrl}/accounts:signInWithPassword?key=${env.apiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ACCOUNTS[uid].email, password: PASSWORD, returnSecureToken: true })
  })
  const j = await r.json()
  if (!j.idToken) throw new Error('비밀번호 로그인 실패: ' + uid)
  return j.idToken
}
const flow = async (uid, { client, pk = newPkce(), decision = 'allow', idToken } = {}) => {
  client = client || await register()
  const a = await request(authorizePath(goodParams(client.client_id, pk)))
  const stateId = hidden(a.text, 'state_id')
  const l = await request('/oauth/login', { method: 'POST', form: { state_id: stateId || '', id_token: idToken || await passwordIdToken(uid) } })
  const consent = hidden(l.text, 'consent')
  const c = consent ? await request('/oauth/consent', { method: 'POST', form: { state_id: stateId, consent, decision } }) : null
  const loc = c?.location ? new URL(c.location) : null
  return { client, pk, a, l, c, stateId, loc, code: loc ? loc.searchParams.get('code') : null }
}
const exchange = (o, extra = {}) => request('/oauth/token', { method: 'POST', form: { grant_type: 'authorization_code', code: o.code, redirect_uri: CALLBACK, client_id: o.client.client_id, code_verifier: o.pk.verifier, resource: RESOURCE, ...extra } })
const refresh = (rt, client, extra = {}) => request('/oauth/token', { method: 'POST', form: { grant_type: 'refresh_token', refresh_token: rt, client_id: client.client_id, resource: RESOURCE, ...extra } })
const callMcp = (tok) => request('/mcp', { method: 'POST', headers: tok ? { authorization: `Bearer ${tok}` } : {}, json: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })
const tokensFor = async (uid, opts) => { const o = await flow(uid, opts); const t = await exchange(o); return { ...o, t, tokens: t.json } }
const isLoginPage = (r) => r.status === 200 && /mcp-login/.test(r.text)
const isConsentPage = (r) => r.status === 200 && /name="consent"/.test(r.text)

// ── AC-MCP-001 ──
console.log('\n[AC-MCP-001 메타데이터]')
{
  const r = await callMcp(null)
  const m = /resource_metadata="([^"]+)"/.exec(r.headers.get('www-authenticate') || '')
  check('토큰 없는 /mcp → 401 + WWW-Authenticate resource_metadata', r.status === 401 && m && m[1] === `${BASE}/.well-known/oauth-protected-resource/mcp`)
  const prm = await request(new URL(m[1]).pathname)
  check('보호 자원 메타데이터 — resource·authorization_servers', prm.json?.resource === RESOURCE && prm.json?.authorization_servers?.[0] === BASE)
  const as = await request('/.well-known/oauth-authorization-server')
  check('인가 서버 메타데이터 — S256 만, code 만, 갱신 포함, CIMD 지원', JSON.stringify(as.json.code_challenge_methods_supported) === '["S256"]' &&
    JSON.stringify(as.json.response_types_supported) === '["code"]' && as.json.grant_types_supported.includes('refresh_token') && as.json.client_id_metadata_document_supported === true)
  check('세 응답 모두 Cache-Control: no-store', [r, prm, as].every(x => x.headers.get('cache-control') === 'no-store'))
}

// ── AC-MCP-002 ──
console.log('\n[AC-MCP-002 인가 요청 검증]')
{
  const client = await register()
  const pk = newPkce()
  const good = goodParams(client.client_id, pk)
  cimdRoutes.set('https://claude.ai/redirecting', { status: 302, body: '', headers: { location: 'https://evil.example/x' } })
  cimdRoutes.set('https://claude.ai/mismatch', { body: { client_id: 'https://claude.ai/other', redirect_uris: [CALLBACK] } })
  const cases = [
    { ...good, code_challenge: undefined, code_challenge_method: undefined },
    { ...good, code_challenge: pk.verifier, code_challenge_method: 'plain' },
    { ...good, client_id: 'dcr_unknownunknownunknown0' },
    { ...good, redirect_uri: CALLBACK + '/x' },
    { ...good, redirect_uri: CALLBACK + 'X' },
    { ...good, resource: undefined },
    { ...good, resource: 'https://other.example/mcp' },
    { ...good, client_id: 'https://evil.example/c.json' },
    { ...good, client_id: 'https://claude.ai/redirecting' },
    { ...good, client_id: 'https://claude.ai/mismatch' }
  ]
  const results = []
  for (const p of cases) results.push(await request(authorizePath(p)))
  check('잘못된 인가 요청 10가지 — 로그인 화면 0건', results.every(r => !isLoginPage(r)), results.map(r => r.status).join(','))
  check('오류 리디렉션은 검증된 콜백으로만, 코드 없음', results.filter(r => r.status === 302).every(r => r.location.startsWith(CALLBACK + '?') && new URL(r.location).searchParams.get('error') && !new URL(r.location).searchParams.get('code')))
  check('CIMD — 허용 밖 호스트 요청 0건, 리디렉션 대상 요청 0건, 모두 redirect:manual',
    cimdCalls.every(c => new URL(c.url).hostname === 'claude.ai' && c.redirect === 'manual') && cimdCalls.length === 2, JSON.stringify(cimdCalls))
  check('거부된 요청은 개시표를 만들지 않았다', (await db.collection(COLLECTIONS.states).count().get()).data().count === 0)
}

// ── AC-MCP-003 ──
console.log('\n[AC-MCP-003 로그인 화면]')
{
  const client = await register()
  const r = await request(authorizePath(goodParams(client.client_id, newPkce())))
  const cfg = JSON.parse(/id="mcp-config">([^<]*)</.exec(r.text)?.[1] || '{}')
  check('별도 앱 이름 mcp-login + inMemoryPersistence, [DEFAULT]·localStorage 없음',
    /initializeApp\(cfg\.firebase, 'mcp-login'\)/.test(r.text) && /inMemoryPersistence/.test(r.text) && !/localStorage|indexedDB|getAuth\(/.test(r.text))
  check('웹 설정은 서버 환경 표 값, 에뮬레이터 연결은 demo 행에서만', JSON.stringify(cfg.firebase) === JSON.stringify(env.webConfig) && cfg.authEmulator === `http://${AUTH_HOST}`)
  const csp = r.headers.get('content-security-policy') || ''
  check("frame-ancestors 'none' + X-Frame-Options DENY + nonce 스크립트", /frame-ancestors 'none'/.test(csp) && r.headers.get('x-frame-options') === 'DENY' && /script-src 'nonce-/.test(csp) && !/unsafe-inline/.test(csp))
}

// ── AC-MCP-004·006 ──
console.log('\n[AC-MCP-004·006 동의 화면·거부]')
{
  const client = await register('<i>Claude</i>')
  const denied = await flow('uB', { client, decision: 'deny' })
  const html = denied.l.text
  check('동의 화면 — 이름(이스케이프)·자기선언 표시·호스트·직원·이메일·시설명(사용자 자격 읽기)·읽기 전용·경고',
    isConsentPage(denied.l) && html.includes('&lt;i&gt;Claude&lt;/i&gt;') && html.includes('스스로 밝힌') && html.includes('claude.ai') &&
    html.includes('비') && html.includes('b@f1.test') && html.includes('에프원시설') && html.includes('읽기 전용') && html.includes('이 연결을 지금 직접 시작한 경우에만 허용하세요'))
  check('거부 → access_denied + state, 코드 없음', denied.loc?.searchParams.get('error') === 'access_denied' && denied.loc.searchParams.get('state') === 'st-1' && denied.code === null)
  const codesAfterDeny = (await db.collection(COLLECTIONS.codes).count().get()).data().count
  check('거부 뒤 인가 코드 기록 0건', codesAfterDeny === 0)
  const a = await request(authorizePath(goodParams(client.client_id, newPkce())))
  const direct = await request('/oauth/consent', { method: 'POST', form: { state_id: hidden(a.text, 'state_id'), consent: 'guess', decision: 'allow' } })
  check('로그인 없이 동의 POST → 거부', direct.status === 400)
  const allowed = await flow('uB', { client })
  const ev = (await db.collection(COLLECTIONS.audit).where('name', '==', 'consent').where('outcome', '==', 'success').get()).docs.map(d => d.data())
  check('허용 → 코드, 감사 기록에 uid·클라이언트·리디렉션 호스트', !!allowed.code && ev.some(e => e.uid === 'uB' && e.argsSummary.clientId === client.client_id && e.argsSummary.redirectHost === 'claude.ai'))
}

// ── AC-MCP-005 ──
console.log('\n[AC-MCP-005 로그인 ID 토큰 검증]')
{
  const client = await register()
  const start = async () => hidden((await request(authorizePath(goodParams(client.client_id, newPkce())))).text, 'state_id')
  // (1) 다른 프로젝트 — aud 가 다른 서명 없는 토큰(에뮬레이터 모양). Admin 이 aud 를 거부한다
  const realTok = await passwordIdToken('uB')
  const [h, p] = realTok.split('.')
  const pl = JSON.parse(Buffer.from(p, 'base64url').toString())
  const other = `${h}.${b64url(JSON.stringify({ ...pl, aud: 'other-project', iss: 'https://securetoken.google.com/other-project' }))}.`
  const r1 = await request('/oauth/login', { method: 'POST', form: { state_id: await start(), id_token: other } })
  // (2) auth_time 6분 전 — 서버 시계를 6분 앞당긴다
  const st2 = await start()
  const tok2 = await passwordIdToken('uB')
  skewMs = 6 * MIN
  const r2 = await request('/oauth/login', { method: 'POST', form: { state_id: st2, id_token: tok2 } })
  skewMs = 0
  // (3) 폐기된 토큰 — 로그인 뒤 무효화
  const tok3 = await passwordIdToken('uR')
  await sleep(1100)
  await adminAuth.revokeRefreshTokens('uR')
  const r3 = await request('/oauth/login', { method: 'POST', form: { state_id: await start(), id_token: tok3 } })
  // (4) 쓴 개시표
  const st4 = await start()
  const ok = await request('/oauth/login', { method: 'POST', form: { state_id: st4, id_token: await passwordIdToken('uB') } })
  const r4 = await request('/oauth/login', { method: 'POST', form: { state_id: st4, id_token: await passwordIdToken('uB') } })
  check('(1)~(4) 다른 프로젝트·6분·폐기·쓴 개시표 → 동의 화면 없음', [r1, r2, r3, r4].every(r => !isConsentPage(r) && r.status >= 400), [r1, r2, r3, r4].map(r => r.status).join(','))
  check('(5) 방금 비밀번호로 받은 토큰 → 동의 화면', isConsentPage(ok))
  const reasons = (await db.collection(COLLECTIONS.audit).where('name', '==', 'login').where('outcome', '==', 'denied').get()).docs.map(d => d.data().denyReason)
  check('거부 사유 감사 기록 — 토큰 거부·stale_auth_time·id_token_revoked·state_used',
    reasons.includes('stale_auth_time') && reasons.includes('id_token_revoked') && reasons.includes('state_used') && (reasons.includes('id_token_invalid') || reasons.includes('wrong_project')), JSON.stringify(reasons))
}

// ── AC-MCP-007 ──
console.log('\n[AC-MCP-007 인가 코드]')
{
  const o = await flow('uB')
  const other = await register()
  const bad = await Promise.all([
    exchange(o, { code_verifier: newPkce().verifier }),
    exchange(o, { redirect_uri: 'https://claude.com/api/mcp/auth_callback' }),
    exchange(o, { client_id: other.client_id }),
    exchange(o, { resource: 'https://other.example/mcp' })
  ])
  check('(1)~(4) verifier·redirect·client·resource 하나만 달라도 invalid_grant', bad.every(r => r.status === 400 && r.json.error === 'invalid_grant'))
  const codeDoc = await db.collection(COLLECTIONS.codes).doc(crypto.createHash('sha256').update(o.code).digest('hex')).get()
  check('코드는 해시 문서 ID 로만 저장, 원문 없음', codeDoc.exists && !JSON.stringify(codeDoc.data()).includes(o.code))
  const t1 = await exchange(o)
  check('정상 교환 → 200 + no-store', t1.status === 200 && t1.headers.get('cache-control') === 'no-store')
  const t2 = await exchange(o)
  check('(6) 재사용 → invalid_grant + 첫 교환 토큰 폐기', t2.json?.error === 'invalid_grant' && (await callMcp(t1.json.access_token)).status === 401 && (await refresh(t1.json.refresh_token, o.client)).status === 400)
  const late = await flow('uB')
  skewMs = 61 * 1000
  const r5 = await exchange(late)
  skewMs = 0
  check('(5) 61초 뒤 → invalid_grant', r5.json?.error === 'invalid_grant')
}

// ── AC-MCP-008 ──
console.log('\n[AC-MCP-008 토큰 수명·회전]')
{
  const a = await tokensFor('uB')
  check('토큰 응답 Bearer·3600초·no-store', a.t.status === 200 && a.tokens.token_type === 'Bearer' && a.tokens.expires_in === 3600 && a.t.headers.get('cache-control') === 'no-store')
  const all = (await db.collection(COLLECTIONS.tokens).get()).docs
  check('토큰 기록 — 해시 ID·resource 결속, 원문 없음',
    all.every(d => /^[0-9a-f]{64}$/.test(d.id) && d.data().resource === RESOURCE) && !all.some(d => JSON.stringify(d.data()).includes(a.tokens.access_token) || JSON.stringify(d.data()).includes(a.tokens.refresh_token)))
  const r2 = await refresh(a.tokens.refresh_token, a.client)
  const reuse = await refresh(a.tokens.refresh_token, a.client)
  check('(3) 회전 → 새 갱신 토큰, 옛 것 재사용 → 거부 + 계열 폐기', r2.status === 200 && r2.json.refresh_token !== a.tokens.refresh_token && reuse.status === 400 &&
    (await callMcp(r2.json.access_token)).status === 401)
  const idle = await tokensFor('uB')
  skewMs = 14 * DAY + MIN
  check('(4) 유휴 14일 1분 → 갱신 거부', (await refresh(idle.tokens.refresh_token, idle.client)).status === 400)
  skewMs = 0
  const acc = await tokensFor('uB')
  skewMs = 61 * MIN
  check('(6) 접근 토큰 61분 → 401', (await callMcp(acc.tokens.access_token)).status === 401)
  skewMs = 0
  const abs = await tokensFor('uB')
  let rt = abs.tokens.refresh_token
  let okAll = true
  for (const d of [13, 26]) {
    skewMs = d * DAY
    const r = await refresh(rt, abs.client)
    okAll = okAll && r.status === 200
    rt = r.json?.refresh_token
  }
  skewMs = 30 * DAY + MIN
  check('(5) 13일마다 갱신해도 최초 인가 30일 1분에 거부', okAll && (await refresh(rt, abs.client)).status === 400)
  skewMs = 0
}

// ── AC-MCP-009 ──
console.log('\n[AC-MCP-009 /mcp 토큰 확인]')
{
  mcpCalls.length = 0
  const revoked = await tokensFor('uB')
  await request('/oauth/revoke', { method: 'POST', form: { token: revoked.tokens.access_token, client_id: revoked.client.client_id } })
  const rs = await Promise.all([callMcp('mcp_at_' + b64url(crypto.randomBytes(32))), callMcp(revoked.tokens.access_token), callMcp('not-a-token')])
  check('발급 안 한 값·폐기 토큰·형식 다른 값 → 401 + WWW-Authenticate, 처리 0건', rs.every(r => r.status === 401 && /resource_metadata=/.test(r.headers.get('www-authenticate'))) && mcpCalls.length === 0)
  const live = await tokensFor('uB')
  const ok = await callMcp(live.tokens.access_token)
  check('정상 토큰 → 처리기에 지금의 계정(uid·시설) 전달', ok.status === 200 && mcpCalls.length === 1 && mcpCalls[0].uid === 'uB' && mcpCalls[0].facilityId === 'F1')
}

// ── AC-MCP-011 ──
console.log('\n[AC-MCP-011 자격 없는 계정]')
{
  await adminAuth.updateUser('uX', { disabled: false })
  const tokX = await passwordIdToken('uX')
  await adminAuth.updateUser('uX', { disabled: true }) // 로그인 뒤 사용 중지 — 토큰 검증 단계에서 막힌다
  const results = {}
  for (const uid of ['uP', 'uN', 'uI', 'uS0', 'uZ']) results[uid] = await flow(uid)
  results.uX = await flow('uX', { idToken: tokX })
  check('여섯 계정 모두 동의 화면·코드 없음', Object.values(results).every(o => !isConsentPage(o.l) && o.code === null), Object.entries(results).map(([u, o]) => `${u}:${o.l.status}`).join(','))
  check('시설 없음·없는 시설 → 「소속 시설이 없어 연결할 수 없습니다」', ['uS0', 'uZ'].every(u => results[u].l.text.includes('소속 시설이 없어 연결할 수 없습니다')))
}

// ── AC-MCP-012 ──
console.log('\n[AC-MCP-012 매 호출 재확인]')
{
  const d1 = await tokensFor('uD')
  const d2 = await tokensFor('uD')
  const c1 = await tokensFor('uC')
  await db.doc('users/uD').update({ active: false })
  mcpCalls.length = 0
  const denied = await callMcp(d1.tokens.access_token)
  check('비활성화 → /mcp 401, 처리 0건', denied.status === 401 && mcpCalls.length === 0)
  await db.doc('users/uD').update({ active: true })
  const fams = (await db.collection(COLLECTIONS.families).where('uid', '==', 'uD').get()).docs.map(d => d.data())
  check('그 uid 의 계열 전부 폐기 — 되살려도 다른 토큰·갱신 거부', fams.length === 2 && fams.every(f => f.revoked === true) &&
    (await callMcp(d2.tokens.access_token)).status === 401 && (await refresh(d2.tokens.refresh_token, d2.client)).status === 400)
  check('다른 직원은 무영향', (await callMcp(c1.tokens.access_token)).status === 200)
  const e1 = await tokensFor('uE')
  await sleep(1100)
  await adminAuth.revokeRefreshTokens('uE') // 비밀번호 변경과 같은 효과(tokensValidAfterTime)
  check('비밀번호 변경(토큰 무효화) 뒤 갱신 거부', (await refresh(e1.tokens.refresh_token, e1.client)).status === 400)
}

// ── AC-MCP-013(1) ──
console.log('\n[AC-MCP-013(1) RFC 7009 폐기]')
{
  const b1 = await tokensFor('uB')
  const b2 = await tokensFor('uB')
  const r = await request('/oauth/revoke', { method: 'POST', form: { token: b1.tokens.access_token, client_id: b1.client.client_id } })
  check('접근 토큰 폐기 → 200·no-store, 그 토큰만 401', r.status === 200 && r.headers.get('cache-control') === 'no-store' &&
    (await callMcp(b1.tokens.access_token)).status === 401 && (await callMcp(b2.tokens.access_token)).status === 200)
  await request('/oauth/revoke', { method: 'POST', form: { token: b2.tokens.refresh_token, client_id: b2.client.client_id } })
  check('갱신 토큰 폐기 → 계열 전체', (await callMcp(b2.tokens.access_token)).status === 401 && (await refresh(b2.tokens.refresh_token, b2.client)).status === 400)
  check('모르는 값도 200', (await request('/oauth/revoke', { method: 'POST', form: { token: 'nope' } })).status === 200)
}

// ── AC-MCP-013(2)(3) — 「AI 커넥터 연결 해제」 callable (M6) ──
// 운영 진입점 handleSelfRevoke 를 그대로 부른다(Admin Firestore 기본값 → 이 에뮬레이터). callable 요청 모양은 onCall 이 넘기는 { auth, data }.
console.log('\n[AC-MCP-013(2)(3) 「AI 커넥터 연결 해제」]')
{
  const { handleSelfRevoke } = require('./mcp/selfRevoke')
  const c1 = await tokensFor('uC')
  const c2 = await tokensFor('uC')
  const b = await tokensFor('uB')
  const liveC = (await db.collection(COLLECTIONS.families).where('uid', '==', 'uC').get()).docs.filter(d => d.get('revoked') !== true).length
  check('사전 — C 의 토큰 두 벌·B 의 토큰 모두 동작', liveC >= 2 && [c1, c2, b].every(Boolean) &&
    (await callMcp(c1.tokens.access_token)).status === 200 && (await callMcp(c2.tokens.access_token)).status === 200 && (await callMcp(b.tokens.access_token)).status === 200)
  let unauth = null
  try { await handleSelfRevoke({ data: { uid: 'uC' } }) } catch (e) { unauth = e.code }
  check('로그인 없는 호출 → unauthenticated, C 토큰 그대로', unauth === 'unauthenticated' && (await callMcp(c1.tokens.access_token)).status === 200)
  // (3) C 의 인증으로 B 의 uid 를 인자로 넣어 부른다 — 인자는 무시되고 C 만 대상
  const out = await handleSelfRevoke({ auth: { uid: 'uC', token: { email: ACCOUNTS.uC.email } }, data: { uid: 'uB' } })
  check('(2) 폐기 수를 돌려준다 — C 의 살아 있던 계열 수와 같다', out?.revoked === liveC, `${JSON.stringify(out)} 기대 ${liveC}`)
  check('(2) C 의 접근 토큰 모두 401', (await callMcp(c1.tokens.access_token)).status === 401 && (await callMcp(c2.tokens.access_token)).status === 401)
  check('(2) C 의 갱신 토큰 모두 거부', (await refresh(c1.tokens.refresh_token, c1.client)).status === 400 && (await refresh(c2.tokens.refresh_token, c2.client)).status === 400)
  check('(3) 인자로 넣은 B 는 무영향 — 접근 200·갱신 200', (await callMcp(b.tokens.access_token)).status === 200 && (await refresh(b.tokens.refresh_token, b.client)).status === 200)
  const audits = (await db.collection(COLLECTIONS.audit).where('name', '==', 'self_revoke').get()).docs.map(d => d.data())
  check('(2) 감사 기록 — self_revoke 한 줄, 대상 C, 폐기 수·성공', audits.length === 1 && audits[0].uid === 'uC' && audits[0].argsSummary?.revoked === liveC && audits[0].outcome === 'success' && audits[0].expireAt instanceof Timestamp,
    JSON.stringify(audits.map(a => ({ uid: a.uid, args: a.argsSummary, outcome: a.outcome }))))
  const blob = JSON.stringify(audits)
  check('(2) 감사 기록에 토큰 값 없음', ![c1, c2].some(x => blob.includes(x.tokens.access_token) || blob.includes(x.tokens.refresh_token)) && !/mcp_(at|rt)_/.test(blob))
  check('다시 누르면 0', (await handleSelfRevoke({ auth: { uid: 'uC', token: { email: ACCOUNTS.uC.email } }, data: {} }))?.revoked === 0)
}

// ── AC-MCP-024 ──
console.log('\n[AC-MCP-024 한도·TTL]')
let spare
{
  // 실제 시계로 1분 창 경계에 걸리지 않도록 서버 시계를 다음 창 시작 + 1초로 옮긴다
  skewMs = Math.ceil(Date.now() / MIN) * MIN + 1000 - Date.now()
  const ip = '203.0.113.50'
  const st = []
  for (let i = 0; i < 31; i++) st.push((await request('/oauth/authorize?client_id=dcr_none', { ip })).status)
  skewMs = 0
  check('(2) IP 1분 30회 → 31번째 429', st.slice(0, 30).every(s => s !== 429) && st[30] === 429, st.join(','))
  const ip2 = '203.0.113.51'
  const regs = []
  for (let i = 0; i < 11; i++) regs.push((await request('/oauth/register', { method: 'POST', json: { client_name: 'c', redirect_uris: [CALLBACK] }, ip: ip2 })).status)
  check('(3) DCR IP 1시간 10건 → 11번째 429', regs.slice(0, 10).every(s => s === 201) && regs[10] === 429, regs.join(','))
  // 상한을 채우기 전에 뒤 시험에 쓸 클라이언트를 등록해 둔다
  spare = await register()
  const active = (await db.collection(COLLECTIONS.clients).count().get()).data().count
  const batch = db.batch()
  for (let i = active; i < 500; i++) batch.set(db.collection(COLLECTIONS.clients).doc(`dcr_fill${String(i).padStart(20, '0')}`), { kind: 'dcr', clientName: 'f', redirectUris: [CALLBACK], createdAt: Date.now(), expireAt: new Date(Date.now() + 30 * DAY) })
  await batch.commit()
  const over = await request('/oauth/register', { method: 'POST', json: { client_name: 'c', redirect_uris: [CALLBACK] } })
  check('(4) 활성 DCR 500개 → 429, 늘지 않음', over.status === 429 && (await db.collection(COLLECTIONS.clients).count().get()).data().count === 500)

  // (5) 서버 전용 컬렉션 7종 — 모든 문서에 expireAt(Timestamp)
  await request(authorizePath(goodParams(spare.client_id, newPkce()))) // 남는 개시표 하나
  const missing = []
  for (const col of Object.values(COLLECTIONS)) {
    const docs = (await db.collection(col).get()).docs
    if (!docs.length) missing.push(`${col}:0건`)
    for (const d of docs) if (!(d.get('expireAt') instanceof Timestamp)) missing.push(`${col}/${d.id}`)
  }
  check('(5) 7개 컬렉션 모든 문서 expireAt Timestamp', missing.length === 0, missing.slice(0, 5).join(','))
  const audit = (await db.collection(COLLECTIONS.audit).limit(5).get()).docs.map(d => d.data())
  check('(5) 감사 기록 수명 1년', audit.every(a => a.expireAt.toMillis() - a.at.toMillis() === LIFETIMES.auditMs))
}

// ── 비밀 값 기록 점검 ──
console.log('\n[기록·로그 점검]')
{
  const z = await tokensFor('uB', { client: spare })
  check('마지막 흐름도 토큰을 받았다(점검 대상이 실제 값)', z.t.status === 200 && typeof z.tokens.access_token === 'string' && typeof z.code === 'string')
  const blob = JSON.stringify((await db.collection(COLLECTIONS.audit).get()).docs.map(d => d.data())) + JSON.stringify(logs)
  const hits = [['access_token', z.tokens.access_token], ['refresh_token', z.tokens.refresh_token], ['code', z.code]].filter(([, s]) => typeof s === 'string' && s.length >= 20 && blob.includes(s)).map(([n]) => n)
  const jwt = /"([A-Za-z_]+)":"[^"]*eyJ[A-Za-z0-9_-]{20,}\./.exec(blob)
  if (jwt) hits.push(`JWT 모양 값(키 ${jwt[1]})`)
  check('감사 기록·로그에 토큰·코드·ID 토큰 0건', hits.length === 0, hits.join(','))
}

server.close()
await testEnv.cleanup()
console.log(`\n결과: ${passed}/${passed + failures.length} 기대대로`)
if (failures.length) { console.error('✗ 커넥터 OAuth 인가 서버 시험 실패\n  ' + failures.join('\n  ')); process.exit(1) }
console.log('✓ 커넥터 OAuth 인가 서버 시험 통과 (AC-MCP-001~009·011·012·013·024 의 OAuth 부분)')
process.exit(0)
