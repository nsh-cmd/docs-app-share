/**
 * 한글(HWP)에서 붙여 넣은 표의 모양을 편집기(TipTap)에 남긴다
 *
 * 무엇이 문제였나
 *   한글에서 표를 복사해 붙이면 구조(행·열·셀 병합)와 글자는 그대로 들어오지만, 편집기 스키마가
 *   셀의 style·valign·width 를 모르기 때문에 열 너비·셀 테두리·세로 정렬·셀 배경이 전부 사라졌다.
 *   (실기 클립보드: 표 1·행 6·셀 18, 세로 병합 2, 셀마다 인라인 테두리와 너비, 글꼴 '함초롬'이 144곳)
 *
 * 무엇을 남기나 (허용 목록)
 *   셀: 테두리 네 면(두께·모양·색) · 배경색 · 세로 정렬 / 열: 너비(colwidth)
 *   버리는 것: 글꼴(font-family) · 한글 클래스(HStyle*) · mso-* · 안쪽 여백 · 높이 · 그 밖의 모든 값.
 *   허용 목록 밖의 값(url(), expression() 등)은 선언째 버린다 — 저장된 HTML 은 인쇄 화면에 v-html 로 그려진다.
 *
 * 기존 문서: 이런 속성이 없으므로 이 파일의 어떤 함수도 출력에 아무것도 더하지 않는다 → 예전과 똑같이 그린다.
 *
 * 순수 함수(parseStyle … colgroupSpec)는 node 에서 시험한다: tools/check-paste-table.mjs
 * normalizePastedHtml 만 브라우저(DOMParser)가 필요하다.
 */

// 공문 본문 폭: A4 210mm − 좌우 여백 12mm×2 = 186mm = 703px (96dpi). 인쇄·PDF 의 쪽 상자 폭과 같다.
export const CONTENT_PX = 703
// 한글 기본 본문 폭(150mm ≈ 567px)의 85%. 이보다 넓은 표는 "본문 폭에 꽉 찬 표"로 보고 공문 폭에 맞춰 늘린다.
export const FULL_WIDTH_MIN_PX = 482

const BORDER_STYLES = ['none', 'hidden', 'solid', 'double', 'dotted', 'dashed', 'groove', 'ridge', 'inset', 'outset']
const VALIGN = ['top', 'middle', 'bottom']
const SIDES = ['top', 'right', 'bottom', 'left']

/** style 속성 문자열 → { 소문자키: 값 }. 따옴표 안의 ';' 는 나누지 않는다. */
export const parseStyle = (str) => {
  const out = {}
  if (!str) return out
  let buf = '', quote = ''
  const flush = () => {
    const i = buf.indexOf(':')
    if (i > 0) {
      const k = buf.slice(0, i).trim().toLowerCase()
      const v = buf.slice(i + 1).trim()
      if (k && v) out[k] = v
    }
    buf = ''
  }
  for (const ch of String(str)) {
    if (quote) { if (ch === quote) quote = ''; buf += ch; continue }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue }
    if (ch === ';') { flush(); continue }
    buf += ch
  }
  flush()
  return out
}

const UNIT_PX = { px: 1, pt: 96 / 72, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }
const WIDTH_KEYWORD = { thin: 1, medium: 3, thick: 5 }

/** 길이 → px 숫자. 단위가 없으면 px 로 본다(한글 클립보드 관행). 못 읽으면 null. */
export const toPx = (v) => {
  const s = String(v ?? '').trim().toLowerCase()
  if (s in WIDTH_KEYWORD) return WIDTH_KEYWORD[s]
  const m = /^(\d*\.?\d+)(px|pt|mm|cm|in)?$/.exec(s)
  if (!m) return null
  return Number(m[1]) * UNIT_PX[m[2] || 'px']
}

const isColor = (t) =>
  /^#[0-9a-f]{3,8}$/i.test(t) ||
  /^rgba?\(\s*\d+(\.\d+)?%?\s*,\s*\d+(\.\d+)?%?\s*,\s*\d+(\.\d+)?%?\s*(,\s*\d*\.?\d+%?\s*)?\)$/i.test(t) ||
  (/^[a-z]+$/i.test(t) && !BORDER_STYLES.includes(t.toLowerCase()))

