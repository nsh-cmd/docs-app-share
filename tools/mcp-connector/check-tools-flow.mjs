// 커넥터 MCP 도구 6종 에뮬레이터 시험 (SPEC-MCP-CONNECTOR-001 M5) — Auth·Firestore 에뮬레이터 전용, 클라우드 접속 없음
// 사용: npm run check:mcp-tools
//   = firebase emulators:exec --project demo-mcp --only auth,firestore "node tools/mcp-connector/check-tools-flow.mjs"
//
// 실제 라우터(functions/mcp/http.js) → 기본 MCP 서버(functions/mcp/server.js) → 도구 6종을 내 컴퓨터(127.0.0.1) node http 서버로 띄우고,
// 직원마다 진짜 Auth 에뮬레이터 ID 토큰(커스텀 토큰 로그인)으로 Firestore REST 를 부른다. 보안 규칙은 저장소 firestore.rules 그대로.
// 하위 Firestore 요청은 모두 기록한다(주소·Authorization 의 sub·본문) — 쿼리 모양이 규칙을 통과하는지, 누구 토큰으로 갔는지 본다.
// 확인하는 것: AC-MCP-014 · 015(1)(3) · 016 · 018 · 019 · 020 · 021 · 022 · 023(1)(2) · 024(1)(5 의 도구 부분) 의 도구 단계.
import fs from 'fs'
import http from 'http'
import { createRequire } from 'module'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'

// ── 0. 격리 확인 — demo- 프로젝트 + 에뮬레이터 주소가 없으면 아무 요청도 보내지 않고 멈춘다 ──
const PROJECT = process.env.GCLOUD_PROJECT || ''
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || ''
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || ''
if (!PROJECT.startsWith('demo-') || !AUTH_HOST || !FS_HOST) {
  console.error(`✗ 에뮬레이터 전용 시험입니다 — GCLOUD_PROJECT=${PROJECT || '(없음)'} FIREBASE_AUTH_EMULATOR_HOST=${AUTH_HOST || '(없음)'} FIRESTORE_EMULATOR_HOST=${FS_HOST || '(없음)'}`)
  console.error('  npm run check:mcp-tools 로 실행하세요 (firebase emulators:exec --project demo-mcp --only auth,firestore).')
  process.exit(1)
}

const require = createRequire(new URL('../../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore, Timestamp } = require('firebase-admin/firestore')
const { createMcpHttpHandler } = require('./mcp/http')
const { resolveEnvironment } = require('./mcp/config/environments')
const { createUserTokenProvider } = require('./mcp/auth/userToken')
const { createFirestoreReader } = require('./mcp/data/firestoreRest')
const { adminAccountDeps } = require('./mcp/auth/eligibility')
const { createOAuthStore, COLLECTIONS, LIFETIMES } = require('./mcp/oauth/store')
const { pkceS256 } = require('./mcp/oauth/util')
const fx = require('./test/mcp/fixtures')

const failures = []
let passed = 0
const check = (label, ok, detail = '') => {
  if (ok) { passed++; console.log(`  ✅ ${label}`) } else { failures.push(`${label} ${detail}`); console.log(`  ❌ ${label} ${detail}`) }
}
const payloadOf = (jwt) => JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString('utf8'))
// 시계는 실제 시계 — 매 호출 재확인이 계열 발급 시각을 Auth 의 tokensValidAfterTime(계정 생성 시각)과 비교하므로 고정할 수 없다.
// 날짜에 기대는 자료(등록일·부재 종료일)는 오늘 기준 상대값으로 넣는다.
const DAY = 24 * 3600 * 1000
const kstDate = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10)
const RECENT = new Date(Date.now() - 10 * DAY).toISOString()

// ── 1. 서버 주소를 먼저 잡아 환경 표의 시험 주소로 넣는다 ──
let handler = null
const server = http.createServer((req, res) => handler(req, res))
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
process.env.MCP_EMULATOR_BASE_URL = BASE
const env = resolveEnvironment(process.env)
check('환경 표 — demo-mcp 행, 하위 주소는 에뮬레이터 loopback 뿐', env.isEmulator && env.allowedOrigins.every(o => /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(o)))

