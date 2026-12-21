// R094 승인 취소 — 실제 흐름 검사 (승인 → 취소 → 반려, 그리고 "취소 vs 다음 결재자 승인" 동시 경합).
// 에뮬레이터 전용(클라우드 접속 없음). 운영과 **같은 규칙 파일**(firestore.rules)을 올려서 돌린다.
// 사용법: npm run check:approval-cancel
//   (= firebase emulators:exec --only firestore --project demo-apcancel "node tools/approval-cancel/check-approval-cancel-flow.mjs firestore.rules")
// 종료코드 0 = 전부 기대대로, 1 = 하나라도 다름
//
// 무엇을 보는가
//   F1~F5 내부문서: 실장 승인 → (국장 차례) → 실장이 취소 → 국장은 승인 못 함 → 실장이 반려 — 문서 모양을 단계마다 확인
//   F6    수신 공문: 1단계 승인 → 취소 → 사람 승인이 남지 않아 '처리중'(검토 요청된 상태)으로, 차례는 1단계
//   F7    경합: 실장의 취소와 국장의 승인이 **동시에** 저장돼도 둘 다 성공하는 일은 없다
//         (트랜잭션이 서로의 저장을 보고 다시 판정 → 한쪽은 "문서가 바뀌었습니다"로 멈춘다). 여러 번 돌린다.
// 승인 저장값은 화면 buildApproveUpdates(DocDetailModal.vue)와 같은 모양으로, 취소는 화면 함수 그대로(docUtils) 만든다.

import fs from 'fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, runTransaction } from 'firebase/firestore'
import '../lib/src-import.mjs'

const { buildCancelApprovalUpdates, canCancelApprovalOf, approvalIndexOf, turnEmailOf, isAutoSkipped } =
  await import('../../src/utils/docUtils.js')

const rulesPath = process.argv[2] || 'firestore.rules'
if (!fs.existsSync(rulesPath)) { console.error('규칙 파일을 찾을 수 없습니다:', rulesPath); process.exit(2) }

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-apcancel',
  firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8080 }
})

const USERS = {
  drafter: { email: 'drafter@a.kr', name: '기안자', facilityId: 'alpha', role: 'user', active: true },
  staff: { email: 'staff@a.kr', name: '담당자', facilityId: 'alpha', role: 'user', active: true },
  sil: { email: 'sil@a.kr', name: '실장', facilityId: 'alpha', role: 'reviewer', active: true },
  guk: { email: 'guk@a.kr', name: '국장', facilityId: 'alpha', role: 'reviewer', active: true },
  won: { email: 'won@a.kr', name: '원장', facilityId: 'alpha', role: 'admin', active: true }
}
const as = (uid) => testEnv.authenticatedContext(uid, { email: USERS[uid].email }).firestore()
const step = (uid, label, level) => ({ email: USERS[uid].email, name: USERS[uid].name, label, level })
const SUBMITTED = new Date('2026-10-07T09:00:00+09:00')

const internalSeed = () => ({
  facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중', title: '흐름 검사 기안',
  drafterEmail: USERS.drafter.email, drafterName: USERS.drafter.name, draftNo: '조직지원-1',
  reviewSteps: [step('sil', '실장', 1), step('guk', '국장', 2), step('won', '원장', 3)],
  approvedCount: 0, currentApproverEmail: USERS.sil.email, lastDelegatedBy: '',
  reviewRequestedAt: SUBMITTED, submittedAt: SUBMITTED, approverEmails: [], lastApprovedAt: null
})
const inboundSeed = () => ({
  facilityId: 'alpha', docType: 'inbound', status: '처리중', title: '흐름 검사 수신', receiptNo: '20261007-001',
  receiptUserEmail: USERS.staff.email, receiptDate: SUBMITTED, assigneeEmail: USERS.staff.email,
  reviewSteps: [step('sil', '실장', 1), step('guk', '국장', 2)],
  reviewRequestedAt: SUBMITTED, currentApproverEmail: USERS.sil.email, approverEmails: [], lastApprovedAt: null
})

async function reseed(id, data) {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'settings', 'orgInfo'), { isInitialized: true, name: '테스트' })   // 없으면 부트스트랩 분기로 규칙이 열린다
    for (const [uid, u] of Object.entries(USERS)) await setDoc(doc(db, 'users', uid), u)
    await setDoc(doc(db, 'documents', id), data)
  })
}
const read = async (id) => {
  let out
  await testEnv.withSecurityRulesDisabled(async (ctx) => { out = (await getDoc(doc(ctx.firestore(), 'documents', id))).data() })
  return out
}

