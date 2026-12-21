// 한글(HWP)에서 붙여 넣은 표 서식 정리 검사 — src/utils/pasteTable.js 의 순수 함수
// 사용법: node tools/check-paste-table.mjs   (npm test 에 포함)
//
// 배경 (2026-10-28): 한글에서 표를 복사해 편집기(TipTap)에 붙이면 구조(행·열·병합)와 글자는 그대로인데
//   열 너비·셀 테두리·세로 정렬·셀 배경이 모두 사라져 "한글에서 보던 표"가 아니게 됐다.
//   → 셀 서식 중 **허용 목록**(테두리 4면·배경색·세로 정렬)과 열 너비만 남기고, 글꼴(함초롬)·HStyle 클래스·mso 찌꺼기는 버린다.
//   허용 목록 밖의 값(url(), expression 등)은 선언째 버린다 — 저장된 HTML 이 인쇄 화면에 v-html 로 그려지기 때문이다.
import './lib/src-import.mjs'

const {
  parseStyle, toPx, normalizeBorder, cleanCellStyle,
  resolveColumnWidths, fitColumnWidths, colgroupSpec, CONTENT_PX
} = await import('../src/utils/pasteTable.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol

// ── 스타일 문자열 읽기: 대소문자·공백·따옴표 속 세미콜론 ──
expect('S1 선언을 소문자 키로 읽는다',
  parseStyle("WIDTH:85;Border-Left:solid #000000 0.4pt; font-family:'함초롬바탕;x'"),
  { width: '85', 'border-left': 'solid #000000 0.4pt', 'font-family': "'함초롬바탕;x'" })
expect('S2 빈 값·null 은 빈 객체', parseStyle(null), {})

// ── 단위 변환 (한글 클립보드는 pt·mm·단위 없는 숫자를 섞어 쓴다. 단위 없음 = px) ──
expect('U1 pt', near(toPx('12pt'), 16), true)
expect('U2 단위 없는 숫자는 px', toPx('85'), 85)
expect('U3 mm', near(toPx('10mm'), 37.795, 0.01), true)
expect('U4 키워드 thin/medium/thick', [toPx('thin'), toPx('medium'), toPx('thick')], [1, 3, 5])
expect('U5 이상한 값은 null', [toPx('auto'), toPx('url(x)'), toPx('')], [null, null, null])

// ── 테두리: "두께 px 모양 색" 한 가지 꼴로. 0.4pt 같은 가는 선은 1px, 0.5mm 는 2px ──
expect('B1 한글 순서(모양 색 두께)', normalizeBorder('solid #000000 0.4pt'), '1px solid #000000')
expect('B2 CSS 순서', normalizeBorder('0.5mm double #333'), '2px double #333')
expect('B3 none', normalizeBorder('none'), 'none')
expect('B4 rgb() 색', normalizeBorder('1px dashed rgb(0, 0, 0)'), '1px dashed rgb(0, 0, 0)')
expect('B5 모르는 토큰(url)이 끼면 버린다', normalizeBorder('1px solid url(javascript:alert(1))'), '')
expect('B6 모양이 없으면 CSS 규칙대로 none', normalizeBorder('1px #000'), 'none')
expect('B7 windowtext(엑셀·워드 계열 색 이름)', normalizeBorder('.5pt solid windowtext'), '1px solid windowtext')

// ── 셀 서식 허용 목록: 테두리 4면 → 배경색 → 세로 정렬 순서로, 나머지는 버린다 ──
{
  const hwp = "width:85;height:30;border-left:solid #000000 0.4pt;border-right:solid #000000 0.4pt;" +
    "border-top:solid #000000 1.1pt;border-bottom:none;padding:1.4pt 5.1pt 1.4pt 5.1pt;" +
    "background-color:#e5e5e5;font-family:'함초롬돋움';mso-pattern:auto"
  expect('A1 한글 셀 서식 → 허용 목록만',
    cleanCellStyle(hwp, { valign: 'middle' }),
    'border-top: 1px solid #000000; border-right: 1px solid #000000; border-bottom: none; border-left: 1px solid #000000; background-color: #e5e5e5; vertical-align: middle')
}
expect('A2 border 줄임말은 네 면으로', cleanCellStyle('border:solid #000 0.4pt'),
  'border-top: 1px solid #000; border-right: 1px solid #000; border-bottom: 1px solid #000; border-left: 1px solid #000')
expect('A3 면별 값이 줄임말보다 우선', cleanCellStyle('border:solid #000 0.4pt;border-top:none'),
  'border-top: none; border-right: 1px solid #000; border-bottom: 1px solid #000; border-left: 1px solid #000')
expect('A4 bgcolor 속성 → 배경색', cleanCellStyle('', { bgcolor: '#FFFF00' }), 'background-color: #FFFF00')
expect('A5 background 줄임말은 색 하나일 때만', [cleanCellStyle('background:#fafafa'), cleanCellStyle('background:url(x.png) #fff')],
  ['background-color: #fafafa', ''])
expect('A6 vertical-align 허용값만', [cleanCellStyle('vertical-align:middle'), cleanCellStyle('vertical-align:baseline')],
  ['vertical-align: middle', ''])
expect('A7 서식 없는 셀(기존 문서) → 빈 문자열 = 예전과 똑같이 그린다', cleanCellStyle('width:100px;font-family:x'), '')
{
  // 편집기는 저장된 HTML 을 다시 열 때 같은 함수로 셀 서식을 읽는다 — 두 번 거쳐도 같아야 한다
  const once = cleanCellStyle("border:solid #000 0.4pt;background:#eee", { valign: 'bottom' })
  expect('A9 정리 결과를 다시 정리해도 같다(멱등)', cleanCellStyle(once), once)
}
expect('A8 expression/javascript 값은 버린다', cleanCellStyle('background-color:expression(alert(1));vertical-align:top'),
  'vertical-align: top')

// ── 저장본 다시 열기 (2026-10-28, 쪽나눔 2단계 왕복 검사에서 발견) ──
// 편집기는 style 을 내보낼 때 브라우저(CSSOM)를 거친다 — 네 면이 같은 테두리는 border-width·border-style·border-color 로,
// 색은 rgb() 로 바뀌어 저장된다. 다시 열 때 이 꼴을 못 읽으면 테두리가 사라지고, 손대면 테두리 없는 표로 저장된다.
const CSSOM_SAVED = 'border-width: 1px; border-style: solid; border-color: rgb(0, 0, 0); background-color: rgb(229, 229, 229); vertical-align: middle;'
expect('A10 저장본(CSSOM 꼴) 테두리를 다시 읽는다', cleanCellStyle(CSSOM_SAVED),
  'border-top: 1px solid rgb(0, 0, 0); border-right: 1px solid rgb(0, 0, 0); border-bottom: 1px solid rgb(0, 0, 0); border-left: 1px solid rgb(0, 0, 0); background-color: rgb(229, 229, 229); vertical-align: middle')
expect('A11 면마다 다른 두께 (값 1~4개 규칙)', cleanCellStyle('border-width: 2px 1px 1px; border-style: solid; border-color: rgb(0, 0, 0)'),
  'border-top: 2px solid rgb(0, 0, 0); border-right: 1px solid rgb(0, 0, 0); border-bottom: 1px solid rgb(0, 0, 0); border-left: 1px solid rgb(0, 0, 0)')
expect('A12 면별 낱말(border-top-width 등)', cleanCellStyle('border-top-width: 2px; border-top-style: dashed; border-top-color: #333'),
  'border-top: 2px dashed #333')
expect('A13 줄임말 + 낱말 덮어쓰기', cleanCellStyle('border: 1px solid #000; border-left-style: none'),
  'border-top: 1px solid #000; border-right: 1px solid #000; border-bottom: 1px solid #000; border-left: none')
expect('A14 모양 없는 두께·색만 → 선 없음', cleanCellStyle('border-width: 1px; border-color: #000'),
  'border-top: none; border-right: none; border-bottom: none; border-left: none')
expect('A15 낱말 값도 허용 목록 (url 은 버린다)', cleanCellStyle('border-style: solid; border-color: url(x)'), '')
{
  const once = cleanCellStyle(CSSOM_SAVED)
  expect('A16 다시 읽은 값도 멱등', cleanCellStyle(once), once)
}

// ── 열 너비: 셀 너비 + 가로 병합(colspan) + 세로 병합(rowspan) 으로 열마다 너비를 정한다 ──
{
  // 실기 붙여넣기 구조와 같은 모양: 6행, 첫 열이 rowspan 2 인 셀 두 개
  const rows = [
    [{ colspan: 1, rowspan: 2, width: 100 }, { colspan: 2, rowspan: 1, width: 300 }, { colspan: 1, rowspan: 1, width: 200 }],
    [{ colspan: 1, rowspan: 1, width: 150 }, { colspan: 1, rowspan: 1, width: 150 }, { colspan: 1, rowspan: 1, width: 200 }],
    [{ colspan: 1, rowspan: 1, width: 100 }, { colspan: 1, rowspan: 1, width: 150 }, { colspan: 1, rowspan: 1, width: 150 }, { colspan: 1, rowspan: 1, width: 200 }]
  ]
  const r = resolveColumnWidths(rows)
  expect('W1 열 4개 너비', r.colWidths, [100, 150, 150, 200])
  expect('W1 셀마다 시작 열 (rowspan 자리를 건너뛴다)', r.cellStart, [[0, 1, 3], [1, 2, 3], [0, 1, 2, 3]])
}
{
  // 한 칸짜리 셀이 없는 열: 병합 셀 너비에서 아는 열을 빼서 정한다
  const rows = [
    [{ colspan: 2, rowspan: 1, width: 300 }, { colspan: 1, rowspan: 1, width: 100 }],
    [{ colspan: 1, rowspan: 1, width: 120 }, { colspan: 2, rowspan: 1, width: 280 }]
  ]
  expect('W2 병합 셀로부터 열 너비 유도', resolveColumnWidths(rows).colWidths, [120, 180, 100])
}
expect('W3 너비 정보가 하나도 없으면 null', resolveColumnWidths([[{ colspan: 1, rowspan: 1, width: null }]]).colWidths, [null])

// ── 쪽 폭 맞춤: 한글 본문 폭(150mm)에 꽉 찬 표는 공문 본문 폭(186mm=703px)에 꽉 차게, 작은 표는 그대로 ──
{
  const full = fitColumnWidths([150, 200, 217])   // 567px = 한글 기본 본문 폭
  expect('F1 꽉 찬 표는 703px 로 늘린다 (합계)', full.reduce((a, b) => a + b, 0), CONTENT_PX)
  expect('F1 비율 유지', near(full[1] / full[0], 200 / 150, 0.02), true)
  expect('F2 703px 보다 넓은 표는 줄인다', fitColumnWidths([400, 500]).reduce((a, b) => a + b, 0), CONTENT_PX)
  expect('F3 작은 표(200px)는 그대로', fitColumnWidths([80, 120]), [80, 120])
  expect('F4 모르는 열은 아는 열 평균으로 채운다', fitColumnWidths([100, null, 100]), [100, 100, 100])
  expect('F5 전부 모르면 null', fitColumnWidths([null, null]), null)
}

// ── 저장 HTML 의 colgroup: 꽉 찬 표는 % (편집기·카드·인쇄 어디서나 폭에 맞게), 작은 표는 px ──
{
  const spec = colgroupSpec([175, 176, 352])
  expect('G1 꽉 찬 표 → 표 width:100%', spec.tableStyle, 'width: 100%')
  expect('G1 열은 % (합 100)', near(spec.cols.map(s => parseFloat(s.replace('width: ', ''))).reduce((a, b) => a + b, 0), 100, 0.05), true)
  const small = colgroupSpec([80, 120])
  expect('G2 작은 표 → px 그대로', [small.tableStyle, small.cols], ['width: 200px', ['width: 80px', 'width: 120px']])
}

if (failures.length) {
  console.error(`✗ 붙여넣은 표 서식 검사 실패 ${failures.length}/${count}`)
  failures.forEach(f => console.error('  - ' + f))
  process.exit(1)
}
console.log(`✓ 붙여넣은 표 서식 검사 ${count}건 통과 (허용 목록·단위·열 너비·쪽 폭 맞춤)`)