// ── 2. 하위 호출 기록 ──
const calls = []
const realFetch = globalThis.fetch
const recordingFetch = async (url, init = {}) => {
  const res = await realFetch(url, init)
  const text = await res.clone().text()
  const auth = init.headers?.Authorization || init.headers?.authorization || null
  let sub = null
  if (auth && /^Bearer /.test(auth)) { try { sub = payloadOf(auth.slice(7)).sub } catch {} }
  calls.push({ url: String(url), sub, body: typeof init.body === 'string' ? init.body : '', status: res.status, responseText: text })
  return res
}
const fsCalls = (from = 0) => calls.slice(from).filter(c => c.url.includes('/documents'))
// 매 호출 자격 재확인(facilities/{fid} 존재 확인)은 도구 읽기가 아니다 — 도구 하위 조회만 센다
const toolReads = (from = 0) => fsCalls(from).filter(c => !/\/documents\/facilities\/f1$/.test(c.url.split('?')[0]))

// ── 3. 고정 자료 (acceptance.md 시험 준비 표 + 다른 시설 d4·제휴기관 d9·카나리) ──
const [fsHost, fsPort] = FS_HOST.split(':')
const testEnv = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: fs.readFileSync('firestore.rules', 'utf8'), host: fsHost, port: Number(fsPort) } })
await testEnv.clearFirestore()
initializeApp({ projectId: PROJECT })
const adminAuth = getAuth()
const db = getFirestore()

const ACCOUNTS = {
  uA: { email: fx.A, user: { name: '에이', role: 'user', active: true, facilityId: 'f1' } },
  uB: { email: fx.B, user: { name: '비', role: 'reviewer', active: true, facilityId: 'f1' } },
  uB2: { email: fx.B2, user: { name: '비투', role: 'user', active: true, facilityId: 'f1', canReceive: true } },
  uC: { email: fx.C, user: { name: '씨', role: 'reviewer', active: true, facilityId: 'f1' } },
  uE: { email: fx.E, user: { name: '이', role: 'reviewer', active: true, facilityId: 'f1', isAbsent: true, delegateEmail: fx.G, absentUntil: kstDate(Date.now() + 9 * DAY) } },
  uG: { email: fx.G, user: { name: '지', role: 'reviewer', active: true, facilityId: 'f1' } },
  uS: { email: fx.S, user: { name: '슈퍼', role: 'superadmin', active: true, facilityId: 'f1' } }
}
for (const [uid, a] of Object.entries(ACCOUNTS)) {
  await adminAuth.createUser({ uid, email: a.email, password: 'emu-only-pass-1' })
  await db.doc(`users/${uid}`).set({ email: a.email, ...a.user })
}
const DATE_FIELDS = ['createdAt', 'completedAt', 'receiptDate', 'reviewRequestedAt', 'submittedAt', 'sentAt']
// 시설 ID 는 운영과 같은 소문자 모양 — 카운터 규칙(myCounter)이 시설 ID 를 [a-z0-9_-]+ 로 검사한다. 단위 시험 자료의 F1 을 f1 로 바꿔 넣는다
const toStored = (d) => {
  const out = { ...d }
  delete out.id
  if (out.facilityId === 'F1') out.facilityId = 'f1'
  for (const f of DATE_FIELDS) if (typeof out[f] === 'string') out[f] = Timestamp.fromDate(new Date(out[f]))
  return out
}
const docs = fx.docs()
for (const d of Object.values(docs)) d.createdAt = RECENT
Object.assign(docs, {
  d4: { facilityId: 'F2', docType: 'internal', title: 'd4-다른시설공문', drafterEmail: 'o@f2.test', status: '완결', disclosure: '공개', createdAt: RECENT, draftNo: '일반-1', docNoYear: 2026, docNoCategory: 'GEN', docNoSeq: 1 },
  d9: { facilityId: 'FP', docType: 'inbound', title: 'd9-제휴기관공문', assigneeEmail: fx.A, status: '완료', receiptNo: '제휴-1', receiptDate: '2026-04-03T00:00:00.000Z', createdAt: RECENT },
  r1: { facilityId: 'f1', docType: 'internal', title: 'r1-만료공문', drafterEmail: fx.B, status: '완결', disclosure: '공개', draftNo: '일반-11', retentionCode: '1', completedAt: '2024-06-01T00:00:00.000Z', docNoYear: 2024 },
  r2: { facilityId: 'f1', docType: 'internal', title: 'r2-비밀만료', drafterEmail: fx.B, status: '완결', disclosure: '비공개', draftNo: '일반-12', retentionCode: '3', completedAt: '2022-03-01T00:00:00.000Z', docNoYear: 2022 }
})
for (const [id, d] of Object.entries(docs)) await db.doc(`documents/${id}`).set(toStored(d))
await db.doc('documents/d1/content/main').set({ body: '<p>d1 본문 <a href="https://drive.google.com/file/d/SECRET-FILE">링크</a></p>' })
await db.doc('documents/d2/content/main').set({ body: '<p>d2 비공개 본문</p>' })
await db.doc('settings/orgInfo').set({ isInitialized: true, name: 'ORGINFO-CANARY' })
await db.doc('facilities/f1').set({ name: '에프원시설', kind: 'internal' })
await db.doc('facilities/F2').set({ name: '에프투시설', kind: 'internal' })
await db.doc('facilities/FP').set({ name: '제휴기관', kind: 'partner' })
await db.doc('facilities/f1/settings/categories').set({ items: [{ code: 'GEN', name: '일반', active: true, retention: '5' }, { code: 'HR', name: '인사', active: false, retention: '10' }] })
await db.doc('facilities/f1/settings/orgInfo').set({ name: 'ORGINFO-CANARY', slackBotToken: 'ORGINFO-CANARY' })
await db.doc('facilities/f1/private/driveAuth').set({ refreshToken: 'ORGINFO-CANARY' })
await db.doc('counters/f1_GEN_2026').set({ seq: 6 })
await db.doc('counters/f1_HR_2026').set({ seq: 2 })
await db.doc('counters/f1_OUTBOUND_2026').set({ seq: 0 })
await db.doc('counters/f1_INBOUND_2026').set({ seq: 0 })
await db.doc('numberGaps/g1').set({ facilityId: 'f1', series: 'internal', year: 2026, seriesKey: 'GEN', seq: 4, reason: '오기', recordedByEmail: 'x@f1.test', recordedByName: '기록자' })

