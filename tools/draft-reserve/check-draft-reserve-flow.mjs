// ER-032 재현·회귀 검사 — 기안번호가 문서에 예약된 뒤에만 첨부·상신이 이어지는지.
// 에뮬레이터 전용(클라우드 접속 없음). 운영과 **같은 규칙 파일**(firestore.rules)을 올려서 돌린다.
// 사용법: npm run check:draft-reserve
//   (= firebase emulators:exec --only firestore --project demo-draftreserve "node tools/draft-reserve/check-draft-reserve-flow.mjs firestore.rules")
// 종료코드 0 = 전부 기대대로, 1 = 하나라도 다름
//
// 막으려는 상황: 기안자가 상신을 누른 뒤 창이 닫혔다. 옛 흐름은 ① 카운터만 +1 하고 번호를 **메모리**(pendingNumbering)에만 들고
//   ② 첨부를 올린 뒤 ③ 마지막 쓰기에서 문서에 번호를 붙였다. ①과 ③ 사이에 화면이 사라지면 번호가 어느 문서에도 붙지 못하고,
//   이어쓰기는 그 문서를 "번호 없는 초안"으로 보고 다음 번호(25)를 새로 받는다 → 24 는 영구 결번.
//
// 무엇을 보는가
//   D0 대조군 — 옛 흐름을 그대로 흉내 내면 결번이 생긴다(재현되지 않으면 이 검사가 사고 모양을 만들지 못한 것 → 실패 처리).
//   D1 새 흐름 — 예약 직후 "창이 닫혀도" 다시 열어 상신하면 같은 번호, 카운터는 한 번만 올라간다.
//   D2 서로 다른 초안 세 건을 동시에 예약 → 번호가 모두 다르고 카운터는 정확히 그만큼.
//   D3 같은 초안을 두 탭에서 동시에 예약(연타 포함) → 같은 번호 하나, 카운터 +1.
//   D4 외부발송 — 시설 단일 카운터(OUTBOUND)로 '{시설명}-{연번}'.
//   D5 작성중이 아닌 문서는 예약하지 않는다(오류, 카운터 그대로).
//   D6 규칙 — 카운터 없이 번호만 적어 넣는 쓰기는 거부된다 (옛 화면 모양 포함).

import fs from 'fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, runTransaction } from 'firebase/firestore'
import '../lib/src-import.mjs'

const rulesPath = process.argv[2] || 'firestore.rules'
if (!fs.existsSync(rulesPath)) { console.error('규칙 파일을 찾을 수 없습니다:', rulesPath); process.exit(2) }

// 화면이 쓰는 함수를 그대로 부른다 (없으면 — 고치기 전 코드 — 새 흐름 검사가 모두 실패로 남는다)
let reserveDraftNo = null
try { ({ reserveDraftNo } = await import('../../src/utils/draftReserve.js')) } catch (e) { console.log(`  (draftReserve.js 를 불러오지 못함: ${e.code || e.message})`) }

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-draftreserve',
  firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8080 }
})

const USERS = {
  d1: { email: 'd1@a.kr', name: '기안1', facilityId: 'alpha', role: 'user', active: true },
  d2: { email: 'd2@a.kr', name: '기안2', facilityId: 'alpha', role: 'user', active: true },
  d3: { email: 'd3@a.kr', name: '기안3', facilityId: 'alpha', role: 'user', active: true }
}
const YEAR = 2026
const CAT = { categoryCode: 'c6', categoryName: '조직지원' }
const COUNTER = `alpha_c6_${YEAR}`
const as = (uid) => testEnv.authenticatedContext(uid, { email: USERS[uid].email }).firestore()
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

async function reseed(extra = async () => {}) {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'settings', 'orgInfo'), { isInitialized: true, name: '테스트' })   // 없으면 부트스트랩 분기로 규칙이 열린다
    for (const [uid, data] of Object.entries(USERS)) await setDoc(doc(db, 'users', uid), data)
    await setDoc(doc(db, 'counters', COUNTER), { seq: 23 })   // 운영과 같은 출발점: 20~23 발급됨, 다음 24
    await extra(db)
  })
}
const adminRead = async (fn) => {
  let out
  await testEnv.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore()) })
  return out
}
const counterSeq = (id = COUNTER) => adminRead(async (db) => { const s = await getDoc(doc(db, 'counters', id)); return s.exists() ? s.data().seq : null })
const docOf = (id) => adminRead(async (db) => (await getDoc(doc(db, 'documents', id))).data())

// 화면(Draft.vue saveDraft)이 처음 저장하는 모양 — 규칙의 기안 create 조건을 그대로 받는다
const draftDoc = (uid, over = {}) => ({
  facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중',
  drafterEmail: USERS[uid].email, drafterName: USERS[uid].name, title: `${uid} 기안`,
  reviewSteps: [{ email: 'boss@a.kr', name: '원장', label: '결재' }], ...CAT, createdAt: new Date(), ...over
})
const createDraft = async (uid, id, over) => { await setDoc(doc(as(uid), 'documents', id), draftDoc(uid, over)); return id }

