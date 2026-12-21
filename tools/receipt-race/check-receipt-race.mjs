// W3·W7(ER-030) 재현·회귀 검사 — 동시 접수가 앞 문서를 덮어쓰지 않는지, 외부접수 번호가 저장과 함께만 소비되는지.
// 에뮬레이터 전용(클라우드 접속 없음). 운영과 **같은 규칙 파일**(firestore.rules)을 올려서 돌린다.
// 사용법: npm run check:receipt-race
//   (= firebase emulators:exec --only firestore --project demo-receipt "node tools/receipt-race/check-receipt-race.mjs firestore.rules")
// 종료코드 0 = 전부 기대대로, 1 = 하나라도 다름
//
// 무엇을 보는가
//   S0 대조군 — 옛 흐름(번호 계산 → 첨부 업로드 → setDoc)을 그대로 흉내 내 두 직원이 동시에 접수하면
//      **한 문서가 사라진다**(같은 ID 에 setDoc → 규칙상 수신 문서 수정으로 허용돼 덮어씀).
//      이것이 재현되지 않으면 이 검사가 동시성을 만들지 못한 것이므로 아래 결과도 믿을 수 없다 → 실패 처리.
//   S1~S3 새 흐름(receiptReserve.createInboundReceipt) — 번호를 트랜잭션으로 "없을 때만 생성"하며 먼저 확보.
//   S4~S5 외부접수 번호(W7) — 저장이 실패하면 번호도 소비되지 않고, 번호를 못 받으면 조용히 넘기지 않고 알린다.
//   S6 포털 문서 접수 — 두 직원이 같은 포털 문서를 동시에 접수해도 한 번만 접수되고 번호도 한 번만 소비된다.

import fs from 'fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore'
import { createInboundReceipt, acceptPortalInbound, findFreeReceiptNo } from '../../src/utils/receiptReserve.js'

const rulesPath = process.argv[2] || 'firestore.rules'
if (!fs.existsSync(rulesPath)) { console.error('규칙 파일을 찾을 수 없습니다:', rulesPath); process.exit(2) }

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-receipt',
  firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8080 }
})

const USERS = {
  r1: { email: 'recv1@a.kr', name: '접수1', facilityId: 'alpha', role: 'receiver', active: true },
  r2: { email: 'recv2@a.kr', name: '접수2', facilityId: 'alpha', role: 'receiver', active: true },
  r3: { email: 'recv3@a.kr', name: '접수3', facilityId: 'alpha', role: 'receiver', active: true },
  r4: { email: 'recv4@a.kr', name: '접수4', facilityId: 'alpha', role: 'receiver', active: true },
  r5: { email: 'recv5@a.kr', name: '접수5', facilityId: 'alpha', role: 'receiver', active: true },
  // 다른 시설(beta)에서 접수하는 최고관리자 — 문서 생성은 규칙이 허용하지만 beta 카운터는 myCounter() 가 막는다
  sup: { email: 'super@a.kr', name: '최고관리자', facilityId: 'alpha', role: 'superadmin', active: true }
}
const as = (uid) => testEnv.authenticatedContext(uid, { email: USERS[uid].email }).firestore()
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const RECEIPT_AT = '2026-10-04T08:30'
const YEAR = 2026

async function reseed(extra = async () => {}) {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'settings', 'orgInfo'), { isInitialized: true, name: '테스트' })   // 없으면 부트스트랩 분기로 규칙이 열린다
    for (const [uid, data] of Object.entries(USERS)) await setDoc(doc(db, 'users', uid), data)
    await extra(db)
  })
}
const adminRead = async (fn) => {
  let out
  await testEnv.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore()) })
  return out
}
const allDocs = () => adminRead(async (db) => (await getDocs(collection(db, 'documents'))).docs.map(d => ({ id: d.id, ...d.data() })))
const counterSeq = (id) => adminRead(async (db) => { const s = await getDoc(doc(db, 'counters', id)); return s.exists() ? s.data().seq : null })

