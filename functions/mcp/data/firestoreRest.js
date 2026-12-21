// 사용자 자격 Firestore 읽기 — REST(documents.get · runQuery)를 그 직원의 ID 토큰으로 불러 기존 보안 규칙이 그대로 적용되게 한다 (plan §C.4 4단계, REQ-016).
//
// 지키는 것:
//   · 주소는 환경 고정 표(env.firestoreDocumentsUrl)에서만 만든다. 이 파일에는 주소 문자열이 없다(정적 검사).
//   · Authorization 은 인자로 받은 사용자 ID 토큰(JWT 모양)만. MCP 불투명 토큰·에뮬레이터 관리자 우회 값('owner')은 모양 검사에서 걸린다(REQ-010).
//   · 읽을 수 있는 경로를 목록으로 정한다. 시설 settings 는 categories 한 문서뿐, 전역 settings·private 는 길이 없다(REQ-020).
//   · 규칙 거부(403)와 없는 문서(404)는 같은 null — 도구가 "존재하지 않음"과 같은 응답을 내게 한다(AC-015(1)).
//   · 쓰기 호출(PATCH·DELETE·commit)은 만들지 않는다(REQ-015).
// Admin SDK 를 쓰지 않는다(plan §C.4(5)).
'use strict'

class FirestoreRestError extends Error {
  constructor (code, message, extra = {}) {
    super(message)
    this.name = 'FirestoreRestError'
    this.code = code
    Object.assign(this, extra)
  }
}

// 문서 경로 허용 목록 — [컬렉션, 하위 컬렉션, 하위 문서 ID 고정값(없으면 아무 ID)]
//   documents/{id} · documents/{id}/content/{cid} · users/{uid} · facilities/{fid} · facilities/{fid}/settings/categories
//   counters/{id} · numberGaps/{id}
const TOP_COLLECTIONS = new Set(['documents', 'users', 'facilities', 'counters', 'numberGaps'])
const SUB_DOCS = Object.freeze({
  documents: Object.freeze({ collection: 'content', docId: null }),
  facilities: Object.freeze({ collection: 'settings', docId: 'categories' })
})
// 쿼리는 최상위 컬렉션에만, 컬렉션 그룹(allDescendants) 없이
const QUERY_COLLECTIONS = new Set(['documents', 'users', 'counters', 'numberGaps'])

const SEGMENT = /^[^/\s]+$/
const segmentOk = (s) => SEGMENT.test(s) && s !== '.' && s !== '..' && !/^__.*__$/.test(s)

const notAllowed = (path) => new FirestoreRestError('PATH_NOT_ALLOWED', `읽을 수 없는 경로입니다: ${path}`)

/** 문서 경로가 허용 목록 안인지 — 아니면 PATH_NOT_ALLOWED 예외 */
const assertReadablePath = (path) => {
  if (typeof path !== 'string') throw notAllowed(path)
  const segs = path.split('/')
  if (!segs.every(segmentOk) || !TOP_COLLECTIONS.has(segs[0])) throw notAllowed(path)
  if (segs.length === 2) return segs
  const sub = SUB_DOCS[segs[0]]
  if (segs.length === 4 && sub && segs[2] === sub.collection && (sub.docId === null || segs[3] === sub.docId)) return segs
  throw notAllowed(path)
}

// 헤더.본문.서명 — 각 조각이 base64url 문자. 불투명 토큰·'owner'·공백 섞인 값은 통과하지 못한다
//   Auth 에뮬레이터가 내주는 토큰은 서명 없는(alg none) "헤더.본문." 모양이라, 서명 자리를 비워도 되는 것은 에뮬레이터 환경뿐이다.
const ID_TOKEN_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const EMULATOR_ID_TOKEN_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/
const isIdTokenShape = (t, { emulator = false } = {}) => typeof t === 'string' && (emulator ? EMULATOR_ID_TOKEN_SHAPE : ID_TOKEN_SHAPE).test(t)

/** Firestore REST 값 → JS 값. 시각(timestampValue)은 ISO 문자열 그대로 둔다(도구 단계에서 필요할 때 Date 로 바꾼다) */
const decodeValue = (v) => {
  if (!v || typeof v !== 'object') return undefined
  if ('stringValue' in v) return v.stringValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return Number(v.doubleValue)
  if ('booleanValue' in v) return v.booleanValue
  if ('nullValue' in v) return null
  if ('timestampValue' in v) return v.timestampValue
  if ('referenceValue' in v) return v.referenceValue
  if ('bytesValue' in v) return v.bytesValue
  if ('geoPointValue' in v) return { latitude: v.geoPointValue.latitude, longitude: v.geoPointValue.longitude }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue)
  if ('mapValue' in v) return decodeFields(v.mapValue.fields)
  return undefined
}
const decodeFields = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([k, val]) => [k, decodeValue(val)]))

