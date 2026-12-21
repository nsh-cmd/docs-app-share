// 오류 기록(errorLogs) 검사 — 저장 모양·길이 제한·만료일·폭주 방지·"절대 예외를 던지지 않음"을 본다.
// 사용법: node tools/check-error-log.mjs   (npm test 에 포함)
//
// 배경: 붙임 업로드가 "storage/retry-limit-exceeded" 로 실패했는데
//   실패가 브라우저 안에서 일어나 서버 기록에는 아무것도 남지 않았다. 그래서 화면 쪽 오류를 Firestore 에 남긴다.
//   규칙(firestore.rules errorLogs)의 칸 목록·길이 한도가 화면 값과 어긋나면 기록이 조용히 거부된다 — 둘을 함께 본다.
import fs from 'fs'
import './lib/src-import.mjs'

const {
  ERROR_KIND, ERROR_LOG_FIELDS, ERROR_LOG_LIMITS, ERROR_LOG_TTL_DAYS, ERROR_LOG_MAX_PER_SESSION,
  buildErrorLog, createLimiter, logError, setErrorLogContext
} = await import('../src/utils/errorLog.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 15, 1, 0, 0)
const CTX = {
  facilityId: 'alpha', uid: 'u1', email: 'a@a.kr', route: '/docs/draft',
  appVersion: '2.1.63', online: true, userAgent: 'Mozilla/5.0 테스트'
}
const SENTINEL = { __createdAt: true }

// ── 저장 모양 ──
const retryErr = Object.assign(new Error('Firebase Storage: Max retry time for operation exceeded, please try again. (storage/retry-limit-exceeded)'),
  { code: 'storage/retry-limit-exceeded' })
const rec = buildErrorLog({ kind: ERROR_KIND.UPLOAD, where: '붙임 업로드 · 저장소', error: retryErr,
  fileName: '사진.hwp', fileSize: 1234.7, docNo: '조직지원-24' }, CTX, NOW, SENTINEL)
expect('B1 칸 목록 = ERROR_LOG_FIELDS (순서 무관)', Object.keys(rec).sort(), [...ERROR_LOG_FIELDS].sort())
expect('B2 오류 코드·메시지를 그대로 담는다', [rec.code, rec.message], [retryErr.code, retryErr.message])
expect('B3 맥락 칸', [rec.kind, rec.where, rec.facilityId, rec.uid, rec.email, rec.route, rec.appVersion, rec.online],
  ['upload', '붙임 업로드 · 저장소', 'alpha', 'u1', 'a@a.kr', '/docs/draft', '2.1.63', true])
expect('B4 파일 이름·크기(정수)·문서번호', [rec.fileName, rec.fileSize, rec.docNo], ['사진.hwp', 1234, '조직지원-24'])
expect('B5 createdAt 은 넘겨준 서버 시각 표시를 그대로', rec.createdAt, SENTINEL)
expect('B6 expireAt = 지금 + 90일 (TTL 정책이 지운다)', rec.expireAt.toMillis(), NOW + ERROR_LOG_TTL_DAYS * DAY)
expect('B7 보관 기간은 90일', ERROR_LOG_TTL_DAYS, 90)

{
  const long = buildErrorLog({ kind: 'vue', where: 'w'.repeat(300), error: new Error('가'.repeat(900)) },
    { ...CTX, userAgent: 'u'.repeat(1000), route: '/r'.repeat(400) }, NOW, SENTINEL)
  expect('T1 메시지는 500자에서 자른다', long.message.length, ERROR_LOG_LIMITS.message)
  expect('T2 userAgent 는 300자에서 자른다', long.userAgent.length, ERROR_LOG_LIMITS.userAgent)
  expect('T3 where 는 100자에서 자른다', long.where.length, ERROR_LOG_LIMITS.where)
  expect('T4 route 는 200자에서 자른다', long.route.length, ERROR_LOG_LIMITS.route)
  expect('T5 길이 한도 값', ERROR_LOG_LIMITS, { where: 100, route: 200, code: 100, message: 500, fileName: 200, docNo: 100, userAgent: 300, appVersion: 20 })
}
{
  const bare = buildErrorLog({ kind: 'unhandled', where: '처리 안 된 오류', error: '그냥 문자열' }, CTX, NOW, SENTINEL)
  expect('X1 Error 가 아닌 값도 메시지로', [bare.message, bare.code], ['그냥 문자열', ''])
  expect('X2 파일 없으면 이름 빈칸·크기 null', [bare.fileName, bare.fileSize, bare.docNo], ['', null, ''])
  const empty = buildErrorLog({ kind: 'vue', where: '화면', error: null }, CTX, NOW, SENTINEL)
  expect('X3 메시지가 비면 "(메시지 없음)" — 규칙이 빈 메시지를 막는다', empty.message, '(메시지 없음)')
  const odd = buildErrorLog({ kind: '이상한값', where: '', error: new Error('x') }, { ...CTX, online: 'yes' }, NOW, SENTINEL)
  expect('X4 모르는 종류는 unhandled 로', odd.kind, 'unhandled')
  expect('X5 online 은 참/거짓으로', odd.online, true)
  const named = buildErrorLog({ kind: 'vue', where: '화면', error: new TypeError('a is undefined') }, CTX, NOW, SENTINEL)
  expect('X6 code 가 없으면 오류 이름(TypeError)', named.code, 'TypeError')
}

// ── 폭주 방지: 같은 오류는 1분 안에 한 번, 한 페이지에서 최대 20건 ──
{
  const ok = createLimiter({ max: 3, windowMs: 60000 })
  expect('L1 처음 → 보냄', ok('a', 0), true)
  expect('L2 같은 것 1분 안 → 안 보냄', ok('a', 30000), false)
  expect('L3 같은 것 1분 뒤 → 보냄', ok('a', 61000), true)
  expect('L4 다른 것 → 보냄 (3번째)', ok('b', 61000), true)
  expect('L5 한도(3) 넘음 → 안 보냄', ok('c', 61000), false)
  expect('L6 페이지당 기본 한도 20', ERROR_LOG_MAX_PER_SESSION, 20)
}

// ── 절대 예외를 던지지 않는다 (본래 업무를 막으면 안 된다) ──
{
  let threw = false
  try { logError({ kind: 'upload', where: 'x', error: new Error('e') }) } catch { threw = true }
  expect('G1 로그인 안 됨(맥락 없음) → 조용히 건너뜀', threw, false)
  setErrorLogContext(() => { throw new Error('맥락 읽기 실패') })
  try { logError({ kind: 'upload', where: 'x', error: new Error('e') }) } catch { threw = true }
  expect('G2 맥락 함수가 터져도 → 조용히 건너뜀', threw, false)
  try { logError(undefined) } catch { threw = true }
  expect('G3 인자 없이 불러도', threw, false)
  expect('G4 돌려주는 값 없음(기다릴 것 없음)', logError({ kind: 'vue', where: 'x', error: 'e' }), undefined)
}

// ── 규칙과 같은 값인가 (firestore.rules errorLogs 블록) ──
{
  const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
  const block = rules.slice(rules.indexOf('match /errorLogs/'))
  const m = block.match(/keys\(\)\.hasOnly\(\[([^\]]+)\]\)/)
  const ruleFields = m ? [...m[1].matchAll(/'([A-Za-z]+)'/g)].map(x => x[1]).sort() : []
  expect('R1 규칙의 칸 목록 = 화면 칸 목록', ruleFields, [...ERROR_LOG_FIELDS].sort())
  for (const [k, n] of Object.entries(ERROR_LOG_LIMITS)) {
    expect(`R2 규칙의 ${k} 길이 한도 = ${n}`, new RegExp(`elStr\\(d\\.${k}, ${n}\\)`).test(block), true)
  }
  const kinds = (block.match(/d\.kind in \[([^\]]+)\]/) || [, ''])[1]
  expect('R3 규칙의 종류 목록 = 화면 종류 목록', [...kinds.matchAll(/'([a-z]+)'/g)].map(x => x[1]).sort(), Object.values(ERROR_KIND).sort())
}

// ── 붙임 업로드·서버 호출 길목이 기록하는가 (정적 확인) ──
{
  const du = fs.readFileSync(new URL('../src/utils/driveUpload.js', import.meta.url), 'utf8')
  expect('H1 driveUpload — 저장소 단계·함수 단계 모두 기록', (du.match(/logError\(/g) || []).length >= 2, true)
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
  expect('H2 main.js — Vue errorHandler 연결', /app\.config\.errorHandler\s*=/.test(main), true)
  expect('H3 main.js — unhandledrejection 연결', /unhandledrejection/.test(main), true)
  expect('H4 main.js — 맥락(시설·경로) 공급', /setErrorLogContext\(/.test(main), true)
}

if (failures.length) {
  console.error(`❌ 오류 기록 검사 실패 ${failures.length}/${count}건`)
  failures.forEach(f => console.error('  · ' + f))
  process.exit(1)
}
console.log(`✅ 오류 기록 ${count}개 기대대로 (규칙 칸 목록·길이 한도와 같음)`)