// 화면(Receive.vue submitDoc)이 저장하는 모양과 같은 필수 필드 — 규칙의 수신 create 조건을 그대로 받는다
const baseDoc = (uid, title, facilityId = 'alpha') => ({
  facilityId, title, receiptDate: new Date('2026-10-04T08:30:00+09:00'),
  receiptUserEmail: USERS[uid].email, receiptUserName: USERS[uid].name,
  status: '접수대기', senderOrg: '테스트기관', attachments: [{ name: `${title}.pdf`, size: 1, status: 'pending' }],
  attachmentCount: 1, driveCategory: '수신', createdAt: new Date()
})

// 새 흐름 한 건 — 화면과 같은 순서: ① 번호 확보(문서 생성) ② 첨부 업로드(시간이 걸린다) ③ 첨부 기록 갱신
async function newFlow(uid, title, opts = {}) {
  const db = as(uid)
  const r = await createInboundReceipt(db, {
    facilityId: opts.facilityId || 'alpha', receiptDate: RECEIPT_AT, inboundYear: YEAR,
    buildDoc: ({ receiptNo, inbound }) => ({ ...baseDoc(uid, title, opts.facilityId), receiptNo, ...(inbound || {}), ...(opts.override || {}) })
  })
  await sleep(150)   // 첨부 업로드 시간
  await updateDoc(doc(db, 'documents', r.docId), {
    attachments: [{ name: `${title}.pdf`, size: 1, status: 'uploaded', fileId: `f-${r.receiptNo}` }]
  })
  return r
}

// 옛 흐름 한 건 (대조군) — 옛 Receive.submitDoc 순서 그대로: generateReceiptNo(세기 + 존재 확인) → 업로드 → setDoc
async function oldFlow(uid, title) {
  const db = as(uid)
  const { docId, receiptNo } = await findFreeReceiptNo(db, RECEIPT_AT, 'alpha')
  await sleep(150)   // 첨부 업로드 시간 — 이 사이에 다른 직원도 같은 번호를 "비어 있음"으로 본다
  await setDoc(doc(db, 'documents', docId), { ...baseDoc(uid, title), receiptNo })
  return { docId, receiptNo }
}

const results = []
const check = (id, label, ok, detail = '') => results.push({ id, label, ok, detail })

// ── S0 대조군: 옛 흐름 동시 2건 → 한 건 사라짐이 재현돼야 한다 ──
await reseed()
{
  const rs = await Promise.all([oldFlow('r1', '옛흐름-A'), oldFlow('r2', '옛흐름-B')])
  const docs = await allDocs()
  const sameNo = rs[0].receiptNo === rs[1].receiptNo
  check('S0', '대조군: 옛 흐름 동시 접수 2건 → 같은 번호, 문서 1건만 남음(덮어씀) — 재현', sameNo && docs.length === 1,
    `번호 ${rs.map(r => r.receiptNo).join(', ')} / 남은 문서 ${docs.length}건 (${docs.map(d => d.title).join(', ')})`)
}

// ── S1 새 흐름 동시 2건 ──
await reseed()
{
  const rs = await Promise.allSettled([newFlow('r1', '새흐름-A'), newFlow('r2', '새흐름-B')])
  const ok = rs.filter(r => r.status === 'fulfilled').map(r => r.value)
  const docs = await allDocs()
  const nos = docs.map(d => d.receiptNo).sort()
  const inb = docs.map(d => d.inboundNo).sort()
  check('S1', '새 흐름 동시 접수 2건 → 두 문서 모두 남고 접수번호가 다름 (001·002)',
    ok.length === 2 && docs.length === 2 && nos.join() === '20261004-001,20261004-002' &&
    docs.every(d => d.attachments?.[0]?.fileId === `f-${d.receiptNo}`) && new Set(docs.map(d => d.title)).size === 2,
    `성공 ${ok.length}/2, 문서 ${docs.length}건 ${nos.join(', ')} / 실패: ${rs.filter(r => r.status === 'rejected').map(r => r.reason?.message).join(' | ')}`)
  const seq = await counterSeq(`alpha_INBOUND_${YEAR}`)
  check('S1b', '외부접수 번호도 1·2 로 하나씩, 카운터 2 (결번·중복 없음)', inb.join() === '외부접수-1,외부접수-2' && seq === 2,
    `${inb.join(', ')} / 카운터 ${seq}`)
}

