/**
 * 공문 붙임 줄 — 표시 전용 정리 (순수 함수, node 에서 시험한다: tools/check-attachments.mjs)
 *
 * 왜 (2026-10-28 사용자 요청)
 *   직원들이 파일 이름 앞에 번호·「붙임」을 붙여 올려(「1. 자료.xlsx」·「붙임2_계획서.hwp」·「① 명단.pdf」)
 *   공문 붙임 줄에 「1. 1. 자료.xlsx 1부.」처럼 번호가 겹쳐 찍혔다.
 *   → **그릴 때만** 앞머리 번호·「붙임」 표시를 떼고 번호는 화면이 매긴다. 드라이브 파일 이름·문서 기록은 그대로다.
 *   → 붙임이 하나면 번호를 쓰지 않는다: 「붙임  계획서.hwp 1부.  끝.」 (행정업무운영편람)
 *
 * 떼는 것 (앞에서부터, 겹쳐 있으면 모두): 1. · 1) · 1_ · 1- · (1) · ① · ⑴ · 붙임 · 붙임1. · 붙임 2_ · 붙임- · [붙임] · 【붙임 3】
 *   전각(１．（２）［붙임］)도 같다. 떼고 나서 이름이 비면 떼지 않는다. 확장자는 이름으로 보지 않는다(「1.hwp」는 그대로).
 * 떼지 않는 것: 「2024년 계획」(숫자 뒤가 구분자 아님) · 「2024.10 회의록」(네 자리) · 「3.5 보고서」 · 「1-1 명단」(구분자 뒤가 숫자)
 *   · 「붙임자료」(붙임 뒤에 구분이 없음)
 */

const DIGIT = '[0-9０-９]'
const NUM = `${DIGIT}{1,3}`
const SEP = '[.)．）_＿\\-－:：·]'
const OPEN = '[(（\\[［【<〈《]'
const CLOSE = '[)）\\]］】>〉》]'
// ①~⑳ · ⑴~⒇ · ⒈~⒛ · ㉑~㉟ · ㊱~㊿
const CIRCLED = '[\\u2460-\\u249B\\u3251-\\u325F\\u32B1-\\u32BF]'

const PREFIXES = [
  new RegExp(`^${OPEN}\\s*붙임\\s*(?:${NUM})?\\s*${CLOSE}`),          // [붙임] · [붙임1] · 【붙임 3】
  new RegExp(`^붙임\\s*(?:${NUM})?\\s*(?:${SEP}+|\\s+)`),              // 붙임 · 붙임1. · 붙임 2_ · 붙임- · 붙임:
  new RegExp(`^${OPEN}\\s*${NUM}\\s*${CLOSE}`),                        // (1) · （２）
  new RegExp(`^${NUM}\\s*${SEP}+(?!${DIGIT})`),                        // 1. · 1) · 1_ · 3 - (1-1 · 3.5 는 아님)
  new RegExp(`^${CIRCLED}`)                                            // ① · ⑴
]
const LEAD_JUNK = /^[\s_＿\-－.．:：·]+/

const stripPrefixes = (base) => {
  let s = base
  for (let guard = 0; guard < 10; guard++) {
    const hit = PREFIXES.find(re => re.test(s))
    if (!hit) break
    s = s.replace(hit, '').replace(LEAD_JUNK, '')
  }
  return s.trim()
}

/** 파일 이름 앞머리의 번호·붙임 표시를 뗀 표시용 이름. 떼면 비는 이름은 원래 이름(앞뒤 공백만 정리). */
export const cleanAttachmentName = (name) => {
  const original = String(name ?? '').trim()
  if (!original) return ''
  const m = /^(.*?)(\.[A-Za-z0-9]{1,6})$/.exec(original)
  const base = m && m[1].trim() ? m[1] : original
  const ext = m && m[1].trim() ? m[2] : ''
  const cleaned = stripPrefixes(base)
  return cleaned ? cleaned + ext : original
}

/**
 * 붙임 줄 앞머리 — 「붙임」 + 보통 공백 **두 칸** (2026-10-28 상신 미리보기 피드백, 공문서 작성 관행 「붙임  파일명 1부.  끝.」).
 * 그리는 쪽(AttachmentLines.vue)은 이 글자를 공백 보존으로 첫 줄 앞에 찍고, 둘째 줄부터는 같은 글자를 보이지 않게 둬
 * 첫 붙임 이름의 첫 글자에 맞춘다(내어쓰기). 고정 폭(px)으로 두지 않는 이유: 글꼴이 바뀌어도 두 칸·정렬이 함께 따라온다.
 */
export const ATTACHMENT_LEAD = '붙임  '

/**
 * 붙임 줄들. 첫 줄만 「붙임」 이름표를 갖는다.
 *   하나: [{ label:'붙임', text:'계획서.hwp 1부.  끝.' }]
 *   여럿: [{ label:'붙임', text:'1. 계획서.hwp 1부.' }, …, { label:'', text:'N. 명단.pdf 1부.  끝.' }]
 * @param {({name:string}|string)[]} list 문서의 붙임 기록 (바꾸지 않는다)
 * @param {{endMark?: boolean}} [o] endMark=false 면 '끝.' 을 붙이지 않는다
 */
// @MX:ANCHOR: [AUTO] attachmentLines — 공문 시트(인쇄·PDF·상신 미리보기)·결재 카드·포털 카드·편집기 쪽 보기가 같은 붙임 줄을 쓴다
// @MX:REASON: 붙임 줄은 쪽나눔 측정에도 들어간다 — 여기 문구가 바뀌면 인쇄 쪽수와 편집기 안내선이 함께 바뀐다
export const attachmentLines = (list, { endMark = true } = {}) => {
  const names = (list || []).map(a => cleanAttachmentName(typeof a === 'string' ? a : a?.name))
  const single = names.length === 1
  return names.map((name, i) => ({
    label: i === 0 ? '붙임' : '',
    // 두 칸 띄우고 '끝.' — 화면 서식이 그동안 써 온 문자 그대로다 (HTML 은 한 칸으로 접어 그린다)
    text: `${single ? '' : `${i + 1}. `}${name} 1부.${endMark && i === names.length - 1 ? '  끝.' : ''}`
  }))
}
