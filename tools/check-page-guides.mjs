// 편집기 A4 쪽 보기 — 안내선 위치 계산 검사 (src/utils/pageGuides.js) + 한글식 글자 크기 단축키 (src/utils/editorShortcuts.js)
// 사용법: node tools/check-page-guides.mjs   (npm test 에 포함)
//
// 배경 (쪽나눔 2단계): 편집기에서 "여기서 2쪽이 시작된다"를 인쇄와 똑같이 보여 준다.
//   엔진은 인쇄와 같은 paginate() 다. 여기서는 엔진 결과(쪽 배정)를 편집기 위 좌표로 옮기는 순수 계산만 본다:
//   · 쪽 경계 점선의 y (본문 띠 좌표) · 「─ 2쪽 ─」 이름표
//   · 마지막 쪽 맨 아래 꼬리 자리(결재란·기관정보 자리)의 위치·높이
//   · 꼬리가 다음 쪽으로 넘어가면 「결재란은 다음 쪽에 들어갑니다」
import './lib/src-import.mjs'

const { paginate } = await import('../src/utils/paginate.js')
const { pageGuides } = await import('../src/utils/pageGuides.js')
const { stepFontSize, FONT_SIZES, SHORTCUTS } = await import('../src/utils/editorShortcuts.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}
const linesFrom = (start, n, step = 26, h = 17) =>
  Array.from({ length: n }, (_, i) => ({ top: start + i * step + 4, bottom: start + i * step + 4 + h }))
const r1 = (v) => Math.round(v * 10) / 10

// ── 1쪽: 점선 없음, 꼬리 자리는 1쪽 맨 아래 (1쪽 위 = 본문 띠 -머리높이) ──
{
  const o = { capacity: 1000, headerH: 150, footerH: 200, bodyH: 300, lines: linesFrom(20, 10) }
  const g = pageGuides(paginate(o), o)
  expect('G1 1쪽 — 점선 없음', g.breaks, [])
  expect('G2 1쪽 — 꼬리 자리', [g.footer.top, g.footer.height, g.footer.label], [1000 - 150 - 200, 200, '결재란·기관정보 자리'])
  expect('G3 1쪽 — 종이 끝(본문 띠 좌표)', g.paperBottom, 850)
  expect('G4 꼬리 넘어감 아님', [g.footerMoved, g.movedNote], [false, ''])
  expect('G5 쪽수', g.pageCount, 1)
}

// ── 2쪽: 점선은 1쪽 끝과 2쪽 시작 사이(여백 한가운데), 꼬리 자리는 2쪽 맨 아래 ──
{
  const o = { capacity: 500, headerH: 100, footerH: 80, bodyH: 900, lines: linesFrom(0, 30) }
  const lay = paginate(o)
  const g = pageGuides(lay, o)
  const [p1, p2] = lay.pages
  expect('G6 2쪽 — 점선 하나, 2쪽 이름표', g.breaks.map(b => [b.page, b.label]), [[2, '─ 2쪽 ─']])
  expect('G7 점선 y = 1쪽 끝과 2쪽 시작의 가운데', r1(g.breaks[0].y), r1((p1.to + p2.from) / 2))
  expect('G8 점선은 1쪽 마지막 글줄 아래·2쪽 첫 글줄 위', g.breaks[0].y >= p1.to && g.breaks[0].y <= p2.from, true)
  expect('G9 꼬리 자리 = 2쪽 시작 + 쪽 높이 - 꼬리', r1(g.footer.top), r1(p2.from + 500 - 80))
  expect('G10 종이 끝 = 2쪽 시작 + 쪽 높이', r1(g.paperBottom), r1(p2.from + 500))
}

// ── 표 행 경계에서 갈림: 점선이 정확히 행 경계 위에 ──
{
  const rows = Array.from({ length: 20 }, (_, i) => ({ top: i * 40, bottom: (i + 1) * 40 }))
  const o = { capacity: 500, headerH: 100, footerH: 100, bodyH: 800, blocks: rows, lines: [] }
  const lay = paginate(o)
  const g = pageGuides(lay, o)
  expect('G11 행 경계 = 점선', g.breaks[0].y % 40, 0)
  expect('G12 행 경계 = 1쪽 끝 = 2쪽 시작', [lay.pages[0].to, lay.pages[1].from, g.breaks[0].y], [400, 400, 400])
}

// ── 꼬리가 다음 쪽으로: 마지막 점선은 본문 끝, 이름표에 넘어감 안내, 꼬리 자리는 새 쪽 맨 아래 ──
{
  const o = { capacity: 1000, headerH: 150, footerH: 300, bodyH: 900, lines: linesFrom(0, 30) }   // 끝 ≈ 801 → 150+801+300 > 1000
  const lay = paginate(o)
  const g = pageGuides(lay, o)
  expect('G13 꼬리 새 쪽', [lay.footerMoved, lay.pageCount], [true, 2])
  expect('G14 넘어감 안내', [g.footerMoved, g.movedNote], [true, '결재란은 다음 쪽에 들어갑니다'])
  expect('G15 마지막 점선 = 본문 끝', r1(g.breaks[0].y), r1(lay.pages[0].to))
  expect('G16 그 점선은 꼬리만 있는 쪽', g.breaks[0].footerOnly, true)
  expect('G17 꼬리 자리 = 새 쪽 맨 아래', r1(g.footer.top), r1(lay.pages[1].from + 1000 - 300))
}

// ── 3쪽 ──
{
  const o = { capacity: 400, headerH: 100, footerH: 30, bodyH: 1200, lines: linesFrom(0, 34) }
  const g = pageGuides(paginate(o), o)
  expect('G18 3쪽 — 점선 둘', g.breaks.map(b => b.label), ['─ 2쪽 ─', '─ 3쪽 ─'])
  expect('G19 점선은 위에서 아래로', g.breaks[0].y < g.breaks[1].y, true)
  expect('G20 일반 쪽은 footerOnly 아님', g.breaks.map(b => b.footerOnly), [false, false])
}

// ── 한글식 글자 크기 단축키 (Alt+Shift+E 크게 / Alt+Shift+R 작게) ──
expect('F1 지정 없음(본문 14px=10.5pt) → 크게 11pt', stepFontSize('', 1), '11pt')
expect('F2 지정 없음 → 작게 10pt', stepFontSize('', -1), '10pt')
expect('F3 12pt → 크게 13pt', stepFontSize('12pt', 1), '13pt')
expect('F4 12pt → 작게 11pt', stepFontSize('12pt', -1), '11pt')
expect('F5 가장 큰 크기에서 더 크게 → 그대로', stepFontSize('24pt', 1), '24pt')
expect('F6 가장 작은 크기에서 더 작게 → 그대로', stepFontSize('10pt', -1), '10pt')
expect('F7 px 값(16px=12pt) → 크게 13pt', stepFontSize('16px', 1), '13pt')
expect('F8 목록에 없는 15pt → 크게 16pt', stepFontSize('15pt', 1), '16pt')
expect('F9 크기 목록', FONT_SIZES, ['10pt', '11pt', '12pt', '13pt', '14pt', '16pt', '18pt', '20pt', '24pt'])

// ── 단축키 안내: 브라우저가 먼저 가져가는 키를 안내하지 않는다 ──
const RESERVED = ['Ctrl+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+Shift+R', 'Ctrl+Shift+C', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+L', 'Ctrl+P', 'Ctrl+S']
const keys = SHORTCUTS.flatMap(s => s.keys.split(' / ').map(k => k.trim()))
expect('K1 브라우저 예약 키 없음', keys.filter(k => RESERVED.includes(k)), [])
expect('K2 안내마다 설명이 있다', SHORTCUTS.every(s => s.keys && s.label), true)
expect('K3 한글식 키 포함', ['Alt+Shift+E', 'Alt+Shift+R', 'Ctrl+Enter'].every(k => keys.includes(k)), true)

if (failures.length) {
  console.error(`✗ 쪽 안내선·단축키 검사 실패 ${failures.length}/${count}`)
  failures.forEach(f => console.error('  - ' + f))
  process.exit(1)
}
console.log(`✓ 쪽 안내선·단축키 검사 ${count}건 통과 (점선 위치·꼬리 자리·꼬리 새 쪽·글자 크기 단계·예약 키 없음)`)
