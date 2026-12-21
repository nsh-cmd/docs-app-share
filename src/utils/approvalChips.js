/**
 * 대장의 「결재 현황」 칸 — 내부문서대장·문서발송대장 공용 (R090).
 * 두 대장이 따로 그리면 같은 결재가 대장마다 다르게 보인다. 한 곳에서 만든다.
 *
 * 표시 형태는 문서접수대장의 '검토 현황'과 같다 — 「직급(이름)✓」 배지 아래 승인일.
 * 대결은 ✓(대결), 자동생략은 '결재생략' + 아래 '생략', 기안자 본인 단계는 '기안'.
 * 소급 입력(ER-025)은 ✓(소급) — 점검자가 "이 날짜는 나중에 넣은 것인가"를 대장에서 바로 알 수 있어야 한다.
 * '대기'(현재 차례)는 결재중일 때만 붙인다. 완결·발송 문서에 현재 차례는 없다.
 */
import { isAutoSkipped, isDrafterStep, toMillis, stepTitle } from './docUtils'

// 단계별 승인일 (접수대장과 같은 'YYYY.MM.DD' 표기)
export const stepDate = (s) => {
  const ms = toMillis(s.approvedAt)
  if (!ms) return ''
  const dt = new Date(ms)
  return `${dt.getFullYear()}.${String(dt.getMonth() + 1).padStart(2, '0')}.${String(dt.getDate()).padStart(2, '0')}`
}

export const reviewChips = (d) => {
  const steps = d.reviewSteps || []
  const current = d.status === '결재중'
    ? steps.findIndex(s => !s.isApproved && !isAutoSkipped(s))
    : -1
  return steps.map((s, i) => {
    const label = stepTitle(s)
    const who = s.name ? `(${s.name.replace(/ *\(자동생략\)/, '')})` : ''
    const head = `${label}${who}`
    if (isAutoSkipped(s)) {
      return { text: `${head} 결재생략`, printText: `${label}: 생략`, skipped: true, cls: 'bg-amber-50 text-amber-700 border-amber-200' }
    }
    if (s.isApproved) {
      const date = stepDate(s)
      // ER-020 — 기안자 본인 단계는 '기안'으로 표시한다 (사람이 새로 결재한 것이 아니라 기안과 동시에 처리된 단계)
      if (isDrafterStep(s)) {
        return { text: `${head} 기안`, printText: `${label}: 기안`, date, cls: 'bg-sky-50 text-sky-600 border-sky-100' }
      }
      const mark = s.delegatedBy ? (s.backdated ? '✓(대결·소급)' : '✓(대결)') : (s.backdated ? '✓(소급)' : '✓')
      const word = `${s.delegatedBy ? '대결' : '승인'}${s.backdated ? '·소급' : ''}`
      return {
        text: `${head} ${mark}`,
        printText: `${label}: ${word}${date ? ` (${date})` : ''}`,
        date, backdated: !!s.backdated, cls: 'bg-emerald-50 text-emerald-600 border-emerald-100'
      }
    }
    if (i === current) {
      return { text: head, printText: `${label}: 대기`, waiting: true, cls: 'bg-amber-100 text-amber-800 border-amber-300' }
    }
    return { text: head, printText: `${label}: 대기`, cls: 'bg-slate-50 text-slate-400 border-slate-200' }
  })
}

/** 최종 결재 시각(ms) — 모든 단계가 끝났을 때만. 사람이 결재한 단계 중 가장 늦은 것. 아직이면 0 */
export const finalApprovedMs = (d) => {
  const steps = d.reviewSteps || []
  if (steps.length === 0 || steps.some(s => !s.isApproved)) return 0
  return Math.max(0, ...steps.filter(s => !isAutoSkipped(s)).map(s => toMillis(s.approvedAt)))
}
