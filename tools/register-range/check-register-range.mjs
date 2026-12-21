// W5(ER-031) 재현·회귀 검사 — 문서접수대장이 고른 기간의 수신 문서를 빠짐없이 가져오는지.
// 에뮬레이터 전용(클라우드 접속 없음), 운영과 같은 규칙 파일(firestore.rules)로 실제 조회 권한까지 확인한다.
// 사용법: npm run check:register-range
// 종료코드 0 = 전부 기대대로, 1 = 하나라도 다름
//
// 옛 조회: 시설 문서 **전체 유형**을 createdAt 최신순 500건만 가져온 뒤 화면에서 수신·기간을 걸렀다.
//   시설 문서가 500건을 넘으면 오래된 수신 공문이 기간 안에 있어도 대장·인쇄에서 **조용히** 빠졌다.
// 새 조회(registerQuery.fetchInboundRegister): receiptDate 기간을 서버에서 건다. 상한에 걸리면 truncated 로 알려
//   화면·인쇄 머리글에 "일부만 표시" 안내를 띄운다.
// ⚠ 에뮬레이터는 복합 색인을 요구하지 않는다 — 운영 색인(firestore.indexes.json)은 따로 배포해야 한다.
process.env.TZ = 'Asia/Seoul'

import fs from 'fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, writeBatch } from 'firebase/firestore'
import { fetchInboundRegister } from '../../src/utils/registerQuery.js'

const rulesPath = process.argv[2] || 'firestore.rules'
if (!fs.existsSync(rulesPath)) { console.error('규칙 파일을 찾을 수 없습니다:', rulesPath); process.exit(2) }

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-register',
  firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8080 }
})

const USERS = {
  recv: { email: 'recv@a.kr', name: '접수담당', facilityId: 'alpha', role: 'receiver', active: true },
  user: { email: 'user@a.kr', name: '일반직원', facilityId: 'alpha', role: 'user', active: true }
}
const as = (uid) => testEnv.authenticatedContext(uid, { email: USERS[uid].email }).firestore()
const kst = (s) => new Date(`${s}+09:00`)

// 시드: 1월에 접수된 오래된 수신 공문 2건(하나는 일반직원 담당) + 그 뒤 1200건(수신·내부문서·포털도착 섞음)
const BULK = 1200
const OLD = [
  { id: 'alpha_20260110-001', title: '1월 수신(접수담당)', receiptNo: '20260110-001', at: '2026-01-10T10:00:00', assigneeEmail: 'recv@a.kr' },
  { id: 'alpha_20260131-001', title: '1월 말 수신(일반직원 담당) 23:30', receiptNo: '20260131-001', at: '2026-01-31T23:30:00', assigneeEmail: 'user@a.kr' }
]
await testEnv.clearFirestore()
await testEnv.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore()
  await setDoc(doc(db, 'settings', 'orgInfo'), { isInitialized: true, name: '테스트' })
  for (const [uid, data] of Object.entries(USERS)) await setDoc(doc(db, 'users', uid), data)
  for (const o of OLD) {
    await setDoc(doc(db, 'documents', o.id), {
      facilityId: 'alpha', title: o.title, receiptNo: o.receiptNo, status: '배정완료',
      receiptDate: kst(o.at), createdAt: kst(o.at), assigneeEmail: o.assigneeEmail, receiptUserEmail: 'recv@a.kr'
    })
  }
  // 2월 경계 바로 밖 (2월 1일 00:10) — 1월 기간에 섞이면 안 된다
  await setDoc(doc(db, 'documents', 'alpha_20260201-001'), {
    facilityId: 'alpha', title: '2월 1일 새벽 수신', receiptNo: '20260201-001', status: '접수대기',
    receiptDate: kst('2026-02-01T00:10:00'), createdAt: kst('2026-02-01T00:10:00'), assigneeEmail: 'user@a.kr', receiptUserEmail: 'recv@a.kr'
  })
  // 1200건 — 시설 전체로도, 일반직원 담당분(수신 300 + 담당자 박힌 내부문서 300)으로도 500건을 넘긴다
  let batch = writeBatch(db)
  for (let i = 0; i < BULK; i++) {
    const at = new Date(kst('2026-03-01T09:00:00').getTime() + i * 3600 * 1000)
    const kind = i % 4
    const ref = doc(db, 'documents', `alpha_bulk_${i}`)
    if (kind === 0 || kind === 1) {
      batch.set(ref, { facilityId: 'alpha', title: `수신 ${i}`, receiptNo: `bulk-${i}`, status: '접수대기', receiptDate: at, createdAt: at,
        assigneeEmail: kind === 0 ? 'user@a.kr' : 'recv@a.kr', receiptUserEmail: 'recv@a.kr' })
    } else if (kind === 2) {
      batch.set(ref, { facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중', drafterEmail: 'user@a.kr', title: `기안 ${i}`, createdAt: at,
        assigneeEmail: 'user@a.kr' })   // 내부문서에 담당자가 박힌 비정상 데이터도 대장에 섞이면 안 된다
    } else {
      batch.set(ref, { facilityId: 'alpha', docType: 'inbound', status: '포털도착', receiptNo: '', title: `포털 ${i}`, createdAt: at })
    }
    if (i % 400 === 399) { await batch.commit(); batch = writeBatch(db) }
  }
  await batch.commit()
  // 다른 시설 문서 — 같은 기간이어도 나오면 안 된다
  await setDoc(doc(db, 'documents', 'beta_20260115-001'), {
    facilityId: 'beta', title: '타시설 1월', receiptNo: '20260115-001', status: '접수대기', receiptDate: kst('2026-01-15T10:00:00'), createdAt: kst('2026-01-15T10:00:00')
  })
})

