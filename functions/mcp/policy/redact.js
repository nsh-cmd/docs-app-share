// 출력 허용 목록 — 도구가 돌려주는 모든 값을 "정해 둔 칸만 골라 새로 담기"로 만든다 (SPEC-MCP-CONNECTOR-001 REQ-019).
//
// 복사 후 지우기(차단 목록)가 아니다: 문서에 새 칸이 생겨도(드라이브 식별자 등) 여기 적지 않으면 나가지 않는다.
// 첨부는 { name, mimeType, size } 만 — fileUrl·fileId·folderId·snapshotFileId 같은 드라이브 식별자는 어떤 경로로도 나가지 않는다.
// 칸 값은 글자·숫자·참거짓(시각은 ISO 문자열)만 담는다 — 객체가 끼어 있으면 버린다(안쪽에 무엇이 들었는지 모르므로).
// 이 모듈은 Admin SDK 를 쓰지 않는다(plan §C.4 경계).
'use strict'
const { VIEWS } = require('./scope')
const { docRetention } = require('../shared/retention')

const BODY_MAX = 20000
const RESTRICTED_NOTE = '열람 제한'

const DATE_FIELDS = new Set(['createdAt', 'submittedAt', 'completedAt', 'receiptDate', 'sentAt', 'approvedAt', 'recordedAt'])

/** Firestore Timestamp·Date·{seconds}·밀리초 → ISO 문자열. 문자열은 그대로(이미 날짜 문자열). 그 밖은 null */
const toIso = (v) => {
  if (v == null || v === '') return null
  if (typeof v === 'string') return v
  let ms = NaN
  if (v instanceof Date) ms = v.getTime()
  else if (typeof v?.toDate === 'function') ms = v.toDate().getTime()
  else if (typeof v === 'object' && v.seconds != null) ms = Number(v.seconds) * 1000 + Math.floor(Number(v.nanoseconds || 0) / 1e6)
  else if (typeof v === 'number') ms = v
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

const isScalar = (v) => typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))

/** 허용 칸만 골라 새 객체로. 없는 칸은 넣지 않는다 */
const pick = (src, fields) => {
  const out = {}
  if (!src || typeof src !== 'object') return out
  for (const f of fields) {
    if (!(f in src)) continue
    const v = src[f]
    if (DATE_FIELDS.has(f)) { const iso = toIso(v); if (iso !== null) out[f] = iso; continue }
    if (isScalar(v)) out[f] = v
  }
  return out
}

// 도구별 허용 칸 (여기 없는 칸은 나가지 않는다)
const LIST_FIELDS = ['id', 'docType', 'docForm', 'title', 'status', 'draftNo', 'receiptNo', 'inboundNo', 'drafterName', 'assigneeName',
  'categoryName', 'senderOrg', 'senderDocNo', 'disclosure', 'createdAt', 'submittedAt', 'completedAt', 'receiptDate']
const DETAIL_FIELDS = [...LIST_FIELDS, 'senderDocDate', 'sentAt', 'sendMethod', 'retentionCode']
const REGISTER_FIELDS = ['id', 'docType', 'docForm', 'title', 'status', 'draftNo', 'receiptNo', 'inboundNo', 'drafterName', 'assigneeName',
  'categoryName', 'senderOrg', 'senderDocNo', 'senderDocDate', 'submittedAt', 'completedAt', 'receiptDate', 'sentAt', 'retentionCode']
const RETENTION_FIELDS = ['id', 'docType', 'title', 'status', 'draftNo', 'receiptNo', 'inboundNo', 'completedAt', 'receiptDate']
const STEP_FIELDS = ['name', 'dept', 'position', 'isApproved', 'approvedAt', 'comment', 'isDrafterStep']
const ATTACHMENT_FIELDS = ['name', 'mimeType', 'size']
const GAP_ENTRY_FIELDS = ['id', 'seq', 'status', 'title', 'drafterName']

/** 첨부 — 이름·형식·크기만. 칸이 없으면 null 로 채워 모양을 고정한다 */
const pickAttachments = (list) => (Array.isArray(list) ? list : []).map(a => {
  const p = pick(a, ATTACHMENT_FIELDS)
  return { name: p.name ?? null, mimeType: p.mimeType ?? null, size: p.size ?? null }
})

const attachmentCountOf = (doc) =>
  (Number.isInteger(doc?.attachmentCount) ? doc.attachmentCount : (Array.isArray(doc?.attachments) ? doc.attachments.length : 0))

const decodeEntities = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, '&')