// ── 4. 라우터 조립 — 운영 기본 의존성(Admin 계정 확인) + 기록하는 사용자 토큰·REST 읽기 + 고정 시계 ──
const tokenProvider = createUserTokenProvider({ env, fetchImpl: recordingFetch })
const reader = createFirestoreReader({ env, fetchImpl: recordingFetch })
const logs = []
const now = () => Date.now()
handler = createMcpHttpHandler({
  env, now, db, reader, tokenProvider,
  verifyIdToken: (t, c) => adminAuth.verifyIdToken(t, c),
  accountDeps: adminAccountDeps(),
  log: (o) => logs.push(o)
})
const store = createOAuthStore({ db, now })
const accessToken = {}
for (const [uid, a] of Object.entries(ACCOUNTS)) {
  const code = await store.createCode({ clientId: 'dcr_tools', redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeChallenge: pkceS256('v'.repeat(43)), resource: `${BASE}/mcp`, uid, email: a.email, facilityId: 'f1', authTime: Math.ceil(Date.now() / 1000) })
  accessToken[uid] = (await store.exchangeCode(code, () => null)).accessToken
}

let rpcId = 1
const responses = []
const rpc = async (uid, method, params = {}) => {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken[uid]}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-forwarded-for': '10.0.0.1' },
    body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, params })
  })
  const text = await res.text()
  responses.push(text)
  let json = null
  try { json = JSON.parse(text) } catch {}
  return { status: res.status, json, text }
}
const tool = async (uid, name, args = {}) => {
  const r = await rpc(uid, 'tools/call', { name, arguments: args })
  return { status: r.status, result: r.json?.result, sc: r.json?.result?.structuredContent, text: r.text }
}
const ids = (list = []) => list.map(x => x.id).filter(Boolean).sort()
const ALL_TOOLS = [
  ['search_documents', {}], ['search_documents', { query: '공문' }], ['get_document', { id: 'd1' }], ['get_document', { id: 'd4' }], ['get_document', { id: 'd9' }],
  ['approval_inbox', {}], ['get_register', { register: 'internal', year: 2026 }], ['get_register', { register: 'outbound', year: 2026 }],
  ['get_register', { register: 'inbound', dateFrom: '2026-01-01', dateTo: '2026-12-11' }],
  ['number_gaps', { series: 'internal', year: 2026 }], ['number_gaps', { series: 'outbound', year: 2026 }], ['number_gaps', { series: 'inbound', year: 2026 }],
  ['retention_expiry', { year: 2026 }]
]

