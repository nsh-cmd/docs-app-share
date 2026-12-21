// 보존기간 계산 검사 — src/utils/retention.js 의 순수 함수
// 사용법: node tools/check-retention.mjs   (npm test 에 포함)
//
// 근거: 「공공기록물 관리에 관한 법률 시행령」 [별표 1] 기록물 보존기간의 책정기준 (개정 2026. 8. 25.)
//   7단계 — 영구 · 준영구 · 30년 · 10년 · 5년 · 3년 · 1년.
// 기산일: 생산(처리 완결)·접수한 **다음 해 1월 1일** → 만료 = (완결·접수 연도 + N)년 12월 31일. 영구·준영구는 만료 없음.
// 문서마다 코드만 저장하고, 기산·만료는 완결 시각(completedAt)·접수 일시(receiptDate)로 계산한다.
import './lib/src-import.mjs'

const R = await import('../src/utils/retention.js')
const {
  RETENTION_TIERS, RETENTION_CODES, isRetentionCode, retentionLabel, retentionYears, kstYear,
  retentionExpiryYear, retentionStartYear, docRetention, defaultRetentionFor, expiryBaseRange,
  kstYearStart, planBulkFill, chunk
} = R

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}

// ── 단계 7개 (별표 1 순서) ──
expect('T1 코드 7개·순서', RETENTION_CODES, ['PERM', 'SEMI', '30', '10', '5', '3', '1'])
expect('T2 이름', RETENTION_TIERS.map(t => t.label), ['영구', '준영구', '30년', '10년', '5년', '3년', '1년'])
expect('T3 연수', RETENTION_TIERS.map(t => t.years), [null, null, 30, 10, 5, 3, 1])
expect('T4 단계마다 책정기준 요약이 있다', RETENTION_TIERS.every(t => typeof t.criteria === 'string' && t.criteria.length >= 10), true)
expect('T5 코드 판정', ['PERM', '1', '30', 'X', '', null, undefined, 3, '2'].map(isRetentionCode), [true, true, true, false, false, false, false, false, false])
expect('T6 이름 — 없거나 틀리면 미지정', [retentionLabel('10'), retentionLabel(''), retentionLabel(null), retentionLabel('9')], ['10년', '미지정', '미지정', '미지정'])
expect('T7 연수', [retentionYears('PERM'), retentionYears('SEMI'), retentionYears('5'), retentionYears('x')], [null, null, 5, null])

// ── 한국 시간 연도 (12월 31일 밤 = 그해, UTC 로는 다음 날이어도) ──
expect('Y1 KST 연말 밤 (UTC 12/31 15:30 = KST 1/1 00:30)', kstYear(new Date('2026-12-31T15:30:00Z')), 2027)
expect('Y2 KST 12/31 23:59', kstYear(new Date('2026-12-31T23:59:00+09:00')), 2026)
expect('Y3 Firestore Timestamp 모양(toDate)', kstYear({ toDate: () => new Date('2025-06-01T00:00:00+09:00') }), 2025)
expect('Y4 seconds 모양', kstYear({ seconds: Date.parse('2024-02-29T12:00:00+09:00') / 1000 }), 2024)
expect('Y5 문자열', kstYear('2026-10-28T09:00'), 2026)
expect('Y6 없음', [kstYear(null), kstYear(''), kstYear('엉터리')], [null, null, null])
expect('Y7 연초 경계 KST 1/1 00:00 = 그해', kstYear(new Date('2027-01-01T00:00:00+09:00')), 2027)

// ── 기산·만료 ──
expect('E1 기산 = 다음 해', retentionStartYear(2026), 2027)
expect('E2 1년 — 2026 완결 → 2027-12-31 만료', retentionExpiryYear('1', 2026), 2027)
expect('E3 3년', retentionExpiryYear('3', 2026), 2029)
expect('E4 5년', retentionExpiryYear('5', 2026), 2031)
expect('E5 10년', retentionExpiryYear('10', 2026), 2036)
expect('E6 30년', retentionExpiryYear('30', 2026), 2056)
expect('E7 영구·준영구는 만료 없음', [retentionExpiryYear('PERM', 2026), retentionExpiryYear('SEMI', 2026)], [null, null])
expect('E8 코드 없음·완결 전', [retentionExpiryYear('', 2026), retentionExpiryYear('3', null)], [null, null])
expect('E9 윤년 2月29日 완결도 연도만 본다', retentionExpiryYear('1', kstYear(new Date('2028-02-29T10:00:00+09:00'))), 2029)

// ── 문서 하나의 보존 상태 ──
const done = (over = {}) => ({ docType: 'internal', status: '완결', completedAt: new Date('2025-11-03T10:00:00+09:00'), retentionCode: '3', ...over })
{
  const r = docRetention(done(), 2028)
  expect('D1 내부 완결 3년', [r.code, r.label, r.baseYear, r.startYear, r.expiryYear, r.state], ['3', '3년', 2025, 2026, 2028, 'expiringThisYear'])
}
expect('D2 만료 지남', docRetention(done(), 2029).state, 'expired')
expect('D3 아직', docRetention(done(), 2027).state, 'active')
expect('D4 영구', docRetention(done({ retentionCode: 'PERM' }), 2100).state, 'permanent')
expect('D5 미지정', [docRetention(done({ retentionCode: undefined }), 2026).state, docRetention(done({ retentionCode: undefined }), 2026).label], ['unassigned', '미지정'])
expect('D6 결재중(완결 전) — 기산 없음', docRetention(done({ status: '결재중', completedAt: undefined }), 2026).state, 'pending')
expect('D7 외부발송 발송완료 — 완결 시각 기준', docRetention(done({ docType: 'outbound', status: '발송완료', retentionCode: '5' }), 2026).expiryYear, 2030)
// 수신(접수) 문서는 접수 일시가 기산 근거 — docType 없는 옛 수신 문서도 같다
expect('D8 수신 — 접수 일시 기준', docRetention({ docType: 'inbound', status: '배정완료', receiptDate: new Date('2026-03-02T09:00:00+09:00'), retentionCode: '1' }, 2026).expiryYear, 2027)
expect('D9 옛 수신(docType 없음)', docRetention({ status: '완료', receiptDate: new Date('2024-12-31T20:00:00+09:00'), completedAt: new Date('2025-01-05T09:00:00+09:00'), retentionCode: '1' }, 2026).baseYear, 2024)
expect('D10 포털도착(접수 전)', docRetention({ docType: 'inbound', status: '포털도착', retentionCode: '' }, 2026).state, 'unassigned')
expect('D11 틀린 코드는 미지정', docRetention(done({ retentionCode: '7' }), 2026).state, 'unassigned')

