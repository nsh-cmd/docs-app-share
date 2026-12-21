// 보존기간 계산 — 앱 src/utils/retention.js 의 이식본 (보존 만료 도구가 쓰는 부분만).
// 앱 쪽도 이미 +9시간 고정 계산이라 UTC 런타임에서 그대로 맞다. 7단계 코드 목록은 firestore.rules retCodeOk() 와 같아야 한다.
'use strict'

const RETENTION_TIERS = [
  { code: 'PERM', label: '영구', years: null },
  { code: 'SEMI', label: '준영구', years: null },
  { code: '30', label: '30년', years: 30 },
  { code: '10', label: '10년', years: 10 },
  { code: '5', label: '5년', years: 5 },
  { code: '3', label: '3년', years: 3 },
  { code: '1', label: '1년', years: 1 }
]
const RETENTION_CODES = RETENTION_TIERS.map(t => t.code)
const tierOf = (code) => RETENTION_TIERS.find(t => t.code === code) || null

const isRetentionCode = (code) => typeof code === 'string' && RETENTION_CODES.includes(code)
const retentionLabel = (code) => tierOf(code)?.label || '미지정'
const retentionYears = (code) => tierOf(code)?.years ?? null

const toMs = (v) => {
  if (v == null || v === '') return NaN
  if (typeof v?.toDate === 'function') return v.toDate().getTime()
  if (v?.seconds != null) return v.seconds * 1000
  return new Date(v).getTime()
}
/** 한국 시간 기준 연도. 없거나 틀리면 null */
const kstYear = (v) => {
  const ms = toMs(v)
  return Number.isFinite(ms) ? new Date(ms + 9 * 3600 * 1000).getUTCFullYear() : null
}
/** 한국 시간 그해 1월 1일 0시 */
const kstYearStart = (year) => new Date(`${year}-01-01T00:00:00+09:00`)

const retentionStartYear = (baseYear) => (Number.isInteger(baseYear) ? baseYear + 1 : null)
const retentionExpiryYear = (code, baseYear) => {
  const n = retentionYears(code)
  return n && Number.isInteger(baseYear) ? baseYear + n : null
}

const isInbound = (d) => !d?.docType || d.docType === 'inbound'
/** 기산 근거 시각 — 수신(옛 수신 포함)은 접수 일시, 내부문서·외부발송은 결재 완결 시각 */
const retentionBaseDate = (d) => (isInbound(d) ? d?.receiptDate : d?.completedAt) ?? null

/** 문서 하나의 보존 상태 — unassigned · permanent · pending · active · expiringThisYear · expired */
const docRetention = (d, nowYear = kstYear(new Date())) => {
  const code = isRetentionCode(d?.retentionCode) ? d.retentionCode : ''
  const baseYear = kstYear(retentionBaseDate(d))
  const expiryYear = retentionExpiryYear(code, baseYear)
  let state
  if (!code) state = 'unassigned'
  else if (retentionYears(code) == null) state = 'permanent'
  else if (expiryYear == null) state = 'pending'
  else state = expiryYear < nowYear ? 'expired' : (expiryYear === nowYear ? 'expiringThisYear' : 'active')
  return { code, label: retentionLabel(code), baseYear, startYear: retentionStartYear(baseYear), expiryYear, state }
}

/** 만료 목록 조회 범위 — 코드 하나의 기준 연도 [from, to) (null 은 열림). 영구·준영구 → null */
const expiryBaseRange = (code, year, { cumulative = true } = {}) => {
  const n = retentionYears(code)
  if (!n || !Number.isInteger(year)) return null
  return { from: cumulative ? null : year - n, to: year - n + 1 }
}

module.exports = {
  RETENTION_TIERS, RETENTION_CODES, isRetentionCode, retentionLabel, retentionYears,
  kstYear, kstYearStart, retentionStartYear, retentionExpiryYear, retentionBaseDate, docRetention, expiryBaseRange
}
