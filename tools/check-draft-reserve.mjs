// ER-032 기안번호 예약 — 번호 모양·입력 검사·"이미 번호 있음" 판정, 그리고 상신 화면이 옛 흐름으로 돌아가지 않았는지.
// 사용법: node tools/check-draft-reserve.mjs   (npm test 에 포함)
// 트랜잭션·규칙은 에뮬레이터 검사(npm run check:draft-reserve)가 본다. 여기서는 에뮬레이터 없이 볼 수 있는 것만.
import fs from 'fs'
import './lib/src-import.mjs'

const { numberingInputError, buildNumbering, existingNumbering, CATEGORY_CODE_RE, OUTBOUND_CODE } = await import('../src/utils/draftReserve.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}

// ── 번호 모양: 규칙(draftReserveOk)은 "번호 글자의 끝 == '-' + 연번"·외부발송 ↔ OUTBOUND 를 본다 ──
const internal = { kind: 'internal', facilityId: 'alpha', categoryCode: 'c6', categoryName: '조직지원' }
const outbound = { kind: 'outbound', facilityId: 'alpha', orgName: '예시빌리지' }
expect('B1 내부문서 = {분류이름}-{연번}, 코드는 분류코드', buildNumbering(internal, 24, 2026),
  { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })
expect('B2 외부발송 = {시설명}-{연번}, 코드는 OUTBOUND', buildNumbering(outbound, 1, 2026),
  { draftNo: '예시빌리지-1', docNoCategory: OUTBOUND_CODE, docNoSeq: 1, docNoYear: 2026 })
expect('B3 연번에 자리수 채움 없음 (공문 실물이 \'서비스지원 - 6\')', buildNumbering(internal, 6, 2026).draftNo, '조직지원-6')

// ── 입력 검사: 규칙이 거부할 값을 먼저 걸러 원인 있는 문구를 준다 ──
expect('V1 정상 내부 → 없음', numberingInputError(internal), '')
expect('V2 정상 외부 → 없음', numberingInputError(outbound), '')
expect('V3 시설 없음', numberingInputError({ ...internal, facilityId: '' }), '시설 정보가 없어 기안번호를 만들 수 없습니다.')
expect('V4 분류코드에 한글', !!numberingInputError({ ...internal, categoryCode: '조직' }), true)
expect('V5 분류코드에 밑줄 (카운터 ID 세그먼트를 삼킴)', !!numberingInputError({ ...internal, categoryCode: 'c_6' }), true)
expect('V6 대문자 코드 허용 (운영 CAT1)', numberingInputError({ ...internal, categoryCode: 'CAT1' }), '')
expect('V7 분류 이름 없음', numberingInputError({ ...internal, categoryName: '' }), '업무 분류를 선택해야 기안번호를 만들 수 있습니다.')
expect('V8 외부발송 시설명 없음 → 이름 없는 번호 차단', !!numberingInputError({ ...outbound, orgName: '' }), true)
expect('V9 분류코드 정규식 = 규칙 counters 의 [A-Za-z0-9]+', CATEGORY_CODE_RE.source, '^[A-Za-z0-9]+$')

// ── 이미 번호 있음: 재시도·이어쓰기·반려 후 재상신은 새로 받지 않는다 ──
expect('E1 번호 없음 → null', existingNumbering({ status: '작성중' }), null)
expect('E2 빈 문자열 → null', existingNumbering({ draftNo: '' }), null)
expect('E3 예약된 문서 → 그 번호', existingNumbering({ draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 }),
  { draftNo: '조직지원-24', docNoCategory: 'c6', docNoSeq: 24, docNoYear: 2026 })
expect('E4 연번 칸 없는 옛 문서도 "있음"', existingNumbering({ draftNo: '2026-0005' }),
  { draftNo: '2026-0005', docNoCategory: null, docNoSeq: null, docNoYear: null })

// ── 상신 화면이 옛 흐름(번호를 메모리에만 보관 → 마지막 쓰기에서 붙임)으로 돌아가지 않았는가 ──
const draftVue = fs.readFileSync(new URL('../src/views/docs/Draft.vue', import.meta.url), 'utf8')
const script = draftVue.slice(draftVue.indexOf('<script'))
expect('S1 Draft.vue 가 reserveDraftNo 로 번호를 받는다', /reserveDraftNo\(db,/.test(script), true)
expect('S2 메모리 보관(pendingNumbering)·옛 채번 함수가 없다', /pendingNumbering\.|ref\(null\)\s*\/\/.*번호|generateDraftNo\(|generateOutboundNo\(|generateDraftNo,|generateOutboundNo,/.test(script), false)
expect('S3 상신 쓰기에서 연번 칸을 다시 쓰지 않는다 (규칙이 변경 거부)', /patch\.docNo(Seq|Category|Year)/.test(script), false)
const submitAt = script.indexOf('const submitDraft')
const reserveAt = script.indexOf('reserveDraftNo(db,', submitAt)
const uploadAt = script.indexOf('uploadPendingAttachments(draftNo)', submitAt)
expect('S4 번호 예약이 첨부 업로드보다 먼저 (드라이브 폴더 이름 = 번호)', submitAt > 0 && reserveAt > submitAt && uploadAt > reserveAt, true)

if (failures.length) {
  console.error(`❌ 기안번호 예약 검사 실패 ${failures.length}/${count}건`)
  failures.forEach(f => console.error('  · ' + f))
  process.exit(1)
}
console.log(`✅ 기안번호 예약 ${count}개 기대대로 (ER-032)`)
