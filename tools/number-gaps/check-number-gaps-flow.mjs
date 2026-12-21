// 결번 사유 기록 흐름 검사 (ER-032 후속, 2026-10-26) — 에뮬레이터 전용(클라우드 접속 없음), 운영과 같은 규칙 파일로
//   화면이 쓰는 함수(numberGaps.fetchGapState·recordGaps·editGaps)를 그대로 돌린다 — 조회 권한(목록 조회 증명)까지 실제로 본다.
// 사용법: npm run check:number-gaps
// 종료코드 0 = 전부 기대대로, 1 = 하나라도 다름
//
// 대조군: 대장 목록(기간으로 거른 것)에서 결번을 계산하면 기간 밖 문서가 결번처럼 보인다(가짜 결번) — 먼저 그것을 재현한다.
// ⚠ 에뮬레이터는 복합 색인을 요구하지 않는다. 결번 조회는 등호 조건만 써서 운영에서도 복합 색인이 필요 없다(단일 필드 병합).
process.env.TZ = 'Asia/Seoul'

import fs from 'fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore'
import { fetchGapState, recordGaps, editGaps, detectGaps, gapDocId } from '../../src/utils/numberGaps.js'

const rulesPath = process.argv[2] || 'firestore.rules'
if (!fs.existsSync(rulesPath)) { console.error('규칙 파일을 찾을 수 없습니다:', rulesPath); process.exit(2) }

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-numbergaps',
  firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8080 }
})

const USERS = {
  rev:   { email: 'rev@a.kr',   name: '검토자',   facilityId: 'alpha', role: 'reviewer',   active: true },
  user:  { email: 'user@a.kr',  name: '일반직원', facilityId: 'alpha', role: 'user',       active: true },
  user2: { email: 'user2@a.kr', name: '일반직원2', facilityId: 'alpha', role: 'user',      active: true },
  admin: { email: 'admin@a.kr', name: '관리자',   facilityId: 'alpha', role: 'admin',      active: true },
  // 다른 시설 소속 최고관리자 — 우리 시설 문서는 읽지만 카운터는 못 읽는다(규칙 myCounter)
  zsup:  { email: 'zsup@z.kr',  name: '타시설최고', facilityId: 'zeta', role: 'superadmin', active: true }
}
const as = (uid) => testEnv.authenticatedContext(uid, { email: USERS[uid].email }).firestore()
const me = (uid) => ({ email: USERS[uid].email, name: USERS[uid].name })
const kst = (s) => new Date(`${s}+09:00`)
const CATS = [{ code: 'c6', name: '조직지원' }, { code: 'c7', name: '서비스지원' }, { code: 'c8', name: '이어받기' }]

const internal = (id, seq, status, at, over = {}) => ({
  facilityId: 'alpha', docType: 'internal', docForm: 'draft', status, drafterEmail: 'user@a.kr', drafterName: '일반직원',
  title: `기안 ${id}`, draftNo: `조직지원-${seq}`, docNoCategory: 'c6', docNoSeq: seq, docNoYear: 2026, submittedAt: kst(at), ...over
})

