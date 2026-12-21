/**
 * 공문 쪽나눔 — 브라우저 부분 (측정 → paginate() → 쪽 상자 그리기)
 *
 * 흐름
 *   1) 측정용 원본(화면 밖, 폭 186mm)에 머리·본문·꼬리 세 묶음을 그린다 (Vue 가 그린다).
 *   2) measureFlow: 세 묶음의 높이와, 본문 안의 "자르면 안 되는 구간"(표 셀·글줄 글자 상자)을 잰다.
 *   3) paginate(): 쪽마다 본문 띠의 어디부터 어디까지 들어가는지 정한다 (순수 함수 — src/utils/paginate.js).
 *   4) renderPages: 쪽 상자(A4)를 만들어 머리·본문 창(window)·꼬리를 복제해 넣는다.
 *      본문 창 = 본문 전체 복제본을 위로 끌어올리고(margin-top 음수) 창 높이만큼만 보이게 자른 것.
 *      → 표를 DOM 에서 쪼개지 않고도 행 경계에서 정확히 나뉜다. 인쇄도 PDF 도 이 쪽 상자를 쓴다.
 *
 * 높이·폭은 모두 CSS px (1mm = 96/25.4px 고정 — 화면 확대와 무관한 CSS 단위 관계).
 */
import { paginate } from './paginate'

export const MM = 96 / 25.4
// 쪽 하나의 본문 높이. A4 297mm − 위아래 여백 15mm×2 = 267mm 인데, 인쇄 상자(266.5mm)의 반올림 여유와
// 쪽 경계 1px 겹침(표 테두리 보이기)을 위해 1mm 를 남긴다 — 이 1mm 는 종이에서 보이지 않는 여백일 뿐이다.
export const PAGE_CONTENT_MM = 266

/**
 * 원본 세 묶음을 잰다.
 * scale: 묶음이 transform: scale() 안에 있으면 그 배율 (편집기 쪽 보기가 좁은 화면에서 종이를 줄여 보일 때).
 *   getBoundingClientRect 는 transform 이 적용된 크기를 돌려주므로 배율로 나눠 배치 크기(CSS px)로 되돌린다.
 * @returns {{headerH:number, footerH:number, bodyH:number, blocks:{top,bottom}[], lines:{top,bottom}[]}}
 */
export const measureFlow = ({ headerEl, bodyEl, footerEl }, { scale = 1 } = {}) => {
  const k = scale > 0 ? scale : 1
  const bodyRect = bodyEl.getBoundingClientRect()
  const top = bodyRect.top
  const rel = (r) => ({ top: (r.top - top) / k, bottom: (r.bottom - top) / k })

  // 글줄 — 글자 노드마다 줄 조각의 상자 (한 문단이 여러 줄이면 줄마다 하나씩 나온다)
  const lines = []
  const range = document.createRange()
  const walker = document.createTreeWalker(bodyEl, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.textContent.trim()) continue
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) if (r.height > 0 && r.width > 0) lines.push(rel(r))
  }
  // 덩어리 — 표 셀(세로 병합 셀은 여러 행을 덮으므로 그 사이 경계가 자연히 막힌다)·가로줄·그림
  const blocks = []
  bodyEl.querySelectorAll('td, th, hr, img:not(.ProseMirror-separator), svg').forEach(el => {
    const r = el.getBoundingClientRect()
    if (r.height > 0) blocks.push(rel(r))
  })
  return {
    headerH: headerEl ? headerEl.getBoundingClientRect().height / k : 0,
    footerH: footerEl ? footerEl.getBoundingClientRect().height / k : 0,
    bodyH: bodyRect.height / k,
    blocks,
    lines
  }
}

/** 원본을 재고 쪽을 배정한다. */
export const layoutFlow = (groups, { contentMm = PAGE_CONTENT_MM, scale = 1 } = {}) => {
  const m = measureFlow(groups, { scale })
  return { ...paginate({ capacity: contentMm * MM, ...m }), measured: m }
}

/**
 * 쪽 상자를 target 안에 새로 그린다 (기존 내용은 지운다).
 * 쪽 경계는 1px 겹쳐 그린다 — 표 행 경계에서 자를 때 위 쪽은 아래 테두리를, 아래 쪽은 위 테두리를 갖는다.
 */
export const renderPages = (target, { headerEl, bodyEl, footerEl }, layout, { overlap = 1 } = {}) => {
  const frag = document.createDocumentFragment()
  layout.pages.forEach((pg, i) => {
    const page = document.createElement('div')
    page.className = 'doc-page'
    page.dataset.page = String(i + 1)
    if (pg.header && headerEl) page.appendChild(headerEl.cloneNode(true))
    if (pg.to - pg.from > 0.5) {
      const start = Math.max(0, pg.from - overlap)
      const win = document.createElement('div')
      win.className = 'doc-page-window'
      win.style.height = `${pg.to + overlap - start}px`
      const inner = bodyEl.cloneNode(true)
      inner.style.marginTop = `${-start}px`
      win.appendChild(inner)
      page.appendChild(win)
    }
    if (pg.footer && footerEl) {
      const spacer = document.createElement('div')
      spacer.className = 'doc-page-spacer'
      page.appendChild(spacer)
      page.appendChild(footerEl.cloneNode(true))
    }
    frag.appendChild(page)
  })
  target.replaceChildren(frag)
}
