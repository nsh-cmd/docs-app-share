// 커넥터 사용자 자격 읽기 계층 에뮬레이터 시험 (SPEC-MCP-CONNECTOR-001 M3) — Auth·Firestore 에뮬레이터 전용, 클라우드 접속 없음
// 사용: npm run check:mcp
//   = firebase emulators:exec --project demo-mcp --only auth,firestore "node tools/mcp-connector/check-rules-as-user.mjs"
//
// 실제 커넥터 모듈(functions/mcp/config·auth·data)을 그대로 불러,
//   커스텀 토큰(email 개발자 클레임) → signInWithCustomToken → 사용자 ID 토큰 → Firestore REST 를 에뮬레이터에 대고 돌린다.
//   보안 규칙은 저장소의 firestore.rules 를 그대로 올린다(기존 check:* 와 같은 방식).
// 확인하는 것: AC-MCP-010(하위 호출 토큰) · 011(자격) · 012(매 호출 재확인) · 015(규칙 적용·캐시 섞임) · 022(settings 경로) 의 M3 범위.
import fs from 'fs'
import { createRequire } from 'module'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'

// ── 0. 격리 확인 — demo- 프로젝트 + 에뮬레이터 주소가 없으면 아무것도 하지 않고 멈춘다 ──
const PROJECT = process.env.GCLOUD_PROJECT || ''
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || ''
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || ''
if (!PROJECT.startsWith('demo-') || !AUTH_HOST || !FS_HOST) {
  console.error(`✗ 에뮬레이터 전용 시험입니다 — GCLOUD_PROJECT=${PROJECT || '(없음)'} FIREBASE_AUTH_EMULATOR_HOST=${AUTH_HOST || '(없음)'} FIRESTORE_EMULATOR_HOST=${FS_HOST || '(없음)'}`)
  console.error('  npm run check:mcp 로 실행하세요 (firebase emulators:exec --project demo-mcp --only auth,firestore).')
  process.exit(1)
}

