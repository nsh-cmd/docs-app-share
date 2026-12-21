// 환경 고정 표(functions/mcp/config/environments.js) 단위 시험 — REQ-MCP-005·025, plan §C.1a
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { resolveEnvironment, ENVIRONMENTS, EnvironmentError } = require('../../mcp/config/environments')

const EMU = { GCLOUD_PROJECT: 'demo-mcp', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }

const code = (fn) => { try { fn() } catch (e) { assert.ok(e instanceof EnvironmentError, `EnvironmentError 이어야 함: ${e}`); return e.code } assert.fail('예외가 나야 함') }

test('기본 표에는 데모 행만 있다 — 운영 프로젝트 값은 코드에 두지 않는다', () => {
  assert.deepEqual(Object.keys(ENVIRONMENTS), ['demo-mcp'])
  assert.ok(Object.isFrozen(ENVIRONMENTS))
})

test('표에 없는 프로젝트·프로젝트 ID 없음은 거부한다', () => {
  assert.equal(code(() => resolveEnvironment({ GCLOUD_PROJECT: 'evil-project' })), 'UNKNOWN_PROJECT')
  assert.equal(code(() => resolveEnvironment({ GCLOUD_PROJECT: 'demo-other', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })), 'UNKNOWN_PROJECT')
  assert.equal(code(() => resolveEnvironment({})), 'UNKNOWN_PROJECT')
})

test('데모 행 — 에뮬레이터 주소로만 하위 호출 주소를 만든다', () => {
  const e = resolveEnvironment({ ...EMU, MCP_EMULATOR_BASE_URL: 'http://127.0.0.1:5123' })
  assert.equal(e.projectId, 'demo-mcp')
  assert.equal(e.isEmulator, true)
  assert.equal(e.identityToolkitUrl, 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1')
  assert.equal(e.firestoreDocumentsUrl, 'http://127.0.0.1:8080/v1/projects/demo-mcp/databases/(default)/documents')
  assert.equal(e.appOrigin, 'http://127.0.0.1:5123')
  assert.deepEqual([...e.allowedOrigins].sort(), ['http://127.0.0.1:8080', 'http://127.0.0.1:9099'])
  assert.ok(Object.isFrozen(e))
})

test('데모 행 — 에뮬레이터 주소가 없으면 시작하지 않는다', () => {
  assert.equal(code(() => resolveEnvironment({ GCLOUD_PROJECT: 'demo-mcp' })), 'EMULATOR_HOST_MISSING')
  assert.equal(code(() => resolveEnvironment({ GCLOUD_PROJECT: 'demo-mcp', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })), 'EMULATOR_HOST_MISSING')
})

test('데모 행 — 에뮬레이터 주소·시험 주소는 내 컴퓨터(loopback)만 받는다', () => {
  assert.equal(code(() => resolveEnvironment({ ...EMU, FIRESTORE_EMULATOR_HOST: 'firestore.googleapis.com:443' })), 'EMULATOR_HOST_INVALID')
  assert.equal(code(() => resolveEnvironment({ ...EMU, FIREBASE_AUTH_EMULATOR_HOST: 'evil.example:9099' })), 'EMULATOR_HOST_INVALID')
  assert.equal(code(() => resolveEnvironment({ ...EMU, MCP_EMULATOR_BASE_URL: 'https://evil.example' })), 'EMULATOR_HOST_INVALID')
  assert.equal(resolveEnvironment({ ...EMU, FIRESTORE_EMULATOR_HOST: 'localhost:8080' }).firestoreDocumentsUrl.startsWith('http://localhost:8080/'), true)
})

test('운영 행 — functions/.env 값으로 만들어지고, 값이 없으면 거부한다', () => {
  const WEB = { GCLOUD_PROJECT: 'my-facility', WEB_API_KEY: 'K', WEB_MESSAGING_SENDER_ID: '1', WEB_APP_ID: 'A' }
  const e = resolveEnvironment(WEB)
  assert.equal(e.isEmulator, false)
  assert.equal(e.appOrigin, 'https://my-facility.web.app')
  assert.deepEqual(e.webConfig, {
    apiKey: 'K', authDomain: 'my-facility.firebaseapp.com', projectId: 'my-facility',
    storageBucket: 'my-facility.firebasestorage.app', messagingSenderId: '1', appId: 'A'
  })
  assert.equal(e.apiKey, e.webConfig.apiKey)
  assert.ok(Object.isFrozen(e.webConfig))
  assert.equal(resolveEnvironment({ ...WEB, APP_ORIGIN: 'https://docs.example.org' }).appOrigin, 'https://docs.example.org')
  assert.equal(code(() => resolveEnvironment({ GCLOUD_PROJECT: 'my-facility' })), 'UNKNOWN_PROJECT')
  // demo- 프로젝트는 WEB_* 값이 있어도 운영 행이 되지 않는다
  assert.equal(code(() => resolveEnvironment({ ...WEB, GCLOUD_PROJECT: 'demo-other' })), 'UNKNOWN_PROJECT')
})

test('운영 행은 에뮬레이터 변수·시험 주소를 읽지 않는다 (googleapis 만)', () => {
  const table = {
    'prod-x': Object.freeze({ projectId: 'prod-x', kind: 'production', appOrigin: 'https://prod-x.web.app', apiKey: 'K', webConfig: { apiKey: 'K' } })
  }
  const e = resolveEnvironment({ GCLOUD_PROJECT: 'prod-x', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', MCP_EMULATOR_BASE_URL: 'http://127.0.0.1:1' }, table)
  assert.equal(e.isEmulator, false)
  assert.equal(e.identityToolkitUrl, 'https://identitytoolkit.googleapis.com/v1')
  assert.equal(e.firestoreDocumentsUrl, 'https://firestore.googleapis.com/v1/projects/prod-x/databases/(default)/documents')
  assert.equal(e.appOrigin, 'https://prod-x.web.app')
  assert.deepEqual([...e.allowedOrigins].sort(), ['https://firestore.googleapis.com', 'https://identitytoolkit.googleapis.com'])
})

test('표 이름과 종류가 어긋나면 거부 — demo- 가 아닌 행을 에뮬레이터로, demo- 행을 운영으로 쓰지 않는다', () => {
  const bad1 = { 'prod-y': Object.freeze({ projectId: 'prod-y', kind: 'emulator', apiKey: 'k' }) }
  assert.equal(code(() => resolveEnvironment({ ...EMU, GCLOUD_PROJECT: 'prod-y' }, bad1)), 'TABLE_INVALID')
  const bad2 = { 'demo-z': Object.freeze({ projectId: 'demo-z', kind: 'production', appOrigin: 'https://x', apiKey: 'k', webConfig: {} }) }
  assert.equal(code(() => resolveEnvironment({ GCLOUD_PROJECT: 'demo-z' }, bad2)), 'TABLE_INVALID')
})

test('요청에서 온 값(헤더 모양의 키)은 환경 선택에 쓰이지 않는다 — 입력은 프로젝트 ID 하나뿐', () => {
  const e = resolveEnvironment({ ...EMU, host: 'evil.example', 'x-forwarded-host': 'evil.example', projectId: 'other-project' })
  assert.equal(e.projectId, 'demo-mcp')
})