// 화면 approveReview 의 트랜잭션과 같은 판정·저장값 (buildApproveUpdates 축약 — 결재 유형과 수신 공문 모두)
const approveTx = (uid, id, comment = '') => {
  const db = as(uid)
  const me = USERS[uid].email
  const ref = doc(db, 'documents', id)
  return runTransaction(db, async (tx) => {
    const fresh = (await tx.get(ref)).data()
    const steps = fresh.reviewSteps.map(s => ({ ...s }))
    const i = steps.findIndex(s => s.email === me)
    if (i === -1 || steps[i].isApproved) throw new Error('STALE::이미 결재됨')
    if (steps.slice(0, i).some(s => !s.isApproved)) throw new Error('STALE::앞 단계 미결')
    steps[i] = { ...steps[i], isApproved: true, approvedAt: new Date(), ...(comment ? { comment } : {}) }
    const isFinal = i === steps.length - 1
    const approval = ['internal', 'outbound'].includes(fresh.docType)
    const u = { reviewSteps: steps, lastApprovedBy: me, lastApprovedStepIndex: i }
    if (approval) {
      u.status = isFinal ? '완결' : '결재중'
      u.currentApproverEmail = isFinal ? '' : (steps.find(s => !s.isApproved)?.email || '')
      u.lastDelegatedBy = ''
      u.approvedCount = steps.filter(s => s.isApproved && !isAutoSkipped(s) && !s.isDrafterStep).length
    } else {
      u.status = isFinal ? '완료' : '검토중'
    }
    Object.assign(u, approvalIndexOf({ ...fresh, ...u }))
    if (!approval) u.currentApproverEmail = turnEmailOf({ ...fresh, ...u })
    tx.update(ref, u)
  })
}
// 화면 cancelApproval 의 트랜잭션 그대로
const cancelTx = (uid, id) => {
  const db = as(uid)
  const ref = doc(db, 'documents', id)
  return runTransaction(db, async (tx) => {
    const r = buildCancelApprovalUpdates((await tx.get(ref)).data(), USERS[uid].email)
    if (!r.ok) throw new Error(`STALE::${r.reason}`)
    tx.update(ref, r.updates)
  })
}
const outcome = async (p) => { try { await p; return 'ok' } catch (e) { return String(e?.message || '').startsWith('STALE::') ? 'stale' : (e?.code || 'error') } }

const results = []
const check = (id, label, ok, detail = '') => results.push({ id, label, ok, detail })

// ── F1~F5 내부문서 흐름 ──
{
  const ID = 'flow_int'
  await reseed(ID, internalSeed())
  const a = await outcome(approveTx('sil', ID, '확인했습니다'))
  let d = await read(ID)
  check('F1', '실장 승인 → 국장 차례, lastApprovedBy=실장·위치 0, 승인 수 1',
    a === 'ok' && d.currentApproverEmail === 'guk@a.kr' && d.lastApprovedBy === 'sil@a.kr' && d.lastApprovedStepIndex === 0 && d.approvedCount === 1,
    `저장 ${a} / 차례 ${d.currentApproverEmail} / last ${d.lastApprovedBy}@${d.lastApprovedStepIndex} / 승인 수 ${d.approvedCount}`)

  const visible = [canCancelApprovalOf(d, 'sil@a.kr'), canCancelApprovalOf(d, 'guk@a.kr')]
  const c = await outcome(cancelTx('sil', ID))
  d = await read(ID)
  const s0 = d.reviewSteps[0]
  check('F2', '실장이 취소 → 1단계 미승인·코멘트 삭제, 승인 수 0, 차례 실장, 취소 기록 비움, 상태 결재중 (버튼: 실장만)',
    visible.join() === 'true,false' && c === 'ok' && !s0.isApproved && !('comment' in s0) && !('approvedAt' in s0) &&
    d.approvedCount === 0 && d.currentApproverEmail === 'sil@a.kr' && d.lastApprovedBy === '' && d.lastApprovedStepIndex === null &&
    d.status === '결재중' && d.approverEmails.length === 0 && d.lastApprovedAt === null,
    `버튼 ${visible} / 저장 ${c} / 1단계 ${JSON.stringify(s0)} / 승인 수 ${d.approvedCount} / 차례 ${d.currentApproverEmail} / 상태 ${d.status}`)

  // 국장이 (낡은 화면으로) 승인을 시도 — 화면 판정을 건너뛴 쓰기도 규칙이 막아야 한다
  const gukForced = await outcome(updateDoc(doc(as('guk'), 'documents', ID), {
    reviewSteps: d.reviewSteps.map((s, k) => (k === 1 ? { ...s, isApproved: true, approvedAt: new Date() } : s)),
    status: '결재중', approvedCount: 1, currentApproverEmail: 'won@a.kr', lastDelegatedBy: '', lastApprovedBy: 'guk@a.kr', lastApprovedStepIndex: 1
  }))
  const gukUi = await outcome(approveTx('guk', ID))
  check('F3', '취소 뒤 국장은 승인할 수 없다 (규칙 거부 + 화면 판정 "앞 단계 미결")',
    gukForced === 'permission-denied' && gukUi === 'stale', `강제 쓰기 ${gukForced} / 화면 흐름 ${gukUi}`)

  const again = await outcome(cancelTx('sil', ID))
  const craft = await outcome(updateDoc(doc(as('sil'), 'documents', ID), {
    approvedCount: -1, lastApprovedBy: '', lastApprovedStepIndex: null
  }))
  check('F4', '두 번 취소는 안 된다 (화면 판정 + 규칙)', again === 'stale' && craft === 'permission-denied', `화면 ${again} / 조작 쓰기 ${craft}`)

  // 차례가 돌아온 실장이 기존 반려 흐름 그대로 반려 (처음부터)
  d = await read(ID)
  const rej = await outcome(updateDoc(doc(as('sil'), 'documents', ID), {
    status: '작성중', reviewSteps: d.reviewSteps.map(({ isApproved, approvedAt, comment, isRead, readAt, delegatedBy, delegatedByName, ...s }) => s),
    approvedCount: 0, rejectReason: '숫자 오류', rejectedFrom: 0, currentApproverEmail: '', lastDelegatedBy: '',
    lastApprovedBy: '', lastApprovedStepIndex: null, rejectedBy: 'sil@a.kr', rejectedByName: '실장', rejectedAt: new Date(),
    approverEmails: [], lastApprovedAt: null
  }))
  d = await read(ID)
  check('F5', '실장이 반려 → 작성중, 기안번호 유지, 취소 버튼 없음',
    rej === 'ok' && d.status === '작성중' && d.draftNo === '조직지원-1' && !canCancelApprovalOf(d, 'sil@a.kr'),
    `저장 ${rej} / 상태 ${d.status} / 번호 ${d.draftNo}`)
}

