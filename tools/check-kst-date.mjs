// W6(ER-029) 회귀 검사 — "오늘·지금"을 한국 시간(브라우저 로컬) 날짜로 만드는지 확인한다.
// 사용법: node tools/check-kst-date.mjs   (npm test 에 포함)
//
// 왜 필요한가: `new Date().toISOString().slice(0, 10|16)` 은 **UTC** 벽시계다. 한국(UTC+9)에서는
//   · 접수 화면 기본 접수일시가 9시간 이르게 찍히고(오후 3시 접수 → 오전 6시),
//   · 00:00~09:00 사이 포털 접수는 접수번호 날짜가 **전날**(YYYYMMDD)로 매겨지고,
//   · 부재 종료일 판정이 다음 날 09시까지 하루를 더 끌었다.
// 시설은 한국에서 운영하므로 브라우저 로컬 시각 = 한국 시각이다. 이 검사는 TZ 를 Asia/Seoul 로 고정해 재현한다.
process.env.TZ = 'Asia/Seoul'

const { localDateStr, localDateTimeStr } = await import('../src/utils/kstDate.js')

const cases = [
  // [설명, 가짜 현재 시각, 기대 날짜, 기대 일시]
  ['아침 8시 30분 접수 (UTC 로는 전날 23:30)', '2026-10-04T08:30:00+09:00', '2026-10-04', '2026-10-04T08:30'],
  ['새해 첫날 00시 30분 (UTC 로는 작년 12월 31일)', '2027-01-01T00:30:00+09:00', '2027-01-01', '2027-01-01T00:30'],
  ['자정 직후 00:00', '2026-10-05T00:00:00+09:00', '2026-10-05', '2026-10-05T00:00'],
  ['오후 3시 (UTC 로는 같은 날 06시 — 날짜는 같지만 시각이 9시간 어긋남)', '2026-10-04T15:00:00+09:00', '2026-10-04', '2026-10-04T15:00'],
  ['밤 11시 59분', '2026-12-31T23:59:00+09:00', '2026-12-31', '2026-12-31T23:59'],
  ['한 자리 월·일 자리 채움', '2026-03-07T09:05:00+09:00', '2026-03-07', '2026-03-07T09:05']
]

const failures = []
for (const [label, iso, wantDate, wantDateTime] of cases) {
  const now = new Date(iso)
  const gotDate = localDateStr(now)
  const gotDateTime = localDateTimeStr(now)
  if (gotDate !== wantDate) failures.push(`${label}: localDateStr = ${gotDate} (기대 ${wantDate})`)
  if (gotDateTime !== wantDateTime) failures.push(`${label}: localDateTimeStr = ${gotDateTime} (기대 ${wantDateTime})`)
}

// 인자를 생략하면 "지금"을 쓴다 — 모양만 확인 (값은 실행 시각에 따라 다름)
if (!/^\d{4}-\d{2}-\d{2}$/.test(localDateStr())) failures.push(`인자 생략 localDateStr 모양 이상: ${localDateStr()}`)
if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localDateTimeStr())) failures.push(`인자 생략 localDateTimeStr 모양 이상: ${localDateTimeStr()}`)

if (failures.length) {
  console.error(`❌ 한국 시간 날짜 도우미 검사 실패 ${failures.length}건`)
  failures.forEach(f => console.error('  · ' + f))
  process.exit(1)
}
console.log(`✅ 한국 시간 날짜 도우미 ${cases.length}개 시각 기대대로 (TZ=Asia/Seoul)`)
