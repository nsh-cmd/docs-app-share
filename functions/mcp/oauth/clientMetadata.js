// 클라이언트 확인 — CIMD(Client ID Metadata Document) 가져오기와 동적 등록(DCR) 클라이언트 조회 (REQ-MCP-003, plan §C.8)
//
// CIMD: client_id 자체가 https 주소다. 그 호스트가 허용 목록(Claude)에 있을 때만 가져온다 — 임의 주소 요청(SSRF)이 생기지 않는다.
//   리디렉션을 따라가지 않고(redirect: 'manual'), 3초·16KB 상한, 문서 안 client_id 가 요청 주소와 글자 그대로 같아야 한다.
//   성공한 결과만 인스턴스 메모리에 1시간 둔다.
// 리디렉션 주소는 클라이언트 등록값과 Claude 콜백 허용 목록 둘 다와 문자열이 정확히 같아야 한다(정규화·접두·와일드카드 없음).
'use strict'

// Claude 클라이언트 허용 목록 — 이 상수 하나가 CIMD 호스트와 리디렉션 주소의 유일한 출처다.
// TODO(M1-6·M7): Anthropic 공식 문서로 최종 확인 — claude.ai 사용자 지정 커넥터의 콜백은
//   https://claude.ai/api/mcp/auth_callback (claude.com 도메인 포함)으로 알려져 있다. 실제 연결 시험(AC-MCP-025)에서 실측한다.
const CLAUDE_CLIENT_ALLOWLIST = Object.freeze({
  cimdHosts: Object.freeze(['claude.ai', 'claude.com']),
  dcrRedirectUris: Object.freeze([
    'https://claude.ai/api/mcp/auth_callback',
    'https://claude.com/api/mcp/auth_callback'
  ])
})

const CIMD_TIMEOUT_MS = 3000
const CIMD_MAX_BYTES = 16 * 1024
const CIMD_CACHE_MS = 60 * 60 * 1000
const NAME_MAX = 100

/** CIMD client_id 주소 검사 — 문제가 있으면 사유 문자열, 없으면 null */
const validateCimdUrl = (clientId) => {
  let u
  try { u = new URL(clientId) } catch { return 'not_url' }
  if (u.protocol !== 'https:') return 'not_https'
  if (u.username || u.password) return 'credentials'
  if (u.port !== '') return 'port'
  if (u.hash !== '' || String(clientId).includes('#')) return 'fragment'
  if (!CLAUDE_CLIENT_ALLOWLIST.cimdHosts.includes(u.hostname)) return 'host_not_allowed'
  if (u.pathname === '/' || u.pathname === '') return 'no_path'
  if (u.href !== clientId) return 'not_canonical' // ../·대소문자·기본 포트 등 정규화가 바뀌는 주소는 받지 않는다
  return null
}

/** 리디렉션 주소 — 등록값과 허용 목록 모두 글자 그대로 같을 때만 */
const isRedirectAllowed = (redirectUri, registered) =>
  typeof redirectUri === 'string' && Array.isArray(registered) &&
  registered.includes(redirectUri) && CLAUDE_CLIENT_ALLOWLIST.dcrRedirectUris.includes(redirectUri)

// 본문을 상한까지만 읽는다 — 큰 응답으로 메모리를 채우지 못하게
const readCapped = async (res, max) => {
  const declared = Number(res.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > max) return null
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) { await reader.cancel().catch(() => {}); return null }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks).toString('utf8')
}

const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NAME_MAX) : '')

/**
 * @param {object} o
 * @param {typeof fetch} [o.fetchImpl] CIMD 가져오기
 * @param {()=>number} [o.now]
 * @param {(clientId:string)=>Promise<object|null>} o.getDcrClient store.getDcrClient
 */
const createClientResolver = ({ fetchImpl = globalThis.fetch, now = Date.now, getDcrClient }) => {
  const cache = new Map() // url → { client, until }

  const fetchCimd = async (url) => {
    const why = validateCimdUrl(url)
    if (why) return { ok: false, reason: `cimd_${why}` }
    const hit = cache.get(url)
    if (hit && now() < hit.until) return { ok: true, client: hit.client }
    let res
    try {
      res = await fetchImpl(url, { method: 'GET', redirect: 'manual', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(CIMD_TIMEOUT_MS) })
    } catch {
      return { ok: false, reason: 'cimd_fetch_failed' }
    }
    if (res.status !== 200) return { ok: false, reason: 'cimd_bad_status' }
    let doc
    try {
      const text = await readCapped(res, CIMD_MAX_BYTES)
      if (text === null) return { ok: false, reason: 'cimd_too_large' }
      doc = JSON.parse(text)
    } catch {
      return { ok: false, reason: 'cimd_not_json' }
    }
    if (!doc || typeof doc !== 'object' || doc.client_id !== url) return { ok: false, reason: 'cimd_client_id_mismatch' }
    const uris = doc.redirect_uris
    if (!Array.isArray(uris) || !uris.length || !uris.every(x => typeof x === 'string')) return { ok: false, reason: 'cimd_no_redirect_uris' }
    if (doc.token_endpoint_auth_method !== undefined && doc.token_endpoint_auth_method !== 'none') return { ok: false, reason: 'cimd_auth_method' }
    const client = { clientId: url, clientName: cleanName(doc.client_name), redirectUris: [...uris], kind: 'cimd' }
    cache.set(url, { client, until: now() + CIMD_CACHE_MS })
    return { ok: true, client }
  }

  /** client_id → { ok, client:{clientId, clientName, redirectUris, kind} } */
  const resolve = async (clientId) => {
    if (typeof clientId !== 'string' || clientId === '') return { ok: false, reason: 'client_missing' }
    if (clientId.startsWith('https://') || clientId.startsWith('http://')) return fetchCimd(clientId)
    const c = await getDcrClient(clientId)
    return c ? { ok: true, client: c } : { ok: false, reason: 'client_unknown' }
  }

  return { resolve }
}

module.exports = { createClientResolver, validateCimdUrl, isRedirectAllowed, CLAUDE_CLIENT_ALLOWLIST, cleanName, NAME_MAX }