// ── F6 수신 공문 ──
{
  const ID = 'flow_in'
  await reseed(ID, inboundSeed())
  const a = await outcome(approveTx('sil', ID))
  const mid = await read(ID)
  const c = await outcome(cancelTx('sil', ID))
  const d = await read(ID)
  check('F6', '수신: 1단계 승인(검토중) → 취소 → 처리중·차례 실장·검토요청 기록 유지',
    a === 'ok' && mid.status === '검토중' && c === 'ok' && d.status === '처리중' && d.currentApproverEmail === 'sil@a.kr' &&
    !d.reviewSteps[0].isApproved && !!d.reviewRequestedAt && d.lastApprovedBy === '',
    `승인 ${a}(${mid.status}) / 취소 ${c} / 상태 ${d.status} / 차례 ${d.currentApproverEmail}`)
}

// ── F7 경합: 실장 취소 vs 국장 승인 동시 ──
{
  const ID = 'flow_race'
  const ROUNDS = 6
  const tally = { cancelWon: 0, approveWon: 0, both: 0, none: 0 }
  const bad = []
  for (let k = 0; k < ROUNDS; k++) {
    await reseed(ID, internalSeed())
    await approveTx('sil', ID)
    const [c, g] = await Promise.all([outcome(cancelTx('sil', ID)), outcome(approveTx('guk', ID))])
    const d = await read(ID)
    const s = d.reviewSteps
    if (c === 'ok' && g === 'ok') { tally.both++; bad.push(`#${k} 둘 다 성공`) }
    else if (c === 'ok') {
      tally.cancelWon++
      if (s[0].isApproved || s[1].isApproved || d.currentApproverEmail !== 'sil@a.kr' || d.approvedCount !== 0) bad.push(`#${k} 취소 승리인데 모양 이상`)
    } else if (g === 'ok') {
      tally.approveWon++
      if (!s[0].isApproved || !s[1].isApproved || d.lastApprovedBy !== 'guk@a.kr' || d.approvedCount !== 2 ||
          canCancelApprovalOf(d, 'sil@a.kr')) bad.push(`#${k} 승인 승리인데 모양 이상`)
    } else { tally.none++; bad.push(`#${k} 둘 다 실패 (${c}/${g})`) }
  }
  check('F7', `취소와 다음 결재자 승인이 동시에 저장돼도 한쪽만 성공하고 문서 모양이 맞다 (${ROUNDS}회)`,
    bad.length === 0, `취소 승리 ${tally.cancelWon} · 승인 승리 ${tally.approveWon} · 둘 다 ${tally.both} · 둘 다 실패 ${tally.none}${bad.length ? ' / ' + bad.join('; ') : ''}`)
}

await testEnv.cleanup()

let failed = 0
for (const r of results) {
  console.log(`  ${r.ok ? '✅' : '❌'} ${r.id}  ${r.label}\n       ${r.detail}`)
  if (!r.ok) failed++
}
console.log(`결과: ${results.length - failed}/${results.length} 기대대로`)
process.exit(failed ? 1 : 0)
