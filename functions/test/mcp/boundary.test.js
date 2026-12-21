// 커넥터 코드 경계 정적 검사 — plan §C.4(5), AC-MCP-010·015(2)·022 의 정적 부분
//   · firebase-admin 은 auth/eligibility.js·auth/userToken.js(뒤 마일스톤의 oauth/**·ops/**)에서만
//   · data/**·tools/**·policy/** 에 주소(http/https·googleapis) 문자열 없음 — 하위 호출 주소는 환경 고정 표에서만 만든다
//   · 코드 문자열 안의 settings 경로는 categories 하나뿐, orgInfo 문자열 없음
//   · 들어온 요청의 Authorization 헤더를 읽는 코드가 하위 호출 계층(data·auth)에 없음
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', '..', 'mcp')
const walk = (dir) => fs.existsSync(dir)
  ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : (e.name.endsWith('.js') ? [path.join(dir, e.name)] : []))
  : []
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/')
const files = walk(ROOT)
// 줄 전체가 주석인 줄은 뺀다 (설명 주석에 경로 이름이 나와도 코드가 아니다)
const codeOf = (f) => fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).map(l => l.replace(/\s\/\/\s.*$/, '')).join('\n')
const STRING_LITERAL = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g
const literals = (src) => [...src.matchAll(STRING_LITERAL)].map(m => m[2])

const ADMIN_ALLOWED = new Set(['auth/eligibility.js', 'auth/userToken.js'])
const ADMIN_ALLOWED_DIRS = ['oauth/', 'ops/']

test('검사 대상 파일이 실제로 있다 (빈 검사 통과 방지)', () => {
  for (const f of ['config/environments.js', 'auth/eligibility.js', 'auth/userToken.js', 'data/firestoreRest.js', 'policy/scope.js', 'policy/redact.js']) {
    assert.ok(files.some(x => rel(x) === f), f)
  }
})

