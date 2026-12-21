// 공문 쪽나눔 엔진(순수 부분) 검사 — src/utils/paginate.js
// 사용법: node tools/check-paginate.mjs   (npm test 에 포함)
//
// 배경: 2쪽짜리 내부문서를 [인쇄]하면 결재란·기관정보 묶음이 2쪽 한가운데(본문 바로 뒤)에 붙고,
//   본문 표가 어색하게 갈렸다. 드라이브 PDF 는 297mm 마다 그림을 기계적으로 잘라 글줄·표 행이 반으로 잘렸다.
//   → 인쇄·PDF 가 같은 엔진으로 "쪽 상자"를 만든다. 엔진의 순수 부분(측정값 → 쪽 배정)을 여기서 시험한다.
//
// 좌표: 본문 띠(body strip)의 맨 위가 0. 단위는 px. 측정값은 브라우저가 주고, 이 함수는 숫자만 본다.
import './lib/src-import.mjs'

const { paginate, mergeIntervals, findCut } = await import('../src/utils/paginate.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}

// 줄 하나 = 글자 상자 [top, bottom]. 줄 간격 26px, 글자 상자 17px (14px·줄높이 1.9 근사)
const linesFrom = (start, n, step = 26, h = 17) =>
  Array.from({ length: n }, (_, i) => ({ top: start + i * step + 4, bottom: start + i * step + 4 + h }))
const pageView = (r) => r.pages.map(p => ({ h: p.header, from: Math.round(p.from), to: Math.round(p.to), f: p.footer }))

// ── 겹침 병합: 맞닿은 상자(표의 위아래 행)는 합치지 않는다 — 그 경계가 곧 자를 수 있는 자리다 ──
expect('M1 겹치는 상자는 합친다', mergeIntervals([{ top: 0, bottom: 10 }, { top: 5, bottom: 20 }]), [{ top: 0, bottom: 20 }])
expect('M2 맞닿은 상자(행 경계)는 따로 둔다', mergeIntervals([{ top: 0, bottom: 10 }, { top: 10, bottom: 20 }]), [{ top: 0, bottom: 10 }, { top: 10, bottom: 20 }])
expect('M3 순서가 섞여 들어와도 정렬된다', mergeIntervals([{ top: 30, bottom: 40 }, { top: 0, bottom: 10 }]), [{ top: 0, bottom: 10 }, { top: 30, bottom: 40 }])

// ── 자를 자리 찾기: 한계선이 상자 안이면 그 상자 위에서 자른다. 상자 밖(여백)이면 한계선 그대로 ──
const m = mergeIntervals([{ top: 0, bottom: 10 }, { top: 20, bottom: 30 }])
expect('C1 한계선이 여백에 있으면 그 자리', findCut(m, 0, 15), 15)
expect('C2 한계선이 상자 안이면 상자 위', findCut(m, 0, 25), 20)
expect('C3 상자가 쪽 시작보다 위에서 시작하면 자를 자리 없음(null → 강제)', findCut(m, 22, 25), null)

// ── 1쪽: 본문이 짧으면 머리·본문·꼬리 모두 1쪽, 꼬리는 그 쪽 맨 아래 ──
{
  const r = paginate({ capacity: 1000, headerH: 150, footerH: 200, bodyH: 300, blocks: [], lines: linesFrom(20, 10) })
  expect('P1 짧은 본문은 1쪽', r.pages.length, 1)
  expect('P1 1쪽에 머리와 꼬리', [r.pages[0].header, r.pages[0].footer], [true, true])
  expect('P1 꼬리가 옮겨지지 않았다', r.footerMoved, false)
}

// ── 2쪽: 글줄 사이에서 자르고, 꼬리는 마지막 쪽 아래 ──
{
  // 본문 40줄 = 약 1060px. 1쪽 가용 = 1000 - 150 = 850
  const lines = linesFrom(20, 40)
  const r = paginate({ capacity: 1000, headerH: 150, footerH: 200, bodyH: 1100, blocks: [], lines })
  expect('P2 40줄은 2쪽', r.pages.length, 2)
  const cut = r.pages[0].to
  expect('P2 자른 자리가 어떤 글줄의 한가운데도 아니다', lines.every(l => !(l.top < cut - 0.5 && cut + 0.5 < l.bottom)), true)
  expect('P2 1쪽 본문 높이 ≤ 가용 높이', r.pages[0].to - r.pages[0].from <= 850, true)
  expect('P2 2쪽은 다음 글줄 위에서 시작(여백 건너뜀)', lines.some(l => Math.abs(l.top - r.pages[1].from) < 0.01), true)
  expect('P2 꼬리는 2쪽(마지막 쪽)', r.pages.map(p => p.footer), [false, true])
  expect('P2 머리는 1쪽에만', r.pages.map(p => p.header), [true, false])
}

// ── 표: 행 경계에서 자른다 (행 하나가 쪽 사이에 걸치지 않게) ──
{
  // 머리 100, 가용 900. 표 행 12개 × 80px, 0~960
  const rows = Array.from({ length: 12 }, (_, i) => ({ top: i * 80, bottom: (i + 1) * 80 }))
  const r = paginate({ capacity: 1000, headerH: 100, footerH: 150, bodyH: 980, blocks: rows, lines: [] })
  expect('T1 표는 행 경계(880)에서 잘린다', Math.round(r.pages[0].to), 880)
  expect('T1 다음 쪽은 다음 행 위(880)에서 시작', Math.round(r.pages[1].from), 880)
  expect('T1 행 하나도 반으로 잘리지 않는다', r.pages.every(p => rows.every(rw => !(rw.top < p.to - 0.5 && p.to + 0.5 < rw.bottom) || p.to >= 980)), true)
}

// ── 세로 병합(rowspan) 셀이 걸친 경계에서는 자르지 않는다 ──
{
  // 행 0~80, 80~160, ... 그런데 640~800 을 덮는 rowspan 셀 → 720 경계는 못 자른다
  const cells = Array.from({ length: 12 }, (_, i) => ({ top: i * 80, bottom: (i + 1) * 80 }))
  cells.push({ top: 640, bottom: 800 })
  const r = paginate({ capacity: 830, headerH: 100, footerH: 150, bodyH: 980, blocks: cells, lines: [] })
  // 가용 730 → 한계선 730 은 rowspan(640~800) 안 → 640 에서 자른다
  expect('R1 rowspan 이 덮은 경계를 피해 그 셀 위(640)에서 자른다', Math.round(r.pages[0].to), 640)
}

// ── 꼬리가 마지막 본문 뒤에 들어가지 않으면 새 쪽으로 (그 쪽 맨 아래) ──
{
  // 가용 850 중 본문이 820 을 쓰면 꼬리(200)가 못 들어간다
  const lines = linesFrom(0, 31)   // 끝 = 30*26+21 = 801 (+꼬리 여유 20 → 821)
  const r = paginate({ capacity: 1000, headerH: 150, footerH: 200, bodyH: 840, blocks: [], lines })
  expect('F1 본문은 1쪽에 다 들어간다', r.pages[0].to <= 850, true)
  expect('F1 꼬리는 2쪽으로 옮긴다', r.pages.length, 2)
  expect('F1 2쪽은 꼬리만 (본문 없음)', [r.pages[1].header, r.pages[1].to - r.pages[1].from, r.pages[1].footer], [false, 0, true])
  expect('F1 footerMoved 표시', r.footerMoved, true)
}

// ── 외부발송: 발신명의·직인 블록으로 꼬리가 더 크면 같은 본문이라도 꼬리가 넘어간다 ──
{
  const lines = linesFrom(0, 25)   // 끝 ≈ 645
  const internal = paginate({ capacity: 1000, headerH: 150, footerH: 180, bodyH: 680, blocks: [], lines })
  const outbound = paginate({ capacity: 1000, headerH: 150, footerH: 260, bodyH: 680, blocks: [], lines })
  expect('O1 내부문서(꼬리 180)는 1쪽', internal.pages.length, 1)
  expect('O1 외부발송(꼬리 260)은 꼬리가 2쪽으로', [outbound.pages.length, outbound.footerMoved], [2, true])
}

// ── 한 쪽보다 큰 행: 강제로 자르되, 그 셀 안의 글줄 사이에서 자른다 ──
{
  // 행 하나가 0~1500 (가용 900 보다 크다). 셀 안에 글줄이 26px 간격
  const blocks = [{ top: 0, bottom: 1500 }]
  const lines = linesFrom(10, 55)
  const r = paginate({ capacity: 1000, headerH: 100, footerH: 150, bodyH: 1520, blocks, lines })
  expect('X1 큰 행은 여러 쪽으로 나뉜다', r.pages.length >= 2, true)
  expect('X1 첫 자름은 강제(forced) 표시', r.pages[0].forced, true)
  const cut = r.pages[0].to
  expect('X1 강제로 잘라도 글줄 한가운데는 피한다', lines.every(l => !(l.top < cut - 0.5 && cut + 0.5 < l.bottom)), true)
  expect('X1 강제 자름 뒤 다음 쪽은 그 자리에서 이어진다(건너뜀 없음)', Math.abs(r.pages[1].from - cut) < 0.01, true)
}

// ── 글줄 정보도 없이 통째로 큰 덩어리: 가용 높이에서 그냥 자른다 (무한 반복 금지) ──
{
  const r = paginate({ capacity: 1000, headerH: 100, footerH: 150, bodyH: 3000, blocks: [{ top: 0, bottom: 3000 }], lines: [] })
  expect('X2 통째 덩어리도 끝난다', r.pages.length >= 3 && r.pages.length < 10, true)
  expect('X2 1쪽 강제 자름 = 가용 높이', Math.round(r.pages[0].to), 900)
}

// ── 본문이 비어도 1쪽 (머리 + 꼬리) ──
{
  const r = paginate({ capacity: 1000, headerH: 150, footerH: 200, bodyH: 40, blocks: [], lines: [] })
  expect('E1 빈 본문은 1쪽, 머리·꼬리 함께', pageView(r), [{ h: true, from: 0, to: 0, f: true }])
}

// ── 끝에 빈 줄(잉크 없음)이 많아도 그 때문에 꼬리가 밀려나지 않는다 ──
{
  const lines = linesFrom(0, 10)   // 끝 ≈ 255
  const r = paginate({ capacity: 1000, headerH: 150, footerH: 200, bodyH: 2000, blocks: [], lines })
  expect('E2 뒤쪽 빈 줄은 쪽을 늘리지 않는다', r.pages.length, 1)
}

if (failures.length) {
  console.error(`✗ 쪽나눔 엔진 검사 실패 ${failures.length}/${count}`)
  failures.forEach(f => console.error('  - ' + f))
  process.exit(1)
}
console.log(`✓ 쪽나눔 엔진 검사 ${count}건 통과 (행 경계·rowspan·꼬리 새 쪽·큰 행 강제 자름·외부발송 꼬리)`)