// ── 5. AC-MCP-014 — tools/list ──
console.log('\n[AC-MCP-014 도구 목록]')
{
  const r = await rpc('uA', 'tools/list')
  const tools = r.json?.result?.tools || []
  if (r.status !== 200) console.log('  (진단) 인증 로그:', JSON.stringify(logs.filter(l => l.kind === 'oauth').slice(-3)))
  check('tools/list 가 200 으로 정확히 6개', r.status === 200 && tools.length === 6, `status=${r.status} n=${tools.length}`)
  check('모든 도구가 읽기 전용·비파괴·닫힌 세계 표시', tools.every(t => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false && t.annotations?.openWorldHint === false))
  check('입력 정의에 시설·경로 인자가 없다', tools.every(t => Object.keys(t.inputSchema?.properties || {}).every(p => !/facility|path|collection|storage/i.test(p))))
}

// ── 6. AC-MCP-015(1)·016·018 — 보안 규칙 아래의 상세·검색 ──
console.log('\n[AC-MCP-015(1)·016·018 규칙과 범위 필터]')
{
  const none = await tool('uA', 'get_document', { id: 'no-such-doc' })
  const d8 = await tool('uA', 'get_document', { id: 'd8' })
  const d2 = await tool('uA', 'get_document', { id: 'd2' })
  check('없는 ID 는 200 · found=false', none.status === 200 && none.sc?.found === false, none.text)
  check('A 의 d8(남의 배정, 규칙 거부) 응답 = 없는 문서 응답', d8.sc?.found === false && d8.text.replace(/"id":\d+/, '') === none.text.replace(/"id":\d+/, ''), d8.text)
  check('A 의 d2(비공개, 당사자 아님) 응답 = 없는 문서 응답', d2.sc?.found === false && d2.text.replace(/"id":\d+/, '') === none.text.replace(/"id":\d+/, ''), d2.text)
  const d1 = await tool('uA', 'get_document', { id: 'd1' })
  check('A 는 d1 을 본다 — 첨부는 이름·형식·크기, 본문은 글자', d1.sc?.found === true && JSON.stringify(d1.sc.document.attachments) === JSON.stringify([{ name: '붙임1.pdf', mimeType: 'application/pdf', size: 12345 }]) && /d1 본문/.test(d1.sc.document.body), d1.text.slice(0, 300))
  const a = await tool('uA', 'search_documents', { query: '공문' })
  check('A 의 "공문" 검색 — d1 만 (d2·d6 없음, 규칙 거부 없음)', a.result?.isError !== true && JSON.stringify(ids(a.sc?.documents)) === '["d1"]', a.text.slice(0, 300))
  const aAll = await tool('uA', 'search_documents', {})
  check('A 의 기간 검색 — A 기안·A 배정 문서만(d1·d7)', JSON.stringify(ids(aAll.sc?.documents)) === '["d1","d7"]', a.text.slice(0, 300))
  const c = await tool('uC', 'search_documents', { query: '공문' })
  check('C 의 "공문" 검색 — d2(결재선 당사자)가 있다', ids(c.sc?.documents).includes('d2'), c.text.slice(0, 300))
  const cd2 = await tool('uC', 'get_document', { id: 'd2' })
  check('C 는 d2 상세를 본문과 함께 본다', cd2.sc?.found === true && cd2.sc.document.body === 'd2 비공개 본문', cd2.text.slice(0, 300))
  const b = await tool('uB', 'search_documents', {})
  const bd3 = await tool('uB', 'get_document', { id: 'd3' })
  check('B 의 검색·상세에 남의 작성중 d3 이 없다', !ids(b.sc?.documents).includes('d3') && bd3.sc?.found === false && !/d3-비밀제목/.test(b.text + bd3.text))
  const cd3 = await tool('uC', 'get_document', { id: 'd3' })
  check('기안자 C 는 자기 d3 을 본다', cd3.sc?.document?.title === 'd3-비밀제목')
}

