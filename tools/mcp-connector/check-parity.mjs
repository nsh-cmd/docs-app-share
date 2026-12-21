// 커넥터 순수 로직 ↔ 앱 로직 대조 시험 (SPEC-MCP-CONNECTOR-001 M2, AC-MCP-017·020)
// 사용법: node tools/mcp-connector/check-parity.mjs   (또는 npm run check:mcp-parity)
//
// 왜 필요한가: 커넥터(functions/mcp/shared/*, CommonJS, Cloud Functions = UTC)는 앱(src/utils/*, ESM, 브라우저 = 한국 시각)
//   로직을 옮긴 사본이다. 사본만 맞고 앱과 어긋나면 대결자·결번 판정이 화면과 커넥터에서 달라진다.
//   특히 앱의 "오늘"은 브라우저 로컬 날짜라, 그대로 옮기면 UTC 서버에서 부재 종료가 9시간 늦어진다.
// 하는 일: 이 파일이 자기 자신을 세 번 띄운다(운영체제마다 셸이 달라 TZ 를 환경 변수로 넘기는 방식을 쓴다).
//   · 기준   — 앱 함수, TZ=Asia/Seoul
//   · 대상 1 — 커넥터 함수, TZ=UTC
//   · 대상 2 — 커넥터 함수, TZ=Asia/Seoul
//   셋의 결과가 모두 같아야 통과한다. 부재 종료일 경계(당일 23:00 KST · 다음 날 05:00 KST = 전날 20:00 UTC)를 반드시 넣는다.
//   결번은 내부 시리즈와 발송 시리즈를 모두 넣는다 — 앱 fetchGapState 를 메모리 Firestore 대역으로 실제 실행해 비교하고,
//   발송 머리글(앱 orgName '' / 커넥터 시설 이름)은 비교에서 뺀다(판정은 카운터·번호만 본다).
// 종료코드 0 = 일치 / 1 = 불일치(차이 출력)
import '../lib/src-import.mjs'   // ⚠ 반드시 먼저 — 앱 모듈(src/)을 node 에서 불러오게 하는 공용 로더
import { register, createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

const SELF = fileURLToPath(import.meta.url)
const require = createRequire(import.meta.url)

// ───────────────────────── 고정 입력 (세 실행이 똑같이 쓴다) ─────────────────────────
const E = 'e@f1.test', G = 'g@f1.test', C = 'c@f1.test', A = 'a@f1.test', H = 'h@f1.test'

const TIMES = {
  endDay2300: '2026-12-20T23:00:00+09:00',   // 종료일 당일 밤 — 부재
  nextDay0500: '2026-12-21T05:00:00+09:00',  // = 2026-12-20 20:00 UTC — 복귀(UTC 날짜로는 아직 종료일)
  nextDay0000: '2026-12-21T00:00:00+09:00',  // 자정 — 복귀
  endDay0859: '2026-12-20T08:59:00+09:00',   // UTC 로는 전날
  nextDay0900: '2026-12-21T09:00:00+09:00'
}

const PROFILES = {
  e: { email: E, isAbsent: true, delegateEmail: G, absentUntil: '2026-12-20' },
  noUntil: { email: 'n@f1.test', isAbsent: true, delegateEmail: G },
  notAbsent: { email: 'x@f1.test', isAbsent: false, delegateEmail: G, absentUntil: '2099-01-01' },
  until21: { email: H, isAbsent: true, delegateEmail: G, absentUntil: '2026-12-21' },
  nullish: null
}
const USERS = [PROFILES.e, PROFILES.noUntil, PROFILES.notAbsent, PROFILES.until21,
  { email: G, isAbsent: false }, { email: C }, { email: A }, { email: '' }]

const d6 = {
  status: '결재중', reviewRequestedAt: '2026-12-01T00:00:00.000Z', currentApproverEmail: E,
  reviewSteps: [{ email: E, isApproved: false }, { email: C, isApproved: false }]
}
const TURN_DOCS = {
  d6,
  eApproved: { ...d6, reviewSteps: [{ email: E, isApproved: true }, { email: C, isApproved: false }] },
  closed: { ...d6, status: '완결' },
  drafting: { ...d6, status: '작성중' },
  notRequested: { ...d6, reviewRequestedAt: null },
  hFirst: { ...d6, reviewSteps: [{ email: H, isApproved: false }, { email: E, isApproved: false }] },
  spaced: { ...d6, reviewSteps: [{ email: ` ${E} `, isApproved: false }] },   // 표기 차이 — 앱과 같게(정확 일치) 판정
  noSteps: { status: '결재중', reviewRequestedAt: 'x' }
}
const VIEWERS = [G, E, C, A, ` ${G}`]

const manyAbsent = {}
for (let i = 0; i < 40; i++) manyAbsent[`p${i}@f1.test`] = { isAbsent: true, delegateEmail: G }
const TURN_EMAIL_MAPS = {
  fromUsersAtEnd: null,   // 경계 시각 맵은 실행 중에 만든다
  many: manyAbsent,
  none: {}
}

const RETENTION_DOCS = [
  { docType: 'internal', retentionCode: '1', completedAt: '2025-12-31T15:30:00.000Z' },   // 한국 2026-01-01
  { docType: 'internal', retentionCode: '5', completedAt: '2025-12-31T14:59:00.000Z' },   // 한국 2025-12-31
  { docType: 'outbound', retentionCode: '3', completedAt: { seconds: 1767225600 } },
  { docType: 'inbound', retentionCode: 'PERM', receiptDate: '2020-01-01T00:00:00+09:00' },
  { retentionCode: '10', receiptDate: '2016-06-01T00:00:00+09:00' },                       // 옛 수신(docType 없음)
  { docType: 'internal', retentionCode: '3' },                                              // 완결 전
  { docType: 'internal', retentionCode: 'BAD', completedAt: '2020-01-01' }
]
const KST_YEAR_INPUTS = ['2026-12-31T15:00:00.000Z', '2026-12-31T14:59:59.000Z', null, '', 'nope', 1767225600000]

// 결번 — 시설 F1 의 올해(2026) 자료. 앱 fetchGapState 는 이 자료를 메모리 Firestore 대역으로 읽는다
const YEAR = 2026
const GAP_STORE = {
  documents: [
    { id: 'd1', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 1, docNoYear: YEAR, status: '완결', draftNo: '일반-1', title: 't1', drafterName: '에이' },
    { id: 'd2', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 2, docNoYear: YEAR, status: '결재중', draftNo: '일반-2', title: 't2', drafterName: '비' },
    { id: 'd3', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 3, docNoYear: YEAR, status: '작성중', draftNo: '일반-3', title: 'd3-비밀제목', drafterName: '씨' },
    { id: 'd5', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 5, docNoYear: YEAR, status: '완결', draftNo: '일반-5', title: 't5', drafterName: '비' },
    { id: 'dup', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 5, docNoYear: YEAR, status: '취소', draftNo: '일반-5' },
    { id: 'far', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 12, docNoYear: YEAR, status: '완결' },
    { id: 'bad', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: '7', docNoYear: YEAR, status: '완결' },
    { id: 'old', facilityId: 'F1', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 4, docNoYear: YEAR - 1, status: '완결' },
    { id: 'x1', facilityId: 'F1', docType: 'internal', docNoCategory: 'XCAT', docNoSeq: 2, docNoYear: YEAR, status: '완결', draftNo: '옛분류-2' },
    { id: 'o1', facilityId: 'F1', docType: 'outbound', docNoCategory: 'OUTBOUND', docNoSeq: 1, docNoYear: YEAR, status: '발송완료', draftNo: '예시빌리지-1' },
    { id: 'o3', facilityId: 'F1', docType: 'outbound', docNoCategory: 'OUTBOUND', docNoSeq: 3, docNoYear: YEAR, status: '작성중', draftNo: '예시빌리지-3' },
    { id: 'f2', facilityId: 'F2', docType: 'internal', docNoCategory: 'GEN', docNoSeq: 4, docNoYear: YEAR, status: '완결' }
  ],
  numberGaps: [
    { id: 'F1_GEN_2026_6', facilityId: 'F1', series: 'internal', seriesKey: 'GEN', year: YEAR, seq: 6, reason: '오발급', createdBy: 'admin@f1.test' },
    { id: 'F1_GEN_2026_7', facilityId: 'F1', series: 'internal', seriesKey: 'GEN', year: YEAR, seq: 7, reason: '오발급', createdBy: 'admin@f1.test' },
    { id: 'F1_OLD_2026_1', facilityId: 'F1', series: 'internal', seriesKey: 'OLD', year: YEAR, seq: 1, reason: '분류 폐지' },
    { id: 'F1_OUTBOUND_2026_2', facilityId: 'F1', series: 'outbound', seriesKey: 'OUTBOUND', year: YEAR, seq: 2, reason: '발송 취소' }
  ],
  counters: {
    F1_GEN_2026: { seq: 10 }, F1_HR_2026: { seq: 2 }, F1_XCAT_2026: { seq: 3 }, F1_OUTBOUND_2026: { seq: 4 },
    F1_INBOUND_2026: { __denied: true }
  }
}
const CATEGORIES = [{ code: 'GEN', name: '일반' }, { code: 'HR', name: '인사' }]
const GAP_CASES = [
  { name: 'internal', series: 'internal', categories: CATEGORIES },
  { name: 'internal-no-categories', series: 'internal', categories: [] },
  { name: 'outbound', series: 'outbound', categories: [] },
  { name: 'inbound-denied', series: 'inbound', categories: [] }
]

// ───────────────────────── 시계 고정 (앱 함수는 인자 없이 "지금"을 읽는다) ─────────────────────────
const RealDate = Date
let fixedNow = RealDate.now()
class FixedDate extends RealDate {
  constructor (...args) { if (args.length === 0) super(fixedNow); else super(...args) }
  static now () { return fixedNow }
}
const atTime = (iso, fn) => { fixedNow = RealDate.parse(iso); try { return fn(fixedNow) } finally { fixedNow = RealDate.now() } }

// ───────────────────────── 메모리 Firestore 대역 (앱 numberGaps.js 의 'firebase/firestore' 만 바꾼다) ─────────────────────────
const fakeFirestore = `
const S = () => globalThis.__parityStore
export const collection = (db, name) => ({ name })
export const where = (field, op, value) => ({ field, op, value })
export const query = (col, ...cons) => ({ name: col.name, cons })
export const doc = (db, name, id) => ({ name, id })
export const getDocs = async (q) => {
  const rows = (S()[q.name] || []).filter(r => q.cons.every(c => {
    if (c.op !== '==') throw new Error('대역: == 조건만 지원')
    return r[c.field] === c.value
  }))
  return { docs: rows.map(r => { const { id, ...data } = r; return { id, data: () => JSON.parse(JSON.stringify(data)) } }) }
}
export const getDoc = async (ref) => {
  const d = (S()[ref.name] || {})[ref.id]
  if (d && d.__denied) throw Object.assign(new Error('denied'), { code: 'permission-denied' })
  return { exists: () => d !== undefined, data: () => d }
}
const noWrite = () => { throw new Error('대역: 쓰기는 지원하지 않음') }
export const writeBatch = noWrite
export const runTransaction = noWrite
`
const fakeHooks = `
const FAKE = 'data:text/javascript,' + ${JSON.stringify(encodeURIComponent(fakeFirestore))}
export async function resolve(specifier, context, next) {
  if (specifier === 'firebase/firestore' && /\\/src\\/utils\\/numberGaps\\.js$/.test(context.parentURL || '')) {
    return { url: FAKE, shortCircuit: true }
  }
  return next(specifier, context)
}
`

// 결번 결과를 비교 모양으로 — 판정(시리즈 키·카운터·결번·작성중·중복·범위 밖·형식 오류·기록 번호)만 남긴다
const normalizeGaps = (state, { withPrefix }) => state.keys.map(k => ({
  seriesKey: k.seriesKey,
  ...(withPrefix ? { prefix: k.prefix, categoryName: k.categoryName } : {}),
  counterSeq: k.counterSeq ?? null,
  counterError: k.counterError,
  summary: k.summary,
  rows: k.rows.map(r => ({ kind: r.kind, seqs: r.seqs, ...(withPrefix ? { label: r.label } : {}),
    recordSeqs: r.records.map(x => x?.seq ?? null), docId: r.doc?.id ?? null })),
  duplicates: k.duplicates,
  beyond: k.beyond.map(x => x.id),
  invalid: k.invalid.map(x => x.id)
})).sort((a, b) => a.seriesKey.localeCompare(b.seriesKey))

// 시리즈 조회 조건 — 앱 numberGaps.js seriesDocsQuery 와 같은 등호 조건 (커넥터 쪽은 M5 에서 같은 쿼리를 사용자 자격으로 던진다)
const seriesDocs = (series) => GAP_STORE.documents.filter(d => d.facilityId === 'F1' && (
  series === 'inbound' ? d.inboundYear === YEAR
    : series === 'outbound' ? d.docNoCategory === 'OUTBOUND' && d.docNoYear === YEAR
      : d.docType === 'internal' && d.docNoYear === YEAR))
const seriesRecords = (series) => GAP_STORE.numberGaps.filter(r => r.facilityId === 'F1' && r.series === series && r.year === YEAR)
const countersFor = () => {
  const out = {}
  for (const [id, v] of Object.entries(GAP_STORE.counters)) {
    const m = id.match(/^F1_(.+)_(\d{4})$/)
    if (m && Number(m[2]) === YEAR) out[m[1]] = v.__denied ? { error: 'denied' } : { seq: v.seq }
  }
  return out
}

// ───────────────────────── 한 실행이 내는 결과 ─────────────────────────
const tzProbe = () => ({ tz: process.env.TZ, offsetMin: new RealDate('2026-01-01T00:00:00Z').getTimezoneOffset() })

const emitApp = async () => {
  globalThis.Date = FixedDate
  globalThis.__parityStore = GAP_STORE
  register('data:text/javascript,' + encodeURIComponent(fakeHooks))
  const du = await import('../../src/utils/docUtils.js')
  const rt = await import('../../src/utils/retention.js')
  const ng = await import('../../src/utils/numberGaps.js')
  if (typeof du.turnEmailsFor !== 'function') throw new Error('앱 docUtils.js 가 turnEmailsFor 를 내보내지 않음 (MyDocs.vue 에서 추출 필요)')
  const profileMapAt = () => {
    const map = {}
    for (const u of USERS) if (u?.email) map[u.email] = { isAbsent: du.isEffectivelyAbsent(u), delegateEmail: u.delegateEmail || '' }
    return map
  }
  const out = { absence: {}, turn: {}, turnEmails: {}, retention: {}, kstYear: KST_YEAR_INPUTS.map(rt.kstYear), gaps: {} }
  for (const [t, iso] of Object.entries(TIMES)) {
    atTime(iso, () => {
      for (const [p, prof] of Object.entries(PROFILES)) out.absence[`${t}/${p}`] = du.isEffectivelyAbsent(prof)
      const map = profileMapAt()
      for (const [dn, d] of Object.entries(TURN_DOCS)) for (const v of VIEWERS) out.turn[`${t}/${dn}/${v}`] = du.isMyApprovalTurn(d, v, map)
      out.turnEmails[`${t}/fromUsers`] = du.turnEmailsFor(G, map)
    })
  }
  for (const [n, m] of Object.entries(TURN_EMAIL_MAPS)) if (m) out.turnEmails[n] = du.turnEmailsFor(G, m)
  RETENTION_DOCS.forEach((d, i) => { for (const y of [2025, 2026, 2027]) out.retention[`${i}/${y}`] = rt.docRetention(d, y) })
  for (const c of GAP_CASES) {
    const state = await ng.fetchGapState({}, { facilityId: 'F1', series: c.series, year: YEAR, categories: c.categories, orgName: '' })
    out.gaps[c.name] = normalizeGaps(state, { withPrefix: c.series !== 'outbound' })
  }
  return out
}

const emitConnector = () => {
  const { isEffectivelyAbsent, buildProfileMap } = require('../../functions/mcp/shared/absence.js')
  const { isMyApprovalTurn, turnEmailsFor } = require('../../functions/mcp/shared/approvalTurn.js')
  const rt = require('../../functions/mcp/shared/retention.js')
  const { computeGapState } = require('../../functions/mcp/shared/numberGaps.js')
  const out = { absence: {}, turn: {}, turnEmails: {}, retention: {}, kstYear: KST_YEAR_INPUTS.map(rt.kstYear), gaps: {} }
  for (const [t, iso] of Object.entries(TIMES)) {
    const now = RealDate.parse(iso)   // 커넥터는 시계를 인자로 받는다 (전역 Date 를 바꾸지 않는다)
    for (const [p, prof] of Object.entries(PROFILES)) out.absence[`${t}/${p}`] = isEffectivelyAbsent(prof, now)
    const map = buildProfileMap(USERS, now)
    for (const [dn, d] of Object.entries(TURN_DOCS)) for (const v of VIEWERS) out.turn[`${t}/${dn}/${v}`] = isMyApprovalTurn(d, v, map)
    out.turnEmails[`${t}/fromUsers`] = turnEmailsFor(G, map)
  }
  for (const [n, m] of Object.entries(TURN_EMAIL_MAPS)) if (m) out.turnEmails[n] = turnEmailsFor(G, m)
  RETENTION_DOCS.forEach((d, i) => { for (const y of [2025, 2026, 2027]) out.retention[`${i}/${y}`] = rt.docRetention(d, y) })
  for (const c of GAP_CASES) {
    const state = computeGapState({
      series: c.series, year: YEAR, categories: c.categories, facilityName: '예시빌리지',
      docs: seriesDocs(c.series).map(d => ({ ...d })), records: seriesRecords(c.series), counters: countersFor()
    })
    out.gaps[c.name] = normalizeGaps(state, { withPrefix: c.series !== 'outbound' })
  }
  return out
}

// ───────────────────────── 실행기 ─────────────────────────
const mode = process.argv[2]
if (mode === '--emit-app' || mode === '--emit-connector') {
  const results = mode === '--emit-app' ? await emitApp() : emitConnector()
  process.stdout.write(JSON.stringify({ probe: tzProbe(), results }))
  process.exit(0)
}

const runChild = (emit, tz) => {
  const r = spawnSync(process.execPath, [SELF, emit], { env: { ...process.env, TZ: tz }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) {
    console.error(`❌ ${emit} (TZ=${tz}) 실행 실패 (종료코드 ${r.status})`)
    console.error(r.stderr || r.stdout)
    process.exit(1)
  }
  return JSON.parse(r.stdout)
}

const base = runChild('--emit-app', 'Asia/Seoul')
const runs = [
  { label: '커넥터 TZ=UTC', ...runChild('--emit-connector', 'UTC') },
  { label: '커넥터 TZ=Asia/Seoul', ...runChild('--emit-connector', 'Asia/Seoul') }
]

const failures = []
// TZ 가 실제로 먹었는지부터 — 안 먹으면 이 대조는 아무것도 증명하지 못한다
if (base.probe.offsetMin !== -540) failures.push(`기준(앱) 실행의 시간대가 한국이 아님: ${JSON.stringify(base.probe)}`)
if (runs[0].probe.offsetMin !== 0) failures.push(`커넥터 UTC 실행의 시간대가 UTC 가 아님: ${JSON.stringify(runs[0].probe)}`)
if (runs[1].probe.offsetMin !== -540) failures.push(`커넥터 서울 실행의 시간대가 한국이 아님: ${JSON.stringify(runs[1].probe)}`)

let compared = 0
for (const run of runs) {
  for (const group of Object.keys(base.results)) {
    const a = base.results[group], b = run.results[group]
    const keys = Array.isArray(a) ? a.map((_, i) => i) : Object.keys(a)
    for (const k of keys) {
      compared++
      if (!isDeepStrictEqual(a[k], b?.[k])) {
        failures.push(`[${run.label}] ${group}/${k}: 앱=${JSON.stringify(a[k])} 커넥터=${JSON.stringify(b?.[k])}`)
      }
    }
  }
}

// 대조가 "둘 다 틀림"으로 통과하지 않게 — 경계 사례의 기대값을 직접 확인한다 (AC-MCP-017·020)
const r = base.results
const expect = (cond, msg) => { if (!cond) failures.push(`기대값 불일치: ${msg}`) }
expect(r.absence['endDay2300/e'] === true, '종료일 당일 23:00 KST 는 부재')
expect(r.absence['nextDay0500/e'] === false, '다음 날 05:00 KST 는 복귀')
expect(r.turn[`endDay2300/d6/${G}`] === true, '당일 23:00 KST 에 G 는 d6 대결 차례')
expect(r.turn[`nextDay0500/d6/${G}`] === false, '다음 날 05:00 KST 에 G 는 d6 차례 아님')
expect(r.turn[`endDay2300/eApproved/${G}`] === false, 'E 승인 뒤 G 는 차례 아님')
expect(r.turnEmails.many.length === 30, '대결 대상 이메일은 30개에서 자름')
const gen = r.gaps.internal.find(k => k.seriesKey === 'GEN')
const hr = r.gaps.internal.find(k => k.seriesKey === 'HR')
expect(gen && JSON.stringify(gen.rows.filter(x => x.kind === 'gap').flatMap(x => x.seqs)) === '[4,6,7,8,9,10]', `GEN 결번 4·6~10 (실제 ${JSON.stringify(gen?.rows)})`)
expect(gen && gen.rows.some(x => x.kind === 'drafting' && x.docId === 'd3'), 'd3 는 결번이 아니라 작성중')
expect(hr && JSON.stringify(hr.rows.flatMap(x => x.seqs)) === '[1,2]', 'HR 분류(문서 없음) 번호 1·2 결번')
expect(r.gaps['inbound-denied'][0]?.counterError === 'denied', '카운터 거부는 denied')

if (failures.length) {
  console.error(`❌ 커넥터 ↔ 앱 대조 실패 ${failures.length}건 (비교 ${compared}건)`)
  failures.slice(0, 50).forEach(f => console.error('  · ' + f))
  process.exit(1)
}
console.log(`✅ 커넥터 ↔ 앱 대조 ${compared}건 일치 (앱 TZ=Asia/Seoul 기준 · 커넥터 TZ=UTC·Asia/Seoul) — 부재 경계·결재 차례·대결 이메일·보존기간·결번(내부·발송·수신)`)