// 새 흐름의 예약 한 번 (화면과 같은 인자)
const reserve = (uid, id, opts = {}) => {
  const db = as(uid)
  return reserveDraftNo(db, {
    docRef: doc(db, 'documents', id), facilityId: 'alpha', year: YEAR,
    kind: opts.kind || 'internal', ...CAT, orgName: opts.orgName
  })
}
// 상신 마지막 쓰기 (Draft.vue submitDraft 의 patch 중 규칙이 보는 칸)
const finalSubmit = (uid, id, draftNo) => updateDoc(doc(as(uid), 'documents', id), {
  status: '결재중', draftNo, reviewRequestedAt: new Date(), approvedCount: 0, currentApproverEmail: 'boss@a.kr', submittedAt: new Date()
})

// 옛 흐름의 채번 (ER-032 로 없앤 draftUtils.generateDraftNo 그대로 — 카운터만 +1, 번호는 메모리로 돌려줌)
const oldNumber = (uid) => {
  const db = as(uid)
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'counters', COUNTER)
    const s = await tx.get(ref)
    const next = (s.exists() ? (s.data().seq || 0) : 0) + 1
    tx.set(ref, { seq: next })
    return next
  })
}

const results = []
const check = (id, label, ok, detail = '') => results.push({ id, label, ok, detail })
const need = (id, label) => { if (!reserveDraftNo) { check(id, label, false, 'reserveDraftNo 없음 — 번호 예약 기능이 아직 없다'); return false } return true }
const errOf = async (p) => { try { await p; return null } catch (e) { return e } }

// ── D0 대조군: 옛 흐름 — 채번 → (창 닫힘) → 이어쓰기에서 다시 상신 → 새 번호. 24 는 어느 문서에도 없다 ──
await reseed()
{
  await createDraft('d1', 'old1')
  const first = await oldNumber('d1')            // 상신 누름: 24 발급 (번호는 메모리에만)
  // 창이 닫힘 — 메모리의 번호가 사라졌다. 다시 열면 문서는 번호 없는 작성중이다
  const reopened = await docOf('old1')
  const second = reopened.draftNo ? null : await oldNumber('d1')   // 옛 화면은 번호가 없으니 새로 받는다
  const seq = await counterSeq()
  check('D0', '대조군: 옛 흐름에서 상신 중 창이 닫히면 24 가 버려지고 다시 상신할 때 25 를 받는다 — 재현',
    first === 24 && !reopened.draftNo && second === 25 && seq === 25,
    `처음 ${first}, 다시 열었을 때 문서 번호 '${reopened.draftNo || ''}', 다시 받은 번호 ${second}, 카운터 ${seq}`)
}

// ── D1 새 흐름: 예약 → (창 닫힘) → 다시 열어 상신 → 같은 번호, 카운터 한 번만 ──
if (need('D1', '예약 뒤 창이 닫혀도 다시 상신하면 같은 번호(24)')) {
  await reseed()
  await createDraft('d1', 'new1')
  const r1 = await reserve('d1', 'new1')
  await sleep(100)                                 // 첨부 업로드 중 창이 닫힘 — 마지막 쓰기 없음
  const reopened = await docOf('new1')             // 이어쓰기가 읽는 문서 (Draft.vue restore → existingDraftNo)
  const r2 = await reserve('d1', 'new1')           // 다시 상신 — 이미 번호가 있으니 새로 받지 않는다
  const submitErr = await errOf(finalSubmit('d1', 'new1', r2.draftNo))
  const after = await docOf('new1')
  const seq = await counterSeq()
  check('D1', '예약 뒤 창이 닫혀도 다시 열면 문서에 24 가 있고, 다시 상신해도 24 그대로 · 카운터 24 (한 번만)',
    r1.draftNo === '조직지원-24' && reopened.draftNo === '조직지원-24' && reopened.status === '작성중' &&
    reopened.docNoSeq === 24 && reopened.docNoCategory === 'c6' && reopened.docNoYear === YEAR &&
    r2.draftNo === '조직지원-24' && r2.reused === true && !submitErr && after.status === '결재중' && after.draftNo === '조직지원-24' && seq === 24,
    `예약 ${r1.draftNo} / 다시 열었을 때 ${reopened.draftNo}(${reopened.status}) / 재예약 ${r2.draftNo} 재사용=${r2.reused} / ` +
    `상신 ${submitErr ? '거부: ' + (submitErr.code || submitErr.message) : '성공'} → ${after.status} ${after.draftNo} / 카운터 ${seq}`)
}

