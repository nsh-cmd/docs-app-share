/**
 * 공문 편집기 — 글자 크기 목록 · 한글식 단축키 안내 (순수, node 검사: tools/check-page-guides.mjs)
 *
 * 단축키는 한글(HWP)에서 손에 익은 것 가운데 **브라우저가 먼저 가져가지 않는 것**만 둔다.
 *   · 한글의 표 만들기(Ctrl+N, T)는 쓸 수 없다 — 크롬·엣지는 Ctrl+N(새 창)을 페이지에 넘기지 않는다.
 *   · 문단 정렬(한글 Ctrl+Shift+L/C/R/M)은 Ctrl+Shift+C(개발자 도구)·Ctrl+Shift+R(새로 고침)과 겹쳐 안내하지 않는다.
 *   · 글자 모양(Alt+L) 대화상자는 이 편집기에 없다.
 */
export const FONT_SIZES = ['10pt', '11pt', '12pt', '13pt', '14pt', '16pt', '18pt', '20pt', '24pt']

// 본문 기본 글자 = 14px = 10.5pt (공문 시트 본문 크기)
const BASE_PT = 10.5
const toPt = (v) => {
  const m = /^([\d.]+)\s*(pt|px)?$/.exec(String(v || '').trim())
  if (!m) return BASE_PT
  return m[2] === 'px' ? Number(m[1]) * 0.75 : Number(m[1])
}

/** 한글식 글자 크기 한 단계 (dir=+1 크게 · -1 작게). 끝에 닿으면 그대로. */
export const stepFontSize = (current, dir) => {
  const pt = toPt(current)
  const sizes = FONT_SIZES.map(s => ({ s, pt: toPt(s) }))
  if (dir > 0) return (sizes.find(x => x.pt > pt + 0.01) || sizes[sizes.length - 1]).s
  return ([...sizes].reverse().find(x => x.pt < pt - 0.01) || sizes[0]).s
}

// 「단축키」 안내 — 툴바의 도움말이 그대로 보여 준다. keys 는 ' / ' 로 여러 개
export const SHORTCUTS = [
  { keys: 'Alt+Shift+E', label: '글자 크게 (한글과 같음)' },
  { keys: 'Alt+Shift+R', label: '글자 작게 (한글과 같음)' },
  { keys: 'Ctrl+B', label: '굵게' },
  { keys: 'Ctrl+I', label: '기울임' },
  { keys: 'Ctrl+U', label: '밑줄' },
  { keys: 'Ctrl+Shift+S', label: '취소선' },
  { keys: 'Tab / Shift+Tab', label: '들여쓰기 / 내어쓰기 (목록 안에서는 목록 단계)' },
  { keys: 'Ctrl+Enter', label: '표 안에서 아래에 줄 추가 (한글과 같음)' },
  { keys: 'M', label: '표에서 셀 여러 개를 고른 채로 — 셀 합치기 (한글과 같음)' },
  { keys: 'S', label: '표에서 합친 셀을 고른 채로 — 셀 나누기 (한글과 같음)' },
  { keys: 'Ctrl+Z', label: '실행 취소' },
  { keys: 'Ctrl+Y / Ctrl+Shift+Z', label: '다시 실행' }
]