test('firebase-admin 참조는 auth/eligibility·auth/userToken (그리고 뒤의 oauth/ops) 에서만 (AC-MCP-015(2))', () => {
  // 주석의 이름 언급은 빼고, 실제 불러오기(require·import)만 센다 — 원문 그대로 훑어 주석 처리 꼼수도 잡는다
  const LOADS_ADMIN = /require\(\s*['"`]firebase-admin|import\(\s*['"`]firebase-admin|from\s+['"`]firebase-admin/
  const loaders = files.filter(f => LOADS_ADMIN.test(fs.readFileSync(f, 'utf8'))).map(rel)
  const offenders = loaders.filter(r => !ADMIN_ALLOWED.has(r) && !ADMIN_ALLOWED_DIRS.some(d => r.startsWith(d)))
  assert.deepEqual(offenders, [])
  assert.deepEqual(loaders.filter(r => /^(tools|data|policy|shared|config)\//.test(r)), [])
  // 검출이 실제로 작동하는지 — 허용된 두 파일은 잡혀야 한다
  assert.ok(loaders.includes('auth/eligibility.js') && loaders.includes('auth/userToken.js'), JSON.stringify(loaders))
})

test('data/·tools/·policy/·shared/ 에 하위 호출 주소 문자열이 없다 — 주소는 config/environments.js 에서만', () => {
  const offenders = files.filter(f => /^(data|tools|policy|shared)\//.test(rel(f)))
    .filter(f => literals(codeOf(f)).some(s => /https?:\/\/|googleapis\.com|cloudfunctions\.net|web\.app/.test(s)))
    .map(rel)
  assert.deepEqual(offenders, [])
  const hostFiles = files.filter(f => literals(codeOf(f)).some(s => /googleapis\.com/.test(s))).map(rel)
  assert.deepEqual(hostFiles, ['config/environments.js'])
})

test('M4 — Admin 불러오기는 정확히 세 파일(auth 둘 + oauth/adminDeps), 라우터(http.js)·OAuth 처리 파일은 직접 불러오지 않는다', () => {
  const LOADS_ADMIN = /require\(\s*['"`]firebase-admin|import\(\s*['"`]firebase-admin|from\s+['"`]firebase-admin/
  const loaders = files.filter(f => LOADS_ADMIN.test(fs.readFileSync(f, 'utf8'))).map(rel).sort()
  assert.deepEqual(loaders, ['auth/eligibility.js', 'auth/userToken.js', 'oauth/adminDeps.js'])
  for (const f of ['http.js', 'oauth/store.js', 'oauth/token.js', 'oauth/loginPage.js', 'oauth/clientMetadata.js']) {
    assert.ok(files.some(x => rel(x) === f), `${f} 가 있어야 한다`)
  }
})

test('M4 — OAuth 코드의 로그 호출에 토큰·코드·ID 토큰·동의 값을 담은 이름이 없다 (AC-MCP-008 정적 부분)', () => {
  const SECRET_NAMES = /accessToken|refreshToken|id_token|idToken|consentToken|code_verifier|verifier|\bcode\b|stateId|state_id|authorization/
  const offenders = []
  for (const f of files.filter(x => /^(oauth\/|http\.js$)/.test(rel(x)))) {
    codeOf(f).split('\n').forEach((line, i) => {
      if (/\blog\(|console\.(log|info|warn|error)\(/.test(line) && SECRET_NAMES.test(line)) offenders.push(`${rel(f)}:${i + 1}`)
    })
  }
  assert.deepEqual(offenders, [])
})

test('settings 경로 문자열은 categories 하나뿐, orgInfo 문자열 0건 (AC-MCP-022 정적 부분)', () => {
  const all = files.flatMap(f => literals(codeOf(f)).map(s => [rel(f), s]))
  const settingsPaths = all.filter(([, s]) => /settings\//.test(s)).map(([, s]) => s)
  assert.ok(settingsPaths.every(s => /settings\/categories$/.test(s)), JSON.stringify(settingsPaths))
  assert.deepEqual(all.filter(([, s]) => /orgInfo|\/private\//.test(s)), [])
})

test('하위 호출 계층(data·auth·config)은 들어온 요청 헤더를 읽지 않는다 — MCP 토큰을 넘길 통로가 없음 (AC-MCP-010 정적 부분)', () => {
  const offenders = files.filter(f => /^(data|auth|config)\//.test(rel(f)))
    .filter(f => /\breq(uest)?\.headers\b|\bheaders\.authorization\b|get\(\s*['"]authorization['"]\s*\)/i.test(codeOf(f)))
    .map(rel)
  assert.deepEqual(offenders, [])
})

// ── M5 — 도구·MCP 서버·운영 기록 ──
const TOOL_FILES = ['searchDocuments', 'getDocument', 'approvalInbox', 'register', 'numberGaps', 'retentionExpiry'].map(n => `tools/${n}.js`)

test('M5 — 도구 6개·서버·운영 모듈 파일이 있고, tools/·ops/·server.js 는 firebase-admin 을 불러오지 않는다 (AC-MCP-015(2))', () => {
  for (const f of [...TOOL_FILES, 'server.js', 'ops/rateLimit.js', 'ops/audit.js', 'ops/log.js']) {
    assert.ok(files.some(x => rel(x) === f), `${f} 가 있어야 한다`)
  }
  const LOADS_ADMIN = /require\(\s*['"`]firebase-admin|import\(\s*['"`]firebase-admin|from\s+['"`]firebase-admin/
  const offenders = files.filter(f => /^(tools\/|ops\/|server\.js$)/.test(rel(f)) && LOADS_ADMIN.test(fs.readFileSync(f, 'utf8'))).map(rel)
  assert.deepEqual(offenders, [])
})

test('M5 — tools/·data/ 에 쓰기 호출 0건: set·update·delete·add·commit·create·트랜잭션·일괄 쓰기·PATCH/DELETE/PUT·:commit (AC-MCP-014)', () => {
  const WRITE = /\.(set|update|delete|add|commit|create)\s*\(|runTransaction|\bbatch\s*\(|['"`](PATCH|DELETE|PUT)['"`]|:commit|:batchWrite|:beginTransaction/
  const offenders = []
  for (const f of files.filter(x => /^(tools|data)\//.test(rel(x)))) {
    codeOf(f).split('\n').forEach((line, i) => { if (WRITE.test(line)) offenders.push(`${rel(f)}:${i + 1}: ${line.trim()}`) })
  }
  assert.deepEqual(offenders, [])
  assert.ok(files.filter(x => /^tools\//.test(rel(x))).length >= 6, '훑을 도구 파일이 있어야 한다')
  // 검출이 실제로 작동하는지 — 쓰기 모양 문자열은 잡혀야 한다
  assert.ok(WRITE.test("db.doc('documents/d1').set({})") && WRITE.test("fetch(u, { method: 'PATCH' })") && WRITE.test('x/documents:commit'))
})

test('M5 — 도구는 요청 머리글·토큰 문자열을 직접 다루지 않는다 (MCP 토큰을 하위 호출로 넘길 통로 없음, AC-MCP-010)', () => {
  const offenders = files.filter(f => /^tools\//.test(rel(f)))
    .filter(f => /\breq(uest)?\.headers\b|authorization|Bearer|accessToken|refreshToken/i.test(codeOf(f)))
    .map(rel)
  assert.deepEqual(offenders, [])
})

test('M5 — 서버·운영 기록의 로그 호출에 토큰·ID 토큰·검색어 원문 이름이 없다 (AC-MCP-025(1) 정적 부분)', () => {
  const SECRET_NAMES = /accessToken|refreshToken|idToken|authorization|\bquery\s*:/
  const offenders = []
  for (const f of files.filter(x => /^(ops\/|server\.js$)/.test(rel(x)))) {
    codeOf(f).split('\n').forEach((line, i) => {
      if (/\blog\(|console\.(log|info|warn|error)\(/.test(line) && SECRET_NAMES.test(line)) offenders.push(`${rel(f)}:${i + 1}`)
    })
  }
  assert.deepEqual(offenders, [])
})