// ── S2 새 흐름 동시 5건 ──
await reseed()
{
  const rs = await Promise.allSettled(['r1', 'r2', 'r3', 'r4', 'r5'].map((u, i) => newFlow(u, `동시-${i + 1}`)))
  const docs = await allDocs()
  const nos = new Set(docs.map(d => d.receiptNo))
  const inb = new Set(docs.map(d => d.inboundSeq))
  const seq = await counterSeq(`alpha_INBOUND_${YEAR}`)
  // 경합 중 카운터 쓰기가 permission-denied 로 거부되는 일이 실제로 있다(에뮬레이터 실측) — 그때 번호 없는 문서가
  // 생기면 안 된다(W7). 그래서 "모든 문서에 외부접수 번호가 있다"를 따로 본다.
  const unnumbered = docs.filter(d => !d.inboundNo).length
  check('S2', '새 흐름 동시 접수 5건 → 문서 5건, 접수번호 5개 모두 다름, 외부접수 1~5(번호 없는 문서 0), 카운터 5',
    rs.every(r => r.status === 'fulfilled') && docs.length === 5 && nos.size === 5 && inb.size === 5 && unnumbered === 0 && seq === 5,
    `성공 ${rs.filter(r => r.status === 'fulfilled').length}/5, 문서 ${docs.length}, 번호 ${[...nos].sort().join(', ')}, 번호 없는 문서 ${unnumbered}, 카운터 ${seq}` +
    ` / 실패: ${rs.filter(r => r.status === 'rejected').map(r => r.reason?.message).join(' | ')}`)
}

// ── S3 그날 이미 문서가 있고 중간 번호가 빠진 경우 (001·003 존재, 002 삭제됨) → 세기 2 → 003 은 있으니 004 ──
await reseed(async (db) => {
  await setDoc(doc(db, 'documents', 'alpha_20261004-001'), { ...baseDoc('r1', '기존1'), receiptNo: '20261004-001' })
  await setDoc(doc(db, 'documents', 'alpha_20261004-003'), { ...baseDoc('r1', '기존3'), receiptNo: '20261004-003' })
})
{
  const r = await newFlow('r2', '이어받기')
  const docs = await allDocs()
  const kept = docs.filter(d => d.title.startsWith('기존')).length
  check('S3', '기존 문서는 건드리지 않고 빈 다음 번호(004)를 받음', r.receiptNo === '20261004-004' && kept === 2 && docs.length === 3,
    `받은 번호 ${r.receiptNo}, 기존 ${kept}건 유지, 전체 ${docs.length}건`)
}

// ── S4 W7: 문서 저장이 거부되면 외부접수 번호도 소비되지 않는다 ──
await reseed(async (db) => { await setDoc(doc(db, 'counters', `alpha_INBOUND_${YEAR}`), { seq: 7 }) })
{
  let err = null
  try {
    await createInboundReceipt(as('r1'), {
      facilityId: 'alpha', receiptDate: RECEIPT_AT, inboundYear: YEAR,
      // receiptUserEmail 을 남의 것으로 — 규칙의 수신 create 조건(본인 명의)에 걸려 저장이 거부된다
      buildDoc: ({ receiptNo, inbound }) => ({ ...baseDoc('r1', '거부될 문서'), receiptUserEmail: 'someone@else.kr', receiptNo, ...(inbound || {}) })
    })
  } catch (e) { err = e }
  const seq = await counterSeq(`alpha_INBOUND_${YEAR}`)
  const docs = await allDocs()
  check('S4', '저장 거부 → 오류가 화면으로 올라오고, 문서 0건, 외부접수 카운터는 7 그대로 (결번 없음)',
    !!err && docs.length === 0 && seq === 7, `오류 ${err ? err.code || err.message : '없음(!)'} / 문서 ${docs.length} / 카운터 ${seq}`)
}

