// 시험용 가짜 사용자 자격 읽기 계층 — data/firestoreRest.js 의 표면(getDocument·runQuery)만 흉내 낸다.
// 도구가 만든 structuredQuery 를 그대로 받아 풀어서(같은 decodeValue) 고정 자료에 대고 평가하고, 모든 호출을 기록한다.
//   · 읽기 경로는 진짜와 같은 허용 목록(assertReadablePath)을 거친다 — 도구가 허용 밖 경로를 만들면 시험이 깨진다.
//   · deny(call) 가 참이면 규칙 거부 흉내: getDocument 는 null, runQuery 는 PERMISSION_DENIED 예외 (진짜와 같은 모양).
'use strict'
const { assertReadablePath, decodeValue, FirestoreRestError } = require('../../mcp/data/firestoreRest')

const OPS = {
  EQUAL: (a, b) => a === b,
  IN: (a, b) => Array.isArray(b) && b.includes(a),
  GREATER_THAN_OR_EQUAL: (a, b) => a >= b,
  GREATER_THAN: (a, b) => a > b,
  LESS_THAN_OR_EQUAL: (a, b) => a <= b,
  LESS_THAN: (a, b) => a < b
}

const flatten = (where) => {
  if (!where) return []
  if (where.compositeFilter) {
    if (where.compositeFilter.op !== 'AND') throw new Error('가짜 읽기: AND 만 지원')
    return where.compositeFilter.filters.flatMap(flatten)
  }
  if (where.fieldFilter) return [where.fieldFilter]
  throw new Error('가짜 읽기: 알 수 없는 조건 ' + JSON.stringify(where))
}

/** 조건 하나 평가 — 시각 조건이면 양쪽을 밀리초로 바꿔 비교한다 (자료의 시각은 ISO 문자열) */
const matches = (data, f) => {
  const field = f.field.fieldPath
  const isTime = f.value && 'timestampValue' in f.value
  let want = decodeValue(f.value)
  let have = data[field]
  if (have === undefined) return false
  if (isTime) {
    want = Date.parse(want)
    have = have instanceof Date ? have.getTime() : Date.parse(have)
    if (!Number.isFinite(have)) return false
  }
  return OPS[f.op](have, want)
}

/**
 * @param {object} o
 * @param {Object<string, object>} o.docs 문서 ID → 데이터 (documents/{id} 로 들어간다)
 * @param {Object<string, object>} [o.paths] 그 밖의 경로 → 데이터 ('facilities/F1', 'counters/F1_GEN_2026', 'users/uA' …)
 * @param {(call:object)=>boolean} [o.deny]
 */
const createFakeReader = ({ docs = {}, paths = {}, deny = () => false } = {}) => {
  const store = new Map()
  for (const [id, d] of Object.entries(docs)) {
    const { id: _ignored, ...data } = d
    store.set(`documents/${id}`, data)
  }
  for (const [p, d] of Object.entries(paths)) store.set(p, d)
  const calls = []

  const getDocument = async (idToken, path) => {
    assertReadablePath(path)
    const call = { kind: 'get', idToken, path }
    calls.push(call)
    if (deny(call)) return null
    const data = store.get(path)
    return data ? { id: path.split('/').pop(), path, data: JSON.parse(JSON.stringify(data)) } : null
  }

  const runQuery = async (idToken, sq) => {
    const collection = sq?.from?.[0]?.collectionId
    const filters = flatten(sq.where)
    const call = {
      kind: 'query', idToken, collection,
      filters: filters.map(f => ({ field: f.field.fieldPath, op: f.op, value: decodeValue(f.value) })),
      limit: sq.limit
    }
    calls.push(call)
    if (deny(call)) throw new FirestoreRestError('PERMISSION_DENIED', '규칙 거부(가짜)', { status: 403 })
    let rows = [...store.entries()]
      .filter(([p]) => p.startsWith(`${collection}/`) && p.split('/').length === 2)
      .map(([p, data]) => ({ id: p.split('/')[1], path: p, data: JSON.parse(JSON.stringify(data)) }))
      .filter(r => filters.every(f => matches(r.data, f)))
    for (const o of [...(sq.orderBy || [])].reverse()) {
      const field = o.field.fieldPath
      rows = rows.filter(r => r.data[field] !== undefined)
      const dir = o.direction === 'DESCENDING' ? -1 : 1
      const key = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? Date.parse(v) : v)
      rows.sort((a, b) => (key(a.data[field]) < key(b.data[field]) ? -dir : key(a.data[field]) > key(b.data[field]) ? dir : 0))
    }
    if (Number.isInteger(sq.limit)) rows = rows.slice(0, sq.limit)
    call.returned = rows.length
    return rows
  }

  const queries = () => calls.filter(c => c.kind === 'query')
  const gets = () => calls.filter(c => c.kind === 'get')
  return { getDocument, runQuery, calls, queries, gets, store }
}

module.exports = { createFakeReader }