// ── 7. AC-MCP-017 일부 — 대결자 G (부재 종료일 = 오늘 + 9일) ──
console.log('\n[AC-MCP-017 대결자]')
{
  const g = await tool('uG', 'approval_inbox', {})
  const gd = await tool('uG', 'get_document', { id: 'd6' })
  check('G 의 결재함에 d6(부재자 E 차례), 상세도 열린다', ids(g.sc?.documents).includes('d6') && gd.sc?.found === true, g.text.slice(0, 300))
  const c = await tool('uC', 'approval_inbox', {})
  check('C 의 결재함 — 자기 차례 d2 만', JSON.stringify(ids(c.sc?.documents)) === '["d2"]', c.text.slice(0, 300))
}

// ── 8. AC-MCP-023(1)(2) — 기본 직원·접수 담당의 하위 조회 0건 ──
console.log('\n[AC-MCP-023(1)(2) 권한별 조회]')
{
  for (const [uid, name, args, expect] of [
    ['uA', 'approval_inbox', {}, (sc) => sc?.count === 0],
    ['uB2', 'approval_inbox', {}, (sc) => sc?.count === 0],
    ['uA', 'number_gaps', { series: 'internal' }, (sc) => sc?.allowed === false && sc.message === '권한 없음'],
    ['uA', 'retention_expiry', {}, (sc) => sc?.allowed === false && sc.message === '권한 없음']
  ]) {
    const mark = calls.length
    const r = await tool(uid, name, args)
    check(`${uid} ${name} — 결과 맞고 도구 하위 조회 0건`, expect(r.sc) && toolReads(mark).length === 0, `${r.text.slice(0, 200)} reads=${toolReads(mark).map(c => c.url).join(',')}`)
  }
  const mark = calls.length
  const ri = await tool('uA', 'get_register', { register: 'internal', year: 2026 })
  const rin = await tool('uA', 'get_register', { register: 'inbound', dateFrom: '2026-01-01', dateTo: '2026-12-11' })
  check('A 내부 대장 d1 만·수신 대장 d7 만 (규칙 통과)', JSON.stringify(ids(ri.sc?.rows)) === '["d1"]' && JSON.stringify(ids(rin.sc?.rows)) === '["d7"]', ri.text.slice(0, 200) + rin.text.slice(0, 200))
  check('A 의 하위 요청에 규칙 거부(403) 0건', toolReads(mark).length > 0 && toolReads(mark).every(c => c.status === 200), toolReads(mark).filter(c => c.status !== 200).map(c => c.status + ' ' + c.body).join(' | '))
}

