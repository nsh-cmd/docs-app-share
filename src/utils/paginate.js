/**
 * 공문 쪽나눔 엔진 — 순수 부분 (DOM 없음, node 에서 시험한다: tools/check-paginate.mjs)
 *
 * 왜 필요한가
 *   인쇄(window.print)는 공문 시트를 flex 로 세워 두기만 해서, 본문이 1쪽을 넘으면 시트가 그냥 길어지고
 *   결재란·기관정보 묶음(꼬리)이 2쪽 한가운데 — 본문 바로 뒤에 붙었다. 드라이브 PDF 는 긴 그림 한 장을
 *   297mm 마다 기계적으로 잘라 글줄·표 행이 반으로 잘렸다.
 *   → 인쇄와 PDF 가 **같은 쪽 배정**을 쓴다. 이 함수는 측정된 높이만 받아 "몇 쪽에 어디서 어디까지"를 정한다.
 *
 * 모델
 *   · 쪽 하나의 내용 높이 = capacity (A4 297mm − 위아래 여백). 1쪽 맨 위에 머리(headerH)가 온다.
 *   · 본문은 위에서 아래로 이어진 띠 하나(높이 bodyH). 띠 위의 "자르면 안 되는 구간"이 두 종류다:
 *       blocks — 표 셀·가로줄 같은 덩어리 (셀 하나가 쪽 사이에 걸치면 안 된다 → 표는 행 경계에서 잘린다.
 *                세로 병합 셀은 여러 행을 덮으므로 그 사이 경계는 자연히 막힌다)
 *       lines  — 글줄 하나하나의 글자 상자 (글줄 한가운데를 자르지 않는다)
 *   · 꼬리(footerH — 회색 띠 → 기관정보, 외부발송은 발신명의·직인부터)는 한 덩어리로 **마지막 쪽 맨 아래**.
 *     마지막 본문 뒤에 들어가지 않으면 새 쪽으로 옮긴다 (그 쪽 맨 아래).
 *   · 한 쪽보다 큰 덩어리(예: 아주 긴 표 행 하나)는 어쩔 수 없이 쪽 사이에서 자른다(forced) —
 *     그때도 그 안의 글줄 사이를 먼저 찾고, 그것도 없으면 가용 높이에서 자른다.
 *
 * 2단계(편집기 A4 쪽 보기·"2쪽 시작" 안내선)에서도 이 함수를 그대로 쓴다.
 */

const EPS = 0.5   // 측정값의 소수점 흔들림 (맞닿은 표 행 경계가 0.x px 겹쳐 보이는 것 등)

/**
 * 구간들을 겹치는 것끼리 합친다. **맞닿은** 구간(위 행의 아래 = 아래 행의 위)은 합치지 않는다 —
 * 그 경계가 바로 자를 수 있는 자리다.
 * @param {{top:number,bottom:number}[]} list
 * @returns {{top:number,bottom:number}[]} 위에서부터 정렬된, 서로 겹치지 않는 구간
 */
export const mergeIntervals = (list, eps = EPS) => {
  const sorted = (list || [])
    .filter(i => i && i.bottom - i.top > eps)
    .map(i => ({ top: i.top, bottom: i.bottom }))
    .sort((a, b) => a.top - b.top)
  const out = []
  for (const i of sorted) {
    const last = out[out.length - 1]
    if (last && i.top < last.bottom - eps) last.bottom = Math.max(last.bottom, i.bottom)
    else out.push(i)
  }
  return out
}

/**
 * pos 에서 시작한 쪽을 limit 이하의 어디서 자를지.
 * limit 이 어떤 구간 안이면 그 구간의 위, 여백이면 limit 그대로.
 * 그 구간이 쪽 시작(pos)보다 위에서 시작했으면 자를 자리가 없다 → null (호출 쪽이 강제로 자른다).
 */
