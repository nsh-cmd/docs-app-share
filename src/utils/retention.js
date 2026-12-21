/**
 * 보존기간 (기록물 보존기간) — 순수 함수 (node 검사: tools/check-retention.mjs)
 *
 * 근거: 「공공기록물 관리에 관한 법률 시행령」 [별표 1] 기록물 보존기간의 책정기준 (개정 2026. 8. 25.)
 *   보존기간은 영구·준영구·30년·10년·5년·3년·1년 7단계다. 아래 criteria 는 별표 1 의 책정기준을 화면 도움말용으로 줄인 것이다.
 * 기산일: 처리가 완결(접수)된 **다음 해 1월 1일** — 만료 = (완결·접수 연도 + N)년 12월 31일. 영구·준영구는 만료가 없다.
 *
 * 저장 모양:
 *   문서에는 코드(retentionCode)만 둔다. 기산·만료 연도는 저장하지 않고 **읽을 때 계산**한다 —
 *   기준 시각은 이미 문서에 있는 completedAt(내부문서·외부발송: 결재 완결) · receiptDate(수신: 접수).
 *   만료 목록은 코드마다 그 시각의 범위로 조회한다(expiryBaseRange — 색인 facilityId+docType+retentionCode+completedAt 등).
 *   그래서 완결을 쓰는 옛 화면(옛 번들)도 아무것도 더 쓰지 않아도 되고, 관리자가 코드를 바꿔도 다른 칸이 어긋날 일이 없다.
 * 시설 기본값: facilities/{fid}/settings/categories 의 items[].retention (내부문서 분류마다)
 *           + facilities/{fid}/settings/retention { outbound, inbound } (외부발송·수신). 관리자만 쓴다.
 */

export const RETENTION_BASIS = '「공공기록물 관리에 관한 법률 시행령」 [별표 1] 기록물 보존기간의 책정기준 (개정 2026. 8. 25.)'

// @MX:ANCHOR: [AUTO] RETENTION_TIERS — 보존기간 코드 목록의 단일 원천 (선택 화면·대장·만료 목록·일괄 채우기·마이그레이션)
// @MX:REASON: firestore.rules 의 retCodeOk() 목록과 같아야 한다 — 한쪽만 바꾸면 저장이 조용히 거부되거나 틀린 코드가 들어간다
export const RETENTION_TIERS = [
  { code: 'PERM', label: '영구', years: null,
    criteria: '기관의 핵심 업무 증명 · 국민의 지위·신분·재산·권리 증명 · 연도별 업무계획·결과·평가 · 기관 연혁 · 주요 사건' },
  { code: 'SEMI', label: '준영구', years: null,
    criteria: '신분·재산·권리 증빙 중 대상이 없어지면 필요 없어지는 것 · 30년이 넘는 책임·시효가 걸린 것' },
  { code: '30', label: '30년', years: 30,
    criteria: '기관 설치 목적의 주요 업무 · 고위 기관장 결재 문서' },
  { code: '10', label: '10년', years: 10,
    criteria: '주요 업무로 5~10년 참고·증명이 필요한 것 · 부서장 전결 일반 문서' },
  { code: '5', label: '5년', years: 5,
    criteria: '처리과의 주요 업무 · 기관 유지에 필요한 예산·회계 문서' },
  { code: '3', label: '3년', years: 3,
    criteria: '일상 업무 · 증명서 발급 · 주간·월간·분기 업무계획' },
  { code: '1', label: '1년', years: 1,
    criteria: '단순 일상 업무 · 단순 자료 요구·연락·통보·조회 · 단순 현황 보고' }
]
export const RETENTION_CODES = RETENTION_TIERS.map(t => t.code)
const tierOf = (code) => RETENTION_TIERS.find(t => t.code === code) || null

export const isRetentionCode = (code) => typeof code === 'string' && RETENTION_CODES.includes(code)
export const retentionLabel = (code) => tierOf(code)?.label || '미지정'
export const retentionYears = (code) => tierOf(code)?.years ?? null
export const retentionCriteria = (code) => tierOf(code)?.criteria || ''

const toMs = (v) => {
  if (v == null || v === '') return NaN
  if (typeof v?.toDate === 'function') return v.toDate().getTime()
  if (v?.seconds != null) return v.seconds * 1000
  return new Date(v).getTime()
}
/** 한국 시간 기준 연도 (Firestore Timestamp · Date · 문자열 · 밀리초). 없거나 틀리면 null */
export const kstYear = (v) => {
  const ms = toMs(v)
  return Number.isFinite(ms) ? new Date(ms + 9 * 3600 * 1000).getUTCFullYear() : null
}
/** 한국 시간 그해 1월 1일 0시 (조회 범위 경계) */
export const kstYearStart = (year) => new Date(`${year}-01-01T00:00:00+09:00`)

