// 보존기간 — 에뮬레이터 흐름 검사 (v2.1.62). 화면·마이그레이션이 쓰는 함수(src/utils/retentionData.js)를 실제 규칙 아래에서 돌린다.
// 사용: npm run check:retention-fill   (firebase emulators:exec 안에서 실행된다 — 클라우드 접속 없음)
//   ① 일괄 채우기 미리보기 = 계획(코드 없는 기록만·분류·유형 기본값) ② 관리자 적용: 문서 450건 → 일괄 쓰기 3번(200·200·50)
//   ③ 문서마다 감사 기록 한 줄 ④ 다시 돌리면 0건(멱등) ⑤ 직원은 적용 불가(규칙) ⑥ 만료 목록 조회가 기대한 문서만 낸다
import fs from 'fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, getDocs, collection } from 'firebase/firestore'
import '../lib/src-import.mjs'

const { previewBulkFill, applyBulkFill, fetchExpiringDocs, loadRetentionSettings } = await import('../../src/utils/retentionData.js')

const rulesPath = process.argv[2] || 'firestore.rules'
const testEnv = await initializeTestEnvironment({
  projectId: 'demo-retention',
  firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8080 }
})

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}
const at = (s) => new Date(`${s}T10:00:00+09:00`)

await testEnv.clearFirestore()
await testEnv.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore()
  await setDoc(doc(db, 'settings', 'orgInfo'), { isInitialized: true, name: '테스트' })
  await setDoc(doc(db, 'users', 'u_admin'), { email: 'admin@a.kr', name: '관리자', facilityId: 'alpha', role: 'admin', active: true })
  await setDoc(doc(db, 'users', 'u_staff'), { email: 'staff@a.kr', name: '직원', facilityId: 'alpha', role: 'user', active: true })
  await setDoc(doc(db, 'facilities', 'alpha'), { name: 'A시설', kind: 'internal' })
  await setDoc(doc(db, 'facilities', 'alpha', 'settings', 'categories'), {
    items: [{ code: 'c1', name: '사무', active: true, retention: '3' }, { code: 'c2', name: '간호', active: true }]
  })
  await setDoc(doc(db, 'facilities', 'alpha', 'settings', 'retention'), { outbound: '5', inbound: '1' })
  // 내부 완결(분류 c1 → 3년) 400건 — 일괄 쓰기 여러 번을 타게 한다
  for (let i = 0; i < 400; i++) {
    await setDoc(doc(db, 'documents', `int_${i}`), { facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '완결',
      drafterEmail: 'staff@a.kr', draftNo: `사무-${i + 1}`, categoryCode: 'c1', title: `내부 ${i}`, completedAt: at('2022-06-01') })
  }
  // 외부발송 발송완료 30건(→5년), 옛 수신(docType 없음) 20건(→1년)
  for (let i = 0; i < 30; i++) {
    await setDoc(doc(db, 'documents', `out_${i}`), { facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '발송완료',
      drafterEmail: 'staff@a.kr', draftNo: `A시설-${i + 1}`, title: `외부 ${i}`, completedAt: at('2021-03-02') })
  }
  for (let i = 0; i < 20; i++) {
    await setDoc(doc(db, 'documents', `in_${i}`), { facilityId: 'alpha', status: '완료', receiptNo: `2025010${i}`, title: `수신 ${i}`,
      receiptDate: at('2025-01-02'), receiptUserEmail: 'staff@a.kr' })
  }
  // 건너뛸 것: 이미 있음 · 기본값 없는 분류 · 초안 · 포털도착 · 다른 시설
  await setDoc(doc(db, 'documents', 'keep'), { facilityId: 'alpha', docType: 'internal', status: '완결', categoryCode: 'c1', draftNo: '사무-900', title: '이미 있음', retentionCode: '10', completedAt: at('2015-05-05') })
  await setDoc(doc(db, 'documents', 'nodef'), { facilityId: 'alpha', docType: 'internal', status: '완결', categoryCode: 'c2', draftNo: '간호-1', title: '기본값 없음', completedAt: at('2020-01-01') })
  await setDoc(doc(db, 'documents', 'draft'), { facilityId: 'alpha', docType: 'internal', status: '작성중', categoryCode: 'c1', title: '초안', drafterEmail: 'staff@a.kr' })
  await setDoc(doc(db, 'documents', 'portal'), { facilityId: 'alpha', docType: 'inbound', status: '포털도착', title: '포털', receiptNo: '' })
  await setDoc(doc(db, 'documents', 'beta_1'), { facilityId: 'beta', docType: 'internal', status: '완결', categoryCode: 'c1', title: 'B시설', completedAt: at('2020-01-01') })
})

const adminDb = testEnv.authenticatedContext('u_admin', { email: 'admin@a.kr' }).firestore()
const staffDb = testEnv.authenticatedContext('u_staff', { email: 'staff@a.kr' }).firestore()

// 설정 읽기
const settings = await loadRetentionSettings(adminDb, 'alpha')
expect('S1 설정 — 분류·외부발송·수신 기본값', [settings.categories.map(c => c.retention ?? ''), settings.outbound, settings.inbound], [['3', ''], '5', '1'])

