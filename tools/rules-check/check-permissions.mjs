// 보안 규칙 권한 검사 — 에뮬레이터 전용, 클라우드 접속 없음
// 사용법: node check-permissions.mjs <rules파일경로>
// 종료코드 0 = 전부 기대대로, 1 = 하나라도 다름
//
// ⚠️ 설계 주의 (실제로 당한 것): 검사마다 데이터를 초기화하지 않으면
//    앞 검사가 문서를 지워버려 뒤 검사가 "없는 문서 조회"로 통과해버린다.
//    규칙에 resource == null 허용 경로가 있어 오탐이 조용히 발생한다.

import fs from 'fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, writeBatch, serverTimestamp, orderBy, limit, Timestamp } from 'firebase/firestore'
// R094 — 승인 취소 저장값은 화면이 실제로 쓰는 함수(docUtils.buildCancelApprovalUpdates)로 만든다.
//   손으로 적은 모양으로 시험하면 규칙과 화면이 서로 다른 모양을 기준으로 맞춰질 수 있다.
import '../lib/src-import.mjs'
const { buildCancelApprovalUpdates } = await import('../../src/utils/docUtils.js')
// 결번 사유 기록(NG) — 저장값도 화면 함수(numberGaps.buildGapRecord·buildGapEdit)로 만든다 (위와 같은 이유)
const { buildGapRecord, buildGapEdit } = await import('../../src/utils/numberGaps.js')
// 오류 기록(EL) — 저장값도 화면 함수(errorLog.buildErrorLog)로 만든다 (위와 같은 이유)
const { buildErrorLog, fetchErrorLogs } = await import('../../src/utils/errorLog.js')

const rulesPath = process.argv[2]
if (!rulesPath || !fs.existsSync(rulesPath)) {
  console.error('규칙 파일을 찾을 수 없습니다:', rulesPath)
  process.exit(2)
}

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-permcheck',
  firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8080 }
})

const USERS = {
  u_active:   { email: 'active@a.kr',  name: '활성직원', facilityId: 'alpha', role: 'user',     active: true },
  u_receiver: { email: 'recv@a.kr',    name: '접수담당', facilityId: 'alpha', role: 'receiver', active: true },
  // ⚠️ receiver(접수담당)는 결재자가 아니다. isReviewer() 는 reviewer·admin 만 통과한다.
  u_reviewer: { email: 'review@a.kr',  name: '검토자',   facilityId: 'alpha', role: 'reviewer', active: true },
  // R065(F-3) 결재 우회 검사용 — "차례가 아닌" 결재권자 역할
  u_reviewer2: { email: 'review2@a.kr', name: '검토자2',  facilityId: 'alpha', role: 'reviewer', active: true },
  u_legacy:   { email: 'legacy@a.kr',  name: '레거시',   facilityId: 'alpha', role: 'receiver' }, // active 필드 없음
  u_pending:  { email: 'pending@a.kr', name: '대기자',   facilityId: 'alpha', role: 'pending',  active: false },
  u_attacker: { email: 'attack@a.kr',  name: '침입자',   facilityId: 'alpha', role: 'pending',  active: false, canReceive: true },
  u_admin:    { email: 'admin@a.kr',   name: '관리자',   facilityId: 'alpha', role: 'admin',    active: true },
  u_otherfac: { email: 'other@b.kr',   name: '타시설',   facilityId: 'beta', role: 'receiver', active: true },
  u_super:    { email: 'super@a.kr',   name: '슈퍼관리자', facilityId: 'alpha', role: 'superadmin', active: true },
  // P2-1a(C4-③) — 비활성 처리된 관리자. 역할은 admin 그대로지만 active:false 다 (퇴사·정지 처리 중).
  u_admin_off: { email: 'adminoff@a.kr', name: '비활성관리자', facilityId: 'alpha', role: 'admin', active: false },
  // T033a 교차 시설 충돌 검사용 — 시설 ID에 '_'가 들어간 경우(alpha vs alpha_c1)를 만들기 위한 계정
  u_subfac:   { email: 'sub@a.kr',     name: '밑줄시설', facilityId: 'alpha_c1', role: 'user', active: true },
  // T023 제휴기관(kind:'partner') 소속 직원 — 격리는 양방향이어야 한다
  u_partner:  { email: 'partner@c.kr', name: '제휴직원', facilityId: 'gamma', role: 'receiver', active: true },
  // 결번 사유 기록(NG) — 다른 시설의 관리자 (관리자라도 남의 시설 기록은 못 고쳐야 한다)
  u_admin_beta: { email: 'adminb@b.kr', name: 'B관리자', facilityId: 'beta', role: 'admin', active: true }
}

// PR 검사용 — 문서가 실제로 있어야 "읽힌다"를 검사할 수 있다 (없는 문서는 규칙이 통과시킨다)
async function seedPendingRead() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const log = { facilityId: 'alpha', by: 'review@a.kr', action: '승인', result: 'ok' }
    await setDoc(doc(db, 'pdfArchives', 'alpha_1'), { facilityId: 'alpha', docId: 'alpha_1', updatedBy: 'review@a.kr' })
    await setDoc(doc(db, 'backdateGrants', 'alpha_1'), { facilityId: 'alpha', docId: 'alpha_1', reason: '복구' })
    await setDoc(doc(db, 'documents', 'alpha_1', 'auditLog', 'p1'), log)
    await setDoc(doc(db, 'numberGaps', 'pr_gap', 'auditLog', 'p1'), log)
    await setDoc(doc(db, 'settings', 'pr_legacy'), { value: 'x' })
  })
}

async function reseed() {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    // 이게 없으면 !isSetupDone() 분기로 모든 규칙이 열려 검사가 무의미해진다
    await setDoc(doc(db, 'settings', 'orgInfo'), { isInitialized: true, name: '테스트' })
    for (const [uid, data] of Object.entries(USERS)) await setDoc(doc(db, 'users', uid), data)
    // R071 알림함 검사용 — 서버(Admin SDK)가 넣었다고 가정한 알림
    await setDoc(doc(db, 'users', 'u_active', 'notifications', 'n1'),
      { at: '2026-08-23T00:00:00Z', title: '결재 요청', read: false })
    await setDoc(doc(db, 'users', 'u_admin', 'notifications', 'n2'),
      { at: '2026-08-23T00:00:00Z', title: '남의 알림', read: false })
    // R062 시작 번호 검사용 — 발급이 진행 중(seq:5)인 카운터
    await setDoc(doc(db, 'counters', 'alpha_r62_2026'), { seq: 5 })
    await setDoc(doc(db, 'documents', 'alpha_1'), {
      facilityId: 'alpha', receiptNo: '20260807-001', title: 'A시설 공문',
      status: '배정완료', assigneeEmail: 'active@a.kr', receiptUserEmail: 'recv@a.kr'
    })
    await setDoc(doc(db, 'documents', 'alpha_1', 'reviewHistory', 'h1'), { reviewerEmail: 'recv@a.kr' })
    await setDoc(doc(db, 'documents', 'beta_1'), {
      facilityId: 'beta', receiptNo: '20260807-001', title: 'B시설 공문', status: '접수대기'
    })
    // v2.0 내부문서
    await setDoc(doc(db, 'documents', 'alpha_draft'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중',
      drafterEmail: 'active@a.kr', title: '기안문 초안'
    })
    await setDoc(doc(db, 'documents', 'alpha_review'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0001', title: '결재중 기안문',
      // R065 — 차례 대조 재료. 이게 없으면 I4(정상 승인)가 새 조건 ②에 걸린다
      currentApproverEmail: 'review@a.kr'
    })
    // R065(F-3) 결재 우회 차단 검사용 3종
    // f3self: 결재권자가 "자기가 기안한" 문서 — 조건 ①(기안자≠승인자)의 표적
    await setDoc(doc(db, 'documents', 'alpha_f3self'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'review@a.kr', draftNo: '2026-0011', title: '결재권자 자기 기안',
      approvedCount: 0, currentApproverEmail: 'review@a.kr'
    })
    // f3a: 정상 2단계 결재선 — 지금 차례는 review@a.kr (F3 케이스들이 순서대로 이 문서를 진행시킨다)
    await setDoc(doc(db, 'documents', 'alpha_f3a'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0012', title: '차례 검사용 기안',
      approvedCount: 0, currentApproverEmail: 'review@a.kr'
    })
    // f3stale(ER-021): 이미 2명이 승인한 결재중 문서. 낡은 화면이 approvedCount 를 되돌리는 쓰기를 막아야 한다.
    await setDoc(doc(db, 'documents', 'alpha_f3stale'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0014', title: '덮어쓰기 검사용 기안',
      approvedCount: 2, currentApproverEmail: 'review@a.kr'
    })
    // f3out(대결 확인): 외부발송 결재중 — 차례는 부재 중인 review2@a.kr. 대리인이 본인 명의로 승인해야 통과한다.
    await setDoc(doc(db, 'documents', 'alpha_f3out'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0015', title: '외부발송 대결 검사용',
      approvedCount: 1, currentApproverEmail: 'review2@a.kr'
    })
    // f3old: currentApproverEmail 이 없는 옛 결재중 문서 — 안전한 쪽으로 실패해야 한다 (W3과 같은 철학)
    await setDoc(doc(db, 'documents', 'alpha_f3old'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0013', title: '차례 필드 없는 옛 문서', approvedCount: 0
    })
    // T035a 회수 검사용. alpha_review 는 approvedCount 필드가 "없는" 옛 문서 역할을 그대로 맡는다.
    await setDoc(doc(db, 'documents', 'alpha_recall0'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0003', title: '아무도 안 본 결재중', approvedCount: 0
    })
    await setDoc(doc(db, 'documents', 'alpha_recall1'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0004', title: '1명 승인한 결재중', approvedCount: 1
    })
    // T036a 취소 검사용.
    // alpha_numbered: 회수·반려로 '작성중'이 되었지만 기안번호는 그대로 갖고 있는 문서.
    //   (alpha_draft 는 한 번도 상신되지 않은 draftNo 없는 순수 초안 역할을 그대로 맡는다)
    await setDoc(doc(db, 'documents', 'alpha_numbered'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0005', title: '번호 받고 회수된 기안문'
    })
    await setDoc(doc(db, 'documents', 'alpha_cancelled'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '취소',
      drafterEmail: 'active@a.kr', draftNo: '2026-0006', title: '취소된 기안문', cancelReason: '중복 기안'
    })
    // T036b 본문 보존 검사용 — 완결 문서(대조군)와 각 상태의 본문(content/main)
    await setDoc(doc(db, 'documents', 'alpha_done'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '완결',
      drafterEmail: 'active@a.kr', draftNo: '2026-0007', title: '완결된 기안문'
    })
    for (const id of ['alpha_draft', 'alpha_review', 'alpha_cancelled', 'alpha_done']) {
      await setDoc(doc(db, 'documents', id, 'content', 'main'), { body: '원본 본문' })
    }
    // v2.1 외부발송(outbound) — 결재 흐름은 내부문서와 공용, 발송 전이만 전용
    await setDoc(doc(db, 'documents', 'alpha_out_draft'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '작성중',
      drafterEmail: 'active@a.kr', title: '외부발송 초안', recipients: ['광주광역시청'], refs: []
    })
    // ER-032 기안번호 예약 검사용 (DR-*) — 상신 중 창이 닫혀 번호가 비는 상황: 카운터 23, 다음 번호 24
    await setDoc(doc(db, 'counters', 'alpha_c6_2026'), { seq: 23 })
    // 번호를 예약했지만 아직 상신하지 않은 작성중 문서 (예약 직후 창이 닫힌 상태)
    await setDoc(doc(db, 'documents', 'alpha_reserved'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중',
      drafterEmail: 'active@a.kr', title: '번호 예약된 초안', categoryCode: 'c6', categoryName: '조직지원',
      draftNo: '조직지원-23', docNoCategory: 'c6', docNoSeq: 23, docNoYear: 2026
    })
    await setDoc(doc(db, 'documents', 'alpha_out_reserved'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '작성중',
      drafterEmail: 'active@a.kr', title: '번호 예약된 외부발송 초안', recipients: ['광주광역시청'], refs: [],
      draftNo: '예시빌리지-7', docNoCategory: 'OUTBOUND', docNoSeq: 7, docNoYear: 2026
    })
    // 번호 없는 결재중 문서 (예약 대상이 아닌 상태 — 상태 조건 확인용)
    await setDoc(doc(db, 'documents', 'alpha_nonum_review'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', title: '번호 없는 결재중', approvedCount: 0, currentApproverEmail: 'review@a.kr'
    })
    await setDoc(doc(db, 'documents', 'alpha_out_done'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '완결',
      drafterEmail: 'active@a.kr', draftNo: '2026-0101', title: '완결된 외부발송', recipients: ['광주광역시청']
    })
    await setDoc(doc(db, 'documents', 'alpha_out_sent'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '발송완료',
      drafterEmail: 'active@a.kr', draftNo: '2026-0102', title: '발송완료된 외부발송',
      sendMethod: 'offline', sentAt: new Date(), sentBy: 'active@a.kr', recipients: ['광주광역시청']
    })
    await setDoc(doc(db, 'documents', 'alpha_out_returned'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '반송',
      drafterEmail: 'active@a.kr', draftNo: '2026-0103', title: '반송된 외부발송',
      sendMethod: 'offline', sentAt: new Date(), sentBy: 'active@a.kr', recipients: ['광주광역시청'],
      returnReason: '주소 오기'
    })
    // R083 발송 방식 세분화 검사용 — 완결/반송 상태의 외부발송 각 1건
    await setDoc(doc(db, 'documents', 'alpha_out_done2'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '완결',
      drafterEmail: 'active@a.kr', draftNo: '2026-0104', title: '방식 세분화 검사용 완결', recipients: ['광주광역시청']
    })
    await setDoc(doc(db, 'documents', 'alpha_out_returned2'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '반송',
      drafterEmail: 'active@a.kr', draftNo: '2026-0105', title: '방식 세분화 검사용 반송',
      sendMethod: 'hand', sentAt: new Date(), sentBy: 'active@a.kr', recipients: ['광주광역시청'], returnReason: '주소 오기'
    })
    // docType 필드를 명시적으로 가진 수신 공문 (alpha_1 은 docType 없는 레거시 역할)
    await setDoc(doc(db, 'documents', 'alpha_inbound2'), {
      facilityId: 'alpha', docType: 'inbound', receiptNo: '20260810-002', title: '수신 공문(신형)',
      status: '접수대기', receiptUserEmail: 'recv@a.kr'
    })
    // v2.1 배치 ⑥ — beta 시설에 이미 도착해 있는 포털 문서 (음성대조 P7~P10 대상)
    await setDoc(doc(db, 'documents', 'beta_portal_arrived'), {
      facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '',
      portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
      portalSourceDocId: 'alpha_out_done', senderOrg: 'A시설', title: '포털로 도착한 공문'
    })
    // R030 서명 이미지 (signatures/{uid}) — 문서 ID 가 곧 소유자다
    await setDoc(doc(db, 'signatures', 'u_reviewer'), { facilityId: 'alpha', image: 'data:image/png;base64,AAAA', name: '검토자' })
    await setDoc(doc(db, 'signatures', 'u_otherfac'), { facilityId: 'beta', image: 'data:image/png;base64,BBBB', name: '타시설' })

    // ⚠️ 시설 마스터 (T023) — 이것이 없으면 `isPartnerFacility()` 의 exists() 가 늘 실패해
    //    **제휴기관 격리가 통째로 무효인데도 검사는 전부 통과한다.**
    //    (같은 계열의 사고가 이미 있었다: I9 — 잘못된 시험 데이터가 취약점을 숨겼다)
    await setDoc(doc(db, 'facilities', 'alpha'), { name: 'A시설', kind: 'internal', active: true })
    await setDoc(doc(db, 'facilities', 'beta'), { name: 'B시설', kind: 'internal', active: true })
    await setDoc(doc(db, 'facilities', 'gamma'), { name: '제휴기관', kind: 'partner', active: true })
    // P2-1a(C3) — 시설 설정에는 비밀값(slackBotToken·웹훅)이 들어 있다. 문서가 실제로 있어야
    //   "승인 대기 계정이 읽는다"를 검사할 수 있다 (없는 문서 조회로 통과·실패하면 검사가 가려진다).
    await setDoc(doc(db, 'facilities', 'alpha', 'settings', 'orgInfo'),
      { name: 'A시설', slackBotToken: 'xoxb-test-secret', slackWebhookUrl: 'https://hooks.slack.test/x' })
    await setDoc(doc(db, 'facilities', 'beta', 'settings', 'orgInfo'),
      { name: 'B시설', slackBotToken: 'xoxb-test-secret-b' })
    // 제휴기관(gamma)의 완결 외부발송 — P16(제휴가 내부로 포털 발송 시도) 원본
    await setDoc(doc(db, 'documents', 'gamma_out_done'), {
      facilityId: 'gamma', docType: 'outbound', docForm: 'official', status: '완결',
      drafterEmail: 'partner@c.kr', draftNo: '2026-9001', title: '제휴 완결 외부발송', recipients: ['어딘가']
    })
    await setDoc(doc(db, 'documents', 'gamma_1'), {
      facilityId: 'gamma', receiptNo: '20260814-001', title: '제휴기관 공문',
      status: '배정완료', assigneeEmail: 'partner@c.kr', receiptUserEmail: 'partner@c.kr'
    })

    // ── R094 승인 취소 검사용 (AC) ──
    // 실장(review) 승인 → 지금 차례 국장(review2) → 원장(admin). 승인 때 화면이 함께 쓰는
    //   lastApprovedBy(실제로 누른 사람)·lastApprovedStepIndex(그 단계 위치)가 들어 있다.
    const AC_AT = new Date('2026-10-07T09:00:00+09:00')
    const acStep = (email, label, level, extra = {}) => ({ email, name: email.split('@')[0], label, level, ...extra })
    const acOk = (email, label, level, extra = {}) => acStep(email, label, level, { isApproved: true, approvedAt: AC_AT, ...extra })
    const acDoc = (over = {}) => ({
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '2026-0201', title: '승인 취소 검사용 기안', reviewRequestedAt: AC_AT,
      reviewSteps: [acOk('review@a.kr', '실장', 1, { comment: '확인했습니다' }), acStep('review2@a.kr', '국장', 2), acStep('admin@a.kr', '원장', 3)],
      approvedCount: 1, currentApproverEmail: 'review2@a.kr', lastDelegatedBy: '',
      lastApprovedBy: 'review@a.kr', lastApprovedStepIndex: 0, approverEmails: ['review@a.kr'], lastApprovedAt: AC_AT,
      ...over
    })
    await setDoc(doc(db, 'documents', 'alpha_ac_int'), acDoc())
    await setDoc(doc(db, 'documents', 'alpha_ac_out'), acDoc({ docType: 'outbound', docForm: 'official', draftNo: '2026-0202', recipients: ['광주광역시청'] }))
    // 수신 공문 — 검토중. 수신은 결재 유형이 아니라 승인 수(approvedCount)·대결 칸을 쓰지 않는다
    await setDoc(doc(db, 'documents', 'alpha_ac_in'), {
      facilityId: 'alpha', docType: 'inbound', receiptNo: '20261007-001', title: '승인 취소 검사용 수신',
      status: '검토중', assigneeEmail: 'active@a.kr', receiptUserEmail: 'recv@a.kr', reviewRequestedAt: AC_AT,
      reviewSteps: [acOk('review@a.kr', '실장', 1), acStep('review2@a.kr', '국장', 2)],
      currentApproverEmail: 'review2@a.kr', lastApprovedBy: 'review@a.kr', lastApprovedStepIndex: 0,
      approverEmails: ['review@a.kr'], lastApprovedAt: AC_AT
    })
    // 다음 결재자(review2)가 이미 승인함 — lastApprovedBy 가 review2 로 바뀌어 있다
    await setDoc(doc(db, 'documents', 'alpha_ac_next'), acDoc({
      draftNo: '2026-0203',
      reviewSteps: [acOk('review@a.kr', '실장', 1), acOk('review2@a.kr', '국장', 2), acStep('admin@a.kr', '원장', 3)],
      approvedCount: 2, currentApproverEmail: 'admin@a.kr', lastApprovedBy: 'review2@a.kr', lastApprovedStepIndex: 1
    }))
    // 옛 화면(이번 업데이트 전 번들)이 review2 의 승인을 저장 — lastApprovedBy 가 review 로 **남아 있다**.
    //   lastApprovedBy 만 보면 통과하므로, 규칙이 "다음 단계가 아직 미결인가"를 직접 봐야 막힌다.
    await setDoc(doc(db, 'documents', 'alpha_ac_stale'), acDoc({
      draftNo: '2026-0204',
      reviewSteps: [acOk('review@a.kr', '실장', 1), acOk('review2@a.kr', '국장', 2), acStep('admin@a.kr', '원장', 3)],
      approvedCount: 2, currentApproverEmail: 'admin@a.kr'
    }))
    await setDoc(doc(db, 'documents', 'alpha_ac_done'), acDoc({
      draftNo: '2026-0205', status: '완결',
      reviewSteps: [acOk('review@a.kr', '실장', 1), acOk('review2@a.kr', '국장', 2), acOk('admin@a.kr', '원장', 3)],
      approvedCount: 3, currentApproverEmail: ''
    }))
    // 대결 — 국장(review2) 부재로 실장(review)이 대신 승인. 취소할 수 있는 사람은 실제로 누른 review 다
    await setDoc(doc(db, 'documents', 'alpha_ac_deleg'), acDoc({
      draftNo: '2026-0206',
      reviewSteps: [acOk('review2@a.kr', '국장', 2, { delegatedBy: 'review@a.kr', delegatedByName: '검토자' }), acStep('admin@a.kr', '원장', 3)],
      currentApproverEmail: 'admin@a.kr', lastDelegatedBy: 'review@a.kr'
    }))
    // 바로 뒤가 기안자 본인 단계(기안과 동시에 결재됨, ER-020) — 그 다음 단계가 미결이면 취소할 수 있다
    await setDoc(doc(db, 'documents', 'alpha_ac_drafter'), acDoc({
      draftNo: '2026-0207',
      reviewSteps: [acOk('review@a.kr', '실장', 1), acOk('active@a.kr', '팀장', 2, { isDrafterStep: true }), acStep('admin@a.kr', '원장', 3)],
      currentApproverEmail: 'admin@a.kr'
    }))
    // 승인 뒤 계정이 승인 대기로 돌아간 사람 — 결재 권한이 없으면 취소도 못 한다
    await setDoc(doc(db, 'documents', 'alpha_ac_pending'), acDoc({
      draftNo: '2026-0208',
      reviewSteps: [acOk('pending@a.kr', '실장', 1), acStep('review2@a.kr', '국장', 2)],
      lastApprovedBy: 'pending@a.kr', approverEmails: ['pending@a.kr']
    }))

    // ── 보존기간 (RT, v2.1.62) — 보존기간 코드가 든 결재중 내부문서(차례 review) · 완결 외부발송 ──
    await setDoc(doc(db, 'documents', 'alpha_rt_review'), {
      facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '결재중',
      drafterEmail: 'active@a.kr', draftNo: '사무-31', title: '보존기간 결재중', approvedCount: 0,
      currentApproverEmail: 'review@a.kr', retentionCode: '3'
    })
    await setDoc(doc(db, 'documents', 'alpha_rt_outdone'), {
      facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '완결',
      drafterEmail: 'active@a.kr', draftNo: 'A시설-31', title: '보존기간 완결 외부발송', recipients: ['시청'], retentionCode: '5'
    })

    // ── 결번 사유 기록 (NG) — 카운터: 내부 c6 = 23 (위 DR 시드), 외부발송(2025) 7, 외부접수 3, B시설 c1 5 ──
    //   외부발송은 2025년 카운터를 쓴다 — 2026년 OUTBOUND 카운터는 DR-2 가 "없음"을 전제로 한다
    await setDoc(doc(db, 'counters', 'alpha_OUTBOUND_2025'), { seq: 7 })
    await setDoc(doc(db, 'counters', 'alpha_INBOUND_2026'), { seq: 3 })
    await setDoc(doc(db, 'counters', 'beta_c1_2026'), { seq: 5 })
    // 이미 기록된 결번 (직원이 적음, 아직 수정 없음)
    await setDoc(doc(db, 'numberGaps', 'alpha_c6_2026_20'),
      buildGapRecord(ngSeries({ seq: 20 }), '상신 중 창이 닫혀 번호만 소비됨', { email: 'active@a.kr', name: '활성직원' }, NG_T0))
    await setDoc(doc(db, 'numberGaps', 'beta_c1_2026_2'),
      buildGapRecord({ facilityId: 'beta', series: 'internal', seriesKey: 'c1', categoryName: '운영', year: 2026, prefix: '운영', seq: 2 },
        'B시설 결번', { email: 'other@b.kr', name: '타시설' }, NG_T0))
    // ── 오류 기록 (EL) — 시설마다 한 줄씩 (읽기 검사 대상). 서버가 아니라 화면이 쓴 모양 그대로(createdAt 만 고정 시각)
    for (const [id, fid, uid, email] of [['el_alpha', 'alpha', 'u_active', 'active@a.kr'], ['el_beta', 'beta', 'u_otherfac', 'other@b.kr'], ['el_gamma', 'gamma', 'u_partner', 'partner@c.kr']]) {
      await setDoc(doc(db, 'errorLogs', id), elRecord(fid, uid, email, EL_T0))
    }
  })
}