const results = []
const check = (id, label, ok, detail = '') => results.push({ id, label, ok, detail })
const titles = (r) => r.docs.map(d => d.title)

// R1 접수담당(시설 전체) — 1월 기간
{
  const r = await fetchInboundRegister(as('recv'), { facilityId: 'alpha', dateFrom: '2026-01-01', dateTo: '2026-01-31' })
  const t = titles(r)
  check('R1', '시설 문서 1200건 넘게 쌓여도 1월 기간의 오래된 수신 공문 2건이 모두 나온다 (2월 1일 00:10·타시설 제외)',
    t.length === 2 && t.includes(OLD[0].title) && t.includes(OLD[1].title) && !r.truncated,
    `받은 ${t.length}건: ${t.join(', ')} / truncated=${r.truncated}`)
}
// R2 일반직원(본인 담당만) — 1월 기간
{
  const r = await fetchInboundRegister(as('user'), { facilityId: 'alpha', assigneeEmail: 'user@a.kr', dateFrom: '2026-01-01', dateTo: '2026-01-31' })
  const t = titles(r)
  check('R2', '일반직원 본인 담당 조회도 1월 말 23:30 접수 공문 1건이 나온다',
    t.length === 1 && t[0] === OLD[1].title, `받은 ${t.length}건: ${t.join(', ')}`)
}
// R3 기간 미지정(전체) — 수신 공문만, 최신순, 내부문서·포털도착 없음
{
  const r = await fetchInboundRegister(as('recv'), { facilityId: 'alpha' })
  const bad = r.docs.filter(d => d.docType === 'internal' || d.status === '포털도착')
  const inbound = BULK / 2 + OLD.length + 1
  check('R3', `기간 미지정 → 수신 공문 ${inbound}건 전부, 내부문서·포털도착 0건, 최신순`,
    r.docs.length === inbound && bad.length === 0 && !r.truncated && r.docs[0].title === `수신 ${BULK - 3}`,
    `받은 ${r.docs.length}건, 섞인 비수신 ${bad.length}건, 첫 건 ${r.docs[0]?.title} / truncated=${r.truncated}`)
}
// R4 상한에 걸리면 truncated 로 알린다 (화면·인쇄 머리글 안내의 근거)
{
  const r = await fetchInboundRegister(as('recv'), { facilityId: 'alpha', dateFrom: '2026-03-01', dateTo: '2026-12-31', cap: 50 })
  check('R4', '상한(50)보다 많으면 50건만 돌려주고 truncated=true', r.docs.length === 50 && r.truncated === true,
    `받은 ${r.docs.length}건 / truncated=${r.truncated}`)
}
// R5 상한과 정확히 같은 건수면 잘린 것이 아니다
{
  const r = await fetchInboundRegister(as('recv'), { facilityId: 'alpha', dateFrom: '2026-01-01', dateTo: '2026-01-31', cap: 2 })
  check('R5', '결과가 상한과 같으면(2건/상한 2) truncated=false', r.docs.length === 2 && r.truncated === false,
    `받은 ${r.docs.length}건 / truncated=${r.truncated}`)
}

await testEnv.cleanup()
let bad = 0
for (const r of results) {
  console.log(`  ${r.ok ? '✅' : '❌'} ${r.id}  ${r.label}\n       ${r.detail}`)
  if (!r.ok) bad++
}
console.log(`결과: ${results.length - bad}/${results.length} 기대대로`)
process.exit(bad ? 1 : 0)