await testEnv.clearFirestore()
await testEnv.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore()
  await setDoc(doc(db, 'settings', 'orgInfo'), { isInitialized: true, name: '테스트' })
  for (const [uid, data] of Object.entries(USERS)) await setDoc(doc(db, 'users', uid), data)
  await setDoc(doc(db, 'facilities', 'alpha'), { name: 'A시설', kind: 'internal', active: true })
  await setDoc(doc(db, 'facilities', 'zeta'), { name: 'Z시설', kind: 'internal', active: true })
  // 내부문서 조직지원: 1~19 는 1~9월(대장 기간 밖), 20~23 은 10월, 24 없음(결번), 25 작성중 예약
  await setDoc(doc(db, 'counters', 'alpha_c6_2026'), { seq: 25 })
  for (let s = 1; s <= 19; s++) await setDoc(doc(db, 'documents', `in_${s}`), internal(s, s, '완결', `2026-0${1 + (s % 9)}-10T10:00:00`))
  await setDoc(doc(db, 'documents', 'in_20'), internal(20, 20, '완결', '2026-10-05T10:00:00'))
  await setDoc(doc(db, 'documents', 'in_21'), internal(21, 21, '취소', '2026-10-06T10:00:00', { cancelReason: '중복' }))
  await setDoc(doc(db, 'documents', 'in_22'), internal(22, 22, '결재중', '2026-10-07T10:00:00'))
  await setDoc(doc(db, 'documents', 'in_23'), internal(23, 23, '반송', '2026-10-08T10:00:00'))
  await setDoc(doc(db, 'documents', 'in_25'), internal(25, 25, '작성중', '2026-10-26T10:00:00', { submittedAt: null }))
  // 같은 번호 24 를 가진 "다른 해·다른 시설" 문서 — 2026년 alpha 의 결번 24 를 메우면 안 된다
  await setDoc(doc(db, 'documents', 'in_2025_24'), internal(24, 24, '완결', '2025-10-01T10:00:00', { docNoYear: 2025 }))
  await setDoc(doc(db, 'documents', 'zeta_24'), internal(24, 24, '완결', '2026-10-01T10:00:00', { facilityId: 'zeta' }))
  // 서비스지원(c7): 결번 없음
  await setDoc(doc(db, 'counters', 'alpha_c7_2026'), { seq: 1 })
  await setDoc(doc(db, 'documents', 'c7_1'), internal(1, 1, '완결', '2026-10-01T10:00:00', { docNoCategory: 'c7', draftNo: '서비스지원-1' }))
  // 이어받기(c8): 시작 번호 10 으로 올린 분류(R062) — 1~10 이 한 줄로 묶여야 한다
  await setDoc(doc(db, 'counters', 'alpha_c8_2026'), { seq: 10 })
  // 외부발송: 1 발송완료, 2 반송, 3 없음
  await setDoc(doc(db, 'counters', 'alpha_OUTBOUND_2026'), { seq: 3 })
  await setDoc(doc(db, 'documents', 'out_1'), { facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '발송완료', drafterEmail: 'user@a.kr',
    draftNo: 'A시설-1', docNoCategory: 'OUTBOUND', docNoSeq: 1, docNoYear: 2026, title: '발송 1' })
  await setDoc(doc(db, 'documents', 'out_2'), { facilityId: 'alpha', docType: 'outbound', docForm: 'official', status: '반송', drafterEmail: 'user@a.kr',
    draftNo: 'A시설-2', docNoCategory: 'OUTBOUND', docNoSeq: 2, docNoYear: 2026, title: '발송 2' })
  // 수신: 외부접수 1·2·4·5, 3 은 접수 뒤 삭제된 문서
  await setDoc(doc(db, 'counters', 'alpha_INBOUND_2026'), { seq: 5 })
  for (const s of [1, 2, 4, 5]) {
    await setDoc(doc(db, 'documents', `rc_${s}`), { facilityId: 'alpha', docType: 'inbound', status: '배정완료', title: `수신 ${s}`,
      receiptNo: `20261001-00${s}`, receiptDate: kst(`2026-10-0${s}T10:00:00`), inboundNo: `외부접수-${s}`, inboundSeq: s, inboundYear: 2026 })
  }
})

const results = []
const check = (id, label, ok, detail = '') => results.push({ id, label, ok, detail })
const keyOf = (st, k) => st.keys.find(x => x.seriesKey === k)
const rowsOf = (st, k) => (keyOf(st, k)?.rows || []).map(r => `${r.kind}:${r.label}${r.record ? '✎' : ''}`)

// ── 대조군: 대장 목록(10월만)에서 계산하면 1~19 가 가짜 결번이 된다 ──
{
  const octOnly = [20, 21, 22, 23].map(s => ({ id: `in_${s}`, seq: s, status: '완결' }))
  const g = detectGaps(25, octOnly).gaps
  check('C1', '대조군 — 기간으로 거른 대장 목록으로 계산하면 가짜 결번이 생긴다 (1~19·24·25)', g.length === 21, `결번 ${g.length}건`)
}

// ── F: 화면 함수 그대로 ──
let st = await fetchGapState(as('rev'), { facilityId: 'alpha', series: 'internal', year: 2026, categories: CATS })
check('F1', '내부문서 조직지원 — 결번은 24 하나, 25 는 작성중(예약), 취소·반송은 번호를 쥠',
  JSON.stringify(rowsOf(st, 'c6')) === JSON.stringify(['gap:조직지원-24', 'drafting:조직지원-25']), JSON.stringify(rowsOf(st, 'c6')))
check('F2', '다른 해·다른 시설의 같은 번호(24)가 결번을 메우지 않는다', keyOf(st, 'c6')?.summary.total === 1, JSON.stringify(keyOf(st, 'c6')?.summary))
check('F3', '서비스지원(c7)은 결번 없음', (keyOf(st, 'c7')?.rows || []).length === 0)
check('F4', '이어받기(c8) 1~10 은 한 줄로 묶인다', JSON.stringify(rowsOf(st, 'c8')) === JSON.stringify(['gap:이어받기-1~10']), JSON.stringify(rowsOf(st, 'c8')))

const S6 = { facilityId: 'alpha', series: 'internal', seriesKey: 'c6', categoryName: '조직지원', year: 2026, prefix: '조직지원' }
try {
  await recordGaps(as('user'), { series: S6, seqs: [24], reason: '상신 중 창이 닫혀 번호만 소비됨', me: me('user'), ts: serverTimestamp() })
  st = await fetchGapState(as('rev'), { facilityId: 'alpha', series: 'internal', year: 2026, categories: CATS })
  const r = keyOf(st, 'c6').rows[0]
  check('F5', '일반 직원이 결번 24 사유 기록 → 대장에 사유·작성자가 보인다',
    r.record?.reason === '상신 중 창이 닫혀 번호만 소비됨' && r.record?.createdByName === '일반직원' && keyOf(st, 'c6').summary.unrecorded === 0)
} catch (e) { check('F5', '일반 직원이 결번 24 사유 기록', false, e.code || e.message) }