/** JS 값 → Firestore REST 값 (쿼리 조건용 — 맵은 받지 않는다) */
const encodeValue = (x) => {
  if (x === null) return { nullValue: null }
  if (typeof x === 'string') return { stringValue: x }
  if (typeof x === 'boolean') return { booleanValue: x }
  if (typeof x === 'number' && Number.isInteger(x)) return { integerValue: String(x) }
  if (typeof x === 'number' && Number.isFinite(x)) return { doubleValue: x }
  if (x instanceof Date && !Number.isNaN(x.getTime())) return { timestampValue: x.toISOString() }
  if (Array.isArray(x)) return { arrayValue: { values: x.map(encodeValue) } }
  throw new FirestoreRestError('BAD_VALUE', '쿼리 값으로 쓸 수 없는 값입니다')
}

// 'projects/p/databases/(default)/documents/documents/d1' → 'documents/d1'
const relativePath = (name) => {
  const i = String(name).indexOf('/documents/')
  return i < 0 ? String(name) : String(name).slice(i + '/documents/'.length)
}
const toDoc = (raw) => {
  const path = relativePath(raw.name)
  return { id: path.split('/').pop(), path, data: decodeFields(raw.fields) }
}

const encodePath = (segs) => segs.map(encodeURIComponent).join('/')

/**
 * @param {object} o
 * @param {{firestoreDocumentsUrl:string}} o.env resolveEnvironment() 결과
 * @param {typeof fetch} [o.fetchImpl]
 * @param {number} [o.timeoutMs]
 */
const createFirestoreReader = ({ env, fetchImpl = globalThis.fetch, timeoutMs = 10_000 } = {}) => {
  if (!env || typeof env.firestoreDocumentsUrl !== 'string' || env.firestoreDocumentsUrl === '') {
    throw new FirestoreRestError('ENV_INVALID', '환경 표의 Firestore 주소가 없습니다')
  }
  const base = env.firestoreDocumentsUrl
  const emulator = env.isEmulator === true
  const assertIdToken = (t) => {
    if (!isIdTokenShape(t, { emulator })) throw new FirestoreRestError('BAD_ID_TOKEN', '사용자 ID 토큰이 아닙니다')
  }

  const call = (idToken, url, init) => fetchImpl(url, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${idToken}` },
    signal: AbortSignal.timeout(timeoutMs)
  })

  /** 문서 한 건 — 없거나 규칙이 거부하면 null */
  const getDocument = async (idToken, path) => {
    assertIdToken(idToken)
    const segs = assertReadablePath(path)
    const res = await call(idToken, `${base}/${encodePath(segs)}`, { method: 'GET' })
    if (res.status === 403 || res.status === 404) return null
    if (!res.ok) throw new FirestoreRestError('HTTP_ERROR', `Firestore 읽기 실패 (HTTP ${res.status})`, { status: res.status })
    return toDoc(await res.json())
  }

  /**
   * 최상위 컬렉션 쿼리 — structuredQuery 그대로 보낸다. 결과 문서만 풀어 돌려준다.
   * parentPath 는 지금 최상위('')만 허용한다(하위 컬렉션 쿼리가 필요해지면 허용 목록에 더한다).
   */
  const runQuery = async (idToken, structuredQuery, { parentPath = '' } = {}) => {
    assertIdToken(idToken)
    const from = structuredQuery?.from
    const ok = parentPath === '' && Array.isArray(from) && from.length === 1 &&
      QUERY_COLLECTIONS.has(from[0]?.collectionId) && !from[0]?.allDescendants
    if (!ok) throw new FirestoreRestError('QUERY_NOT_ALLOWED', '허용되지 않은 쿼리 대상입니다')
    const res = await call(idToken, `${base}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery })
    })
    if (res.status === 403) throw new FirestoreRestError('PERMISSION_DENIED', '보안 규칙이 이 쿼리를 거부했습니다', { status: 403 })
    if (!res.ok) throw new FirestoreRestError('HTTP_ERROR', `Firestore 쿼리 실패 (HTTP ${res.status})`, { status: res.status })
    const rows = await res.json()
    return (Array.isArray(rows) ? rows : []).filter(r => r && r.document).map(r => toDoc(r.document))
  }

  return { getDocument, runQuery }
}

module.exports = { createFirestoreReader, assertReadablePath, isIdTokenShape, decodeValue, decodeFields, encodeValue, FirestoreRestError }