// 괄호 안의 공백은 나누지 않는다 — rgb(0, 0, 0)
const tokens = (v) => String(v).trim().match(/[^\s(]+\([^)]*\)|[^\s]+/g) || []

/** 테두리 값 → "Npx 모양 색" 또는 'none'. 모르는 토큰이 하나라도 있으면 '' (버린다). */
export const normalizeBorder = (value) => {
  let style = null, width = null, color = null
  for (const t of tokens(value)) {
    const low = t.toLowerCase()
    if (BORDER_STYLES.includes(low)) style = low
    else if (toPx(t) !== null) width = toPx(t)
    else if (isColor(t)) color = t
    else return ''
  }
  if (!style || style === 'none' || style === 'hidden') return 'none'   // 모양이 없으면 CSS 규칙대로 선 없음
  // 0.4pt(0.53px) 같은 가는 선도 종이에 보이게 최소 1px, 굵은 선은 반올림 (0.5mm → 2px)
  const px = width === null ? 1 : Math.max(1, Math.round(width))
  return color ? `${px}px ${style} ${color}` : `${px}px ${style}`
}

// 값 1~4개 → 네 면 (CSS 상자 규칙: 1 = 모두, 2 = 위아래·좌우, 3 = 위·좌우·아래, 4 = 위·오른쪽·아래·왼쪽)
const boxSides = (v) => {
  const t = tokens(v ?? '')
  if (!t.length || t.length > 4) return null
  const [top, right = top, bottom = top, left = right] = t
  return { top, right, bottom, left }
}

/**
 * 한 면의 테두리를 "두께 모양 색" 한 줄로 모은다. 없으면 null.
 * 줄임말(border-top · border)을 바탕으로, 낱말(border-top-width … · border-width/style/color)이 있으면 덮어쓴다.
 * 낱말 꼴을 읽어야 하는 까닭 (2026-10-28 왕복 검사에서 발견): 편집기는 셀 style 을 내보낼 때 브라우저(CSSOM)를 거쳐
 * 네 면이 같은 테두리를 「border-width: 1px; border-style: solid; border-color: rgb(0, 0, 0)」으로 저장한다.
 * 이것을 못 읽으면 저장본을 다시 열었을 때(반려 후 재상신·임시저장 복원) 테두리가 사라진다.
 */
const sideBorder = (d, side) => {
  const base = d[`border-${side}`] ?? d.border
  const width = d[`border-${side}-width`] ?? boxSides(d['border-width'])?.[side]
  const style = d[`border-${side}-style`] ?? boxSides(d['border-style'])?.[side]
  const color = d[`border-${side}-color`] ?? boxSides(d['border-color'])?.[side]
  if (base == null && width == null && style == null && color == null) return null
  if (width == null && style == null && color == null) return base
  // 줄임말을 나눠 두고 낱말로 덮어쓴다. 모르는 토큰은 그대로 넘겨 normalizeBorder 가 선언째 버리게 한다.
  const parts = { width: null, style: null, color: null, junk: [] }
  for (const t of tokens(base ?? '')) {
    const low = t.toLowerCase()
    if (BORDER_STYLES.includes(low)) parts.style = t
    else if (toPx(t) !== null) parts.width = t
    else if (isColor(t)) parts.color = t
    else parts.junk.push(t)
  }
  if (width != null) parts.width = width
  if (style != null) parts.style = style
  if (color != null) parts.color = color
  return [parts.width, parts.style, parts.color, ...parts.junk].filter(x => x != null).join(' ')
}

/**
 * 셀의 style(+ valign·bgcolor 속성) → 허용 목록만 남긴 style 문자열. 남길 것이 없으면 ''.
 * 순서는 고정: 테두리 위·오른쪽·아래·왼쪽 → 배경색 → 세로 정렬 (같은 입력이면 같은 출력 — 멱등).
 */