// ── 기본값 (시설 설정: 분류마다 + 외부발송 + 수신) ──
const settings = {
  categories: [{ code: 'c1', name: '사무', retention: '5' }, { code: 'c2', name: '간호', retention: '' }, { code: 'c3', name: '틀림', retention: 'Z' }],
  outbound: '10', inbound: '3'
}
expect('F1 내부 — 분류 기본값', defaultRetentionFor({ docType: 'internal', categoryCode: 'c1' }, settings), '5')
expect('F2 내부 — 분류에 기본값 없음', defaultRetentionFor({ docType: 'internal', categoryCode: 'c2' }, settings), '')
expect('F3 내부 — 틀린 값은 없음으로', defaultRetentionFor({ docType: 'internal', categoryCode: 'c3' }, settings), '')
expect('F4 외부발송', defaultRetentionFor({ docType: 'outbound', categoryCode: 'c1' }, settings), '10')
expect('F5 수신', defaultRetentionFor({ docType: 'inbound' }, settings), '3')
expect('F6 옛 수신(docType 없음)', defaultRetentionFor({}, settings), '3')
expect('F7 설정 없음', defaultRetentionFor({ docType: 'internal', categoryCode: 'c1' }, null), '')

// ── 만료 목록 조회 범위 (코드마다 완결·접수 시각 범위 — 색인 하나로 조회) ──
//   Y 년에 만료 = 기준 연도 Y − N  /  Y 년까지 만료(누적) = 기준 연도 ≤ Y − N
expect('Q1 3년 · 2029 만료만', expiryBaseRange('3', 2029, { cumulative: false }), { from: 2026, to: 2027 })
expect('Q2 3년 · 2029 까지', expiryBaseRange('3', 2029, { cumulative: true }), { from: null, to: 2027 })
expect('Q3 영구는 범위 없음', expiryBaseRange('PERM', 2029), null)
expect('Q4 연초 경계는 한국 시간 0시', kstYearStart(2027).toISOString(), '2026-12-31T15:00:00.000Z')

// ── 일괄 채우기 계획 (코드 없는 문서만, 분류·유형 기본값으로) ──
const docs = [
  { id: 'a', docType: 'internal', status: '완결', categoryCode: 'c1' },                    // → 5
  { id: 'b', docType: 'internal', status: '결재중', categoryCode: 'c1', retentionCode: '3' }, // 이미 있음
  { id: 'c', docType: 'internal', status: '완결', categoryCode: 'c2' },                    // 분류 기본값 없음
  { id: 'd', docType: 'outbound', status: '발송완료' },                                     // → 10
  { id: 'e', status: '배정완료' },                                                          // 옛 수신 → 3
  { id: 'f', docType: 'internal', status: '작성중', categoryCode: 'c1' },                  // 아직 기록 아님 (상신 때 정한다)
  { id: 'g', docType: 'inbound', status: '포털도착' },                                      // 접수 전
  { id: 'h', docType: 'internal', status: '취소', categoryCode: 'c1', draftNo: '사무-3' },  // 번호 받은 취소 문서도 기록 → 5
  { id: 'i', docType: 'internal', status: '완결', categoryCode: 'c1', retentionCode: 'bad' } // 틀린 코드 → 기본값으로 고친다
]
{
  const p = planBulkFill(docs, settings)
  expect('B1 대상', p.targets, [{ id: 'a', code: '5' }, { id: 'd', code: '10' }, { id: 'e', code: '3' }, { id: 'h', code: '5' }, { id: 'i', code: '5' }])
  expect('B2 건너뜀 집계', p.skipped, { alreadySet: 1, noDefault: 1, notRecord: 2 })
  // 멱등 — 채운 결과에 다시 돌리면 대상 없음
  const filled = docs.map(d => ({ ...d, retentionCode: p.targets.find(t => t.id === d.id)?.code ?? d.retentionCode }))
  expect('B3 다시 돌리면 0건', planBulkFill(filled, settings).targets.length, 0)
}
expect('B4 400건씩 나누기', chunk(Array.from({ length: 901 }, (_, i) => i), 400).map(c => c.length), [400, 400, 101])
expect('B5 빈 목록', chunk([], 400), [])

if (failures.length) {
  console.error(`✗ 보존기간 검사 실패 ${failures.length}/${count}`)
  failures.forEach(f => console.error('  - ' + f))
  process.exit(1)
}
console.log(`✓ 보존기간 검사 ${count}건 통과 (7단계·한국 시간 연도·다음 해 기산·만료·기본값·만료 조회 범위·일괄 채우기 계획)`)