// ── 9. AC-MCP-019·020 — 자리표시·결번 ──
console.log('\n[AC-MCP-019·020 대장·결번·보존 만료]')
{
  const r = await tool('uB2', 'get_register', { register: 'internal', year: 2026 })
  const ph = (r.sc?.rows || []).filter(x => x.restricted).map(x => x.number).sort()
  check('B2 내부 대장 — d1·d5 정상, d2·d3·d6 은 번호+열람 제한', JSON.stringify(ids((r.sc?.rows || []).filter(x => !x.restricted))) === '["d1","d5"]' && JSON.stringify(ph) === '["일반-2","일반-3","일반-6"]' && !/d3-비밀제목|d2-비공개공문|d6-대결공문/.test(r.text), r.text.slice(0, 400))
  const g = await tool('uB2', 'number_gaps', { series: 'internal', year: 2026 })
  const keys = g.sc?.keys || []
  const seqs = (k) => (keys.find(x => x.seriesKey === k)?.rows || []).filter(x => x.kind !== 'drafting').flatMap(x => x.seqs)
  check('B2 결번 — GEN 결번 4 만(3 은 작성중), HR 1·2', JSON.stringify(seqs('GEN')) === '[4]' && JSON.stringify(seqs('HR')) === '[1,2]', g.text.slice(0, 400))
  check('결번 응답에 d3 제목·기록자·보존 정보 없음', Array.isArray(g.sc?.keys) && !/d3-비밀제목|recordedBy|x@f1\.test|"retention"/.test(g.text))
  const re = await tool('uB2', 'retention_expiry', { year: 2026 })
  check('B2 보존 만료 — r1 정상, r2 자리표시, 제목 없음', ids((re.sc?.rows || []).filter(x => !x.restricted)).includes('r1') && (re.sc?.rows || []).some(x => x.restricted && x.number === '일반-12') && !/r2-비밀만료/.test(re.text), re.text.slice(0, 400))
}

// ── 10. AC-MCP-015(3) — 동시 호출의 하위 요청은 각자의 ID 토큰 ──
console.log('\n[AC-MCP-015(3) 동시 호출 토큰 분리]')
{
  const mark = calls.length
  const rs = await Promise.all([
    tool('uA', 'search_documents', {}), tool('uB2', 'search_documents', {}), tool('uA', 'get_register', { register: 'internal', year: 2026 }),
    tool('uB2', 'get_register', { register: 'internal', year: 2026 }), tool('uA', 'get_document', { id: 'd7' }), tool('uB2', 'number_gaps', { series: 'internal', year: 2026 })
  ])
  const reads = fsCalls(mark)
  check('하위 Firestore 요청은 모두 A 또는 B2 의 토큰', reads.length > 0 && reads.every(c => c.sub === 'uA' || c.sub === 'uB2'), reads.map(c => c.sub).join(','))
  const aQueries = reads.filter(c => c.sub === 'uA' && c.url.endsWith(':runQuery'))
  check('A 토큰으로 간 쿼리는 모두 본인 조건(assigneeEmail·drafterEmail == A)', aQueries.length > 0 && aQueries.every(c => c.body.includes(fx.A) && /assigneeEmail|drafterEmail/.test(c.body)))
  check('A 결과에 A 가 볼 수 없는 문서 없음, B2 결과는 시설 전체', JSON.stringify(ids(rs[0].sc?.documents)) === '["d1","d7"]' && ids(rs[1].sc?.documents).length > 2)
  check('동시 호출 하위 요청 거부(403) 0건', reads.length > 0 && reads.every(c => c.status === 200))
}

