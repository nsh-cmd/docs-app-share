// 도구 공용 도우미 — 사용자 자격 읽기(쿼리 모양 만들기)·인자 검사·공통 결과 모양.
//
// 도구는 직원 본인의 ID 토큰으로만 읽는다(보안 규칙 그대로). ID 토큰은 첫 읽기 때 한 번 받아 그 호출 안에서만 쓴다 —
// 쿼리를 하나도 안 하는 경로(권한 없음·빈 결재함)는 토큰도 만들지 않는다.
// 이 모듈과 tools/** 는 firebase-admin 을 불러오지 않고, 쓰기 호출도 하지 않는다(plan §C.4·AC-MCP-014 정적 검사).
'use strict'
const { kstDateStr, kstMidnight } = require('../shared/kstDate')
const { encodeValue } = require('../data/firestoreRest')

const DAY_MS = 24 * 3600 * 1000
const NO_PERMISSION_MESSAGE = '권한 없음'

/** 인자 오류 — 하위 조회 없이 도구 오류로 돌려준다 */
class ToolArgError extends Error {
  constructor (message) {
    super(message)
    this.name = 'ToolArgError'
    this.code = 'INVALID_ARGUMENT'
  }
}

const OP = { '==': 'EQUAL', in: 'IN', '>=': 'GREATER_THAN_OR_EQUAL', '>': 'GREATER_THAN', '<=': 'LESS_THAN_OR_EQUAL', '<': 'LESS_THAN' }

/**
 * Firestore REST structuredQuery 만들기 (최상위 컬렉션만).
 * @param {string} collectionId
 * @param {Array<[string, string, any]>} filters [필드, 연산자('=='·'in'·'>='·'<'…), 값]
 * @param {{orderBy?: [string, 'asc'|'desc'], limit?: number}} [o]
 */
const buildQuery = (collectionId, filters, o = {}) => {
  const sq = {
    from: [{ collectionId }],
    where: {
      compositeFilter: {
        op: 'AND',
        filters: filters.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op: OP[op], value: encodeValue(value) } }))
      }
    }
  }
  if (o.orderBy) sq.orderBy = [{ field: { fieldPath: o.orderBy[0] }, direction: o.orderBy[1] === 'desc' ? 'DESCENDING' : 'ASCENDING' }]
  if (Number.isInteger(o.limit)) sq.limit = o.limit
  return sq
}

/**
 * 호출 하나의 읽기 도구 — 그 직원의 ID 토큰을 처음 읽을 때 한 번만 받는다.
 * @param {{reader:{getDocument:Function, runQuery:Function}, getIdToken:()=>Promise<string>}} ctx
 */
const readerFor = (ctx) => {
  let tokenPromise = null
  const token = () => { tokenPromise = tokenPromise || Promise.resolve(ctx.getIdToken()); return tokenPromise }
  return {
    get: async (path) => ctx.reader.getDocument(await token(), path),
    query: async (sq) => ctx.reader.runQuery(await token(), sq)
  }
}

/** 문서 결과 { id, path, data } → 앱처럼 { id, ...data } */
const flat = (r) => ({ id: r.id, ...r.data })

const toMs = (v) => {
  if (v == null || v === '') return NaN
  if (v instanceof Date) return v.getTime()
  return typeof v === 'number' ? v : Date.parse(v)
}

const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/
/** 'YYYY-MM-DD' 인자 검사 — 없으면 null, 형식·날짜가 틀리면 인자 오류 */
const parseDateArg = (v, name) => {
  if (v === undefined || v === null || v === '') return null
  if (typeof v !== 'string' || !DATE_SHAPE.test(v) || kstDateStr(kstMidnight(v)) !== v) throw new ToolArgError(`${name} 는 YYYY-MM-DD 날짜여야 합니다`)
  return v
}

/**
 * 한국 날짜 기간 → [from 00:00 KST, to 다음 날 00:00 KST) 경계. 기간 일수(양 끝 포함)가 maxDays 를 넘으면 인자 오류.
 * @returns {{from:string, to:string, startMs:number, endMs:number, days:number}}
 */
const kstPeriod = (from, to, maxDays) => {
  const startMs = kstMidnight(from).getTime()
  const endMs = kstMidnight(to).getTime() + DAY_MS
  if (endMs <= startMs) throw new ToolArgError('dateFrom 이 dateTo 보다 늦습니다')
  const days = Math.round((endMs - startMs) / DAY_MS)
  if (days > maxDays) throw new ToolArgError(`기간은 최대 ${maxDays}일입니다 (요청 ${days}일)`)
  return { from, to, startMs, endMs, days }
}

/** 연도 인자 — 없으면 기본값, 정수 1900~2999 가 아니면 인자 오류 */
const parseYearArg = (v, fallback) => {
  if (v === undefined || v === null) return fallback
  if (!Number.isInteger(v) || v < 1900 || v > 2999) throw new ToolArgError('year 는 네 자리 연도여야 합니다')
  return v
}

/** 정해 둔 값 중 하나인지 */
const parseEnumArg = (v, allowed, name, fallback) => {
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback
    throw new ToolArgError(`${name} 가 필요합니다 (${allowed.join('·')})`)
  }
  if (!allowed.includes(v)) throw new ToolArgError(`${name} 는 ${allowed.join('·')} 중 하나여야 합니다`)
  return v
}

/** 권한 없음 결과 — 하위 조회 없이 돌려준다 */
const noPermission = () => ({ allowed: false, message: NO_PERMISSION_MESSAGE })

/** 문서 번호 순 정렬(대장) — 앱처럼 숫자를 숫자로 비교 */
const byNumber = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko', { numeric: true })

/** 기록용 — 결과 객체 안의 문서 ID 를 모은다('id' 칸 문자열 + 'ids' 배열). 자리표시에는 ID 가 없으므로 모이지 않는다 */
const collectDocIds = (obj) => {
  const out = []
  const keep = (i) => { if (typeof i === 'string' && i !== '' && !out.includes(i)) out.push(i) }
  const walk = (v) => {
    if (Array.isArray(v)) { v.forEach(walk); return }
    if (!v || typeof v !== 'object') return
    for (const [k, x] of Object.entries(v)) {
      if (k === 'id') keep(x)
      else if (k === 'ids' && Array.isArray(x)) x.forEach(keep)
      else walk(x)
    }
  }
  walk(obj)
  return out
}

/** 같은 ID 를 한 번만 남기며 합치기 (Set 대신 — 도구 코드에 쓰기 모양 호출 이름을 두지 않는다) */
const uniqueById = (lists) => {
  const seen = {}
  const out = []
  for (const list of lists) {
    for (const d of list) {
      if (seen[d.id]) continue
      seen[d.id] = true
      out.push(d)
    }
  }
  return out
}

module.exports = {
  DAY_MS, NO_PERMISSION_MESSAGE, ToolArgError, buildQuery, readerFor, flat, toMs,
  parseDateArg, kstPeriod, parseYearArg, parseEnumArg, noPermission, byNumber, collectDocIds, uniqueById
}