/** 본문 HTML → 글자만 (링크 주소·이미지 주소 같은 속성 값은 태그와 함께 사라진다). 없으면 null */
const toPlainBody = (html) => {
  if (typeof html !== 'string') return null
  const text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  return decodeEntities(text).split('\n').map(l => l.replace(/\s+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 자리표시 행 — 번호와 "열람 제한"만 (제목·기안자·문서 ID·본문 없음) */
const placeholderRow = (doc) => ({
  number: doc?.draftNo || doc?.receiptNo || doc?.inboundNo || '',
  restricted: true,
  note: RESTRICTED_NOTE
})

const detailOf = (doc, { body } = {}) => {
  const out = pick(doc, DETAIL_FIELDS)
  out.reviewSteps = (Array.isArray(doc?.reviewSteps) ? doc.reviewSteps : []).map(s => pick(s, STEP_FIELDS))
  out.attachments = pickAttachments(doc?.attachments)
  out.attachmentCount = attachmentCountOf(doc)
  const plain = toPlainBody(body)
  out.body = plain === null ? null : plain.slice(0, BODY_MAX)
  out.bodyTruncated = plain !== null && plain.length > BODY_MAX
  return out
}

// @MX:ANCHOR: [AUTO] 문서 출력 생성의 단일 관문 — 검색·결재함·상세·대장·보존 만료 도구가 모두 이것으로 응답을 만든다
// @MX:REASON: 허용 목록(pick) 방식을 우회하거나 원본 객체를 그대로 돌려주면 드라이브 식별자·새 칸이 대화로 샌다 (AC-MCP-021)
/**
 * 보이는(visible) 문서 한 건의 출력. 가린 문서는 부르는 쪽이 scope.decide 결과에 따라 빼거나 placeholderRow 를 쓴다.
 * @param {object} doc 문서 데이터 ({ id, ...data })
 * @param {string} view scope.VIEWS 값 (결번은 redactGapState 를 쓴다)
 * @param {{body?: string, nowYear?: number}} [opts] body: 상세의 본문 HTML, nowYear: 보존 상태 기준 연도
 */
const redactDoc = (doc, view, opts = {}) => {
  switch (view) {
    case VIEWS.SEARCH:
    case VIEWS.INBOX:
      return { ...pick(doc, LIST_FIELDS), attachmentCount: attachmentCountOf(doc) }
    case VIEWS.DETAIL:
      return detailOf(doc, opts)
    case VIEWS.REGISTER:
      return { ...pick(doc, REGISTER_FIELDS), attachmentCount: attachmentCountOf(doc) }
    case VIEWS.RETENTION: {
      const r = opts.nowYear === undefined ? docRetention(doc) : docRetention(doc, opts.nowYear)
      return { ...pick(doc, RETENTION_FIELDS), retention: r }
    }
    default:
      throw new Error(`redact.redactDoc: 지원하지 않는 view '${view}'`)
  }
}

/** 분류 설정 — items[] 의 code·name 만 (retention 등 나머지는 버린다) */
const pickCategories = (settingsData) => (Array.isArray(settingsData?.items) ? settingsData.items : [])
  .map(c => pick(c, ['code', 'name']))
  .filter(c => typeof c.code === 'string' && c.code !== '')
  .map(c => ({ code: c.code, name: c.name ?? '' }))

/** 결번 기록 — 번호·사유·기록 시각만 (기록자 이메일·이름·이력 없음) */
const pickGapRecord = (rec) => {
  if (!rec) return null
  const at = toIso(rec.updatedAt) ?? toIso(rec.createdAt)
  return { seq: rec.seq ?? null, reason: typeof rec.reason === 'string' ? rec.reason : '', recordedAt: at }
}

/**
 * 결번 결과 가리기 — computeGapState 가 **전체 시리즈로 판정한 뒤**의 결과를 받아 출력 모양으로 만든다.
 * 판정(결번 번호·행 묶음·요약)은 바꾸지 않고, 행 안 문서와 drafting·duplicates·beyond·invalid 하위 목록에서
 * 가린 문서는 번호와 "열람 제한"만 남긴다(duplicates.ids 는 빈 문자열).
 * @param {{keys: object[]}} state computeGapState 결과
 * @param {{isRestrictedId: (id: string) => boolean}} p
 */
const redactGapState = (state, { isRestrictedId }) => {
  const entry = (x) => (isRestrictedId(x.id)
    ? { seq: x.seq, restricted: true, note: RESTRICTED_NOTE }
    : pick(x, GAP_ENTRY_FIELDS))
  return {
    keys: (state?.keys || []).map(k => ({
      seriesKey: k.seriesKey,
      prefix: k.prefix,
      categoryName: k.categoryName,
      counterSeq: k.counterSeq ?? null,
      counterError: k.counterError,
      summary: { total: k.summary.total, unrecorded: k.summary.unrecorded },
      rows: k.rows.map(r => ({
        kind: r.kind,
        seqs: [...r.seqs],
        label: r.label,
        records: r.records.map(pickGapRecord),
        doc: r.doc ? entry(r.doc) : null
      })),
      drafting: k.rows.filter(r => r.kind === 'drafting').map(r => entry(r.doc)),
      duplicates: k.duplicates.map(d => ({ seq: d.seq, ids: d.ids.map(id => (isRestrictedId(id) ? '' : id)) })),
      beyond: k.beyond.map(entry),
      invalid: k.invalid.map(entry)
    }))
  }
}

module.exports = {
  BODY_MAX, RESTRICTED_NOTE, toIso, redactDoc, pickAttachments, placeholderRow, pickCategories, pickGapRecord, redactGapState, toPlainBody
}