// ── D2 서로 다른 초안 세 건 동시 예약 ──
if (need('D2', '서로 다른 초안 동시 예약 → 번호가 모두 다름')) {
  await reseed()
  await Promise.all(['d1', 'd2', 'd3'].map(u => createDraft(u, `c_${u}`)))
  const rs = await Promise.allSettled(['d1', 'd2', 'd3'].map(u => reserve(u, `c_${u}`)))
  const docs = await Promise.all(['d1', 'd2', 'd3'].map(u => docOf(`c_${u}`)))
  const nos = docs.map(d => d.draftNo).sort()
  const seq = await counterSeq()
  check('D2', '서로 다른 초안 세 건을 동시에 예약 → 24·25·26 하나씩, 카운터 26 (중복·결번 없음)',
    rs.every(r => r.status === 'fulfilled') && nos.join() === '조직지원-24,조직지원-25,조직지원-26' && seq === 26 &&
    docs.every(d => d.draftNo === `조직지원-${d.docNoSeq}`),
    `성공 ${rs.filter(r => r.status === 'fulfilled').length}/3, 번호 ${nos.join(', ')}, 카운터 ${seq}` +
    ` / 실패: ${rs.filter(r => r.status === 'rejected').map(r => r.reason?.code || r.reason?.message).join(' | ')}`)
}

// ── D3 같은 초안을 두 탭에서 동시에 예약 ──
if (need('D3', '같은 초안 동시 예약 → 번호 하나')) {
  await reseed()
  await createDraft('d1', 'twin')
  const rs = await Promise.allSettled([reserve('d1', 'twin'), reserve('d1', 'twin')])
  const d = await docOf('twin')
  const seq = await counterSeq()
  const got = rs.filter(r => r.status === 'fulfilled').map(r => r.value.draftNo)
  check('D3', '같은 초안을 두 탭에서 동시에 예약 → 둘 다 24 를 받고, 카운터는 24 (한 번만 올라감)',
    got.length === 2 && got.every(n => n === '조직지원-24') && d.draftNo === '조직지원-24' && seq === 24,
    `받은 번호 ${got.join(', ')} / 문서 ${d.draftNo} / 카운터 ${seq} / 실패: ${rs.filter(r => r.status === 'rejected').map(r => r.reason?.code || r.reason?.message).join(' | ')}`)
}

// ── D4 외부발송 ──
if (need('D4', '외부발송 번호 예약')) {
  await reseed()
  await createDraft('d1', 'out1', { docType: 'outbound', docForm: 'official', recipients: ['광주광역시청'], refs: [], categoryCode: '', categoryName: '' })
  const r = await reserve('d1', 'out1', { kind: 'outbound', orgName: '예시빌리지' })
  const d = await docOf('out1')
  const seq = await counterSeq(`alpha_OUTBOUND_${YEAR}`)
  const internalSeq = await counterSeq()
  check('D4', "외부발송은 시설 단일 카운터로 '예시빌리지-1' 예약, 내부 분류 카운터(23)는 그대로",
    r.draftNo === '예시빌리지-1' && d.draftNo === '예시빌리지-1' && d.docNoCategory === 'OUTBOUND' && d.status === '작성중' && seq === 1 && internalSeq === 23,
    `예약 ${r.draftNo} / 문서 ${d.draftNo}(${d.docNoCategory}, ${d.status}) / OUTBOUND ${seq} / 분류 카운터 ${internalSeq}`)
}

// ── D5 작성중이 아닌 문서 ──
if (need('D5', '작성중이 아닌 문서는 예약하지 않음')) {
  await reseed(async (db) => {
    await setDoc(doc(db, 'documents', 'inrev'), { ...draftDoc('d1'), status: '결재중', approvedCount: 0, currentApproverEmail: 'boss@a.kr' })
  })
  const err = await errOf(reserve('d1', 'inrev'))
  const seq = await counterSeq()
  check('D5', '결재중(번호 없음) 문서에 예약 → 오류, 카운터 23 그대로', !!err && seq === 23,
    `오류 ${err ? (err.code || err.message) : '없음(!)'} / 카운터 ${seq}`)
}

// ── D6 규칙: 카운터 없이 번호만 적어 넣기 ──
await reseed()
{
  await createDraft('d1', 'forge')
  const e1 = await errOf(updateDoc(doc(as('d1'), 'documents', 'forge'), { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: YEAR }))
  const e2 = await errOf(finalSubmit('d1', 'forge', '조직지원-24'))   // 옛 화면의 마지막 쓰기 모양 (번호를 상신 쓰기에서 처음 붙임)
  const d = await docOf('forge')
  check('D6', '규칙: 카운터를 올리지 않고 번호를 적어 넣는 쓰기는 거부 (작성중 그대로 · 상신 쓰기 둘 다)',
    e1?.code === 'permission-denied' && e2?.code === 'permission-denied' && !d.draftNo,
    `번호만 쓰기 ${e1 ? e1.code : '허용됨(!)'} / 상신 쓰기에서 처음 붙이기 ${e2 ? e2.code : '허용됨(!)'} / 문서 번호 '${d.draftNo || ''}'`)
}

await testEnv.cleanup()

let bad = 0
for (const r of results) {
  console.log(`  ${r.ok ? '✅' : '❌'} ${r.id}  ${r.label}\n       ${r.detail}`)
  if (!r.ok) bad++
}
console.log(`결과: ${results.length - bad}/${results.length} 기대대로`)
process.exit(bad ? 1 : 0)
