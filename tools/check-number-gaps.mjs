// 결번 사유 기록 — 결번 찾기·행 묶기·저장 모양 (ER-032 후속, 2026-10-26)
// 사용법: node tools/check-number-gaps.mjs   (npm test 에 포함)
// 규칙·실제 조회는 에뮬레이터 검사(npm run check:rules 의 NG-*, npm run check:number-gaps)가 본다.
// 여기서는 에뮬레이터 없이 볼 수 있는 것만 — 화면이 쓰는 함수를 그대로 불러 시험한다(복사본 금지).
import fs from 'fs'
import './lib/src-import.mjs'

const {
  detectGaps, gapDocId, seqOfDoc, buildGapRows, gapSummary, buildGapRecord, buildGapEdit,
  gapReasonError, GAP_REASON_MAX, seriesKeyOf, gapLabel, defaultGapYear
} = await import('../src/utils/numberGaps.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}
const e = (seq, status = '결재중', id = `d${seq}`) => ({ id, seq, status })

// ── 결번 찾기: 1..카운터 중 어느 문서도 쥐고 있지 않은 번호 ──
expect('G1 카운터 5, 문서 1·2·4 → 결번 3·5 (끝 번호 결번)', detectGaps(5, [e(1), e(2), e(4)]).gaps, [3, 5])
expect('G2 번호 예약된 작성중 초안은 결번이 아니다', detectGaps(3, [e(1), e(2), e(3, '작성중')]).gaps, [])
expect('G3 작성중 초안은 drafting 으로 따로 돌려준다', detectGaps(3, [e(1), e(3, '작성중')]).drafting.map(x => x.seq), [3])
expect('G4 취소·반송 문서도 번호를 쥐고 있다', detectGaps(3, [e(1, '취소'), e(2, '반송'), e(3, '완결')]).gaps, [])
expect('G5 카운터 0 → 결번 없음', detectGaps(0, []).gaps, [])
expect('G6 카운터 없음(null) → 결번 없음', detectGaps(null, []).gaps, [])
expect('G7 카운터 없음(undefined) → 결번 없음', detectGaps(undefined, [e(1)]).gaps, [])
expect('G8 카운터 없는데 번호 있는 문서 → beyond (데이터 이상, 결번 아님)', detectGaps(null, [e(1), e(2)]).beyond.map(x => x.seq), [1, 2])
expect('G9 카운터보다 큰 번호 → beyond', detectGaps(2, [e(1), e(2), e(5)]).beyond.map(x => x.seq), [5])
expect('G10 같은 번호 두 문서 → 결번 아님', detectGaps(2, [e(1), e(2, '결재중', 'a'), e(2, '완결', 'b')]).gaps, [])
expect('G11 같은 번호 두 문서 → duplicates 로 드러낸다', detectGaps(2, [e(1), e(2, '결재중', 'a'), e(2, '완결', 'b')]).duplicates,
  [{ seq: 2, ids: ['a', 'b'] }])
expect('G12 정수가 아닌 연번(문자열·소수·0·음수·null)은 번호를 쥔 것으로 치지 않는다',
  detectGaps(3, [{ id: 'x', seq: '1' }, { id: 'y', seq: 2.5 }, { id: 'z', seq: 0 }, { id: 'w', seq: -1 }, { id: 'v', seq: null }, e(3)]).gaps, [1, 2])
expect('G13 정수가 아닌 연번은 invalid 로 드러낸다', detectGaps(3, [{ id: 'x', seq: '1' }, e(3)]).invalid.map(x => x.id), ['x'])
expect('G14 카운터가 문자열·소수면 0 으로 본다 (결번을 지어내지 않는다)', [detectGaps('5', []).gaps, detectGaps(2.5, []).gaps], [[], []])
expect('G15 순서 무관 — 결번은 오름차순', detectGaps(6, [e(5), e(1), e(3)]).gaps, [2, 4, 6])
expect('G16 카운터 1000 · 문서 없음 → 1000건', detectGaps(1000, []).gaps.length, 1000)

// ── 문서에서 연번 읽기: 수신=inboundSeq, 내부·발송=docNoSeq ──
expect('Q1 내부문서 연번 = docNoSeq', seqOfDoc('internal', { docNoSeq: 24, inboundSeq: 3 }), 24)
expect('Q2 외부발송 연번 = docNoSeq', seqOfDoc('outbound', { docNoSeq: 7 }), 7)
expect('Q3 수신 연번 = inboundSeq (외부접수 번호)', seqOfDoc('inbound', { inboundSeq: 3, docNoSeq: 9 }), 3)
expect('Q4 칸이 없으면 null', seqOfDoc('inbound', { receiptNo: '20261026-001' }), null)
expect('Q5 시리즈 키 = 카운터 이름의 가운데 칸', [seriesKeyOf('internal', 'c6'), seriesKeyOf('outbound'), seriesKeyOf('inbound')], ['c6', 'OUTBOUND', 'INBOUND'])

// ── 문서 ID: 카운터 이름(counters/{시설}_{키}_{연도}) + _{연번} ──
expect('I1 결번 ID', gapDocId({ facilityId: 'yesi', seriesKey: 'c6', year: 2026, seq: 24 }), 'yesi_c6_2026_24')
expect('I2 수신 결번 ID', gapDocId({ facilityId: 'alpha', seriesKey: 'INBOUND', year: 2026, seq: 3 }), 'alpha_INBOUND_2026_3')
expect('I3 표시 번호 = {머리}-{연번} (기안번호와 같은 모양)', [gapLabel('조직지원', 24), gapLabel('외부접수', 3)], ['조직지원-24', '외부접수-3'])

// ── 대장에 보일 행: 번호 순, 기록 상태가 같은 연속 결번은 한 줄로 ──
const recs = { 2: { reason: '상신 중 창 닫힘', createdByName: '홍길동' }, 7: { reason: '수기 대장 사용' }, 8: { reason: '수기 대장 사용' } }
const rows = buildGapRows({ gaps: [1, 2, 3, 4, 6, 7, 8], drafting: [{ seq: 5, id: 'dr5', drafterName: '김철수' }], records: recs, prefix: '조직지원' })
expect('W1 행 순서·묶음 (1 미기록 / 2 기록 / 3~4 미기록 / 5 작성중 / 6 미기록 / 7~8 같은 사유)',
  rows.map(r => `${r.kind}:${r.seqs.join(',')}`), ['gap:1', 'gap:2', 'gap:3,4', 'drafting:5', 'gap:6', 'gap:7,8'])
expect('W2 묶음 표시 번호', rows.map(r => r.label), ['조직지원-1', '조직지원-2', '조직지원-3~4', '조직지원-5', '조직지원-6', '조직지원-7~8'])
expect('W3 기록된 행은 사유를 들고 있다', rows[1].record.reason, '상신 중 창 닫힘')
expect('W4 미기록 행은 record 가 null', rows[0].record, null)
expect('W5 요약 — 결번 7건 중 미기록 4건 (작성중은 결번이 아님)', gapSummary(rows), { total: 7, unrecorded: 4 })
expect('W6 결번 없음 → 행 없음', buildGapRows({ gaps: [], drafting: [], records: {}, prefix: 'x' }), [])

// ── 저장 모양: 규칙(numberGaps create)이 요구하는 칸과 정확히 같아야 한다 ──
const TS = '__ts__'
const me = { email: 'active@a.kr', name: '활성직원' }
const rec = buildGapRecord({ facilityId: 'alpha', series: 'internal', seriesKey: 'c6', categoryName: '조직지원', year: 2026, seq: 24, prefix: '조직지원' },
  '  상신 중 창이 닫혀 번호만 소비됨  ', me, TS)
expect('R1 기록 칸 목록', Object.keys(rec).sort(), ['categoryName', 'createdAt', 'createdBy', 'createdByName', 'facilityId', 'history', 'label',
  'reason', 'seq', 'series', 'seriesKey', 'updatedAt', 'updatedBy', 'updatedByName', 'year'].sort())
expect('R2 사유는 앞뒤 공백을 지운다', rec.reason, '상신 중 창이 닫혀 번호만 소비됨')
expect('R3 처음 기록은 이력이 비어 있다', rec.history, [])
expect('R4 작성자 = 나, 수정자도 처음엔 나', [rec.createdBy, rec.updatedBy, rec.createdByName], ['active@a.kr', 'active@a.kr', '활성직원'])
expect('R5 표시 번호', rec.label, '조직지원-24')
const old = { ...rec, createdAt: 'T1', updatedAt: 'T1', history: [] }
const adm = { email: 'admin@a.kr', name: '관리자' }
const ed = buildGapEdit(old, '파일 30MB 초과로 상신 실패 후 창 닫힘', adm, TS)
expect('E1 수정 칸은 사유·이력·수정자·수정일 뿐', Object.keys(ed).sort(), ['history', 'reason', 'updatedAt', 'updatedBy', 'updatedByName'])
expect('E2 이력에 직전 사유가 한 줄 붙는다', ed.history, [{ reason: '상신 중 창이 닫혀 번호만 소비됨', by: 'active@a.kr', byName: '활성직원', at: 'T1' }])
const ed2 = buildGapEdit({ ...old, ...ed, updatedAt: 'T2' }, '세 번째', me, TS)
expect('E3 두 번째 수정 — 앞 이력은 그대로, 한 줄 더', ed2.history.map(h => h.reason), ['상신 중 창이 닫혀 번호만 소비됨', '파일 30MB 초과로 상신 실패 후 창 닫힘'])

// ── 사유 검사: 규칙이 거부할 값을 먼저 걸러 이유를 말한다 ──
expect('V1 빈 사유', !!gapReasonError(''), true)
expect('V2 공백만', !!gapReasonError('   \n '), true)
expect('V3 최대 길이 초과', !!gapReasonError('가'.repeat(GAP_REASON_MAX + 1)), true)
expect('V4 최대 길이 그대로는 통과', gapReasonError('가'.repeat(GAP_REASON_MAX)), '')
expect('V5 정상', gapReasonError('수기 대장 사용분'), '')
expect('V6 규칙과 같은 한도 (firestore.rules numberGaps — 500자)', GAP_REASON_MAX, 500)
const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
expect('V7 규칙 파일에도 500 이 적혀 있다 (한쪽만 고치면 이유 모를 거부)', /match \/numberGaps\/\{gapId\}[\s\S]*size\(\) <= 500/.test(rules), true)

// ── 결번 확인 연도: 대장 기간의 끝 → 시작 → 올해 ──
const now = new Date('2026-10-26T10:00:00')
expect('Y1 기간 끝이 있으면 그 해', defaultGapYear({ dateFrom: '2025-01-01', dateTo: '2025-12-31' }, now), 2025)
expect('Y2 시작만 있으면 그 해', defaultGapYear({ dateFrom: '2025-03-01' }, now), 2025)
expect('Y3 기간 없음 → 올해', defaultGapYear({}, now), 2026)

// ── 세 대장이 결번 칸을 쓰는가 (화면 연결 확인) ──
for (const [file, series] of [['InternalRegister.vue', 'internal'], ['OutboundRegister.vue', 'outbound'], ['Register.vue', 'inbound']]) {
  const src = fs.readFileSync(new URL(`../src/views/docs/${file}`, import.meta.url), 'utf8')
  expect(`U-${series} ${file} 이 결번 칸(NumberGapPanel series="${series}")을 붙인다`, new RegExp(`<NumberGapPanel[^>]*series="${series}"`).test(src), true)
}

if (failures.length) {
  console.error(`❌ 결번 검사 실패 ${failures.length}/${count}건`)
  failures.forEach(f => console.error('  · ' + f))
  process.exit(1)
}
console.log(`✅ 결번 검사 통과 ${count}/${count}건`)
