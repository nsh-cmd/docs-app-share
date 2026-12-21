// 환경 고정 표 — 커넥터가 어느 Firebase 프로젝트·어느 주소로 하위 호출을 할지 정하는 유일한 곳 (SPEC-MCP-CONNECTOR-001 plan §C.1a, REQ-005·025).
//
// 고르는 기준은 실행 중인 함수의 프로젝트 ID(process.env.GCLOUD_PROJECT) 하나뿐이다.
// 요청 헤더·쿼리·본문·브라우저 저장소 값으로는 절대 고르지 않는다 — 이 함수는 그런 값을 받을 자리가 없다.
// 하위 호출 주소(Identity Toolkit·Firestore REST)는 여기서 만든 값만 쓴다. data/·tools/ 에는 주소 문자열을 두지 않는다(정적 검사).
//
// 운영 행은 functions/.env 의 WEB_* 값(배포할 때 정해지는 값)과 프로젝트 ID 로 만든다. 예시: functions/.env.example
// 값이 없으면 표에 행이 생기지 않아 커넥터가 닫힌 채로 거부한다.
'use strict'

class EnvironmentError extends Error {
  constructor (code, message) {
    super(message)
    this.name = 'EnvironmentError'
    this.code = code
  }
}

const PROD_HOSTS = Object.freeze({
  identityToolkit: 'https://identitytoolkit.googleapis.com',
  firestore: 'https://firestore.googleapis.com'
})

const ENVIRONMENTS = Object.freeze({
  'demo-mcp': Object.freeze({
    projectId: 'demo-mcp',
    kind: 'emulator',
    apiKey: 'demo-mcp-key', // 에뮬레이터는 아무 키나 받는다
    webConfig: Object.freeze({ apiKey: 'demo-mcp-key', authDomain: 'demo-mcp.firebaseapp.com', projectId: 'demo-mcp' })
  })
})

// 공개 웹 설정(apiKey 포함)은 브라우저에 그대로 나가는 값이다. 서비스 계정 키는 여기에 두지 않는다.
const tableFor = (env) => {
  const projectId = env.GCLOUD_PROJECT
  if (typeof projectId !== 'string' || !projectId || projectId.startsWith('demo-') || !env.WEB_API_KEY) return ENVIRONMENTS
  const row = Object.freeze({
    projectId,
    kind: 'production',
    appOrigin: env.APP_ORIGIN || `https://${projectId}.web.app`,
    apiKey: env.WEB_API_KEY,
    webConfig: Object.freeze({
      apiKey: env.WEB_API_KEY,
      authDomain: env.WEB_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
      projectId,
      storageBucket: env.WEB_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
      messagingSenderId: env.WEB_MESSAGING_SENDER_ID || '',
      appId: env.WEB_APP_ID || ''
    })
  })
  return Object.freeze({ ...ENVIRONMENTS, [projectId]: row })
}

// 에뮬레이터 주소는 내 컴퓨터(loopback)만 — demo- 행이 실제 서버로 새어 나가지 않게
const LOOPBACK_HOST_PORT = /^(127\.0\.0\.1|localhost|\[::1\]):(\d{1,5})$/
const LOOPBACK_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):(\d{1,5})$/

const emulatorOrigin = (env, name) => {
  const v = env[name]
  if (typeof v !== 'string' || v === '') throw new EnvironmentError('EMULATOR_HOST_MISSING', `${name} 가 없어 에뮬레이터 환경을 시작하지 않습니다`)
  if (!LOOPBACK_HOST_PORT.test(v)) throw new EnvironmentError('EMULATOR_HOST_INVALID', `${name} 는 loopback 주소여야 합니다`)
  return `http://${v}`
}

const documentsPath = (projectId) => `/v1/projects/${projectId}/databases/(default)/documents`

// @MX:WARN: [AUTO] 환경 선택 규칙 — 입력은 프로젝트 ID 하나, 에뮬레이터 변수는 demo- 행에서만 읽는다
// @MX:REASON: 요청 값으로 환경을 고르게 바꾸거나 운영 행이 에뮬레이터 변수를 읽게 하면 다른 프로젝트 토큰·원본 호출·외부 주소 호출이 열린다
/**
 * @param {object} env 프로세스 환경 변수 (기본 process.env). GCLOUD_PROJECT 만 표 선택에 쓴다(WEB_*·APP_ORIGIN 은 그 행의 내용).
 * @param {object} table 시험용 — 기본은 배포 설정으로 만든 표
 * @returns {Readonly<{projectId:string, kind:string, isEmulator:boolean, apiKey:string, webConfig:object,
 *   appOrigin:string|null, identityToolkitUrl:string, firestoreDocumentsUrl:string, allowedOrigins:ReadonlyArray<string>}>}
 */
const resolveEnvironment = (env = process.env, table = tableFor(env)) => {
  const projectId = env.GCLOUD_PROJECT
  const row = typeof projectId === 'string' && Object.prototype.hasOwnProperty.call(table, projectId) ? table[projectId] : null
  if (!row) throw new EnvironmentError('UNKNOWN_PROJECT', `환경 표에 없는 프로젝트입니다: ${projectId || '(없음)'} — functions/.env 의 WEB_API_KEY 를 확인하세요`)

  const isDemo = projectId.startsWith('demo-')
  if (row.projectId !== projectId || isDemo !== (row.kind === 'emulator')) {
    throw new EnvironmentError('TABLE_INVALID', `환경 표 행이 어긋났습니다: ${projectId}`)
  }

  if (row.kind === 'emulator') {
    const authOrigin = emulatorOrigin(env, 'FIREBASE_AUTH_EMULATOR_HOST')
    const firestoreOrigin = emulatorOrigin(env, 'FIRESTORE_EMULATOR_HOST')
    const base = env.MCP_EMULATOR_BASE_URL
    if (base !== undefined && base !== '' && !LOOPBACK_ORIGIN.test(base)) {
      throw new EnvironmentError('EMULATOR_HOST_INVALID', 'MCP_EMULATOR_BASE_URL 은 loopback http 주소여야 합니다')
    }
    return Object.freeze({
      projectId, kind: row.kind, isEmulator: true, apiKey: row.apiKey, webConfig: row.webConfig,
      appOrigin: base || null,
      identityToolkitUrl: `${authOrigin}/identitytoolkit.googleapis.com/v1`,
      firestoreDocumentsUrl: `${firestoreOrigin}${documentsPath(projectId)}`,
      allowedOrigins: Object.freeze([authOrigin, firestoreOrigin])
    })
  }

  if (!row.apiKey || !row.appOrigin || !row.webConfig) {
    throw new EnvironmentError('ENV_INCOMPLETE', `환경 표 값이 아직 비어 있습니다: ${projectId}`)
  }
  return Object.freeze({
    projectId, kind: row.kind, isEmulator: false, apiKey: row.apiKey, webConfig: row.webConfig,
    appOrigin: row.appOrigin,
    identityToolkitUrl: `${PROD_HOSTS.identityToolkit}/v1`,
    firestoreDocumentsUrl: `${PROD_HOSTS.firestore}${documentsPath(projectId)}`,
    allowedOrigins: Object.freeze([PROD_HOSTS.identityToolkit, PROD_HOSTS.firestore])
  })
}

module.exports = { resolveEnvironment, ENVIRONMENTS, EnvironmentError }