// ── 11. AC-MCP-022 — superadmin·설정 경로·카나리, AC-MCP-021 — 드라이브 식별자 ──
console.log('\n[AC-MCP-021·022 전 도구 훑기]')
{
  const mark = calls.length
  const sTexts = []
  for (const uid of ['uB2', 'uS', 'uA', 'uC']) {
    for (const [name, args] of ALL_TOOLS) {
      const r = await tool(uid, name, args)
      if (uid === 'uS') sTexts.push(r.text)
    }
  }
  const reads = fsCalls(mark)
  const settingsPaths = [...new Set(reads.map(c => decodeURIComponent(c.url.split('?')[0])).filter(u => /\/settings\//.test(u)).map(u => u.replace(/^.*\/documents\//, '')))]
  check('settings 경로 요청은 facilities/f1/settings/categories 뿐', settingsPaths.length === 1 && settingsPaths[0] === 'facilities/f1/settings/categories', settingsPaths.join(','))
  check('전 도구 훑기에서 하위 요청이 실제로 나갔다', reads.length > 0, String(reads.length))
  check('orgInfo·private 요청 0건', !reads.some(c => /orgInfo|\/private\//.test(c.url + c.body)))
  check('모든 응답에 ORGINFO-CANARY 0건', !responses.some(t => t.includes('ORGINFO-CANARY')))
  check('S 의 응답에 d4·d9·다른 시설 자료 0건', !sTexts.some(t => /d4-다른시설|d9-제휴기관|"d4"|"d9"|에프투시설|제휴기관/.test(t)))
  const sQueries = reads.filter(c => c.sub === 'uS' && c.url.endsWith(':runQuery'))
  check('S 의 모든 쿼리 시설 조건이 f1', sQueries.length > 0 && sQueries.every(c => /"fieldPath":"facilityId"},"op":"EQUAL","value":\{"stringValue":"f1"\}/.test(c.body)), sQueries.filter(c => !c.body.includes('"f1"')).map(c => c.body).join(' | '))
  const DRIVE = /fileUrl|fileId|folderId|snapshotFileId|drive\.google\.com|docs\.google\.com|SECRET-/
  check('모든 도구 응답에 드라이브 식별자 0건 (AC-MCP-021)', !responses.some(t => DRIVE.test(t)), (responses.find(t => DRIVE.test(t)) || '').slice(0, 200))
  check('전 도구 훑기 응답이 모두 200', responses.slice(-ALL_TOOLS.length * 4).every(t => t.startsWith('{"result"') || t.includes('"result"')))
  check('전 도구 훑기 중 도구 오류 0건', !responses.slice(-ALL_TOOLS.length * 4).some(t => /"isError":true/.test(t)), (responses.find(t => /"isError":true/.test(t)) || '').slice(0, 200))
}

// ── 12. AC-MCP-024(1) — 10분 61번째 호출, 감사·한도 기록의 expireAt ──
console.log('\n[AC-MCP-024(1) 호출 한도·감사 기록]')
{
  const usedByA = (await db.collection(COLLECTIONS.audit).where('uid', '==', 'uA').where('kind', '==', 'tool').get()).size
  let last = null
  for (let i = usedByA; i < 61; i++) last = await tool('uA', 'approval_inbox', {})
  check('A 의 10분 61번째 도구 호출 — 도구 오류(한도 초과)', last?.result?.isError === true && /한도/.test(last.result.content?.[0]?.text || ''), last?.text)
  const audits = (await db.collection(COLLECTIONS.audit).where('kind', '==', 'tool').get()).docs.map(d => d.data())
  const denied = audits.filter(a => a.uid === 'uA' && a.denyReason === 'tool_rate_limited')
  check('한도 초과가 denied/tool_rate_limited 로 감사된다', denied.length === 1 && denied[0].outcome === 'denied')
  check('도구 감사 기록 모두 expireAt = at + 1년', audits.length > 0 && audits.every(a => a.expireAt.toMillis() - a.at.toMillis() === LIFETIMES.auditMs))
  check('감사 기록에 본문·제목·토큰 문자열 0건', audits.length > 0 && !audits.some(a => /[dr]\d-|본문|비밀|eyJ/.test(JSON.stringify(a))))
  const limits = (await db.collection(COLLECTIONS.rateLimits).where('bucket', '==', 'tool-uid').get()).docs.map(d => d.data())
  check('도구 호출 횟수 기록에 expireAt 이 있다', limits.length > 0 && limits.every(x => x.expireAt))
  const toolLogs = logs.filter(l => l.kind === 'tool')
  check('도구 로그에 검색어 원문 없음(길이만), 토큰 없음', toolLogs.length > 0 && !toolLogs.some(l => 'query' in (l.argsSummary || {})) && !JSON.stringify(toolLogs).includes('공문') && !/eyJ/.test(JSON.stringify(toolLogs)))
}

server.close()
await testEnv.cleanup()
console.log(`\n결과: ${passed}/${passed + failures.length} 기대대로`)
if (failures.length) { console.error('✗ 커넥터 도구 에뮬레이터 시험 실패\n  ' + failures.join('\n  ')); process.exit(1) }
console.log('✓ 커넥터 도구 6종이 에뮬레이터 보안 규칙 아래에서 기대대로 동작')
process.exit(0)