// functions/ 의 CommonJS 모듈과 firebase-admin 은 functions/package.json 기준으로 불러온다
const require = createRequire(new URL('../../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore } = require('firebase-admin/firestore')
const { resolveEnvironment } = require('./mcp/config/environments')
const { createUserTokenProvider } = require('./mcp/auth/userToken')
const { createFirestoreReader, encodeValue } = require('./mcp/data/firestoreRest')
const {
  checkEligibility, recheckForCall, facilityExistsAsUser, adminAccountDeps, denyMessage, REASONS, NO_FACILITY_MESSAGE
} = require('./mcp/auth/eligibility')

const failures = []
let passed = 0
const check = (label, ok, detail = '') => {
  if (ok) { passed++; console.log(`  ✅ ${label}`) } else { failures.push(`${label} ${detail}`); console.log(`  ❌ ${label} ${detail}`) }
}
const payloadOf = (jwt) => JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString('utf8'))
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

// ── 1. 환경 고정 표 ──
const env = resolveEnvironment(process.env)
console.log(`환경: ${env.projectId} (에뮬레이터=${env.isEmulator}) 허용 출처 ${env.allowedOrigins.join(', ')}`)
check('환경 표 — demo-mcp 행, 하위 주소는 에뮬레이터 loopback 뿐', env.isEmulator && env.allowedOrigins.every(o => /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(o)))

// ── 2. 하위 호출 기록 — 모든 Identity Toolkit·Firestore 호출의 주소와 Authorization 을 남긴다 ──
const calls = []
const realFetch = globalThis.fetch
const recordingFetch = async (url, init = {}) => {
  const res = await realFetch(url, init)
  const text = await res.clone().text()
  calls.push({ url: String(url), authorization: init.headers?.Authorization ?? null, status: res.status, responseText: text })
  return res
}

// ── 3. 고정 자료 ──
const [fsHost, fsPort] = FS_HOST.split(':')
const testEnv = await initializeTestEnvironment({
  projectId: PROJECT,
  firestore: { rules: fs.readFileSync('firestore.rules', 'utf8'), host: fsHost, port: Number(fsPort) }
})
await testEnv.clearFirestore()
initializeApp({ projectId: PROJECT })
const adminAuth = getAuth()
const db = getFirestore()

const A = 'a@f1.test'
const B = 'b@f1.test'
const ACCOUNTS = {
  uA: { email: A, user: { name: '에이', role: 'user', active: true, facilityId: 'F1' } },
  uB: { email: B, user: { name: '비', role: 'reviewer', active: true, facilityId: 'F1' } },
  uS: { email: 's@f1.test', user: { name: '슈퍼', role: 'superadmin', active: true, facilityId: 'F1' } },
  // AC-MCP-011 — 자격 없는 여섯 계정
  uP: { email: 'p@f1.test', user: { name: '대기', role: 'pending', active: false, facilityId: 'F1' } },
  uN: { email: 'n@f1.test', user: { name: '필드없음', role: 'user', facilityId: 'F1' } },
  uI: { email: 'i@f1.test', user: { name: '비활성', role: 'user', active: false, facilityId: 'F1' } },
  uX: { email: 'x@f1.test', user: { name: '중지', role: 'user', active: true, facilityId: 'F1' }, disabled: true },
  uS0: { email: 's0@f1.test', user: { name: '시설없는슈퍼', role: 'superadmin', active: true, facilityId: '' } },
  uZ: { email: 'z@f1.test', user: { name: '없는시설', role: 'user', active: true, facilityId: 'F9' } },
  // AC-MCP-012 — 매 호출 재확인용
  uD1: { email: 'd1@f1.test', user: { name: 'D1', role: 'user', active: true, facilityId: 'F1' } },
  uD2: { email: 'd2@f1.test', user: { name: 'D2', role: 'user', active: true, facilityId: 'F1' } },
  uD3: { email: 'd3@f1.test', user: { name: 'D3', role: 'reviewer', active: true, facilityId: 'F1' } },
  uD4: { email: 'd4@f1.test', user: { name: 'D4', role: 'reviewer', active: true, facilityId: 'F1' } },
  uD5: { email: 'd5@f1.test', user: { name: 'D5', role: 'reviewer', active: true, facilityId: 'F1' } },
  uD6: { email: 'd6@f3.test', user: { name: 'D6', role: 'user', active: true, facilityId: 'F3' } }
}
for (const [uid, a] of Object.entries(ACCOUNTS)) {
  await adminAuth.createUser({ uid, email: a.email, password: 'emu-only-pass-1', disabled: a.disabled === true })
  await db.doc(`users/${uid}`).set({ email: a.email, ...a.user })
}
// 전역·시설 orgInfo 에는 카나리 값 — 커넥터 응답·요청 어디에도 나오면 안 된다 (AC-MCP-022)
await db.doc('settings/orgInfo').set({ isInitialized: true, name: 'ORGINFO-CANARY' })
await db.doc('facilities/F1').set({ name: '에프원시설', kind: 'internal' })
await db.doc('facilities/F2').set({ name: '에프투시설', kind: 'internal' })
await db.doc('facilities/F3').set({ name: '에프삼시설', kind: 'internal' })
await db.doc('facilities/F1/settings/categories').set({ items: [{ code: 'GEN', name: '일반', active: true, retention: '5' }] })
await db.doc('facilities/F1/settings/orgInfo').set({ name: 'ORGINFO-CANARY', slackBotToken: 'ORGINFO-CANARY' })
await db.doc('facilities/F1/private/driveAuth').set({ refreshToken: 'ORGINFO-CANARY' })
await db.doc('documents/d1').set({ facilityId: 'F1', docType: 'internal', title: 'd1-공문', drafterEmail: A, status: '완결', disclosure: '공개' })
await db.doc('documents/d7').set({ facilityId: 'F1', title: 'd7-수신', assigneeEmail: A, status: '배정완료', receiptNo: '20261201-001' })
await db.doc('documents/d8').set({ facilityId: 'F1', title: 'd8-남의배정', assigneeEmail: B, status: '배정완료', receiptNo: '20261201-002' })
await db.doc('documents/d4').set({ facilityId: 'F2', title: 'd4-다른시설', drafterEmail: 'other@f2.test', status: '완결', disclosure: '공개' })

// ── 4. 커넥터 모듈 조립 (운영과 같은 기본값 — Admin createCustomToken·adminAccountDeps) ──
const tokenProvider = createUserTokenProvider({ env, fetchImpl: recordingFetch })
const minted = []
const trackedProvider = {
  getIdToken: (uid, email) => { minted.push(uid); return tokenProvider.getIdToken(uid, email) },
  invalidate: (uid) => tokenProvider.invalidate(uid)
}
const reader = createFirestoreReader({ env, fetchImpl: recordingFetch })
const denied = []
const deps = {
  ...adminAccountDeps(),
  facilityExists: facilityExistsAsUser({ tokenProvider: trackedProvider, reader }),
  onDeny: async (uid, reason) => { denied.push([uid, reason]); trackedProvider.invalidate(uid) }
}

// ── 5. email 클레임 (M1-1 판정 규칙 (나) 를 방어적으로 적용) ──
console.log('\n[email 클레임]')
const tokA = await tokenProvider.getIdToken('uA', A)
const pA = payloadOf(tokA)
check('A 의 ID 토큰 — sub=uA, aud=demo-mcp, email 클레임=a@f1.test, 커스텀 토큰 로그인', pA.sub === 'uA' && pA.aud === PROJECT && pA.email === A && pA.firebase?.sign_in_provider === 'custom', JSON.stringify({ sub: pA.sub, email: pA.email, p: pA.firebase?.sign_in_provider }))
{
  // 참고 측정: 개발자 클레임 없이 만든 커스텀 토큰의 ID 토큰에도 email 이 실리는가 (에뮬레이터 동작 — 운영 실측은 M1 복제본에서)
  const ct = await adminAuth.createCustomToken('uA')
  const r = await realFetch(`${env.identityToolkitUrl}/accounts:signInWithCustomToken?key=${env.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: ct, returnSecureToken: true }) })
  const plain = payloadOf((await r.json()).idToken)
  console.log(`  ℹ️  참고(에뮬레이터): 클레임 없는 커스텀 토큰 → ID 토큰 email=${plain.email ?? '(없음)'} — 운영 동작은 시험 프로젝트 확인 대기`)
}

// ── 6. AC-MCP-015(1) — 사용자 자격으로 읽으면 규칙이 그대로 적용된다 ──
console.log('\n[AC-MCP-015(1) 규칙 적용]')
const d1 = await reader.getDocument(tokA, 'documents/d1')
check('A 는 자기 기안 d1 을 읽는다 (규칙이 request.auth.token.email 을 본다)', d1?.data?.title === 'd1-공문')
const d7 = await reader.getDocument(tokA, 'documents/d7')
check('A 는 자기 배정 d7 을 읽는다', d7?.data?.title === 'd7-수신')
const d8 = await reader.getDocument(tokA, 'documents/d8')
const none = await reader.getDocument(tokA, 'documents/no-such-doc')
check('A 의 d8(남에게 배정) 응답은 없는 문서와 같다 (규칙 거부 → null)', d8 === null && none === null && JSON.stringify(d8) === JSON.stringify(none))
check('d8 거부는 실제 규칙 거부(403)였다', calls.some(c => c.url.endsWith('/documents/d8') && c.status === 403), JSON.stringify(calls.filter(c => c.url.endsWith('/documents/d8')).map(c => c.status)))
const d4A = await reader.getDocument(tokA, 'documents/d4')
check('A 는 다른 시설 d4 를 읽지 못한다', d4A === null)
let wideDenied = false
try {
  await reader.runQuery(tokA, { from: [{ collectionId: 'documents' }], where: { fieldFilter: { field: { fieldPath: 'facilityId' }, op: 'EQUAL', value: encodeValue('F1') } } })
} catch (e) { wideDenied = e.code === 'PERMISSION_DENIED' }
check('기본 직원 A 의 시설 전체 쿼리는 규칙이 거부한다', wideDenied)
const mine = await reader.runQuery(tokA, {
  from: [{ collectionId: 'documents' }],
  where: { compositeFilter: { op: 'AND', filters: [
    { fieldFilter: { field: { fieldPath: 'facilityId' }, op: 'EQUAL', value: encodeValue('F1') } },
    { fieldFilter: { field: { fieldPath: 'drafterEmail' }, op: 'EQUAL', value: encodeValue(A) } }
  ] } }
})
check('A 의 기안 쿼리(drafterEmail == 나)는 d1 만', JSON.stringify(mine.map(d => d.id)) === '["d1"]', JSON.stringify(mine.map(d => d.id)))

// ── 7. AC-MCP-015(3) — 두 계정 동시 호출, 각자의 ID 토큰 (캐시 섞임 0) ──
console.log('\n[AC-MCP-015(3) 동시 호출]')
const fresh = createUserTokenProvider({ env, fetchImpl: recordingFetch })
const before = calls.length
const both = await Promise.all([
  fresh.getIdToken('uA', A).then(t => reader.getDocument(t, 'documents/d8')),
  fresh.getIdToken('uB', B).then(t => reader.getDocument(t, 'documents/d8')),
  fresh.getIdToken('uA', A).then(t => reader.getDocument(t, 'documents/d1')),
  fresh.getIdToken('uB', B).then(t => reader.getDocument(t, 'documents/d1'))
])
check('A 는 d8 거부·d1 허용, B(검토자) 는 d8·d1 모두 허용 — 결과가 섞이지 않음', both[0] === null && both[1]?.id === 'd8' && both[2]?.id === 'd1' && both[3]?.id === 'd1')
const concurrentFs = calls.slice(before).filter(c => c.url.includes('/documents/documents/'))
const subs = concurrentFs.map(c => payloadOf(c.authorization.slice('Bearer '.length)).sub)
check('동시 호출의 Firestore 요청 4건 — A 토큰 2건, B 토큰 2건', subs.filter(s => s === 'uA').length === 2 && subs.filter(s => s === 'uB').length === 2, JSON.stringify(subs))
check('동시 요청한 같은 uid 는 토큰 교환 1번 (uid 별 2건)', calls.slice(before).filter(c => c.url.includes('signInWithCustomToken')).length === 2)

// ── 8. AC-MCP-010 — 하위 호출에 MCP 토큰이 실리지 않는다 ──
console.log('\n[AC-MCP-010 토큰 비전달]')
const MCP_TOKEN = 'mcp_at_' + 'Z'.repeat(43)
const n0 = calls.length
let rejected = false
try { await reader.getDocument(MCP_TOKEN, 'documents/d1') } catch (e) { rejected = e.code === 'BAD_ID_TOKEN' }
let ownerRejected = false
try { await reader.getDocument('owner', 'documents/d1') } catch (e) { ownerRejected = e.code === 'BAD_ID_TOKEN' }
check('MCP 접근 토큰·에뮬레이터 관리자 우회값(owner)으로는 하위 호출을 만들지 않는다', rejected && ownerRejected && calls.length === n0)

// ── 9. AC-MCP-022 (M3 범위) — settings 경로 ──
console.log('\n[AC-MCP-022 settings 경로]')
const n1 = calls.length
const blocked = []
for (const p of ['settings/orgInfo', 'facilities/F1/settings/orgInfo', 'facilities/F1/private/driveAuth']) {
  try { await reader.getDocument(tokA, p); blocked.push(false) } catch (e) { blocked.push(e.code === 'PATH_NOT_ALLOWED') }
}
check('전역 orgInfo·시설 orgInfo·private 는 요청 자체를 만들지 않는다', blocked.every(Boolean) && calls.length === n1)
const cats = await reader.getDocument(tokA, 'facilities/F1/settings/categories')
check('활성 직원 A 는 자기 시설 categories 를 사용자 자격으로 읽는다', Array.isArray(cats?.data?.items) && cats.data.items[0].code === 'GEN')

// ── 10. AC-MCP-011 — 자격 ──
console.log('\n[AC-MCP-011 자격]')
for (const [uid, label, reason] of [
  ['uP', 'P(pending, active:false)', REASONS.INACTIVE],
  ['uN', 'active 필드 없음', REASONS.INACTIVE],
  ['uI', 'active:false', REASONS.INACTIVE],
  ['uX', 'Auth disabled', REASONS.AUTH_DISABLED],
  ['uS0', 'S0 superadmin 시설 빈 값', REASONS.NO_FACILITY],
  ['uZ', '없는 시설 F9', REASONS.FACILITY_NOT_FOUND]
]) {
  const r = await checkEligibility(uid, deps)
  check(`${label} → 거부 (${reason})`, r.ok === false && r.reason === reason, JSON.stringify(r))
}
check('S0·없는 시설 계정 안내 = "소속 시설이 없어 연결할 수 없습니다"',
  denyMessage((await checkEligibility('uS0', deps)).reason) === NO_FACILITY_MESSAGE && denyMessage((await checkEligibility('uZ', deps)).reason) === NO_FACILITY_MESSAGE)
check('계정 단계에서 걸린 다섯 계정은 사용자 토큰을 만들지 않았다 (없는 시설 계정만 시설 확인용으로 만듦)',
  ['uP', 'uN', 'uI', 'uX', 'uS0'].every(u => !minted.includes(u)) && minted.includes('uZ'), JSON.stringify(minted))
for (const uid of ['uA', 'uB', 'uS']) {
  const r = await checkEligibility(uid, deps)
  check(`${uid} 자격 있음 (시설 F1 존재 — 사용자 자격으로 확인)`, r.ok === true && r.account.facilityId === 'F1', JSON.stringify(r))
}

// ── 11. AC-MCP-012 — 매 호출 재확인 ──
console.log('\n[AC-MCP-012 매 호출 재확인]')
const families = {}
for (const uid of ['uD1', 'uD2', 'uD3', 'uD4', 'uD5', 'uD6']) {
  const now = Date.now()
  families[uid] = { familyId: `fam-${uid}`, uid, email: ACCOUNTS[uid].email, facilityId: ACCOUNTS[uid].user.facilityId, issuedAt: now, authTime: Math.floor(now / 1000) }
  const r = await recheckForCall(families[uid], deps)
  check(`${uid} 변경 전 재확인 통과`, r.ok === true, JSON.stringify(r))
}
await sleep(1100) // 토큰 무효화 시각은 초 단위 — 로그인 시각과 다른 초가 되게 기다린다
await db.doc('users/uD1').update({ active: false })
await adminAuth.updateUser('uD2', { disabled: true })
await adminAuth.revokeRefreshTokens('uD3')
await adminAuth.updateUser('uD4', { email: 'd4-new@f1.test' })
await db.doc('users/uD5').update({ facilityId: 'F2' })
await db.doc('facilities/F3').delete()
// 이메일 변경은 에뮬레이터가 토큰 무효화 시각도 함께 올린다 — 어느 쪽 사유로든 거부·폐기되면 AC 충족, 사유는 기록만 한다
const expected = {
  uD1: ['(1) 관리자가 active:false', [REASONS.INACTIVE]],
  uD2: ['(2) Auth disabled', [REASONS.AUTH_DISABLED]],
  uD3: ['(3) 세션 전체 폐기(토큰 무효화 시각 갱신)', [REASONS.TOKENS_REVOKED]],
  uD4: ['(4) Auth 이메일 변경', [REASONS.EMAIL_CHANGED, REASONS.TOKENS_REVOKED]],
  uD5: ['(5) users.facilityId 변경', [REASONS.FACILITY_CHANGED]],
  uD6: ['(6) 소속 시설 삭제 (R3-1)', [REASONS.FACILITY_NOT_FOUND]]
}
for (const [uid, [label, reasons]] of Object.entries(expected)) {
  const r = await recheckForCall(families[uid], deps)
  check(`${label} → 거부 (${r.reason}) + 그 uid 전체 폐기 요청`, r.ok === false && reasons.includes(r.reason) && denied.some(([u, why]) => u === uid && why === r.reason), JSON.stringify(r))
}
{
  // (4) 의 이메일 비교 갈래만 따로 — 무효화 시각은 그대로 두고 계열에 기록된 이메일이 지금 Auth 이메일과 다른 경우
  const r = await recheckForCall({ ...families.uD5, uid: 'uA', email: 'old-a@f1.test', facilityId: 'F1', issuedAt: Date.now(), authTime: Math.floor(Date.now() / 1000) }, deps)
  check('(4\') 계열 이메일 ≠ 지금 Auth 이메일 → 거부 (email_changed)', r.ok === false && r.reason === REASONS.EMAIL_CHANGED, JSON.stringify(r))
}
{
  // (3') 실제 비밀번호 변경 — 변경 전에 발급된 계열은 다음 호출에서 거부된다
  const now = Date.now()
  const famB = { uid: 'uB', email: B, facilityId: 'F1', issuedAt: now, authTime: Math.floor(now / 1000) }
  check('uB 비밀번호 변경 전 재확인 통과', (await recheckForCall(famB, deps)).ok === true)
  const beforeT = (await adminAuth.getUser('uB')).tokensValidAfterTime
  await sleep(1100)
  await adminAuth.updateUser('uB', { password: 'emu-only-pass-2' })
  const afterT = (await adminAuth.getUser('uB')).tokensValidAfterTime
  const r = await recheckForCall(famB, deps)
  check(`(3') 비밀번호 변경 (tokensValidAfterTime ${beforeT} → ${afterT}) → 거부 (tokens_revoked)`, r.ok === false && r.reason === REASONS.TOKENS_REVOKED, JSON.stringify(r))
}
{
  // 캐시에 남아야 할 uid = 토큰을 받은 uid(5단계의 uA + 시설 확인용) − 거부된 uid
  const deniedUids = new Set(denied.map(([u]) => u))
  const expectedLeft = [...new Set(['uA', ...minted])].filter(u => !deniedUids.has(u))
  check(`거부된 uid 의 사용자 ID 토큰 캐시를 비웠다 (남은 ${expectedLeft.join(',')})`, tokenProvider.size() === expectedLeft.length, `size=${tokenProvider.size()}`)
}

// ── 12. 전체 하위 호출 점검 ──
console.log('\n[하위 호출 전수 점검]')
const origins = new Set(calls.map(c => new URL(c.url).origin))
check(`모든 하위 호출(${calls.length}건)이 환경 표의 에뮬레이터 주소로만 갔다`, [...origins].every(o => env.allowedOrigins.includes(o)), JSON.stringify([...origins]))
const authHeaders = calls.map(c => c.authorization).filter(Boolean)
check('하위 호출 Authorization 은 모두 Bearer + 사용자 ID 토큰(JWT, sub 가 시험 계정) — MCP 토큰 0건',
  authHeaders.every(h => h.startsWith('Bearer ') && h.split('.').length === 3 && ACCOUNTS[payloadOf(h.slice(7)).sub]) && !authHeaders.some(h => h.includes(MCP_TOKEN)))
check('Identity Toolkit 교환 요청에는 Authorization 이 없다', calls.filter(c => c.url.includes('identitytoolkit')).every(c => c.authorization === null))
const settingsUrls = calls.map(c => decodeURIComponent(new URL(c.url).pathname)).filter(p => p.includes('/settings/'))
check('settings 요청은 facilities/F1/settings/categories 뿐', settingsUrls.length > 0 && settingsUrls.every(p => p.endsWith('/facilities/F1/settings/categories')), JSON.stringify(settingsUrls))
check('orgInfo·private 요청 0건, 응답 어디에도 ORGINFO-CANARY 0건',
  !calls.some(c => /orgInfo|\/private\//.test(c.url)) && !calls.some(c => c.responseText.includes('ORGINFO-CANARY')))

await testEnv.cleanup()
console.log(`\n결과: ${passed}/${passed + failures.length} 기대대로`)
if (failures.length) { console.error('✗ 커넥터 사용자 자격 읽기 시험 실패\n  ' + failures.join('\n  ')); process.exit(1) }
console.log('✓ 커넥터 사용자 자격 읽기 시험 통과 (AC-MCP-010·011·012·015·022 의 M3 범위)')
process.exit(0)