try {
  await recordGaps(as('user2'), { series: S6, seqs: [24], reason: '덮어쓰기 시도', me: me('user2'), ts: serverTimestamp() })
  check('F6', '다른 직원이 같은 번호를 다시 기록 → 거부(덮어쓰기 불가)', false, '허용됨')
} catch (e) { check('F6', '다른 직원이 같은 번호를 다시 기록 → 거부(덮어쓰기 불가)', e.code === 'permission-denied', e.code) }

const id24 = gapDocId({ ...S6, seq: 24 })
try {
  await editGaps(as('user'), { ids: [id24], reason: '직원이 고침', me: me('user'), ts: serverTimestamp() })
  check('F7', '일반 직원이 사유 수정 → 거부', false, '허용됨')
} catch (e) { check('F7', '일반 직원이 사유 수정 → 거부', e.code === 'permission-denied', e.code) }

try {
  await editGaps(as('admin'), { ids: [id24], reason: '붙임 30MB 초과로 상신 실패 후 창 닫힘', me: me('admin'), ts: serverTimestamp() })
  const after = (await getDoc(doc(as('rev'), 'numberGaps', id24))).data()
  check('F8', '관리자 수정 → 새 사유 + 이력에 직전 사유(누가 적었는지)',
    after.reason === '붙임 30MB 초과로 상신 실패 후 창 닫힘' && after.history.length === 1 &&
    after.history[0].reason === '상신 중 창이 닫혀 번호만 소비됨' && after.history[0].by === 'user@a.kr' && after.updatedBy === 'admin@a.kr')
} catch (e) { check('F8', '관리자 수정', false, e.code || e.message) }

try {
  const S8 = { ...S6, seriesKey: 'c8', categoryName: '이어받기', prefix: '이어받기' }
  await recordGaps(as('user'), { series: S8, seqs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], reason: '수기 대장 사용분', me: me('user'), ts: serverTimestamp() })
  st = await fetchGapState(as('rev'), { facilityId: 'alpha', series: 'internal', year: 2026, categories: CATS })
  check('F9', '묶인 10건을 한 번에 기록 → 여전히 한 줄, 미기록 0', JSON.stringify(rowsOf(st, 'c8')) === JSON.stringify(['gap:이어받기-1~10✎']) &&
    keyOf(st, 'c8').summary.unrecorded === 0, JSON.stringify(rowsOf(st, 'c8')))
} catch (e) { check('F9', '묶인 10건을 한 번에 기록', false, e.code || e.message) }

try {
  st = await fetchGapState(as('rev'), { facilityId: 'alpha', series: 'outbound', year: 2026, orgName: 'A시설' })
  check('F10', '외부발송 — 결번 3 하나 (반송 문서는 번호를 쥠)', JSON.stringify(rowsOf(st, 'OUTBOUND')) === JSON.stringify(['gap:A시설-3']), JSON.stringify(rowsOf(st, 'OUTBOUND')))
} catch (e) { check('F10', '외부발송 결번', false, e.code || e.message) }

try {
  st = await fetchGapState(as('rev'), { facilityId: 'alpha', series: 'inbound', year: 2026 })
  check('F11', '수신 — 지워진 외부접수-3 이 결번', JSON.stringify(rowsOf(st, 'INBOUND')) === JSON.stringify(['gap:외부접수-3']), JSON.stringify(rowsOf(st, 'INBOUND')))
} catch (e) { check('F11', '수신 결번', false, e.code || e.message) }

try {
  st = await fetchGapState(as('zsup'), { facilityId: 'alpha', series: 'internal', year: 2026, categories: CATS })
  const allDenied = st.keys.every(k => k.counterError === 'denied' && k.rows.length === 0)
  check('F12', '다른 시설 소속 최고관리자 — 카운터를 못 읽으면 결번을 지어내지 않고 "확인 불가"로 돌려준다', allDenied,
    JSON.stringify(st.keys.map(k => [k.seriesKey, k.counterError, k.rows.length])))
} catch (e) { check('F12', '다른 시설 최고관리자', false, e.code || e.message) }

try {
  await fetchGapState(as('user'), { facilityId: 'alpha', series: 'internal', year: 2026, categories: CATS })
  check('F13', '일반 직원(자기 기안분만 읽음)의 시설 전체 결번 조회 → 거부 (화면은 이 사람에게 결번 칸을 보이지 않는다)', false, '허용됨')
} catch (e) { check('F13', '일반 직원의 시설 전체 결번 조회 → 거부', e.code === 'permission-denied', e.code) }

await testEnv.cleanup()
let failed = 0
for (const r of results) {
  if (!r.ok) failed++
  console.log(`  ${r.ok ? '✅' : '❌'} ${r.id}  ${r.label}${r.detail ? `  (${r.detail})` : ''}`)
}
console.log(`\n결과: ${results.length - failed}/${results.length} 기대대로`)
process.exit(failed ? 1 : 0)