// 미리보기
const p1 = await previewBulkFill(adminDb, 'alpha')
const byCode = (ts) => ts.reduce((m, t) => ({ ...m, [t.code]: (m[t.code] || 0) + 1 }), {})
expect('P1 시설 문서 수 (다른 시설 제외)', p1.total, 454)
expect('P2 채울 문서 450건 — 3년 400 · 5년 30 · 1년 20', [p1.targets.length, byCode(p1.targets)], [450, { 3: 400, 5: 30, 1: 20 }])
expect('P3 건너뜀', p1.skipped, { alreadySet: 1, noDefault: 1, notRecord: 2 })

// 직원은 적용할 수 없다 (규칙 — 관리자 보존기간 문장)
let staffDenied = false
try { await applyBulkFill(staffDb, { facilityId: 'alpha', targets: p1.targets.slice(0, 2), by: 'staff@a.kr' }) } catch (e) { staffDenied = e?.code === 'permission-denied' }
expect('A0 직원 적용 거부 (permission-denied)', staffDenied, true)

// 관리자 적용
const progress = []
const r = await applyBulkFill(adminDb, { facilityId: 'alpha', targets: p1.targets, by: 'admin@a.kr', byName: '관리자', onProgress: (d) => progress.push(d) })
expect('A1 450건 · 일괄 쓰기 3번(문서 200+기록 200 = 400개씩)', [r.written, r.batches, progress], [450, 3, [200, 400, 450]])

await testEnv.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore()
  const g = async (id) => (await getDoc(doc(db, 'documents', id))).data()
  expect('A2 값 — 내부 3 · 외부 5 · 옛 수신 1 · 이미 있음 그대로 · 기본값 없음 그대로 · 초안·포털 그대로 · 다른 시설 그대로',
    [(await g('int_0')).retentionCode, (await g('int_399')).retentionCode, (await g('out_29')).retentionCode, (await g('in_0')).retentionCode,
      (await g('keep')).retentionCode, (await g('nodef')).retentionCode ?? null, (await g('draft')).retentionCode ?? null,
      (await g('portal')).retentionCode ?? null, (await g('beta_1')).retentionCode ?? null],
    ['3', '3', '5', '1', '10', null, null, null, null])
  const logs = (await getDocs(collection(db, 'documents', 'int_123', 'auditLog'))).docs.map(d => d.data())
  expect('A3 감사 기록 한 줄 — 누가·무엇', logs.map(l => [l.action, l.by, l.result, l.facilityId, l.message]),
    [['보존기간일괄채움', 'admin@a.kr', 'ok', 'alpha', '미지정 → 3년 (분류·유형 기본값으로 일괄 채움)']])
  const noLog = (await getDocs(collection(db, 'documents', 'keep', 'auditLog'))).size
  expect('A4 건드리지 않은 문서에는 기록 없음', noLog, 0)
})

// 멱등
const p2 = await previewBulkFill(adminDb, 'alpha')
expect('I1 다시 미리보기 — 0건', [p2.targets.length, p2.skipped.alreadySet], [0, 451])

// 만료 목록 — 2026년 말까지(누적): 내부 2022 완결 3년 → 2025 만료 ✓ · 외부 2021 완결 5년 → 2026 ✓ · 수신 2025 접수 1년 → 2026 ✓
//   keep(2015 완결 10년 → 2025) ✓ · 기본값 없음(코드 없음) ✗ · 다른 시설 ✗
const e1 = await fetchExpiringDocs(adminDb, { facilityId: 'alpha', year: 2026, cumulative: true })
const tally = (rows) => rows.reduce((m, d) => ({ ...m, [d._register]: (m[d._register] || 0) + 1 }), {})
expect('E1 2026 까지 — 내부 401 · 외부 30 · 수신 20', [e1.length, tally(e1)], [451, { internal: 401, outbound: 30, inbound: 20 }])
expect('E2 정렬 — 만료 연도 순(2025 먼저)', [e1[0]._retention.expiryYear, e1[e1.length - 1]._retention.expiryYear], [2025, 2026])
const e2 = await fetchExpiringDocs(adminDb, { facilityId: 'alpha', year: 2026, cumulative: false })
expect('E3 2026 만 — 외부 30 · 수신 20', [e2.length, tally(e2)], [50, { outbound: 30, inbound: 20 }])
const e3 = await fetchExpiringDocs(adminDb, { facilityId: 'alpha', year: 2024, cumulative: true, register: 'internal' })
expect('E4 2024 까지 · 내부만 — 없음', e3.length, 0)
const e4 = await fetchExpiringDocs(adminDb, { facilityId: 'alpha', year: 2026, cumulative: true, register: 'inbound' })
expect('E5 접수대장만', [e4.length, tally(e4)], [20, { inbound: 20 }])

await testEnv.cleanup()
if (failures.length) {
  console.error(`✗ 보존기간 흐름 검사 실패 ${failures.length}/${count}`)
  failures.forEach(f => console.error('  - ' + f))
  process.exit(1)
}
console.log(`✓ 보존기간 흐름 검사 ${count}건 통과 (일괄 채우기 미리보기·적용 3번·감사 기록·멱등·직원 거부·만료 목록)`)