// ── S5 W7: 외부접수 번호를 받을 수 없는 경우(다른 시설에서 접수하는 최고관리자) → 접수는 하되 조용히 넘기지 않는다 ──
await reseed()
{
  let r = null, err = null
  try {
    r = await createInboundReceipt(as('sup'), {
      facilityId: 'beta', receiptDate: RECEIPT_AT, inboundYear: YEAR,
      buildDoc: ({ receiptNo, inbound }) => ({ ...baseDoc('sup', '타시설 접수', 'beta'), receiptNo, ...(inbound || {}) })
    })
  } catch (e) { err = e }
  const docs = await allDocs()
  const seq = await counterSeq(`beta_INBOUND_${YEAR}`)
  check('S5', '번호 발급 불가 → 문서는 접수되고(번호 없음) inboundError 로 알려 화면이 경고할 수 있음',
    !err && !!r && !!r.inboundError && !r.inbound && docs.length === 1 && !docs[0].inboundNo && seq === null,
    `오류 ${err?.message || '-'} / inboundError ${r?.inboundError ? (r.inboundError.code || r.inboundError.message) : '없음'} / 문서 ${docs.length} / 카운터 ${seq}`)
}

// ── S6 포털 문서를 두 직원이 동시에 접수 ──
await reseed(async (db) => {
  await setDoc(doc(db, 'documents', 'portal_x'), {
    facilityId: 'alpha', docType: 'inbound', status: '포털도착', title: '포털 공문', receiptNo: '',
    portalSenderFacilityId: 'beta', portalSenderEmail: 'b@b.kr', portalSourceDocId: 'beta_src'
  })
})
{
  // 같은 Firestore 인스턴스의 참조여야 한다 (다른 인스턴스 참조는 invalid-argument)
  const accept = (uid, db = as(uid)) => acceptPortalInbound(db, {
    docRef: doc(db, 'documents', 'portal_x'), facilityId: 'alpha', inboundYear: YEAR,
    buildUpdate: (inbound) => ({ status: '접수대기', receiptNo: `20261004-00${uid === 'r1' ? 1 : 2}`, ...(inbound || {}),
      receiptDate: new Date(), receiptUserEmail: USERS[uid].email, updatedAt: new Date() })
  })
  const rs = await Promise.allSettled([accept('r1'), accept('r2')])
  const fulfilled = rs.filter(r => r.status === 'fulfilled').length
  const rejected = rs.filter(r => r.status === 'rejected')
  const seq = await counterSeq(`alpha_INBOUND_${YEAR}`)
  const d = (await allDocs())[0]
  check('S6', '포털 문서 동시 접수 → 한 명만 성공, 다른 한 명은 "이미 접수됨" 오류, 외부접수 번호 1회만 소비',
    fulfilled === 1 && rejected.length === 1 && rejected[0].reason?.code === 'already-accepted' && seq === 1 && d.inboundNo === '외부접수-1',
    `성공 ${fulfilled}, 실패 ${rejected.map(r => r.reason?.code || r.reason?.message).join(',')} / 카운터 ${seq} / 문서 번호 ${d.inboundNo}·${d.receiptNo}`)
}

await testEnv.cleanup()

let bad = 0
for (const r of results) {
  console.log(`  ${r.ok ? '✅' : '❌'} ${r.id}  ${r.label}\n       ${r.detail}`)
  if (!r.ok) bad++
}
console.log(`결과: ${results.length - bad}/${results.length} 기대대로`)
process.exit(bad ? 1 : 0)