export const retentionStartYear = (baseYear) => (Number.isInteger(baseYear) ? baseYear + 1 : null)
/** 만료 연도 (그해 12월 31일 만료). 영구·준영구·코드 없음·기준 시각 없음 → null */
export const retentionExpiryYear = (code, baseYear) => {
  const n = retentionYears(code)
  return n && Number.isInteger(baseYear) ? baseYear + n : null
}

const isInbound = (d) => !d?.docType || d.docType === 'inbound'
/** 기산 근거 시각 — 수신(옛 수신 포함)은 접수 일시, 내부문서·외부발송은 결재 완결 시각 */
export const retentionBaseDate = (d) => (isInbound(d) ? d?.receiptDate : d?.completedAt) ?? null

/**
 * 문서 하나의 보존 상태.
 * state: unassigned(미지정) · permanent(영구·준영구) · pending(완결·접수 전 — 기산 전) · active · expiringThisYear · expired
 */
export const docRetention = (d, nowYear = kstYear(new Date())) => {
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

/** 대장 한 칸 글자 — 「3년 (2029)」 · 「영구」 · 「3년 (완결 후)」 · 「미지정」 */
export const retentionCellText = (d, nowYear) => {
  const r = docRetention(d, nowYear)
  if (r.state === 'unassigned' || r.state === 'permanent') return r.label
  return `${r.label} (${r.expiryYear ?? (isInbound(d) ? '접수 후' : '완결 후')})`
}

/**
 * 시설 기본값. settings = { categories: [{ code, retention }], outbound, inbound }
 * 내부문서 = 분류 기본값 · 외부발송 = outbound · 수신(옛 수신 포함) = inbound. 없거나 틀린 값이면 ''
 */
export const defaultRetentionFor = ({ docType, categoryCode } = {}, settings) => {
  if (!settings) return ''
  let v = ''
  if (docType === 'internal') v = (settings.categories || []).find(c => c.code === categoryCode)?.retention
  else if (docType === 'outbound') v = settings.outbound
  else if (isInbound({ docType })) v = settings.inbound
  return isRetentionCode(v) ? v : ''
}

/**
 * 만료 목록 조회 범위 — 코드 하나에 대한 기준 연도 [from, to) (to 는 미포함, null 은 열림).
 *   cumulative(기본): Y 년까지 만료된 것 전부 = 기준 연도 ≤ Y − N  → { from: null, to: Y − N + 1 }
 *   아니면 Y 년에 만료되는 것만 = 기준 연도 == Y − N            → { from: Y − N, to: Y − N + 1 }
 * 부르는 쪽이 kstYearStart(from)·kstYearStart(to) 로 완결·접수 시각 범위를 만든다. 영구·준영구 → null
 */
export const expiryBaseRange = (code, year, { cumulative = true } = {}) => {
  const n = retentionYears(code)
  if (!n || !Number.isInteger(year)) return null
  return { from: cumulative ? null : year - n, to: year - n + 1 }
}

// 아직 기록이 아닌 상태 — 상신·접수 때 보존기간을 정한다
const NOT_RECORD = ['작성중', '포털도착']
/**
 * 「분류 기본값으로 일괄 채우기」 계획 — 코드가 없는(또는 틀린) 문서만, 문서의 분류·유형 기본값으로.
 * 쓰기는 하지 않는다 (화면·마이그레이션 도구가 이 계획대로 400건씩 쓴다). 다시 돌리면 대상이 0건이다(멱등).
 * @returns {{ targets: {id:string, code:string}[], skipped: { alreadySet:number, noDefault:number, notRecord:number } }}
 */
export const planBulkFill = (docs, settings) => {
  const targets = []
  const skipped = { alreadySet: 0, noDefault: 0, notRecord: 0 }
  for (const d of docs || []) {
    if (isRetentionCode(d.retentionCode)) { skipped.alreadySet++; continue }
    if (NOT_RECORD.includes(d.status)) { skipped.notRecord++; continue }
    const code = defaultRetentionFor(d, settings)
    if (!code) { skipped.noDefault++; continue }
    targets.push({ id: d.id, code })
  }
  return { targets, skipped }
}

export const chunk = (arr, size) => {
  const out = []
  for (let i = 0; i < (arr || []).length; i += size) out.push(arr.slice(i, i + size))
  return out
}