// ── 결번 사유 기록 (NG) 도우미 ──
const NG_T0 = new Date('2026-10-26T09:00:00+09:00')
function ngSeries(over = {}) {
  return { facilityId: 'alpha', series: 'internal', seriesKey: 'c6', categoryName: '조직지원', year: 2026, prefix: '조직지원', ...over }
}
// 처음 기록 저장값 — 화면과 같은 함수, 시각은 serverTimestamp (규칙이 request.time 과 비교)
const ngNew = (seq, email, name, over = {}, sOver = {}, reason = '상신 중 창 닫힘') =>
  ({ ...buildGapRecord(ngSeries({ seq, ...sOver }), reason, { email, name }, serverTimestamp()), ...over })
const ngCreate = (uid, email, id, data) => setDoc(doc(as(uid, email), 'numberGaps', id), data)
const ngFresh = async (id) => {
  let data
  await testEnv.withSecurityRulesDisabled(async (ctx) => { data = (await getDoc(doc(ctx.firestore(), 'numberGaps', id))).data() })
  return data
}
// 관리자 수정 저장값 — 지금 값을 읽어 화면 함수로 만들고, tweak 으로 조작해 볼 수 있다
const ngEdit = async (uid, email, id, reason, tweak = (u) => u) =>
  updateDoc(doc(as(uid, email), 'numberGaps', id), tweak(buildGapEdit(await ngFresh(id), reason, { email, name: '수정자' }, serverTimestamp())))

// R094 — 트랜잭션이 다시 읽는 값(fresh)을 규칙 밖에서 그대로 읽는다 (화면의 tx.get 과 같은 데이터)
const freshOf = async (id) => {
  let data
  await testEnv.withSecurityRulesDisabled(async (ctx) => { data = (await getDoc(doc(ctx.firestore(), 'documents', id))).data() })
  return data
}
// 화면이 쓰는 그대로의 승인 취소 저장값 (builderEmail 기준으로 만들고, 다른 계정으로 보내 볼 수 있다)
const clientCancel = async (id, builderEmail, tweak = (u) => u) => {
  const r = buildCancelApprovalUpdates(await freshOf(id), builderEmail)
  if (!r.ok) throw new Error(`화면 판정이 거부함(${r.reason}) — 시험 데이터가 잘못됐다`)
  return tweak(r.updates)
}
// 화면 판정을 거치지 않고 i 단계를 되돌리는 **조작된** 쓰기 (악의적 클라이언트·옛 화면 흉내).
//   화면 판정이 막는 경우에도 규칙이 따로 막는지 보려면 판정 없는 저장값이 필요하다.
const craftCancel = async (id, i) => {
  const fresh = await freshOf(id)
  const reviewSteps = fresh.reviewSteps.map(s => ({ ...s }))
  const { isApproved, approvedAt, comment, delegatedBy, delegatedByName, ...rest } = reviewSteps[i]
  reviewSteps[i] = rest
  return {
    reviewSteps, approvedCount: fresh.approvedCount - 1, currentApproverEmail: rest.email,
    lastApprovedBy: '', lastApprovedStepIndex: null, lastDelegatedBy: '', approverEmails: [], lastApprovedAt: null
  }
}

// ── 오류 기록 (EL) 도우미 ──
const EL_T0 = new Date('2026-12-15T09:00:00+09:00')
function elRecord(facilityId, uid, email, createdAt, nowMs = Date.now()) {
  const err = Object.assign(new Error('Firebase Storage: Max retry time for operation exceeded, please try again. (storage/retry-limit-exceeded)'),
    { code: 'storage/retry-limit-exceeded' })
  return buildErrorLog({ kind: 'upload', where: '붙임 업로드 · 저장소', error: err, fileName: '사진.hwp', fileSize: 1234, docNo: '조직지원-24' },
    { facilityId, uid, email, route: '/docs/draft', appVersion: '2.1.63', online: true, userAgent: 'Mozilla/5.0 test' }, nowMs, createdAt)
}
// 화면이 보내는 그대로의 새 기록 (createdAt = serverTimestamp — 규칙이 request.time 과 비교)
const elNew = (uid, email, facilityId, over = {}) => ({ ...elRecord(facilityId, uid, email, serverTimestamp()), ...over })
const elCreate = (uid, email, data) => setDoc(doc(collection(as(uid, email), 'errorLogs')), data)
// 관리 화면의 조회 — 화면 함수(fetchErrorLogs) 그대로: 시설 하나, 기간, 최신순. null 이면 시설 조건 없는 조작된 조회
const elQuery = (uid, email, facilityId) => facilityId == null
  ? getDocs(query(collection(as(uid, email), 'errorLogs'), orderBy('createdAt', 'desc'), limit(50)))
  : fetchErrorLogs(as(uid, email), { facilityId, sinceMs: Date.parse('2026-01-01T00:00:00+09:00') })

const as = (uid, email) => testEnv.authenticatedContext(uid, { email }).firestore()

// ER-032 — 기안번호 예약 쓰기 (카운터 +1 과 문서 번호를 한 요청으로). 화면의 트랜잭션과 규칙상 같은 요청이다.
const reserveBatch = (uid, email, docId, counterId, nextSeq, fields) => {
  const db = as(uid, email)
  const b = writeBatch(db)
  b.set(doc(db, 'counters', counterId), { seq: nextSeq })
  b.update(doc(db, 'documents', docId), fields)
  return b.commit()
}