export const findCut = (merged, pos, limit, eps = EPS) => {
  for (const m of merged) {
    if (m.top >= limit) break
    if (m.top + eps < limit && limit < m.bottom - eps) return m.top > pos + eps ? m.top : null
  }
  return limit
}

const insideAny = (merged, y, eps = EPS) => merged.some(m => m.top + eps < y && y < m.bottom - eps)

// 자른 다음 쪽의 시작 — 여백에서 잘랐으면 다음 내용의 위로 건너뛴다(쪽 머리에 빈 여백을 남기지 않는다).
// 덩어리 한가운데를 강제로 잘랐으면 그 자리에서 그대로 이어진다.
const nextStart = (merged, cut, end, eps = EPS) => {
  if (insideAny(merged, cut, eps)) return cut
  const next = merged.find(m => m.top >= cut - eps)
  return next ? Math.max(cut, next.top) : end
}

/**
 * @param {object} o
 * @param {number} o.capacity 쪽 하나의 내용 높이(px)
 * @param {number} o.headerH  머리 높이 — 1쪽에만
 * @param {number} o.footerH  꼬리 높이 — 마지막 쪽 맨 아래
 * @param {number} o.bodyH    본문 띠 전체 높이
 * @param {{top:number,bottom:number}[]} o.blocks 자르면 안 되는 덩어리 (표 셀 등)
 * @param {{top:number,bottom:number}[]} o.lines  글줄 글자 상자
 * @param {number} [o.tailPad=20] 마지막 글자 아래 남길 여백 — 그 밑의 빈 줄(잉크 없음)은 쪽을 늘리지 않는다
 * @returns {{pages:{header:boolean,footer:boolean,from:number,to:number,forced:boolean}[], footerMoved:boolean, pageCount:number}}
 *   from/to 는 본문 띠 좌표. to-from 이 그 쪽에 들어가는 본문 높이.
 */
// @MX:ANCHOR: [AUTO] paginate — 인쇄·드라이브 PDF·(2단계) 편집기 쪽 보기가 공유하는 쪽 배정
// @MX:REASON: 세 출력이 같은 쪽나눔을 보여야 한다. 여기 규칙을 바꾸면 인쇄물과 보관 PDF 가 함께 바뀐다
export const paginate = ({ capacity, headerH = 0, footerH = 0, bodyH = 0, blocks = [], lines = [], tailPad = 20 }) => {
  const hard = mergeIntervals([...blocks, ...lines])
  const soft = mergeIntervals(lines)
  // 본문의 실제 끝 = 마지막 잉크 + 여백. 그 아래의 빈 문단은 종이에 보이지 않으므로 세지 않는다.
  const end = hard.length ? Math.min(bodyH, hard[hard.length - 1].bottom + tailPad) : 0

  const pages = []
  let pos = 0
  for (let guard = 0; guard < 500; guard++) {
    const first = pages.length === 0
    const avail = Math.max(capacity - (first ? headerH : 0), 40)   // 머리가 터무니없이 커도 멈추지 않게
    const limit = pos + avail
    if (limit >= end - EPS) {
      pages.push({ header: first, footer: false, from: pos, to: Math.max(pos, end), forced: false })
      break
    }
    let cut = findCut(hard, pos, limit)
    let forced = false
    if (cut === null) {
      forced = true
      cut = findCut(soft, pos, limit) ?? limit
    }
    pages.push({ header: first, footer: false, from: pos, to: cut, forced })
    pos = nextStart(hard, cut, end)
    if (pos >= end - EPS) break
  }

  // 꼬리 — 마지막 쪽에 들어가면 그 쪽 맨 아래, 아니면 새 쪽
  const last = pages[pages.length - 1]
  const used = (last.header ? headerH : 0) + (last.to - last.from)
  let footerMoved = false
  if (used + footerH <= capacity + EPS) last.footer = true
  else {
    pages.push({ header: false, footer: true, from: last.to, to: last.to, forced: false })
    footerMoved = true
  }
  return { pages, footerMoved, pageCount: pages.length }
}