// @MX:ANCHOR: [AUTO] cleanCellStyle — 붙여넣기 정리·편집기 셀 속성 읽기·저장 HTML 이 같은 허용 목록을 쓴다
// @MX:REASON: 허용 목록이 갈리면 편집기에서 본 표와 인쇄된 표가 달라진다. 값 검증(색·길이)이 v-html 렌더의 방어선이다
export const cleanCellStyle = (styleStr, { valign = null, bgcolor = null } = {}) => {
  const d = parseStyle(styleStr)
  const out = []
  for (const side of SIDES) {
    const v = sideBorder(d, side)
    if (v == null) continue
    const n = normalizeBorder(v)
    if (n) out.push(`border-${side}: ${n}`)
  }
  let bg = null
  if (d['background-color'] && isColor(d['background-color'])) bg = d['background-color']
  else if (d.background && tokens(d.background).length === 1 && isColor(d.background)) bg = d.background
  else if (!d['background-color'] && !d.background && bgcolor && isColor(String(bgcolor).trim())) bg = String(bgcolor).trim()
  if (bg) out.push(`background-color: ${bg}`)
  const va = String(d['vertical-align'] || valign || '').trim().toLowerCase()
  if (VALIGN.includes(va)) out.push(`vertical-align: ${va}`)
  return out.join('; ')
}

/**
 * 표의 열 너비를 정한다.
 * @param {{colspan:number,rowspan:number,width:number|null}[][]} rows 행마다 셀 (HTML 순서)
 * @returns {{colWidths:(number|null)[], cellStart:number[][]}} 열마다 너비, 셀마다 시작 열
 */
export const resolveColumnWidths = (rows) => {
  const taken = []   // taken[r] = Set(열) — 위쪽 rowspan 이 차지한 자리
  const cellStart = []
  const spans = []   // { start, colspan, width }
  let ncols = 0
  rows.forEach((row, r) => {
    taken[r] = taken[r] || new Set()
    let c = 0
    cellStart[r] = row.map(cell => {
      while (taken[r].has(c)) c++
      const start = c
      const cs = Math.max(1, cell.colspan || 1), rs = Math.max(1, cell.rowspan || 1)
      for (let rr = r; rr < r + rs; rr++) {
        taken[rr] = taken[rr] || new Set()
        for (let cc = start; cc < start + cs; cc++) taken[rr].add(cc)
      }
      spans.push({ start, colspan: cs, width: cell.width > 0 ? cell.width : null })
      c = start + cs
      ncols = Math.max(ncols, c)
      return start
    })
  })
  const colWidths = Array(ncols).fill(null)
  // 1) 한 칸짜리 셀이 그 열의 너비다
  for (const s of spans) if (s.colspan === 1 && s.width && colWidths[s.start] === null) colWidths[s.start] = s.width
  // 2) 병합 셀에서 모르는 열이 하나뿐이면 (병합 너비 − 아는 열) 로 정한다
  for (let changed = true; changed;) {
    changed = false
    for (const s of spans) {
      if (s.colspan === 1 || !s.width) continue
      const cols = Array.from({ length: s.colspan }, (_, i) => s.start + i)
      const unknown = cols.filter(c => colWidths[c] === null)
      if (unknown.length !== 1) continue
      const rest = s.width - cols.reduce((sum, c) => sum + (colWidths[c] || 0), 0)
      if (rest > 0) { colWidths[unknown[0]] = rest; changed = true }
    }
  }
  return { colWidths, cellStart }
}

/**
 * 열 너비를 공문 본문 폭에 맞춘다. 본문 폭에 꽉 찬 표(또는 넘치는 표)는 703px 로 맞추고, 작은 표는 그대로.
 * 모르는 열은 아는 열의 평균으로 채운다. 아는 열이 없으면 null (너비를 남기지 않는다).
 */