const checks = [
  // ── 회귀: 막히면 운영 정지. 취약점보다 큰 사고 ──
  ['R1', 'allow', '대기자가 로그인 직후 자기 프로필 조회 (막히면 앱이 안 뜸)',
    () => getDoc(doc(as('u_pending', 'pending@a.kr'), 'users', 'u_pending'))],
  ['R2', 'allow', '신규 가입 (정상 7필드)',
    () => setDoc(doc(as('u_new', 'new@a.kr'), 'users', 'u_new'),
      { email: 'new@a.kr', name: '신입', department: '사무', facilityId: 'alpha', role: 'pending', active: false, createdAt: new Date() })],
  ['R3', 'allow', '관리자가 대기자 승인 (role·active 변경)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'users', 'u_pending'), { role: 'user', active: true })],
  ['R4', 'allow', '레거시 계정(active 필드 없음)이 문서 조회 ★기본값 true 판단의 핵심',
    () => getDoc(doc(as('u_legacy', 'legacy@a.kr'), 'documents', 'alpha_1'))],
  ['R5', 'allow', '활성 접수담당자가 문서 조회',
    () => getDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_1'))],
  ['R6', 'allow', '활성 직원이 같은 시설 직원 정보 조회',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_admin'))],
  ['R7', 'allow', '배정 담당자가 자기 문서 조회 (인수인계 경로)',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_1'))],
  ['R8', 'allow', '활성 접수담당자가 자기 시설 문서 삭제 (기존 권한 유지)',
    () => deleteDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_1'))],

  // ── 취약점: 뚫리면 보안 구멍 ──
  ['V1', 'deny', '가입하며 canReceive:true 심기',
    () => setDoc(doc(as('u_evil', 'evil@a.kr'), 'users', 'u_evil'),
      { email: 'evil@a.kr', name: '침입', department: '', facilityId: 'alpha', role: 'pending', active: false, createdAt: new Date(), canReceive: true })],
  ['V2', 'deny', '가입 후 본인 update로 canReceive 추가',
    () => updateDoc(doc(as('u_pending', 'pending@a.kr'), 'users', 'u_pending'), { canReceive: true })],
  // ── R064 알림 필드 (본인 화이트리스트 확장 — fcmTokens/notifyPrefs) ──
  ['NP1', 'allow', '본인이 자기 문서에 푸시 토큰 등록 (fcmTokens — 내 알림 켜기)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active'), { fcmTokens: ['tok_device_1'] })],
  ['NP2', 'allow', '본인이 알림 설정 저장 (notifyPrefs — 야간·주말·종류)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active'), { notifyPrefs: { quietNight: true, kinds: { approval: true } } })],
  ['NP5', 'allow', '본인이 코멘트 읽음 표시 저장 (commentReads — 2026-09-02)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active'), { 'commentReads.doc1': 1725000000000 })],
  ['NP6', 'deny', '남의 프로필에 코멘트 읽음 표시 (타인 commentReads 차단)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_admin'), { 'commentReads.doc1': 1 })],
  ['NP3', 'deny', '★토큰 등록에 role 승격을 끼워넣기 (화이트리스트가 여전히 막는지 음성대조)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active'), { fcmTokens: ['tok_x'], role: 'admin' })],
  ['NP4', 'deny', '★남의 문서에 푸시 토큰 심기 (알림 가로채기 경로)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_admin'), { fcmTokens: ['tok_steal'] })],

  // ── R071 알림함 (users/{uid}/notifications — 생성은 서버만) ──
  ['NB1', 'allow', '본인 알림함 읽기',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active', 'notifications', 'n1'))],
  ['NB2', 'allow', '본인 알림 읽음 표시 (read 필드만)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active', 'notifications', 'n1'), { read: true })],
  ['NB3', 'allow', '본인 알림 삭제 (15일 정리)',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active', 'notifications', 'n1'))],
  ['NB4', 'deny', '★알림 내용 조작 (read 외 필드 변경)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_active', 'notifications', 'n1'), { read: true, title: '위조 제목' })],
  ['NB5', 'deny', '★남의 알림함 열람',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_admin', 'notifications', 'n2'))],
  ['NB6', 'deny', '★클라이언트가 남의 알림함에 가짜 알림 생성 (create 분기 없음)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'users', 'u_admin', 'notifications', 'fake'), { at: 'x', title: '가짜', read: false })],

  // ── R073 수신처 공용 주소록 (facilities/{fid}/settings/addressBook — 구성원 적립 허용) ──
  ['AB1', 'allow', '활성 직원(관리자 아님)이 자기 시설 주소록 적립',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'facilities', 'alpha', 'settings', 'addressBook'), { items: ['예시시청'] })],
  ['AB2', 'deny', '★주소록 문서에 items 외 필드 끼워넣기',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'facilities', 'alpha', 'settings', 'addressBook'), { items: ['예시시청'], isInitialized: false })],
  ['AB3', 'deny', '★일반 직원이 다른 설정 문서 쓰기 (주소록 분기가 관리자 전용을 깨지 않는지)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'facilities', 'alpha', 'settings', 'categories'), { items: [] })],
  ['AB4', 'deny', '★타 시설 직원이 남의 시설 주소록 쓰기',
    () => setDoc(doc(as('u_otherfac', 'other@b.kr'), 'facilities', 'alpha', 'settings', 'addressBook'), { items: ['오염'] })],

  ['V3', 'deny', '미승인+canReceive 심긴 계정이 문서 열람',
    () => getDoc(doc(as('u_attacker', 'attack@a.kr'), 'documents', 'alpha_1'))],
  ['V4', 'deny', '미승인+canReceive 계정이 문서 생성',
    () => setDoc(doc(as('u_attacker', 'attack@a.kr'), 'documents', 'alpha_999'),
      { facilityId: 'alpha', title: '위조', receiptDate: '2026-08-07', receiptUserEmail: 'attack@a.kr' })],
  ['V5', 'deny', '미승인+canReceive 계정이 문서 삭제 ★데이터 손실 경로',
    () => deleteDoc(doc(as('u_attacker', 'attack@a.kr'), 'documents', 'alpha_1'))],
  ['V6', 'deny', '미승인 계정이 같은 시설 직원 명단 열람',
    () => getDoc(doc(as('u_attacker', 'attack@a.kr'), 'users', 'u_admin'))],
  ['V7', 'deny', '타 시설 사용자가 남의 시설 문서 열람 (시설 격리)',
    () => getDoc(doc(as('u_otherfac', 'other@b.kr'), 'documents', 'alpha_1'))],
  ['V8', 'deny', '타 시설 사용자가 남의 시설 결재이력 열람',
    () => getDoc(doc(as('u_otherfac', 'other@b.kr'), 'documents', 'alpha_1', 'reviewHistory', 'h1'))],
  ['V9', 'deny', '타 시설 사용자가 남의 시설 결재이력 삭제',
    () => deleteDoc(doc(as('u_otherfac', 'other@b.kr'), 'documents', 'alpha_1', 'reviewHistory', 'h1'))],

  // ── 목록 쿼리: 문서 하나 조회와 규칙 평가가 다르다 ──
  // Firestore 는 목록을 문서마다 평가하고, 한 건이라도 거부되면 쿼리 전체가 실패한다.
  // 위의 getDoc 검사들로는 이 경로가 확인되지 않는다.
  ['Q1', 'allow', '활성 접수담당자가 시설 문서 목록 쿼리',
    () => getDocs(query(collection(as('u_receiver', 'recv@a.kr'), 'documents'), where('facilityId', '==', 'alpha')))],
  ['Q2', 'deny', '미승인 계정이 시설 문서 목록 쿼리',
    () => getDocs(query(collection(as('u_attacker', 'attack@a.kr'), 'documents'), where('facilityId', '==', 'alpha')))],
  ['Q3', 'allow', '활성 직원이 시설 직원 목록 쿼리',
    () => getDocs(query(collection(as('u_active', 'active@a.kr'), 'users'), where('facilityId', '==', 'alpha')))],
  ['Q4', 'deny', '미승인 계정이 시설 직원 목록 쿼리',
    () => getDocs(query(collection(as('u_attacker', 'attack@a.kr'), 'users'), where('facilityId', '==', 'alpha')))],

  // ── v2.0 내부문서 (기안·결재) ──
  ['I1', 'allow', '활성 직원이 내부문서 기안 생성',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_new'),
      { facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중', drafterEmail: 'active@a.kr', title: '새 기안' })],
  ['I2', 'allow', '기안자가 자기 초안 조회',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'))],
  // ER-032 — 상신은 이미 예약된 번호를 그대로 둔 채 상태만 바꾼다. 번호를 상신 쓰기에서 처음 붙이는 옛 모양은 DR-4 가 거부를 확인한다.
  ['I3', 'allow', '기안자가 상신 (작성중 → 결재중, 예약된 기안번호 그대로)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_reserved'), { status: '결재중', draftNo: '조직지원-23' })],
  ['I4', 'allow', '활성 결재자(reviewer)가 최종 승인 (결재중 → 완결)',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_review'), { status: '완결' })],
  ['I4b', 'deny', '접수담당(receiver)은 결재자가 아니므로 승인 불가',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_review'), { status: '완결' })],
  // T033a: 카운터 ID가 {시설}_{분류코드}_{연도}로 바뀌어 옛 형식(alpha_2026)은 더 이상 통과하지 않는다.
  // 이 검사의 기대(=활성 직원은 채번 가능)는 그대로이고 ID 형식만 새 체계로 맞췄다.
  ['I5', 'allow', '활성 직원이 분류별 기안번호 채번 (counters)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_c1_2026'), { seq: 1 })],
  ['I6', 'deny', '기안자가 결재 없이 완결 직행 (작성중 → 완결)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { status: '완결' })],
  ['I7', 'deny', '비결재자가 결재중 문서를 완결 처리',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_review'), { status: '완결' })],
  ['I8', 'deny', '★미승인 계정이 내부문서 기안 생성',
    () => setDoc(doc(as('u_pending', 'pending@a.kr'), 'documents', 'alpha_evil'),
      { facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중', drafterEmail: 'pending@a.kr', title: '미승인 기안' })],
  ['I9', 'deny', '★미승인 계정이 기안번호 채번 (번호 소모)',
    () => setDoc(doc(as('u_pending', 'pending@a.kr'), 'counters', 'alpha_2026'), { seq: 1 })],
  ['I10', 'deny', '타 시설 사용자가 남의 시설 기안번호 채번',
    () => setDoc(doc(as('u_otherfac', 'other@b.kr'), 'counters', 'alpha_2026'), { seq: 1 })],

  // ── T033a 업무 분류별 연간 채번 (counters/{시설}_{분류코드}_{연도}) ──
  // ⚠️ 시설 ID는 반드시 소문자로 쓴다. 대문자 시설ID로 시험하면 정규식이 공격자를 먼저 막아버려
  //    권한 로직의 구멍이 가려진다(= 통과했는데 실은 검사되지 않은 상태).
  ['I11', 'deny', '★타 시설 사용자가 남의 시설 분류 카운터로 채번 (유효 형식이라 정규식이 아니라 권한이 막아야 한다)',
    () => setDoc(doc(as('u_otherfac', 'other@b.kr'), 'counters', 'alpha_c1_2026'), { seq: 1 })],
  // 기존 운영 분류코드가 'CAT1' 형태라 대문자를 막으면 이미 분류된 문서의 연결이 끊긴다.
  ['I11b', 'allow', '대문자 분류 코드로 채번 (기존 CAT**** 코드 보존)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_CAT1234_2026'), { seq: 1 })],
  ['I12', 'deny', '★분류 코드에 한글 (규칙 정규식이 ascii 영숫자만 허용)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_서비스_2026'), { seq: 1 })],
  ['I13', 'deny', '★분류 코드에 정규식 메타문자 .* (다른 시설로 번지는 경로)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_.*_2026'), { seq: 1 })],
  ['I14', 'deny', '★미승인 계정이 분류 카운터로 채번 (번호 소모)',
    () => setDoc(doc(as('u_pending', 'pending@a.kr'), 'counters', 'alpha_c1_2026'), { seq: 1 })],
  ['I15', 'deny', '★분류 코드 세그먼트 없는 옛 형식 (하위호환 없음)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_2026'), { seq: 1 })],
  // 교차 시설 충돌: 시설 'alpha' 와 시설 'alpha_c1' 은 서로의 카운터에 닿을 수 없어야 한다.
  // (분류코드 자리가 '_'를 못 먹으므로 세그먼트 수가 달라져 양방향 모두 정규식에서 어긋난다)
  ['I16', 'deny', '★시설 alpha 사용자가 시설 alpha_c1 의 카운터(alpha_c1_c2_2026) 채번',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_c1_c2_2026'), { seq: 1 })],
  ['I17', 'deny', '★시설 alpha_c1 사용자가 시설 alpha 의 카운터(alpha_c1_2026) 채번 — 역방향',
    () => setDoc(doc(as('u_subfac', 'sub@a.kr'), 'counters', 'alpha_c1_2026'), { seq: 1 })],

  // ── R062 시작 번호 이어받기 (counters — 관리자만·전진만) ──
  // "전진만"이 불변식이다 — 되돌리기가 번호 중복의 유일한 경로라 관리자도 내릴 수 없다.
  ['SN1', 'allow', '관리자가 새 카운터를 시작번호 47로 생성 (수기 대장 이어받기 — 다음 발급 48)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'counters', 'alpha_OUTBOUND_2026'), { seq: 47 })],
  ['SN2', 'deny', '★일반 직원이 시작번호 47로 생성 (관리자 전용)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_OUTBOUND_2026'), { seq: 47 })],
  ['SN3', 'allow', '관리자가 발급 진행 중 카운터(seq:5)를 47로 올림 (기존 문서 번호는 불변)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'counters', 'alpha_r62_2026'), { seq: 47 })],
  ['SN4', 'deny', '★관리자가 카운터(seq:5)를 3으로 되돌림 (번호 중복 경로 차단)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'counters', 'alpha_r62_2026'), { seq: 3 })],
  ['SN5', 'deny', '★관리자가 같은 값(5)으로 덮어씀 (전진이 아니다)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'counters', 'alpha_r62_2026'), { seq: 5 })],
  ['SN6', 'deny', "★관리자가 문자열 시작번호('47') (is int 검사 — 문자열 비교는 대소가 왜곡된다)",
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'counters', 'alpha_OUTBOUND_2026'), { seq: '47' })],
  ['SN7', 'deny', '★관리자가 시작번호 0으로 생성 (1 이상만 — seq 불변식 보존)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'counters', 'alpha_OUTBOUND_2026'), { seq: 0 })],
  ['SN8', 'allow', '일반 직원이 진행 중 카운터(seq:5)를 +1 채번 (기존 채번 경로 무영향)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'counters', 'alpha_r62_2026'), { seq: 6 })],

  // ── ER-032 기안번호 예약 — 번호는 카운터 +1 과 **같은 쓰기에서만** 문서에 붙는다 ──
  // 화면(draftReserve.reserveDraftNo)은 트랜잭션 하나로 카운터와 문서를 쓴다. 여기서는 같은 모양을 일괄 쓰기로 보낸다
  //   (규칙에서 두 쓰기는 똑같이 한 요청 — getAfter 가 카운터의 새 값을 본다).
  ['DR-1', 'allow', '기안자가 자기 작성중 문서에 다음 번호(24)를 카운터 +1 과 함께 예약 (상태는 작성중 그대로)',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_draft', 'alpha_c6_2026', 24, { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-2', 'allow', '외부발송 초안에 시설 단일 번호 예약 (카운터가 없으면 1번으로 생성)',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_out_draft', 'alpha_OUTBOUND_2026', 1, { draftNo: '예시빌리지-1', docNoCategory: 'OUTBOUND', docNoSeq: 1, docNoYear: 2026 })],
  ['DR-3', 'allow', '예약된 문서 임시저장 (제목 수정) — 회귀: 예약 뒤에도 고쳐 쓸 수 있다',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_reserved'), { title: '고친 제목', updatedAt: new Date() })],
  ['DR-4', 'deny', '★옛 모양 — 카운터 없이 상신 쓰기에서 번호를 처음 붙이기 (번호를 멋대로 적어 넣는 경로)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { status: '결재중', draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-4b', 'deny', '★옛 모양 — 외부발송도 상신 쓰기에서 번호를 처음 붙이기는 거부',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_draft'), { status: '결재중', draftNo: '예시빌리지-1', docNoCategory: 'OUTBOUND', docNoSeq: 1, docNoYear: 2026 })],
  ['DR-5', 'deny', '★카운터를 올리지 않고 작성중 문서에 번호만 붙이기',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-6', 'deny', '★카운터는 24로 올리고 문서에는 25 (연번 불일치)',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_draft', 'alpha_c6_2026', 24, { draftNo: '조직지원-25', docNoCategory: 'c6', docNoSeq: 25, docNoYear: 2026 })],
  ['DR-6b', 'deny', '★연번(docNoSeq)은 24인데 기안번호 글자는 99',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_draft', 'alpha_c6_2026', 24, { draftNo: '조직지원-99', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-7', 'deny', '★이미 나간 번호(카운터 현재값 23)를 카운터를 안 올리고 가져가기 (중복 번호)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { draftNo: '조직지원-23', docNoCategory: 'c6', docNoSeq: 23, docNoYear: 2026 })],
  ['DR-8', 'deny', '★예약된 번호 바꾸기 — 카운터를 올려도 이미 번호가 있으면 불가',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_reserved', 'alpha_c6_2026', 24, { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-8b', 'deny', '★예약된 문서의 연번(docNoSeq)만 바꾸기 (기안번호 글자는 그대로)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_reserved'), { docNoSeq: 99 })],
  ['DR-9', 'deny', '★남이 기안한 작성중 문서에 번호 예약 (같은 시설 관리자)',
    () => reserveBatch('u_admin', 'admin@a.kr', 'alpha_draft', 'alpha_c6_2026', 24, { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-10', 'deny', '★결재중 문서(번호 없음)에 번호 예약 — 작성중에서만',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_nonum_review', 'alpha_c6_2026', 24, { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-11', 'deny', '★다른 시설 사용자가 이 시설 문서에 번호 예약',
    () => reserveBatch('u_otherfac', 'other@b.kr', 'alpha_draft', 'alpha_c6_2026', 24, { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })],
  ['DR-12', 'deny', '★예약하면서 바로 결재중으로 (예약 쓰기는 작성중 그대로여야 한다)',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_draft', 'alpha_c6_2026', 24, { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026, status: '결재중' })],
  ['DR-13', 'deny', '★내부문서가 외부발송 카운터(OUTBOUND) 번호를 가져가기',
    () => reserveBatch('u_active', 'active@a.kr', 'alpha_draft', 'alpha_OUTBOUND_2026', 1, { draftNo: '조직지원-1', docNoCategory: 'OUTBOUND', docNoSeq: 1, docNoYear: 2026 })],
  ['DR-14', 'deny', '★예약된 번호 지우기 (지운 뒤 삭제해 결번을 만드는 경로)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_reserved'), { draftNo: '' })],
  ['DR-15', 'deny', '★예약된(상신 전) 문서 삭제 — 번호를 받았으므로 삭제 대신 취소 (사용자 승인 2026-10-26)',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_reserved'))],
  ['DR-16', 'allow', '예약된(상신 전) 문서를 사유와 함께 취소 — 안 쓰기로 한 번호는 취소로 남는다',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_reserved'), { status: '취소', cancelReason: '상신 중 창이 닫혀 다시 작성' })],

  // ── R065(F-3) 결재 우회 차단 — 규칙 2조건 (①기안자≠승인자 ②현재 단계 담당자만) ──
  // 대결(대리 결재)은 lastDelegatedBy 에 "본인 이메일"이 규칙 검증으로 남을 때만 통과한다
  //   = 차례 밖 승인이 불가능해지는 게 아니라 **반드시 실명이 남는다** (감사 대응, 완료 기준 12).
  // ⚠️ 케이스 순서 의존: F3-5가 alpha_f3a 의 차례를 review→review2 로 전진시키고, F3-6이 완결시킨다.
  //   deny 케이스(F3-2·3·4)는 반드시 그 앞에 있어야 한다 (차례가 바뀌면 다른 이유로 막혀 검사가 가려진다).
  ['F3-1', 'deny', '★결재권자가 자기가 기안한 문서를 승인 (자기 결재 — 조건 ①)',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3self'),
      { status: '완결', approvedCount: 1 })],
  ['F3-2', 'deny', '★차례가 아닌 결재권자가 승인 (지금 차례는 review@a.kr — 조건 ②)',
    () => updateDoc(doc(as('u_reviewer2', 'review2@a.kr'), 'documents', 'alpha_f3a'),
      { status: '완결', approvedCount: 1 })],
  ['F3-3', 'deny', '★차례가 아닌 결재권자가 대결 명의를 남의 이름으로 위조 (lastDelegatedBy ≠ 본인)',
    () => updateDoc(doc(as('u_reviewer2', 'review2@a.kr'), 'documents', 'alpha_f3a'),
      { status: '완결', approvedCount: 1, lastDelegatedBy: 'review@a.kr' })],
  ['F3-4', 'deny', '★차례가 아닌 결재권자가 반려 (반려도 같은 문장을 지난다)',
    () => updateDoc(doc(as('u_reviewer2', 'review2@a.kr'), 'documents', 'alpha_f3a'),
      { status: '작성중', approvedCount: 0 })],
  ['F3-5', 'allow', '현재 차례 결재권자의 중간 승인 (차례가 review2 로 전진)',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a'),
      { status: '결재중', approvedCount: 1, currentApproverEmail: 'review2@a.kr', lastDelegatedBy: '' })],
  ['F3-6', 'allow', '대결 — 차례(review2)가 부재라 다른 결재권자가 본인 명의(lastDelegatedBy)로 최종 승인',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a'),
      { status: '완결', approvedCount: 2, currentApproverEmail: '', lastDelegatedBy: 'review@a.kr' })],
  // ER-022 감사 기록 — 본인 명의로만 쓰고, 한 번 쌓이면 고치거나 지울 수 없다
  ['AU-1', 'allow', '결재 감사 기록 남기기 (본인 명의·같은 시설)',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a', 'auditLog', 'log1'),
      { at: new Date(), facilityId: 'alpha', by: 'review@a.kr', action: '승인', result: 'ok' })],
  ['AU-2', 'deny', '★남의 이름으로 감사 기록 심기 (by ≠ 본인)',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a', 'auditLog', 'log2'),
      { at: new Date(), facilityId: 'alpha', by: 'review2@a.kr', action: '승인', result: 'ok' })],
  ['AU-3', 'deny', '★다른 시설 감사 기록 쓰기',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a', 'auditLog', 'log3'),
      { at: new Date(), facilityId: 'beta', by: 'review@a.kr', action: '승인', result: 'ok' })],
  ['AU-4', 'deny', '★이미 쌓인 감사 기록 수정 — 고칠 수 있는 기록은 근거가 되지 못한다',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a', 'auditLog', 'log1'),
      { result: 'denied' })],
  ['AU-5', 'deny', '★이미 쌓인 감사 기록 삭제',
    () => deleteDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a', 'auditLog', 'log1'))],
  // ER-026 — 처리 기록 화면은 목록 조회다. 규칙이 문서마다의 facilityId 를 보므로
  //   조회에 시설 조건이 없으면 규칙이 증명할 수 없어 통째로 거부된다 (화면에는 "기록 없음"으로 보였다).
  ['AU-6', 'deny', '처리 기록 목록 조회 — 시설 조건 없이 (예전 화면의 조회 방식 = 거부돼 "기록 없음"으로 보임)',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'documents', 'alpha_1', 'auditLog', 'l1'),
        { at: new Date(), facilityId: 'alpha', by: 'recv@a.kr', action: '승인', result: 'ok' }))
      return getDocs(collection(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_1', 'auditLog'))
    }],
  ['AU-7', 'allow', '처리 기록 목록 조회 — 시설 조건을 붙이면 통과 (고친 화면의 조회 방식)',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'documents', 'alpha_1', 'auditLog', 'l1'),
        { at: new Date(), facilityId: 'alpha', by: 'recv@a.kr', action: '승인', result: 'ok' }))
      return getDocs(query(collection(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_1', 'auditLog'), where('facilityId', '==', 'alpha')))
    }],
  ['AU-8', 'deny', '★다른 시설 직원이 처리 기록 목록 조회',
    () => getDocs(query(collection(as('u_otherfac', 'other@b.kr'), 'documents', 'alpha_1', 'auditLog'), where('facilityId', '==', 'alpha')))],
  // R089 결재 색인 조회 — 내 문서함이 새로 던지는 조회 모양이 규칙에 막히지 않는가 (막히면 목록이 조용히 빈다)
  ['IX-1', 'allow', '결재권자: 수신 공문 "지금 내 차례" 조회 (시설 + currentApproverEmail in)',
    () => getDocs(query(collection(as('u_reviewer', 'review@a.kr'), 'documents'),
      where('facilityId', '==', 'alpha'), where('currentApproverEmail', 'in', ['review@a.kr', 'review2@a.kr'])))],
  ['IX-2', 'allow', '결재권자: 내부문서 "지금 내 차례" 조회 (시설 + 유형 + currentApproverEmail in)',
    () => getDocs(query(collection(as('u_reviewer', 'review@a.kr'), 'documents'),
      where('facilityId', '==', 'alpha'), where('docType', '==', 'internal'), where('currentApproverEmail', 'in', ['review@a.kr'])))],
  ['IX-3', 'allow', '결재권자: 「내가 결재한 문서」 조회 (시설 + approverEmails 포함 + 기간)',
    () => getDocs(query(collection(as('u_reviewer', 'review@a.kr'), 'documents'),
      where('facilityId', '==', 'alpha'), where('approverEmails', 'array-contains', 'review@a.kr'),
      where('lastApprovedAt', '>=', new Date('2026-01-01'))))],
  ['IX-4', 'allow', '접수담당: 수신 공문 "지금 내 차례" 조회',
    () => getDocs(query(collection(as('u_receiver', 'recv@a.kr'), 'documents'),
      where('facilityId', '==', 'alpha'), where('currentApproverEmail', 'in', ['recv@a.kr'])))],
  ['IX-5', 'deny', '★다른 시설 직원이 이 시설의 「내가 결재한 문서」 조회',
    () => getDocs(query(collection(as('u_otherfac', 'other@b.kr'), 'documents'),
      where('facilityId', '==', 'alpha'), where('approverEmails', 'array-contains', 'other@b.kr')))],
  // R090 결재본 보관 표시 — 같은 시설 직원이 본인 명의로, 지울 수 없음
  ['PA-1', 'allow', '결재자가 결재본 보관 표시 남기기 (본인 명의·같은 시설)',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'pdfArchives', 'alpha_1'),
      { docId: 'alpha_1', facilityId: 'alpha', approvalCopyAt: new Date(), approvalCopyBy: 'review@a.kr', updatedBy: 'review@a.kr' })],
  ['PA-2', 'deny', '★남의 이름으로 보관 표시',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'pdfArchives', 'alpha_1'),
      { docId: 'alpha_1', facilityId: 'alpha', updatedBy: 'admin@a.kr' })],
  ['PA-3', 'deny', '★다른 시설에 보관 표시',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'pdfArchives', 'gamma_1'),
      { docId: 'gamma_1', facilityId: 'gamma', updatedBy: 'review@a.kr' })],
  ['PA-4', 'deny', '★보관 표시 삭제',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'pdfArchives', 'alpha_1'),
        { docId: 'alpha_1', facilityId: 'alpha', updatedBy: 'admin@a.kr' }))
      return deleteDoc(doc(as('u_admin', 'admin@a.kr'), 'pdfArchives', 'alpha_1'))
    }],
  ['PA-5', 'allow', '관리자가 시설의 보관 표시 목록 조회 (일괄 보관이 건너뛸 문서 확인)',
    () => getDocs(query(collection(as('u_admin', 'admin@a.kr'), 'pdfArchives'), where('facilityId', '==', 'alpha')))],
  ['PA-6', 'deny', '★미승인 계정이 보관 표시',
    () => setDoc(doc(as('u_pending', 'pending@a.kr'), 'pdfArchives', 'alpha_1'),
      { docId: 'alpha_1', facilityId: 'alpha', updatedBy: 'pending@a.kr' })],
  // ER-026 소급 결재 허용 — 관리자만, 문서 하나씩, 사유 필수, 지울 수 없음
  ['BG-1', 'allow', '관리자가 문서 하나에 소급 결재 허용 (사유 포함)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'backdateGrants', 'alpha_1'),
      { docId: 'alpha_1', facilityId: 'alpha', active: true, reason: '시스템 오류 복구', updatedBy: 'admin@a.kr' })],
  ['BG-2', 'deny', '★결재권자(관리자 아님)가 스스로 소급 결재 허용',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'backdateGrants', 'alpha_1'),
      { docId: 'alpha_1', facilityId: 'alpha', active: true, reason: '셀프 허용', updatedBy: 'review@a.kr' })],
  ['BG-3', 'deny', '★사유 없이 허용',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'backdateGrants', 'alpha_1'),
      { docId: 'alpha_1', facilityId: 'alpha', active: true, reason: '', updatedBy: 'admin@a.kr' })],
  ['BG-4', 'deny', '★다른 시설 문서에 허용',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'backdateGrants', 'gamma_1'),
      { docId: 'gamma_1', facilityId: 'beta', active: true, reason: '타시설', updatedBy: 'admin@a.kr' })],
  ['BG-5', 'deny', '★허용 기록 삭제 (해제는 active:false 로만)',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'backdateGrants', 'alpha_1'),
        { docId: 'alpha_1', facilityId: 'alpha', active: true, reason: 'x', updatedBy: 'admin@a.kr' }))
      return deleteDoc(doc(as('u_admin', 'admin@a.kr'), 'backdateGrants', 'alpha_1'))
    }],
  ['BG-6', 'allow', '결재권자가 허용 여부 확인 (허용 기록이 없는 문서도 조회 가능해야 화면이 멈추지 않는다)',
    () => getDoc(doc(as('u_reviewer', 'review@a.kr'), 'backdateGrants', 'alpha_1'))],
  ['BG-7', 'allow', '관리자가 허용 해제 (active:false)',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'backdateGrants', 'alpha_1'),
        { docId: 'alpha_1', facilityId: 'alpha', active: true, reason: 'x', updatedBy: 'admin@a.kr' }))
      return setDoc(doc(as('u_admin', 'admin@a.kr'), 'backdateGrants', 'alpha_1'), { active: false, updatedBy: 'admin@a.kr' }, { merge: true })
    }],
  // 대결(대리 결재)이 **외부발송에도** 적용되는지 — 결재 문장은 internal·outbound 공용이다
  ['F3-10', 'deny', '★외부발송: 차례가 아닌 결재권자가 대결 명의 없이 승인',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3out'),
      { status: '완결', approvedCount: 2, currentApproverEmail: '' })],
  ['F3-11', 'allow', '외부발송: 부재 중인 차례(review2)를 대신해 본인 명의(lastDelegatedBy)로 대결 승인',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3out'),
      { status: '완결', approvedCount: 2, currentApproverEmail: '', lastDelegatedBy: 'review@a.kr' })],
  ['F3-8', 'deny', '★ER-021 낡은 화면이 승인 수를 되돌리는 쓰기 (approvedCount 2 → 1) — 결재가 지워지는 경로',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3stale'),
      { status: '결재중', approvedCount: 1, currentApproverEmail: 'review2@a.kr', lastDelegatedBy: '' })],
  ['F3-9', 'allow', 'ER-021 정상 승인 — 승인 수가 늘어나는 쓰기는 그대로 통과',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3stale'),
      { status: '결재중', approvedCount: 3, currentApproverEmail: 'review2@a.kr', lastDelegatedBy: '' })],
  ['F3-7', 'deny', '★currentApproverEmail 없는 옛 결재중 문서 승인 — 안전한 쪽으로 실패 (대결 명의 기록 없이는 불가)',
    () => updateDoc(doc(as('u_reviewer2', 'review2@a.kr'), 'documents', 'alpha_f3old'),
      { status: '완결', approvedCount: 1 })],

  // ── T035a 기안자 회수(결재중 → 작성중) + 내부문서 삭제 구멍 차단 ──
  // ⚠️ 시설 ID는 반드시 소문자('alpha')로 쓴다. 대문자 시설ID로 시험하면 다른 조건이 먼저 막아
  //    권한 로직의 구멍이 가려진다(= 통과했는데 실은 검사되지 않은 상태).
  ['W1', 'allow', '기안자가 approvedCount:0 인 결재중 문서를 회수 (결재중 → 작성중, 번호 유지)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall0'), { status: '작성중' })],
  ['W2', 'deny', '★1명이라도 승인한 문서(approvedCount:1) 회수 — 반려를 받아야 한다',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall1'), { status: '작성중' })],
  // ★음성 대조로 확인: W2 는 "저장된 값" 검사가 아니라 request 쪽 검사로도 막힌다(부분 갱신이라 1이 남는다).
  //   저장된 값 검사(resource.data.approvedCount == 0)를 실제로 짚는 것은 아래 위조 시험이다.
  ['W2b', 'deny', '★승인된 문서를 회수하면서 approvedCount 를 0으로 위조 (저장된 값 검사를 짚는 시험)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall1'), { status: '작성중', approvedCount: 0 })],
  ['W3', 'deny', '★approvedCount 필드가 없는 옛 결재중 문서 회수 (기본값 처리하면 승인된 옛 문서가 열린다)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_review'), { status: '작성중' })],
  ['W4', 'deny', '★회수하면서 기안번호(draftNo) 변경 — 번호 유지가 회수의 핵심',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall0'), { status: '작성중', draftNo: '2026-9999' })],
  ['W4b', 'deny', '★회수하면서 approvedCount 를 올려 쓰기',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall0'), { status: '작성중', approvedCount: 1 })],
  // 접수담당(receiver)은 결재자가 아니므로 결재자 반려 경로(isReviewer)로도 통과하지 못한다.
  ['W5', 'deny', '★남이 기안한 문서를 회수 (같은 시설 접수담당)',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_recall0'), { status: '작성중' })],
  ['W6', 'deny', '★회수 경로로 완결 직행 (도착 상태는 작성중 한 칸뿐)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall0'), { status: '완결' })],
  ['W7', 'deny', '★관리자가 결재중 내부문서 삭제 (결번 방지 — 구멍 차단 확인)',
    () => deleteDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_review'))],
  ['W7b', 'deny', '★접수담당이 결재중 내부문서 삭제 (같은 구멍, 다른 역할)',
    () => deleteDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_review'))],
  ['W8', 'allow', '접수담당이 수신 공문(docType:inbound) 삭제 — 회귀: 수신 삭제 동작 무변경',
    () => deleteDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_inbound2'))],
  ['W9', 'allow', '기안자가 자기 작성중 내부문서 삭제 — 회귀: 기존 초안 삭제 유지',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'))],

  // ── T036a 취소 상태 신설 + 번호 받은 문서 삭제 금지 ──
  // ⚠️ 시설 ID는 반드시 소문자('alpha')로 쓴다. 대문자 시설ID로 시험하면 다른 조건이 먼저 막아
  //    권한 로직의 구멍이 가려진다(= 통과했는데 실은 검사되지 않은 상태).
  ['C1', 'allow', '기안자가 번호 있는 작성중 문서를 사유와 함께 취소 (작성중 → 취소)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_numbered'), { status: '취소', cancelReason: '중복 기안이라 사용하지 않음' })],
  ['C2', 'deny', '★사유 없이 취소 (cancelReason 필드 자체가 없음)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_numbered'), { status: '취소' })],
  ['C3', 'deny', '★사유가 빈 문자열로 취소 (size() > 0 을 짚는 시험)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_numbered'), { status: '취소', cancelReason: '' })],
  ['C4', 'deny', '★번호 없는 순수 초안을 취소 (그건 삭제하면 된다 — 결번이 안 생긴다)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { status: '취소', cancelReason: '안 쓰기로 함' })],
  ['C5', 'deny', '★결재중 문서를 바로 취소 (먼저 회수해야 한다)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall0'), { status: '취소', cancelReason: '안 쓰기로 함' })],
  ['C6', 'deny', '★취소하면서 기안번호(draftNo) 변경 — 번호 보존이 취소의 전제',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_numbered'), { status: '취소', cancelReason: '중복', draftNo: '2026-9999' })],
  ['C7', 'deny', '★남의 문서를 취소 (같은 시설 접수담당)',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_numbered'), { status: '취소', cancelReason: '중복' })],
  ['C8', 'deny', '★취소된 문서를 다시 작성중으로 되돌리기 (취소는 되돌릴 수 없다)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_cancelled'), { status: '작성중' })],
  ['C9', 'deny', '★취소된 문서 삭제 (취소는 삭제의 대체재 — 지울 수 있으면 의미가 없다)',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_cancelled'))],
  ['C10', 'deny', '★번호 있는 작성중 문서 삭제 — 결번 0 (이번 개정의 핵심)',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_numbered'))],
  // C10 을 우회하는 유일한 경로: 번호를 지워서 "순수 초안"으로 위장한 뒤 삭제하는 2단계.
  //   1단계(번호 지우기)가 막히므로 2단계에 도달할 수 없다.
  ['C10b', 'deny', '★삭제하려고 기안번호를 먼저 지우기 (C10 우회 경로 차단 확인)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_numbered'), { draftNo: '' })],
  ['C11', 'allow', '번호 없는 순수 초안 삭제 — 회귀: draftNo 조건 추가로 죽지 않았는지 (W9 와 같은 경로, 취소 세트 안에서 재확인)',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'))],
  ['C12', 'allow', '접수담당이 수신 공문 삭제 — 회귀: 수신 삭제 동작 무변경 (W8 와 같은 경로)',
    () => deleteDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_inbound2'))],
  // 취소 문서를 건드릴 수 있는 나머지 경로(결재자)도 실제로 막히는지 확인한다.
  //   결재자 문장은 시작 상태 '결재중'을 요구하므로 새로 막을 것은 없다 — 확인만 한다.
  ['C13', 'deny', '★결재자가 취소된 문서를 완결 처리 (취소 문서는 결재자도 못 건드린다)',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_cancelled'), { status: '완결' })],

  // ── T036b 취소 문서의 본문(content/main) 보존 ──
  // 부모는 얼었는데 본문만 열려 있으면 번호·사유는 그대로인 채 내용만 갈아끼울 수 있어
  // "그 번호가 무엇이었는지"를 감사에서 증명할 수 없다 → 완결과 같은 수준으로 닫는다.
  // 읽기는 열어 둔다 — 감사에서 취소 문서의 본문을 읽어야 한다.
  ['N1', 'deny', '★기안자가 취소 문서의 본문 쓰기 (이번 개정의 핵심)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_cancelled', 'content', 'main'), { body: '취소 후 갈아끼운 본문' })],
  ['N2', 'deny', '★결재자가 취소 문서의 본문 쓰기 (역할이 달라도 같다)',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_cancelled', 'content', 'main'), { body: '결재자가 갈아끼운 본문' })],
  ['N3', 'allow', '취소 문서의 본문 읽기 — 감사 열람 (read 는 건드리지 않는다)',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_cancelled', 'content', 'main'))],
  ['N4', 'allow', '기안자가 작성중 문서의 본문 쓰기 — 회귀: 임시저장(Draft.vue writeContent)이 죽으면 안 된다',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft', 'content', 'main'), { body: '임시저장 본문' })],
  ['N5', 'allow', '기안자가 결재중 문서의 본문 쓰기 — 기존 동작 그대로 유지 (이번 개정으로 바뀌면 안 된다)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_review', 'content', 'main'), { body: '결재중 본문' })],
  ['N6', 'deny', '완결 문서의 본문 쓰기 — 회귀: 기존 보존 규칙(T10) 유지',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_done', 'content', 'main'), { body: '완결 후 갈아끼운 본문' })],

  // ── 검색 화면(Search.vue)이 실제로 던지는 쿼리를 역할별로 그대로 재현 ──
  // 목록 쿼리는 문서 하나 조회와 규칙 평가 방식이 다르다(Q1~Q4 주석 참조).
  // 화면이 역할에 따라 쿼리를 갈아 끼우므로, 역할마다 그 쿼리가 실제로 통과하는지 따로 확인해야 한다.
  // 여기서 막히면 화면에는 "검색 중 오류가 발생했습니다"만 뜨고 원인이 드러나지 않는다.
  ['S1', 'allow', '관리자의 검색 쿼리 (시설 전체)',
    () => getDocs(query(collection(as('u_admin', 'admin@a.kr'), 'documents'), where('facilityId', '==', 'alpha')))],
  ['S2', 'allow', '결재자(reviewer)의 검색 쿼리 (시설 전체)',
    () => getDocs(query(collection(as('u_reviewer', 'review@a.kr'), 'documents'), where('facilityId', '==', 'alpha')))],
  ['S3', 'allow', '슈퍼관리자의 검색 쿼리 (시설 전체)',
    () => getDocs(query(collection(as('u_super', 'super@a.kr'), 'documents'), where('facilityId', '==', 'alpha')))],
  ['S4', 'allow', '일반 직원의 검색 쿼리 — 자기에게 배정된 문서 (화면의 기본 경로)',
    () => getDocs(query(collection(as('u_active', 'active@a.kr'), 'documents'),
      where('assigneeEmail', '==', 'active@a.kr'), where('facilityId', '==', 'alpha')))],
  ['S5', 'allow', '일반 직원의 내부문서 보강 쿼리 — 자기가 기안한 문서 (배정 쿼리로는 안 잡힌다)',
    () => getDocs(query(collection(as('u_active', 'active@a.kr'), 'documents'),
      where('facilityId', '==', 'alpha'), where('docType', '==', 'internal'), where('drafterEmail', '==', 'active@a.kr')))],
  ['S6', 'deny', '★일반 직원이 시설 전체 문서 쿼리 — 화면이 역할 분기를 빠뜨리면 여기로 떨어진다',
    () => getDocs(query(collection(as('u_active', 'active@a.kr'), 'documents'), where('facilityId', '==', 'alpha')))],
  ['S7', 'deny', '★일반 직원이 남이 기안한 내부문서를 골라 쿼리 (보강 쿼리의 drafterEmail 을 바꿔치기)',
    () => getDocs(query(collection(as('u_active', 'active@a.kr'), 'documents'),
      where('facilityId', '==', 'alpha'), where('docType', '==', 'internal'), where('drafterEmail', '==', 'admin@a.kr')))],
  ['S8', 'deny', '★타 시설 사용자가 alpha 문서 목록 쿼리 (시설 격리 — 목록 경로)',
    () => getDocs(query(collection(as('u_otherfac', 'other@b.kr'), 'documents'), where('facilityId', '==', 'alpha')))],

  // ── R030 개인 서명·도장 이미지 (signatures/{uid}) ──
  // 문서 ID 가 uid 다 = 경로만으로 소유자가 정해진다. 남의 서명을 쓸 수 있으면 그것이 곧 결재 위조다.
  ['G1', 'allow', '본인이 자기 서명 등록',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_active'),
      { facilityId: 'alpha', image: 'data:image/png;base64,AAAA', name: '활성직원' })],
  ['G2', 'allow', '같은 시설 사람이 남의 서명 조회 — 인쇄물 결재란에 함께 찍힌다',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_reviewer'))],
  ['G3', 'allow', '아직 등록하지 않은 서명 조회 (없음 확인이 오류가 되면 안 된다)',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_admin'))],
  ['G4', 'allow', '본인이 자기 서명 삭제',
    () => deleteDoc(doc(as('u_reviewer', 'review@a.kr'), 'signatures', 'u_reviewer'))],
  ['G5', 'deny', '★남의 서명을 등록·교체 (결재 위조 경로)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_reviewer'),
      { facilityId: 'alpha', image: 'data:image/png;base64,EVIL', name: '위조' })],
  ['G6', 'deny', '★남의 서명 삭제',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_reviewer'))],
  ['G7', 'deny', '★타 시설 사람의 서명 조회 (시설 격리)',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_otherfac'))],
  ['G8', 'deny', '★미승인 계정이 서명 등록',
    () => setDoc(doc(as('u_attacker', 'attack@a.kr'), 'signatures', 'u_attacker'),
      { facilityId: 'alpha', image: 'data:image/png;base64,AAAA', name: '침입자' })],
  ['G9', 'deny', '★자기 서명을 다른 시설 소속으로 심기 (남의 시설 인쇄물에 노출)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_active'),
      { facilityId: 'beta', image: 'data:image/png;base64,AAAA', name: '활성직원' })],
  ['G10', 'deny', '★한도를 넘는 이미지 (Firestore 문서 1MB 한도에 걸려 저장이 통째로 실패한다)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_active'),
      { facilityId: 'alpha', image: 'x'.repeat(300001), name: '활성직원' })],
  ['G11', 'deny', '★빈 이미지로 등록 (결재란에 아무것도 안 찍히는 값)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'signatures', 'u_active'),
      { facilityId: 'alpha', image: '', name: '활성직원' })],

  // ── R048 공문서 머리 로고 (settings/orgInfo 의 logoImage · corpLogoImage) ──
  // 로고는 orgInfo 문서 안에 data URL 로 들어간다. 한도를 넘기면 Firestore 문서 1MB 한도에 걸려
  // 로고뿐 아니라 **기관 정보 저장 전체**가 실패한다 → 규칙에서 막는다.
  ['H1', 'allow', '관리자가 정상 크기 로고 저장 (시설 설정)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'),
      { name: '테스트', logoImage: 'x'.repeat(50000), corpLogoImage: 'y'.repeat(20000) })],
  ['H2', 'deny', '★한도를 넘는 시설 로고 (기관 정보 저장 전체가 실패하는 값)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'),
      { name: '테스트', logoImage: 'x'.repeat(250001) })],
  ['H3', 'deny', '★한도를 넘는 법인 로고 (두 필드 중 한쪽만 검사하는 실수 방지)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'),
      { name: '테스트', corpLogoImage: 'y'.repeat(250001) })],
  ['H4', 'allow', '로고를 아예 안 쓰는 시설의 기관 정보 저장 (한도 검사가 발목 잡지 않아야 함)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'),
      { name: '테스트', orgAddress: '예시도 예시시' })],
  ['H5', 'deny', '★전역 settings/orgInfo 로 우회한 초대형 로고 (allow 는 OR 로 합쳐진다 — P7)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'settings', 'orgInfo'),
      { isInitialized: true, name: '테스트', logoImage: 'x'.repeat(250001) })],
  ['H6', 'deny', '로고만 정상이어도 권한 없는 사용자는 설정을 못 쓴다 (한도 검사가 권한을 대체하지 않음)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'),
      { name: '탈취', logoImage: 'x'.repeat(1000) })],

  // ── T023 제휴기관 격리 (완료기준 T9) ──
  // 화면에서 감추는 것만으로는 실효가 없다 — 규칙이 실제로 막는지 여기서 확인한다.
  // 이 항목들은 위 시드의 facilities 문서에 의존한다 (없으면 전부 조용히 통과한다).
  ['J1', 'deny', '★중앙관리자가 제휴기관 문서 열람 (우리 법인 시설이 아니다 — T9 의 핵심)',
    () => getDoc(doc(as('u_super', 'super@a.kr'), 'documents', 'gamma_1'))],
  ['J2', 'allow', '중앙관리자가 비제휴 타시설 문서 열람 (격리가 정상 업무를 막지 않는지)',
    () => getDoc(doc(as('u_super', 'super@a.kr'), 'documents', 'beta_1'))],
  ['J3', 'deny', '★중앙관리자가 제휴기관 문서 수정',
    () => updateDoc(doc(as('u_super', 'super@a.kr'), 'documents', 'gamma_1'), { title: '변경' })],
  ['J4', 'deny', '★제휴기관 직원이 우리 시설 문서 열람 (반대 방향 격리)',
    () => getDoc(doc(as('u_partner', 'partner@c.kr'), 'documents', 'alpha_1'))],

  // ── v2.1 배치 ① — 외부발송(outbound) 생명주기 (O) ──
  ['O1', 'allow', '직원이 외부발송 초안 생성 (docType outbound + docForm official 짝)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_new_out'),
      { facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '작성중',
        drafterEmail: 'active@a.kr', title: '새 외부발송', recipients: ['시청'], refs: [] })],
  ['O2', 'deny', '★유형-서식 짝 위반 — outbound 인데 docForm draft 로 생성',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_bad_out'),
      { facilityId: 'alpha', docType: 'outbound', docForm: 'draft', status: '작성중',
        drafterEmail: 'active@a.kr', title: '짝 위반' })],
  // ER-032 — 번호는 상신 전에 예약된다(DR-2). 상신 쓰기는 예약된 번호를 그대로 둔다 (처음 붙이는 옛 모양은 DR-4 가 거부 확인)
  ['O3', 'allow', '기안자가 외부발송 상신 (작성중 → 결재중, 예약된 번호 그대로)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_reserved'),
      { status: '결재중', draftNo: '예시빌리지-7' })],
  ['O4', 'allow', '기안자가 완결된 외부발송을 발송 처리 (완결 → 발송완료, offline)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료', sendMethod: 'offline', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['O5', 'allow', '관리자가 완결된 외부발송을 발송 처리 (발송 담당)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료', sendMethod: 'offline', sentAt: new Date(), sentBy: 'admin@a.kr' })],
  ['O6', 'deny', '★기안자·관리자가 아닌 검토자가 발송 처리',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료', sendMethod: 'offline', sentAt: new Date(), sentBy: 'review@a.kr' })],
  ['O7', 'deny', '★완결 전(작성중) 문서를 곧장 발송완료로',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_draft'),
      { status: '발송완료', sendMethod: 'offline', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['O8', 'deny', '★발송 방식·일시 없이 발송완료로 (대장 성립 요건)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료' })],
  ['O9', 'deny', '★발송완료 문서를 완결로 되돌리기 (종료 상태 불변)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_sent'),
      { status: '완결' })],
  ['O10', 'deny', '★타시설 직원이 외부발송 문서 열람 (격리)',
    () => getDoc(doc(as('u_otherfac', 'other@b.kr'), 'documents', 'alpha_out_done'))],
  ['O11', 'deny', '★수신 담당자가 outbound 문서를 수신 전용 문장으로 수정 (배제 확인)',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_out_done'),
      { title: '수신 경로로 변조' })],
  ['O12', 'allow', '관리자가 직인(stampImage) 정상 크기 저장',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'),
      { stampImage: 'x'.repeat(1000) }, { merge: true })],
  ['O13', 'deny', '★직인 250KB 초과 저장 (문서 1MB 한도 보호)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'),
      { stampImage: 'x'.repeat(250000) }, { merge: true })],

  // ── v2.1 배치 ④ — 외부발송 사후관리 (반송·재발송·취소) ──
  ['O14', 'allow', '기안자가 발송완료 문서를 반송 처리 (사유 있음)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_sent'),
      { status: '반송', returnReason: '수취 거부' })],
  ['O15', 'deny', '★반송 사유 없이 반송 처리 (대장 설명 불가)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_sent'),
      { status: '반송' })],
  ['O16', 'allow', '반송 문서를 재발송 (반송 → 발송완료, 발송정보 갱신)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_returned'),
      { status: '발송완료', sendMethod: 'offline', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['O17', 'allow', '반송 문서를 취소 (반송 → 취소, 사유 있음)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_returned'),
      { status: '취소', cancelReason: '재발송 안 함' })],
  ['O18', 'deny', '★반송 취소에 사유 없음',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_returned'),
      { status: '취소' })],
  ['O19', 'deny', '★발송완료를 곧장 취소 (반송을 거치지 않은 전이는 없음)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_sent'),
      { status: '취소', cancelReason: 'x' })],
  ['O20', 'deny', '★관계없는 검토자가 반송 처리 (기안자·admin 만)',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_out_sent'),
      { status: '반송', returnReason: 'x' })],

  // ── v2.1 배치 ⑤ — 이메일 발송 기록(R006) + 첨부 기록(R057) ──
  ['O21', 'allow', '이메일 발송 처리 (받는 주소 기록 있음)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료', sendMethod: 'email', sentEmailTo: 'office@agency.go.kr', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['O22', 'deny', '★이메일 발송인데 받는 주소 없음 (대장 성립 요건)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료', sendMethod: 'email', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['O23', 'allow', '반송 문서를 이메일로 재발송 (받는 주소 기록 있음)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_returned'),
      { status: '발송완료', sendMethod: 'email', sentEmailTo: 'office@agency.go.kr', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['O24', 'deny', '★이메일 재발송인데 받는 주소 없음',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_returned'),
      { status: '발송완료', sendMethod: 'email', sentAt: new Date(), sentBy: 'active@a.kr' })],
  // ── R083 발송 방식 세분화 (인편·통합포털·이메일·문서24·팩스·우편) ──
  // ⚠️ 순서 의존: SM1(deny)이 alpha_out_done2 가 아직 완결일 때 먼저 돌고, SM2(allow)가 발송완료로 바꾼다.
  ['SM1', 'deny', '★목록에 없는 방식으로 발송 처리 (오타·임의 값 차단)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done2'),
      { status: '발송완료', sendMethod: 'pigeon', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['SM2', 'allow', '문서24 방식으로 발송 처리 (세분화된 새 방식)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done2'),
      { status: '발송완료', sendMethod: 'doc24', sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['SM3', 'allow', '반송 문서를 인편으로 재발송 (세분화 방식이 재발송 경로에도 허용)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_returned2'),
      { status: '발송완료', sendMethod: 'hand', sentAt: new Date(), sentBy: 'active@a.kr' })],

  ['O25', 'allow', '외부발송 상신에 첨부 기록 동반 (attachments·driveCategory — R057 업로드 기록)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_reserved'),
      { status: '결재중', draftNo: '예시빌리지-7',
        attachments: [{ name: '붙임1.pdf', fileId: 'f1', fileUrl: 'https://drive/x', status: 'uploaded' }],
        attachmentCount: 1, driveCategory: '발송', driveSubFolderId: 'folder1' })],

  // ── v2.1 배치 ⑥ — 포털 직통 (P). 문 하나 + 음성대조: 문 밖은 전부 거부돼야 한다 ──
  ['P1', 'allow', '완결 외부발송 기안자가 타시설에 포털도착 문서 생성 (격리의 문 — 유일한 허용)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_portal_new'),
      { facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_done', senderOrg: 'A시설', title: '포털 발송 시험' })],
  ['P2', 'deny', '★타시설에 internal 문서 생성 (문은 inbound 전용)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_bad1'),
      { facilityId: 'beta', docType: 'internal', docForm: 'draft', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_done', title: '유형 위장' })],
  ['P3', 'deny', '★포털도착이 아닌 접수대기 상태로 직접 생성 (접수 단계 우회)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_bad2'),
      { facilityId: 'beta', docType: 'inbound', status: '접수대기', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_done', title: '상태 우회' })],
  ['P4', 'deny', '★접수번호를 보낸 쪽이 선점해서 생성 (받는 시설만 발급)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_bad3'),
      { facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '20260821-001',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_done', title: '번호 선점' })],
  ['P5', 'deny', '★미완결(작성중) 문서를 원본으로 포털 생성 (결재 우회 차단)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_bad4'),
      { facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_draft', title: '미완결 원본' })],
  ['P6', 'deny', '★기안자·admin 아닌 검토자가 남의 완결 문서로 포털 생성',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'beta_bad5'),
      { facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'review@a.kr',
        portalSourceDocId: 'alpha_out_done', title: '권한 없는 발신' })],
  ['P7', 'deny', '★보낸 쪽이 도착한 문서를 수정 (시설 간 update 불가)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_portal_arrived'),
      { title: '발신자가 사후 변조' })],
  ['P8', 'deny', '★보낸 쪽이 도착한 문서를 열람 (시설 간 read 불가 — 격리 유지)',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_portal_arrived'))],
  ['P9', 'deny', '★보낸 쪽이 도착한 문서를 삭제 (시설 간 delete 불가)',
    () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_portal_arrived'))],
  ['P10', 'allow', '받는 시설 접수담당자가 포털도착 → 접수 (접수번호 발급, 기존 수신 문장)',
    () => updateDoc(doc(as('u_otherfac', 'other@b.kr'), 'documents', 'beta_portal_arrived'),
      { status: '접수대기', receiptNo: '20260821-001', receiptUserEmail: 'other@b.kr', receiptDate: new Date() })],
  ['P11', 'deny', '★발신 시설 위장 (portalSenderFacilityId를 받는 시설로 속임)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_bad6'),
      { facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'beta', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_done', title: '발신 위장' })],
  ['P12', 'deny', '★원본 문서 지정 없이 포털 생성 (위조 차단)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_bad7'),
      { facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr', title: '원본 없음' })],
  ['P13', 'allow', '발송 확정 — 포털 방식 (받는 시설 기록 있음)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료', sendMethod: 'portal', portalReceiverFacilityId: 'beta',
        sentAt: new Date(), sentBy: 'active@a.kr' })],
  ['P14', 'deny', '★포털 발송인데 받는 시설 기록 없음 (대장 성립 요건)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_out_done'),
      { status: '발송완료', sendMethod: 'portal', sentAt: new Date(), sentBy: 'active@a.kr' })],
  // 제휴기관 양방향 격리 (T9/R3) — 포털 문도 예외 없음 (C모드 리뷰 Critical)
  ['P15', 'deny', '★내부 시설이 제휴기관(gamma)으로 포털 발송 (제휴는 대상이 될 수 없다)',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'gamma_portal_bad'),
      { facilityId: 'gamma', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_done', title: '제휴로 주입 시도' })],
  ['P16', 'deny', '★제휴기관 사용자가 내부 시설(alpha)로 포털 발송 (제휴는 발신자가 될 수 없다)',
    () => setDoc(doc(as('u_partner', 'partner@c.kr'), 'documents', 'alpha_portal_bad'),
      { facilityId: 'alpha', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'gamma', portalSenderEmail: 'partner@c.kr',
        portalSourceDocId: 'gamma_out_done', title: '제휴발 주입 시도' })],
  // ── R085 드라이브 연동 권한 (ER-010) ────────────────────────────────
  // settings/driveOauth 의 clientId 는 **전 시설 공용 전역값**이다. 한 시설 관리자가 이걸 바꾸면
  // 모든 시설의 드라이브 연결이 그 사람 OAuth 앱으로 넘어간다 → superadmin 전용이어야 한다.
  // (화면은 superadmin 에게만 보였지만 규칙이 isAdmin() 을 허용해 화면만 우회하면 통과했다)
  ['DR1', 'deny', '★시설 관리자가 전역 settings/driveOauth.clientId 를 덮어씀 (전 시설 연동 탈취)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'settings', 'driveOauth'), { clientId: 'attacker.apps.googleusercontent.com' })],
  ['DR2', 'allow', 'superadmin 이 driveOauth.clientId 저장 (정상 경로)',
    () => setDoc(doc(as('u_super', 'super@a.kr'), 'settings', 'driveOauth'), { clientId: 'ok.apps.googleusercontent.com' })],
  ['DR3', 'deny', '일반 직원이 driveOauth 를 씀',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'settings', 'driveOauth'), { clientId: 'x' })],
  ['DR4', 'allow', '로그인 사용자가 driveOauth 를 읽음 (clientId 는 동의 URL 에 실리는 공개값)',
    () => getDoc(doc(as('u_admin', 'admin@a.kr'), 'settings', 'driveOauth'))],
  // 연동 개시표(state 대조용 일회용 난수) — 서버(Admin SDK) 전용. 클라이언트가 만들 수 있으면
  // state 를 제 손으로 발급해 타시설 연동을 가로챌 수 있다 (ER-010 의 본체).
  ['DR5', 'deny', '★관리자가 연동 개시표(driveLinkStates)를 직접 생성 (state 자작 → 타시설 탈취)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'driveLinkStates', 'forged'), { facilityId: 'beta' })],
  ['DR6', 'deny', '★관리자가 연동 개시표를 읽음 (난수가 새면 대조가 무의미)',
    () => getDoc(doc(as('u_admin', 'admin@a.kr'), 'driveLinkStates', 'forged'))],

  // ── P2-1a (코드리뷰 3차 C2) — 수신 경로로 '완결 외부발송' 위조 차단 (OF) ──
  // 수신 생성·수정 문장이 internal 만 막고 outbound 는 열어 두면, 접수 권한자가 결재 없이
  // '완결 외부발송'을 만들거나 수신 문서를 그렇게 바꾼 뒤 발송 문장·포털 원본 대조를 그대로 통과한다
  // (직인이 찍힌 채 다른 시설로 나간다). 결재 유형(internal·outbound)은 결재 문장으로만 태어난다.
  ['OF1', 'deny', '★접수담당이 수신 생성 경로로 outbound·완결 문서 생성 (결재 없는 외부발송 위조)',
    () => setDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_forged_out'),
      { facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '완결',
        drafterEmail: 'recv@a.kr', draftNo: '2026-9999', title: '위조 외부발송',
        receiptUserEmail: 'recv@a.kr', receiptDate: new Date() })],
  ['OF2', 'deny', '★접수담당이 수신 공문(docType:inbound)을 outbound·완결로 바꿔치기',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_inbound2'),
      { docType: 'outbound', docForm: 'official', status: '완결', drafterEmail: 'recv@a.kr' })],
  ['OF3', 'deny', '★docType 없는 레거시 수신 공문을 outbound 로 바꿔치기 (레거시는 \'\'로 평가된다)',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_1'),
      { docType: 'outbound', docForm: 'official', status: '완결', drafterEmail: 'recv@a.kr' })],
  ['OF4', 'deny', '★수신 공문을 internal 로 바꿔치기 (결재 문장으로 갈아타는 경로)',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_inbound2'),
      { docType: 'internal', docForm: 'draft', status: '결재중' })],
  ['OF5', 'deny', '★superadmin 수신 분기로 타시설에 outbound·완결 문서 생성',
    () => setDoc(doc(as('u_super', 'super@a.kr'), 'documents', 'beta_forged_out'),
      { facilityId: 'beta', docType: 'outbound', docForm: 'official', status: '완결',
        drafterEmail: 'super@a.kr', title: '위조 외부발송', receiptDate: new Date() })],
  ['OF6', 'allow', '접수담당이 수신 공문 정상 접수 (Receive.vue 모양 — docType 없음)',
    () => setDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_recv_new'),
      { receiptNo: '20261004-001', facilityId: 'alpha', receiptDate: new Date(), receiptUserEmail: 'recv@a.kr',
        receiptUserName: '접수담당', senderOrg: '예시시청', title: '정상 수신 공문', status: '접수대기',
        assigneeEmail: null, reviewSteps: [], reviewerEmails: [], attachments: [], attachmentCount: 0,
        driveCategory: '수신', createdAt: new Date() })],
  ['OF7', 'allow', '배정 담당자가 레거시 수신 공문 처리 (docType 없음 그대로 — 부분 갱신)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_1'),
      { status: '처리중', reviewRequestedAt: new Date() })],
  ['OF8', 'allow', 'superadmin 이 타시설(내부)에 수신 공문 생성 (superadmin 수신 분기 유지)',
    () => setDoc(doc(as('u_super', 'super@a.kr'), 'documents', 'beta_recv_new'),
      { facilityId: 'beta', title: '중앙 접수', receiptDate: new Date(), receiptUserEmail: 'super@a.kr', status: '접수대기' })],

  // ── 승인 대기 계정의 읽기 차단 (PR) — 가입은 누구나, 시설도 직접 고르므로 "로그인 + 같은 시설"은 문턱이 아니다 ──
  ['PR1', 'deny', '★승인 대기 계정이 결재본 보관 목록 조회 (문서 ID·직원 이메일 노출)',
    async () => { await seedPendingRead(); return getDocs(query(collection(as('u_pending', 'pending@a.kr'), 'pdfArchives'), where('facilityId', '==', 'alpha'))) }],
  ['PR2', 'deny', '★승인 대기 계정이 소급 결재 허용 목록 조회',
    async () => { await seedPendingRead(); return getDocs(query(collection(as('u_pending', 'pending@a.kr'), 'backdateGrants'), where('facilityId', '==', 'alpha'))) }],
  ['PR3', 'deny', '★승인 대기 계정이 문서 감사 기록 목록 조회',
    async () => { await seedPendingRead(); return getDocs(query(collection(as('u_pending', 'pending@a.kr'), 'documents', 'alpha_1', 'auditLog'), where('facilityId', '==', 'alpha'))) }],
  ['PR4', 'deny', '★승인 대기 계정이 결번 감사 기록 읽기',
    async () => { await seedPendingRead(); return getDoc(doc(as('u_pending', 'pending@a.kr'), 'numberGaps', 'pr_gap', 'auditLog', 'p1')) }],
  ['PR5', 'deny', '★승인 대기 계정이 전역 설정 읽기',
    async () => { await seedPendingRead(); return getDoc(doc(as('u_pending', 'pending@a.kr'), 'settings', 'pr_legacy')) }],
  ['PR6', 'deny', '★프로필 없는 로그인 계정이 전역 설정 읽기',
    async () => { await seedPendingRead(); return getDoc(doc(as('u_ghost', 'ghost@x.kr'), 'settings', 'pr_legacy')) }],
  ['PR7', 'deny', '★비활성 처리된 관리자가 결재본 보관 표시 읽기',
    async () => { await seedPendingRead(); return getDoc(doc(as('u_admin_off', 'adminoff@a.kr'), 'pdfArchives', 'alpha_1')) }],
  ['PR8', 'allow', '활성 직원이 결재본 보관 목록 조회 (발송대장)',
    async () => { await seedPendingRead(); return getDocs(query(collection(as('u_active', 'active@a.kr'), 'pdfArchives'), where('facilityId', '==', 'alpha'))) }],
  ['PR9', 'allow', '레거시 계정(active 필드 없음)이 문서 감사 기록 조회 (문서 상세)',
    async () => { await seedPendingRead(); return getDocs(query(collection(as('u_legacy', 'legacy@a.kr'), 'documents', 'alpha_1', 'auditLog'), where('facilityId', '==', 'alpha'))) }],
  ['PR10', 'allow', '활성 직원이 결번 감사 기록 읽기',
    async () => { await seedPendingRead(); return getDoc(doc(as('u_active', 'active@a.kr'), 'numberGaps', 'pr_gap', 'auditLog', 'p1')) }],
  ['PR11', 'allow', '활성 직원이 전역 설정 읽기',
    async () => { await seedPendingRead(); return getDoc(doc(as('u_active', 'active@a.kr'), 'settings', 'pr_legacy')) }],
  ['PR12', 'allow', '초기 설정 전에는 프로필 없이도 전역 설정 읽기 (설치 마법사)',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'settings', 'orgInfo')))
      return getDoc(doc(as('u_ghost', 'ghost@x.kr'), 'settings', 'pr_legacy'))
    }],

  // ── P2-1a (C3) — 시설 설정(비밀값) 읽기는 승인된 사람만 (FS) ──
  // 시설 목록이 공개라 가입하며 시설을 직접 고를 수 있다 → "로그인 + 같은 시설"만으로는 문턱이 없다.
  ['FS1', 'deny', '★승인 대기 계정이 자기 시설 설정 읽기 (slackBotToken·웹훅 노출 경로)',
    () => getDoc(doc(as('u_pending', 'pending@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'))],
  ['FS2', 'allow', '활성 직원이 자기 시설 설정 읽기 (부팅 시 loadFacilitySettings)',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'))],
  ['FS3', 'allow', '레거시 계정(active 필드 없음)이 시설 설정 읽기 ★기본값 true',
    () => getDoc(doc(as('u_legacy', 'legacy@a.kr'), 'facilities', 'alpha', 'settings', 'orgInfo'))],
  ['FS4', 'allow', 'superadmin 이 다른 내부 시설 설정 읽기 (시설 전환)',
    () => getDoc(doc(as('u_super', 'super@a.kr'), 'facilities', 'beta', 'settings', 'orgInfo'))],

  // ── P2-1a (C4-①) — 전역 settings/orgInfo 는 부트스트랩·superadmin 만 (GO) ──
  // 이 문서가 지워지면 !isSetupDone() 분기가 모두 다시 열려 로그인한 누구나 users·facilities·settings 를 쓴다.
  ['GO1', 'deny', '★시설 관리자가 전역 settings/orgInfo 삭제 (부트스트랩 권한 재개방)',
    () => deleteDoc(doc(as('u_admin', 'admin@a.kr'), 'settings', 'orgInfo'))],
  ['GO2', 'deny', '★시설 관리자가 전역 settings/orgInfo 수정',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'settings', 'orgInfo'), { name: '탈취' })],
  ['GO3', 'deny', '★superadmin 도 전역 settings/orgInfo 는 지울 수 없다 (지우는 순간 부트스트랩이 열린다)',
    () => deleteDoc(doc(as('u_super', 'super@a.kr'), 'settings', 'orgInfo'))],
  ['GO4', 'allow', 'superadmin 이 전역 settings/orgInfo 수정',
    () => updateDoc(doc(as('u_super', 'super@a.kr'), 'settings', 'orgInfo'), { name: '테스트 법인' })],
  ['GO5', 'allow', '초기설정 전(orgInfo 없음) 부트스트랩 생성 (SetupWizard 마지막 단계)',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'settings', 'orgInfo')))
      return setDoc(doc(as('u_boot', 'boot@a.kr'), 'settings', 'orgInfo'),
        { name: '새 기관', facilityType: '', slackWebhookUrl: '', appsScriptUrl: '', driveFolderId: '',
          isInitialized: true, initializedAt: new Date() })
    }],
  // orgInfo 제외(경로 비교)가 와일드카드 전체를 막아버리지 않는지 — 소속 시설이 빈 관리자는
  //   settingsDocRef 가 전역 settings/{docId} 로 폴백한다. 경로 비교가 오류로 평가되면 여기가 조용히 막힌다.
  ['GO6', 'allow', '관리자가 전역 settings/categories 쓰기 (와일드카드의 orgInfo 외 문서는 그대로)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'settings', 'categories'), { items: [] })],

  // ── P2-1a (C4-②) — 관리자의 계정 생성은 자기 시설·superadmin 제외 (UC) ──
  ['UC1', 'deny', '★시설 관리자가 superadmin 계정 문서 생성 (플랫폼 장악)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'users', 'u_made_super'),
      { email: 'made@a.kr', name: '심은 슈퍼', department: '', role: 'superadmin', active: true, facilityId: 'alpha', createdAt: new Date() })],
  ['UC2', 'deny', '★시설 관리자가 다른 시설 소속 계정 생성',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'users', 'u_made_beta'),
      { email: 'madeb@b.kr', name: '남의 시설', department: '', role: 'admin', active: true, facilityId: 'beta', createdAt: new Date() })],
  ['UC3', 'allow', '시설 관리자가 자기 시설 일반 직원 생성 (Users.vue addUser 모양)',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'users', 'u_made_staff'),
      { email: 'staff@a.kr', name: '신규 직원', department: '사무', role: 'user', active: true, facilityId: 'alpha', createdAt: new Date() })],
  ['UC4', 'allow', 'superadmin 이 다른 내부 시설의 첫 관리자 생성 (시설 전환 후 Users.vue)',
    () => setDoc(doc(as('u_super', 'super@a.kr'), 'users', 'u_beta_admin'),
      { email: 'badmin@b.kr', name: 'B시설 관리자', department: '관리', role: 'admin', active: true, facilityId: 'beta', createdAt: new Date() })],
  ['UC5', 'allow', '초기설정 전 첫 계정을 superadmin 으로 생성 (SetupWizard 2단계)',
    async () => {
      await testEnv.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'settings', 'orgInfo')))
      return setDoc(doc(as('u_boot', 'boot@a.kr'), 'users', 'u_boot'),
        { email: 'boot@a.kr', name: '첫 관리자', role: 'superadmin', active: true, department: '관리자', facilityId: 'newfac', createdAt: new Date() })
    }],

  // ── P2-1a (C4-③) — 비활성 관리자는 관리자 권한이 없다 (IA) ──
  ['IA1', 'deny', '★비활성 관리자가 시설 설정 수정',
    () => setDoc(doc(as('u_admin_off', 'adminoff@a.kr'), 'facilities', 'alpha', 'settings', 'categories'), { items: [] })],
  ['IA2', 'deny', '★비활성 관리자가 계정 생성',
    () => setDoc(doc(as('u_admin_off', 'adminoff@a.kr'), 'users', 'u_made_off'),
      { email: 'madeoff@a.kr', name: '비활성이 만든 계정', department: '', role: 'user', active: true, facilityId: 'alpha', createdAt: new Date() })],
  ['IA3', 'deny', '★비활성 관리자가 대기자 승인 (role·active 변경)',
    () => updateDoc(doc(as('u_admin_off', 'adminoff@a.kr'), 'users', 'u_pending'), { role: 'user', active: true })],

  // ── P2-1a (W12) — 감사 기록·결재 이력 생성은 승인된 사람만 (AA) ──
  ['AA1', 'deny', '★승인 대기 계정이 감사 기록(auditLog) 생성',
    () => setDoc(doc(as('u_pending', 'pending@a.kr'), 'documents', 'alpha_1', 'auditLog', 'p1'),
      { at: new Date(), facilityId: 'alpha', by: 'pending@a.kr', action: '승인', result: 'ok' })],
  ['AA2', 'deny', '★승인 대기 계정이 결재 이력(reviewHistory) 생성',
    () => setDoc(doc(as('u_pending', 'pending@a.kr'), 'documents', 'alpha_1', 'reviewHistory', 'p1'),
      { reviewerEmail: 'pending@a.kr', action: '승인' })],
  ['AA3', 'allow', '활성 결재자가 결재 이력(reviewHistory) 생성 (본인 명의)',
    () => setDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_1', 'reviewHistory', 'r1'),
      { reviewerEmail: 'review@a.kr', action: '승인' })],
  ['AA4', 'allow', '레거시 계정(active 필드 없음)이 감사 기록 생성 ★기본값 true',
    () => setDoc(doc(as('u_legacy', 'legacy@a.kr'), 'documents', 'alpha_1', 'auditLog', 'lg1'),
      { at: new Date(), facilityId: 'alpha', by: 'legacy@a.kr', action: '열람', result: 'ok' })],

  // ── R094 승인 취소 (AC) — 다음 결재자가 승인하기 전까지만, 내가 누른 승인만, 끝난 문서는 불가 ──
  // 허용 케이스는 화면 함수(buildCancelApprovalUpdates)가 만든 저장값을 그대로 보낸다.
  ['AC-1', 'allow', '내부문서: 실장이 자기 마지막 승인을 취소 (국장 승인 전 — 화면 저장값 그대로)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'), await clientCancel('alpha_ac_int', 'review@a.kr'))],
  ['AC-2', 'allow', '외부발송: 같은 취소',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_out'), await clientCancel('alpha_ac_out', 'review@a.kr'))],
  ['AC-3', 'allow', '수신 공문: 검토자가 자기 승인 취소 (수신 공용 문장 — 규칙 변경 없이 통과)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_in'), await clientCancel('alpha_ac_in', 'review@a.kr'))],
  ['AC-4', 'allow', '대결 승인 취소 — 실제로 누른 대리인(review)이 부재자(review2) 단계를 되돌림',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_deleg'), await clientCancel('alpha_ac_deleg', 'review@a.kr'))],
  ['AC-5', 'allow', '바로 뒤가 기안자 본인 단계여도 그 다음 단계가 미결이면 취소',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_drafter'), await clientCancel('alpha_ac_drafter', 'review@a.kr'))],
  ['AC-6', 'allow', '승인 문장이 새 칸(lastApprovedBy·lastApprovedStepIndex)을 그대로 받는다 (기존 승인 흐름 무영향)',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_f3a'),
      { status: '결재중', approvedCount: 1, currentApproverEmail: 'review2@a.kr', lastDelegatedBy: '',
        lastApprovedBy: 'review@a.kr', lastApprovedStepIndex: 0 })],
  ['AC-7', 'allow', '취소 뒤 차례가 돌아온 실장이 반려 (기존 반려 문장 — 취소 기록도 함께 비운다)',
    async () => {
      await updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'), await clientCancel('alpha_ac_int', 'review@a.kr'))
      const fresh = await freshOf('alpha_ac_int')
      return updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'), {
        status: '작성중', reviewSteps: fresh.reviewSteps.map(({ isApproved, approvedAt, comment, ...s }) => s),
        approvedCount: 0, rejectReason: '숫자 오류', rejectedFrom: 0, currentApproverEmail: '', lastDelegatedBy: '',
        lastApprovedBy: '', lastApprovedStepIndex: null, rejectedBy: 'review@a.kr', rejectedAt: new Date()
      })
    }],
  ['AC-D1', 'deny', '★다른 결재자(국장)가 실장의 승인을 취소 (남의 승인 — lastApprovedBy ≠ 본인)',
    async () => updateDoc(doc(as('u_reviewer2', 'review2@a.kr'), 'documents', 'alpha_ac_int'), await clientCancel('alpha_ac_int', 'review@a.kr'))],
  ['AC-D2', 'deny', '★다음 결재자가 승인한 뒤 앞 사람이 취소 (lastApprovedBy 가 이미 국장)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_next'), await craftCancel('alpha_ac_next', 0))],
  ['AC-D3', 'deny', '★옛 화면 승인으로 lastApprovedBy 가 남아 있어도 다음 단계가 승인돼 있으면 거부',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_stale'), await craftCancel('alpha_ac_stale', 0))],
  ['AC-D4', 'deny', '★완결 문서의 승인 취소 (끝난 문서는 절대 불가)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_done'), await craftCancel('alpha_ac_done', 0))],
  ['AC-D5', 'deny', '★취소에 기안자 바꿔치기를 끼워넣기 (drafterEmail)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
      await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({ ...u, drafterEmail: 'review@a.kr' })))],
  ['AC-D6', 'deny', '★취소에 기안번호 바꿔치기를 끼워넣기 (draftNo)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
      await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({ ...u, draftNo: '2026-9999' })))],
  ['AC-D7', 'deny', '★승인 수를 2 줄이는 취소 (approvedCount 1 → -1)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
      await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({ ...u, approvedCount: u.approvedCount - 1 })))],
  ['AC-D8', 'deny', '★단계는 승인된 채 승인 수만 줄이기 (되돌린 단계가 여전히 승인)',
    async () => {
      const fresh = await freshOf('alpha_ac_int')
      return updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
        await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({ ...u, reviewSteps: fresh.reviewSteps })))
    }],
  ['AC-D9', 'deny', '★승인 대기(pending)로 돌아간 계정이 자기 승인 취소',
    async () => updateDoc(doc(as('u_pending', 'pending@a.kr'), 'documents', 'alpha_ac_pending'), await clientCancel('alpha_ac_pending', 'pending@a.kr'))],
  ['AC-D10', 'deny', '★취소 기록을 비우지 않는 쓰기 (lastApprovedBy 를 남겨 두 번 취소하는 경로)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
      await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({ ...u, lastApprovedBy: 'review@a.kr' })))],
  ['AC-D11', 'deny', '★취소하면서 다른 단계를 승인으로 바꿔치기 (원장 단계 위조)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
      await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({
        ...u, reviewSteps: u.reviewSteps.map((s, k) => (k === 2 ? { ...s, isApproved: true, approvedAt: new Date() } : s))
      })))],
  ['AC-D12', 'deny', '★취소에 제목 변경을 끼워넣기 (취소 문장은 결재 칸만 바꾼다)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
      await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({ ...u, title: '바꾼 제목' })))],
  ['AC-D13', 'deny', '★취소하면서 차례를 엉뚱한 사람에게 (currentApproverEmail ≠ 되돌린 단계)',
    async () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_ac_int'),
      await clientCancel('alpha_ac_int', 'review@a.kr', (u) => ({ ...u, currentApproverEmail: 'admin@a.kr' })))],
  ['AC-D14', 'deny', '★대결 승인을 부재자 본인이 취소 (실제로 누른 사람이 아니다)',
    async () => updateDoc(doc(as('u_reviewer2', 'review2@a.kr'), 'documents', 'alpha_ac_deleg'),
      await clientCancel('alpha_ac_deleg', 'review@a.kr', (u) => u))],

  // ── 결번 사유 기록 (NG, 2026-10-26 ER-032 후속) — numberGaps/{시설}_{키}_{연도}_{연번} ──
  // 활성 직원 누구나 "지금까지 쓴 번호"의 사유를 한 번 기록 · 고치기는 관리자(+최고관리자)만, 직전 사유가 이력에 쌓임 · 지우기는 아무도.
  ['NG-1', 'allow', '활성 일반 직원이 결번(조직지원-22, 카운터 23 이하) 사유 기록',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'active@a.kr', '활성직원'))],
  ['NG-2', 'allow', '관리자가 결번 사유 기록',
    () => ngCreate('u_admin', 'admin@a.kr', 'alpha_c6_2026_21', ngNew(21, 'admin@a.kr', '관리자'))],
  ['NG-3', 'allow', '관리자가 사유 수정 — 직전 사유가 이력에 한 줄 붙음',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '붙임 30MB 초과로 상신 실패 후 창 닫힘')],
  ['NG-4', 'allow', '관리자가 두 번 수정 (이력 0 → 1 → 2)',
    async () => {
      await ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '두 번째 사유')
      return ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '세 번째 사유')
    }],
  ['NG-5', 'allow', '최고관리자가 사유 수정',
    () => ngEdit('u_super', 'super@a.kr', 'alpha_c6_2026_20', '최고관리자 정정')],
  ['NG-6', 'allow', '같은 시설 활성 직원이 기록 열람',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'numberGaps', 'alpha_c6_2026_20'))],
  ['NG-7', 'allow', '같은 시설 활성 직원이 기록 목록 조회 (시설·시리즈·연도 — 화면 조회 그대로)',
    () => getDocs(query(collection(as('u_active', 'active@a.kr'), 'numberGaps'),
      where('facilityId', '==', 'alpha'), where('series', '==', 'internal'), where('year', '==', 2026)))],
  ['NG-8', 'allow', '없는 기록 조회 (resource == null — "아직 없음" 확인이 오류가 되면 안 된다)',
    () => getDoc(doc(as('u_active', 'active@a.kr'), 'numberGaps', 'alpha_c6_2026_99'))],
  ['NG-9', 'allow', '외부발송 결번 기록 (OUTBOUND 2025, 카운터 7 이하)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_OUTBOUND_2025_5',
      ngNew(5, 'active@a.kr', '활성직원', {}, { series: 'outbound', seriesKey: 'OUTBOUND', prefix: '예시빌리지', year: 2025 }))],
  ['NG-10', 'allow', '외부접수 결번 기록 (INBOUND, 연번 = 카운터 경계값 3)',
    () => ngCreate('u_receiver', 'recv@a.kr', 'alpha_INBOUND_2026_3',
      ngNew(3, 'recv@a.kr', '접수담당', {}, { series: 'inbound', seriesKey: 'INBOUND', prefix: '외부접수' }))],
  ['NG-11', 'allow', '연속 결번 19건을 한 번에 기록 (일괄 쓰기 — 시작 번호 이어받기 같은 묶음)',
    () => {
      const db = as('u_active', 'active@a.kr')
      const b = writeBatch(db)
      for (let s = 1; s <= 19; s++) b.set(doc(db, 'numberGaps', `alpha_c6_2026_${s}`), ngNew(s, 'active@a.kr', '활성직원', {}, {}, '수기 대장 사용분'))
      return b.commit()
    }],
  ['NG-12', 'allow', '최고관리자가 다른(일반) 시설 기록 열람',
    () => getDoc(doc(as('u_super', 'super@a.kr'), 'numberGaps', 'beta_c1_2026_2'))],
  ['NG-13', 'allow', '레거시 계정(active 필드 없음)이 결번 기록 ★기본값 true',
    () => ngCreate('u_legacy', 'legacy@a.kr', 'alpha_c6_2026_22', ngNew(22, 'legacy@a.kr', '레거시'))],
  ['NG-14', 'allow', '결번 감사 기록(numberGaps/…/auditLog) 생성 — 본인 명의',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'numberGaps', 'alpha_c6_2026_22', 'auditLog', 'a1'),
      { at: new Date(), facilityId: 'alpha', by: 'active@a.kr', action: '결번기록', result: 'ok' })],
  ['NG-D1', 'deny', '★다른 시설 직원이 기록 열람',
    () => getDoc(doc(as('u_otherfac', 'other@b.kr'), 'numberGaps', 'alpha_c6_2026_20'))],
  ['NG-D2', 'deny', '★다른 시설 직원이 기록 목록 조회',
    () => getDocs(query(collection(as('u_otherfac', 'other@b.kr'), 'numberGaps'), where('facilityId', '==', 'alpha')))],
  ['NG-D3', 'deny', '★다른 시설 직원이 우리 시설 결번 기록 생성',
    () => ngCreate('u_otherfac', 'other@b.kr', 'alpha_c6_2026_22', ngNew(22, 'other@b.kr', '타시설'))],
  ['NG-D4', 'deny', '★직원이 남의 시설(beta) 이름으로 기록 생성',
    () => ngCreate('u_active', 'active@a.kr', 'beta_c1_2026_3',
      ngNew(3, 'active@a.kr', '활성직원', {}, { facilityId: 'beta', seriesKey: 'c1', categoryName: '운영', prefix: '운영' }))],
  ['NG-D5', 'deny', '★승인 대기 계정이 기록 생성',
    () => ngCreate('u_pending', 'pending@a.kr', 'alpha_c6_2026_22', ngNew(22, 'pending@a.kr', '대기자'))],
  ['NG-D6', 'deny', '★비활성 처리된 관리자가 기록 생성',
    () => ngCreate('u_admin_off', 'adminoff@a.kr', 'alpha_c6_2026_22', ngNew(22, 'adminoff@a.kr', '비활성관리자'))],
  ['NG-D7', 'deny', '★승인 대기 계정이 기록 열람',
    () => getDoc(doc(as('u_pending', 'pending@a.kr'), 'numberGaps', 'alpha_c6_2026_20'))],
  ['NG-D8', 'deny', '★일반 직원이 사유 수정 (이력 규칙은 지켜도 관리자 전용)',
    () => ngEdit('u_active', 'active@a.kr', 'alpha_c6_2026_20', '직원이 고친 사유')],
  ['NG-D9', 'deny', '★접수담당이 사유 수정',
    () => ngEdit('u_receiver', 'recv@a.kr', 'alpha_c6_2026_20', '접수담당이 고친 사유')],
  ['NG-D10', 'deny', '★다른 시설 관리자가 우리 시설 사유 수정',
    () => ngEdit('u_admin_beta', 'adminb@b.kr', 'alpha_c6_2026_20', '남의 시설 관리자')],
  ['NG-D11', 'deny', '★관리자가 기록 삭제',
    () => deleteDoc(doc(as('u_admin', 'admin@a.kr'), 'numberGaps', 'alpha_c6_2026_20'))],
  ['NG-D12', 'deny', '★최고관리자도 기록 삭제 불가',
    () => deleteDoc(doc(as('u_super', 'super@a.kr'), 'numberGaps', 'alpha_c6_2026_20'))],
  ['NG-D13', 'deny', '★수정하면서 연번 바꾸기 (seq)',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '연번 조작', (u) => ({ ...u, seq: 19 }))],
  ['NG-D14', 'deny', '★수정하면서 표시 번호 바꾸기 (label)',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '번호 조작', (u) => ({ ...u, label: '조직지원-19' }))],
  ['NG-D15', 'deny', '★수정하면서 처음 기록한 사람 바꾸기 (createdBy)',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '작성자 조작', (u) => ({ ...u, createdBy: 'admin@a.kr' }))],
  ['NG-D16', 'deny', '★수정하면서 연도 바꾸기 (year)',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '연도 조작', (u) => ({ ...u, year: 2025 }))],
  ['NG-D17', 'deny', '★사유만 바꾸고 이력을 남기지 않음 (history 그대로)',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '흔적 없이 고침', (u) => ({ ...u, history: [] }))],
  ['NG-D18', 'deny', '★이력에 직전 사유가 아닌 다른 글을 남김',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '새 사유',
      (u) => ({ ...u, history: [{ ...u.history[0], reason: '원래부터 이랬음' }] }))],
  ['NG-D19', 'deny', '★이력을 두 줄 붙임 (가짜 과거 끼워넣기)',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '새 사유', (u) => ({ ...u, history: [...u.history, u.history[0]] }))],
  ['NG-D20', 'deny', '★두 번째 수정에서 앞 이력 바꿔치기',
    async () => {
      await ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '두 번째 사유')
      return ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '세 번째 사유',
        (u) => ({ ...u, history: [{ ...u.history[0], reason: '바꾼 과거' }, u.history[1]] }))
    }],
  ['NG-D21', 'deny', '★공백만 있는 사유로 수정',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '임시', (u) => ({ ...u, reason: '   ' }))],
  ['NG-D22', 'deny', '★수정자를 남으로 적기 (updatedBy)',
    () => ngEdit('u_admin', 'admin@a.kr', 'alpha_c6_2026_20', '남 이름', (u) => ({ ...u, updatedBy: 'active@a.kr' }))],
  ['NG-D23', 'deny', '★아직 안 쓴 번호(24 > 카운터 23) 미리 기록',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_24', ngNew(24, 'active@a.kr', '활성직원'))],
  ['NG-D24', 'deny', '★카운터가 없는 시리즈(c9)에 기록',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c9_2026_1',
      ngNew(1, 'active@a.kr', '활성직원', {}, { seriesKey: 'c9', categoryName: '없는분류', prefix: '없는분류' }))],
  ['NG-D25', 'deny', '★연번 0 기록',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_0', ngNew(0, 'active@a.kr', '활성직원'))],
  ['NG-D26', 'deny', '★빈 사유로 기록',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'active@a.kr', '활성직원', { reason: '' }))],
  ['NG-D27', 'deny', '★공백만 있는 사유로 기록',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'active@a.kr', '활성직원', { reason: '   ' }))],
  ['NG-D28', 'deny', '★사유 501자',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'active@a.kr', '활성직원', { reason: '가'.repeat(501) }))],
  ['NG-D29', 'deny', '★문서 ID 와 칸이 다름 (ID 는 22, 연번은 21)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(21, 'active@a.kr', '활성직원'))],
  ['NG-D30', 'deny', '★처음부터 이력을 채워 기록 (가짜 과거)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22',
      ngNew(22, 'active@a.kr', '활성직원', { history: [{ reason: '예전 사유', by: 'admin@a.kr', byName: '관리자', at: NG_T0 }] }))],
  ['NG-D31', 'deny', '★남의 이름으로 기록 (createdBy ≠ 나)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'admin@a.kr', '관리자'))],
  ['NG-D32', 'deny', '★내부문서 시리즈에 OUTBOUND 키 (시리즈 짝 위반)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_OUTBOUND_2025_5',
      ngNew(5, 'active@a.kr', '활성직원', {}, { seriesKey: 'OUTBOUND', prefix: '예시빌리지', year: 2025 }))],
  ['NG-D33', 'deny', '★표시 번호 끝이 연번과 다름 (label 조직지원-99, 연번 22)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'active@a.kr', '활성직원', { label: '조직지원-99' }))],
  ['NG-D34', 'deny', '★이미 기록된 번호를 직원이 덮어쓰기 (setDoc → 수정으로 평가)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_20', ngNew(20, 'active@a.kr', '활성직원', {}, {}, '덮어쓴 사유'))],
  ['NG-D35', 'deny', '★기록 시각을 과거로 적기 (createdAt ≠ 서버 시각)',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'active@a.kr', '활성직원', { createdAt: NG_T0 }))],
  ['NG-D36', 'deny', '★목록에 없는 칸 끼워넣기',
    () => ngCreate('u_active', 'active@a.kr', 'alpha_c6_2026_22', ngNew(22, 'active@a.kr', '활성직원', { approved: true }))],
  ['NG-D37', 'deny', '★승인 대기 계정이 결번 감사 기록 생성',
    () => setDoc(doc(as('u_pending', 'pending@a.kr'), 'numberGaps', 'alpha_c6_2026_20', 'auditLog', 'p1'),
      { at: new Date(), facilityId: 'alpha', by: 'pending@a.kr', action: '결번기록', result: 'ok' })],
  ['NG-D38', 'deny', '★결번 감사 기록 고치기',
    async () => {
      await setDoc(doc(as('u_active', 'active@a.kr'), 'numberGaps', 'alpha_c6_2026_20', 'auditLog', 'a1'),
        { at: new Date(), facilityId: 'alpha', by: 'active@a.kr', action: '결번기록', result: 'ok' })
      return updateDoc(doc(as('u_active', 'active@a.kr'), 'numberGaps', 'alpha_c6_2026_20', 'auditLog', 'a1'), { result: 'denied' })
    }],

  // ── 보존기간 (RT, v2.1.62) ──
  //   기안자: 작성중·상신 때만 · 수신: 접수 때(생성·포털 접수 확정) · 그 뒤로는 관리자(+최고관리자)만, 코드 칸 하나만.
  //   결재자는 못 바꾼다(관리자가 아니면). 코드는 7개(PERM·SEMI·30·10·5·3·1) 중 하나. 다른 시설은 못 바꾼다.
  ['RT-A1', 'allow', '기안자가 보존기간을 넣어 내부문서 초안 생성',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_rt_new'),
      { facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중', drafterEmail: 'active@a.kr', title: '새 기안', retentionCode: '3' })],
  ['RT-A2', 'allow', '기안자가 작성중 문서의 보존기간을 바꿈 (임시저장)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { retentionCode: '5' })],
  ['RT-A3', 'allow', '기안자가 상신하며 보존기간을 정함 (작성중 → 결재중)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { status: '결재중', retentionCode: '10' })],
  ['RT-A4', 'allow', '접수담당이 보존기간을 넣어 수신 문서 접수(생성)',
    () => setDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_rt_in'),
      { facilityId: 'alpha', docType: 'inbound', receiptNo: '20261028-001', title: '수신 공문', status: '접수대기',
        receiptUserEmail: 'recv@a.kr', receiptDate: new Date(), retentionCode: '3' })],
  ['RT-A5', 'allow', '받는 시설 접수담당이 포털 도착 문서를 접수 확정하며 보존기간을 정함',
    () => updateDoc(doc(as('u_otherfac', 'other@b.kr'), 'documents', 'beta_portal_arrived'),
      { status: '접수대기', receiptNo: '20261028-002', receiptDate: new Date(), receiptUserEmail: 'other@b.kr', retentionCode: '1' })],
  ['RT-A6', 'allow', '관리자가 완결 내부문서의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_done'), { retentionCode: '10' })],
  ['RT-A7', 'allow', '관리자가 발송완료 외부발송의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_out_sent'), { retentionCode: 'SEMI' })],
  ['RT-A8', 'allow', '관리자가 결재중 문서의 보존기간을 바꿈 (결재 차례가 아니어도)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_rt_review'), { retentionCode: '30' })],
  ['RT-A9', 'allow', '관리자가 취소 문서의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_cancelled'), { retentionCode: '1' })],
  ['RT-A10', 'allow', '관리자가 반송 외부발송의 보존기간을 바꿈 (사후관리 문장 뒤 — 평가 한도 확인)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_out_returned'), { retentionCode: 'PERM' })],
  ['RT-A11', 'allow', '관리자가 접수된 수신 문서의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_inbound2'), { retentionCode: '5' })],
  ['RT-A12', 'allow', '관리자 일괄 채우기 — 한 번의 일괄 쓰기로 내부 완결·외부 발송완료·옛 수신(docType 없음)',
    () => {
      const db = as('u_admin', 'admin@a.kr')
      const b = writeBatch(db)
      b.update(doc(db, 'documents', 'alpha_done'), { retentionCode: '5' })
      b.update(doc(db, 'documents', 'alpha_out_sent'), { retentionCode: '10' })
      b.update(doc(db, 'documents', 'alpha_1'), { retentionCode: '3' })
      return b.commit()
    }],
  ['RT-A13', 'allow', '최고관리자가 보존기간을 바꿈',
    () => updateDoc(doc(as('u_super', 'super@a.kr'), 'documents', 'alpha_done'), { retentionCode: '3' })],
  ['RT-A14', 'allow', '관리자가 분류마다 보존기간 기본값을 저장',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'categories'),
      { items: [{ code: 'c1', name: '사무', active: true, retention: '5' }] })],
  ['RT-A15', 'allow', '관리자가 외부발송·수신 보존기간 기본값을 저장',
    () => setDoc(doc(as('u_admin', 'admin@a.kr'), 'facilities', 'alpha', 'settings', 'retention'), { outbound: '10', inbound: '3' })],
  ['RT-A16', 'allow', '결재자가 보존기간은 그대로 두고 승인 (결재중 → 완결)',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_rt_review'), { status: '완결', approvedCount: 1, completedAt: new Date() })],
  ['RT-A17', 'allow', '기안자가 보존기간은 그대로 두고 발송 처리 (완결 → 발송완료)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_rt_outdone'),
      { status: '발송완료', sendMethod: 'hand', sentAt: new Date(), sentBy: 'active@a.kr' })],

  ['RT-D1', 'deny', '★기안자가 결재중 문서의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_rt_review'), { retentionCode: '1' })],
  ['RT-D2', 'deny', '★기안자가 완결 문서의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_rt_outdone'), { retentionCode: '1' })],
  ['RT-D3', 'deny', '★결재자가 승인하면서 보존기간을 바꿈',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_rt_review'), { status: '완결', approvedCount: 1, retentionCode: '1' })],
  ['RT-D4', 'deny', '★결재자(관리자 아님)가 보존기간만 바꿈',
    () => updateDoc(doc(as('u_reviewer', 'review@a.kr'), 'documents', 'alpha_rt_review'), { retentionCode: '1' })],
  ['RT-D5', 'deny', '★기안자가 목록 밖 코드로 저장 (7)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_draft'), { retentionCode: '7' })],
  ['RT-D6', 'deny', '★관리자가 목록 밖 코드로 바꿈 (X)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_done'), { retentionCode: 'X' })],
  ['RT-D7', 'deny', '★다른 시설 관리자가 바꿈',
    () => updateDoc(doc(as('u_admin_beta', 'adminb@b.kr'), 'documents', 'alpha_done'), { retentionCode: '1' })],
  ['RT-D8', 'deny', '★관리자가 보존기간과 함께 제목까지 바꿈 (완결 문서 끼워 고치기)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_done'), { retentionCode: '1', title: '고친 제목' })],
  ['RT-D9', 'deny', '★접수담당(관리자 아님)이 접수된 수신 문서의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_inbound2'), { retentionCode: '1' })],
  ['RT-D10', 'deny', '★배정 담당자가 자기 수신 문서의 보존기간을 바꿈',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_1'), { retentionCode: '1' })],
  ['RT-D11', 'deny', '★기안자가 발송 처리하면서 보존기간을 바꿈',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_rt_outdone'),
      { status: '발송완료', sendMethod: 'hand', sentAt: new Date(), sentBy: 'active@a.kr', retentionCode: '1' })],
  ['RT-D12', 'deny', '★직원이 분류 보존기간 기본값을 저장',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'facilities', 'alpha', 'settings', 'categories'),
      { items: [{ code: 'c1', name: '사무', active: true, retention: '1' }] })],
  ['RT-D13', 'deny', '★접수담당이 목록 밖 코드로 수신 문서 생성',
    () => setDoc(doc(as('u_receiver', 'recv@a.kr'), 'documents', 'alpha_rt_in'),
      { facilityId: 'alpha', docType: 'inbound', receiptNo: '20261028-001', title: '수신 공문', status: '접수대기',
        receiptUserEmail: 'recv@a.kr', receiptDate: new Date(), retentionCode: '2' })],
  ['RT-D14', 'deny', '★기안자가 목록 밖 코드로 초안 생성',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_rt_new'),
      { facilityId: 'alpha', docType: 'internal', docForm: 'draft', status: '작성중', drafterEmail: 'active@a.kr', title: '새 기안', retentionCode: '100' })],
  ['RT-D15', 'deny', '★관리자가 완결 문서의 보존기간을 지움 (미지정으로)',
    () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'documents', 'alpha_rt_outdone'), { retentionCode: null })],
  ['RT-D16', 'deny', '★기안자가 회수하면서 보존기간을 바꿈 (결재중 → 작성중)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_recall0'), { status: '작성중', retentionCode: '1' })],
  ['RT-D17', 'deny', '★포털 발송이 받는 시설 문서에 보존기간을 미리 심음',
    () => setDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'beta_portal_new'),
      { facilityId: 'beta', docType: 'inbound', status: '포털도착', receiptNo: '',
        portalSenderFacilityId: 'alpha', portalSenderEmail: 'active@a.kr',
        portalSourceDocId: 'alpha_out_done', senderOrg: 'A시설', title: '포털 발송 시험', retentionCode: '1' })],
  ['RT-D18', 'deny', '★비활성 처리된 관리자가 바꿈',
    () => updateDoc(doc(as('u_admin_off', 'adminoff@a.kr'), 'documents', 'alpha_done'), { retentionCode: '1' })],
  ['RT-D19', 'deny', '★기안자가 취소하면서 보존기간을 바꿈 (작성중 → 취소)',
    () => updateDoc(doc(as('u_active', 'active@a.kr'), 'documents', 'alpha_numbered'), { status: '취소', cancelReason: '중복', retentionCode: '1' })],

  // ── 오류 기록 (EL, v2.1.63) — 화면 오류를 남기는 곳. 쓰기는 본인 명의·자기 시설·정해진 칸만, 읽기는 그 시설 관리자(+최고관리자)만 ──
  //   고치기·지우기는 누구도 못 한다(90일 뒤 TTL 정책이 지운다). 기록은 errorLog.buildErrorLog 가 만든 모양 그대로.
  ['EL-A1', 'allow', '활성 직원이 자기 시설 오류를 기록', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha'))],
  ['EL-A2', 'allow', '레거시 계정(active 필드 없음)도 기록', () => elCreate('u_legacy', 'legacy@a.kr', elNew('u_legacy', 'legacy@a.kr', 'alpha'))],
  ['EL-A3', 'allow', '최고관리자가 보고 있는 다른 시설(beta) 이름으로 기록', () => elCreate('u_super', 'super@a.kr', elNew('u_super', 'super@a.kr', 'beta'))],
  ['EL-A4', 'allow', '파일 없는 화면 오류 (fileSize null)', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { kind: 'vue', fileName: '', fileSize: null, docNo: '' }))],
  ['EL-A5', 'allow', '관리자가 자기 시설 기록을 최신순·기간으로 조회', () => elQuery('u_admin', 'admin@a.kr', 'alpha')],
  ['EL-A6', 'allow', '최고관리자가 다른 시설(beta) 기록을 조회', () => elQuery('u_super', 'super@a.kr', 'beta')],
  ['EL-A7', 'allow', '관리자가 자기 시설 기록 한 건을 읽음', () => getDoc(doc(as('u_admin', 'admin@a.kr'), 'errorLogs', 'el_alpha'))],
  ['EL-D1', 'deny', '★로그인 안 한 사람이 기록', () => setDoc(doc(collection(testEnv.unauthenticatedContext().firestore(), 'errorLogs')), elNew('u_active', 'active@a.kr', 'alpha'))],
  ['EL-D2', 'deny', '★승인 대기 계정이 기록', () => elCreate('u_pending', 'pending@a.kr', elNew('u_pending', 'pending@a.kr', 'alpha'))],
  ['EL-D3', 'deny', '★다른 시설 이름으로 기록', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'beta'))],
  ['EL-D4', 'deny', '★남의 uid 로 기록', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { uid: 'u_admin' }))],
  ['EL-D5', 'deny', '★남의 이메일로 기록', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { email: 'admin@a.kr' }))],
  ['EL-D6', 'deny', '★정해지지 않은 칸을 끼워 넣음', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { extra: 'x' }))],
  ['EL-D7', 'deny', '★메시지 501자', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { message: '가'.repeat(501) }))],
  ['EL-D8', 'deny', '★userAgent 301자', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { userAgent: 'u'.repeat(301) }))],
  ['EL-D9', 'deny', '★createdAt 을 화면 시계로 (서버 시각이 아님)', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { createdAt: new Date() }))],
  ['EL-D10', 'deny', '★expireAt 을 1년 뒤로 (TTL 우회)', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { expireAt: Timestamp.fromMillis(Date.now() + 365 * 86400000) }))],
  ['EL-D11', 'deny', '★expireAt 이 이미 지남', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { expireAt: Timestamp.fromMillis(Date.now() - 86400000) }))],
  ['EL-D12', 'deny', '★목록 밖 종류', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { kind: 'hack' }))],
  ['EL-D13', 'deny', '★빈 메시지', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { message: '' }))],
  ['EL-D14', 'deny', '★fileSize 가 문자열', () => elCreate('u_active', 'active@a.kr', elNew('u_active', 'active@a.kr', 'alpha', { fileSize: '1234' }))],
  ['EL-D15', 'deny', '★필수 칸(online) 빠짐', () => { const d = elNew('u_active', 'active@a.kr', 'alpha'); delete d.online; return elCreate('u_active', 'active@a.kr', d) }],
  ['EL-D16', 'deny', '★제휴기관 시설 이름으로 최고관리자가 기록', () => elCreate('u_super', 'super@a.kr', elNew('u_super', 'super@a.kr', 'gamma'))],
  ['EL-D17', 'deny', '★일반 직원이 자기 시설 기록을 조회', () => elQuery('u_active', 'active@a.kr', 'alpha')],
  ['EL-D18', 'deny', '★접수담당이 자기 시설 기록 한 건을 읽음', () => getDoc(doc(as('u_receiver', 'recv@a.kr'), 'errorLogs', 'el_alpha'))],
  ['EL-D19', 'deny', '★다른 시설 관리자가 alpha 기록을 조회', () => elQuery('u_admin_beta', 'adminb@b.kr', 'alpha')],
  ['EL-D20', 'deny', '★관리자가 시설 조건 없이 전체 조회', () => elQuery('u_admin', 'admin@a.kr', null)],
  ['EL-D21', 'deny', '★최고관리자가 시설 조건 없이 전체 조회 (제휴기관까지 섞임)', () => elQuery('u_super', 'super@a.kr', null)],
  ['EL-D22', 'deny', '★최고관리자가 제휴기관 기록을 조회', () => elQuery('u_super', 'super@a.kr', 'gamma')],
  ['EL-D23', 'deny', '★비활성 관리자가 조회', () => elQuery('u_admin_off', 'adminoff@a.kr', 'alpha')],
  ['EL-D24', 'deny', '★관리자가 기록을 고침', () => updateDoc(doc(as('u_admin', 'admin@a.kr'), 'errorLogs', 'el_alpha'), { message: '고침' })],
  ['EL-D25', 'deny', '★최고관리자가 기록을 지움', () => deleteDoc(doc(as('u_super', 'super@a.kr'), 'errorLogs', 'el_alpha'))],
  ['EL-D26', 'deny', '★기록한 본인이 지움', () => deleteDoc(doc(as('u_active', 'active@a.kr'), 'errorLogs', 'el_alpha'))],
]

let failed = 0
const failures = []
console.log('\n검사 대상:', rulesPath)
console.log('(검사마다 데이터를 초기화해 앞 검사의 영향을 차단합니다)\n')

for (const [id, kind, desc, fn] of checks) {
  await reseed()
  try {
    await (kind === 'allow' ? assertSucceeds(fn()) : assertFails(fn()))
    console.log(`  ✅ ${id}  ${kind === 'allow' ? '허용됨' : '차단됨'}  ${desc}`)
  } catch {
    failed++
    failures.push(id)
    const got = kind === 'allow' ? '차단됨 ← 정상 사용자가 막힘' : '허용됨 ← 구멍'
    console.log(`  ❌ ${id}  ${got}  ${desc}`)
  }
}
await testEnv.cleanup()

console.log(`\n결과: ${checks.length - failed}/${checks.length} 기대대로`)
if (failed) console.log(`⚠️  기대와 다른 항목: ${failures.join(', ')}`)
process.exit(failed ? 1 : 0)
