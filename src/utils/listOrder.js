/**
 * 목록에서 한 칸 옮기기 (R091 붙임 순서 조정).
 * 파일을 여러 개 한꺼번에 고르거나 끌어다 놓으면 윈도우가 이름순으로 넘겨 준다 — 누른 순서는 브라우저에 오지 않는다.
 * 그래서 넣은 뒤에 사람이 순서를 맞출 수 있게 한다. 이 목록의 순서가 곧 공문의 붙임 번호다.
 * 원본 배열은 건드리지 않고 새 배열을 돌려준다. 범위를 벗어나면 그대로 돌려준다.
 */
export const moveItem = (arr, index, dir) => {
  const to = index + dir
  if (!Array.isArray(arr) || index < 0 || index >= arr.length || to < 0 || to >= arr.length) return arr
  const out = [...arr]
  const [item] = out.splice(index, 1)
  out.splice(to, 0, item)
  return out
}