export const fitColumnWidths = (widths, { contentPx = CONTENT_PX, fullMin = FULL_WIDTH_MIN_PX } = {}) => {
  const known = (widths || []).filter(w => w > 0)
  if (!known.length) return null
  const avg = known.reduce((a, b) => a + b, 0) / known.length
  const filled = widths.map(w => (w > 0 ? w : avg))
  const total = filled.reduce((a, b) => a + b, 0)
  if (total <= contentPx && total < fullMin) return filled.map(w => Math.max(1, Math.round(w)))
  const scaled = filled.map(w => Math.max(1, Math.round(w * contentPx / total)))
  scaled[scaled.length - 1] += contentPx - scaled.reduce((a, b) => a + b, 0)   // 반올림 오차는 마지막 열에
  return scaled
}

/**
 * 저장 HTML 의 표·colgroup 스타일. 꽉 찬 표는 % — 편집기·문서 카드·인쇄 어디서나 그 폭에 맞게 같은 비율로 그려진다.
 * 작은 표는 px 그대로 (늘리면 한글에서 본 모양이 아니다).
 */
export const colgroupSpec = (widths, { fullMin = FULL_WIDTH_MIN_PX } = {}) => {
  const total = widths.reduce((a, b) => a + b, 0)
  if (total >= fullMin) {
    return { tableStyle: 'width: 100%', cols: widths.map(w => `width: ${(w / total * 100).toFixed(2)}%`) }
  }
  return { tableStyle: `width: ${total}px`, cols: widths.map(w => `width: ${w}px`) }
}

// ── 아래는 브라우저 전용 (붙여넣기 순간 한 번) ──

const stripJunkDecls = (styleStr) => {
  const d = parseStyle(styleStr)
  return Object.entries(d)
    .filter(([k]) => k !== 'font-family' && !k.startsWith('mso-'))
    .map(([k, v]) => `${k}: ${v}`).join('; ')
}

const cellWidthPx = (el) => {
  const w = parseStyle(el.getAttribute('style')).width ?? el.getAttribute('width')
  return w && !String(w).includes('%') ? toPx(w) : null
}

const normalizeTable = (table) => {
  const rowEls = Array.from(table.rows)
  const rows = rowEls.map(tr => Array.from(tr.cells).map(td => ({ colspan: td.colSpan, rowspan: td.rowSpan, width: cellWidthPx(td) })))
  const { colWidths, cellStart } = resolveColumnWidths(rows)
  const fitted = fitColumnWidths(colWidths)
  rowEls.forEach((tr, r) => Array.from(tr.cells).forEach((td, i) => {
    if (fitted) {
      const start = cellStart[r][i]
      td.setAttribute('colwidth', fitted.slice(start, start + Math.max(1, td.colSpan)).join(','))
    }
    const style = cleanCellStyle(td.getAttribute('style'), { valign: td.getAttribute('valign'), bgcolor: td.getAttribute('bgcolor') })
    if (style) td.setAttribute('style', style); else td.removeAttribute('style')
    ;['width', 'height', 'valign', 'bgcolor'].forEach(a => td.removeAttribute(a))
  }))
}

/**
 * 붙여 넣은 HTML 을 편집기가 읽기 전에 정리한다 (TipTap transformPastedHTML).
 * 표가 없고 한글·오피스 흔적도 없으면 손대지 않는다.
 */
export const normalizePastedHtml = (html) => {
  if (!html || typeof DOMParser === 'undefined') return html
  if (!/<t[dh][\s>]/i.test(html) && !/HStyle|mso-|font-family/i.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('style, meta, link, script, xml').forEach(n => n.remove())
  const walker = doc.createTreeWalker(doc.body, 128 /* NodeFilter.SHOW_COMMENT */)
  const comments = []
  while (walker.nextNode()) comments.push(walker.currentNode)
  comments.forEach(c => c.remove())
  doc.body.querySelectorAll('[class]').forEach(el => el.removeAttribute('class'))   // HStyle0 등 — 한글 스타일시트 없이는 뜻이 없다
  doc.body.querySelectorAll('[style]').forEach(el => {
    if (el.tagName === 'TD' || el.tagName === 'TH') return   // 셀은 아래 표 정리에서 허용 목록으로
    const s = stripJunkDecls(el.getAttribute('style'))
    if (s) el.setAttribute('style', s); else el.removeAttribute('style')
  })
  doc.body.querySelectorAll('table').forEach(normalizeTable)
  return doc.body.innerHTML
}
