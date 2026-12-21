/**
 * 편집기 A4 쪽 보기 — 쪽나눔 엔진 결과를 편집기 위 안내선 좌표로 옮긴다 (순수, node 검사: tools/check-page-guides.mjs)
 *
 * 좌표는 paginate() 와 같은 **본문 띠 좌표**다 (본문 묶음의 맨 위 = 0, 머리는 그 위 -headerH ~ 0).
 *   · 쪽 경계 점선: 앞 쪽의 끝(to)과 다음 쪽의 시작(from) 사이 한가운데. 표 행 경계에서 갈리면 둘이 같아 행 경계 위에 긋는다.
 *   · 쪽의 위 = 1쪽은 -headerH(머리가 1쪽 맨 위에 온다), 2쪽부터는 그 쪽 본문의 시작(from).
 *   · 꼬리 자리 = 마지막 쪽의 위 + 쪽 높이 - 꼬리 높이 (인쇄에서 꼬리는 마지막 쪽 맨 아래 — paginate 의 약속).
 *   · 종이 끝 = 마지막 쪽의 위 + 쪽 높이 — 편집기 종이를 여기까지 늘려 "종이 크기 그대로" 보여 준다.
 *
 * @param {{pages:{from:number,to:number,footer:boolean}[], footerMoved:boolean, pageCount:number}} layout paginate() 결과
 * @param {{capacity:number, headerH?:number, footerH?:number}} o paginate() 에 넘긴 값과 같은 것
 */
export const pageGuides = (layout, { capacity, headerH = 0, footerH = 0 }) => {
  const pages = layout.pages
  const n = pages.length
  const breaks = []
  for (let i = 1; i < n; i++) {
    const prev = pages[i - 1], cur = pages[i]
    breaks.push({
      y: (prev.to + cur.from) / 2,
      page: i + 1,
      label: `─ ${i + 1}쪽 ─`,
      // 꼬리만 있는 마지막 쪽(본문 없이 결재란 묶음만 넘어간 쪽)으로 가는 경계
      footerOnly: !!layout.footerMoved && i === n - 1
    })
  }
  const lastTop = n === 1 ? -headerH : pages[n - 1].from
  const paperBottom = lastTop + capacity
  return {
    breaks,
    footer: { top: paperBottom - footerH, height: footerH, label: '결재란·기관정보 자리' },
    paperBottom,
    pageCount: n,
    footerMoved: !!layout.footerMoved,
    movedNote: layout.footerMoved ? '결재란은 다음 쪽에 들어갑니다' : ''
  }
}
