// 커넥터 HTTP 진입점 — OAuth 인가 서버 경로와 /mcp 의 토큰 확인을 한곳에서 나눈다 (SPEC-MCP-CONNECTOR-001 M4)
//
// M5(MCP 도구)·M7(함수 export·Hosting rewrite)이 이 처리기를 그대로 붙인다: createMcpHttpHandler(deps) → (req, res).
// node http·Express(Cloud Functions onRequest) 요청 모두 받는다(req.body 가 미리 풀려 있으면 그대로 쓴다).
//
// 모든 응답에 Cache-Control: no-store. 환경 표에 없는 프로젝트로 뜨면 모든 요청을 500 으로 닫는다.
'use strict'
const { resolveEnvironment } = require('./config/environments')
const { recheckForCall, facilityExistsAsUser } = require('./auth/eligibility')
const { createOAuthStore } = require('./oauth/store')
const { createClientResolver } = require('./oauth/clientMetadata')
const meta = require('./oauth/metadata')
const { handleAuthorize } = require('./oauth/authorize')
const { handleLogin } = require('./oauth/login')
const { handleConsent } = require('./oauth/consent')
const { handleToken } = require('./oauth/token')
const { handleRegister } = require('./oauth/register')
const { handleRevoke } = require('./oauth/revoke')
const { sendJson } = require('./oauth/util')

const BODY_MAX = 64 * 1024
const MINUTE = 60 * 1000
const DEFAULT_LIMITS = Object.freeze({ oauthPerIpPerMin: 30, dcrPerIpPerHour: 10, dcrActiveMax: 500, toolPerUidPer10Min: 60 })

const POST_ROUTES = {
  '/oauth/login': handleLogin,
  '/oauth/consent': handleConsent,
  '/oauth/token': handleToken,
  '/oauth/register': handleRegister,
  '/oauth/revoke': handleRevoke
}

// @MX:NOTE: [AUTO] 호출 횟수 한도의 IP — X-Forwarded-For 첫 값. Hosting·GFE 를 거친 실제 머리글 모양은 시험 프로젝트에서 확인한다
// 클라이언트가 머리글 앞에 값을 끼워 넣으면 IP 한도를 비켜 갈 수 있다(잔여 위험). 토큰·코드 자체의 안전은 이 값에 기대지 않는다.
const clientIp = (req) => {
  const xff = req.headers['x-forwarded-for']
  const first = typeof xff === 'string' ? xff.split(',')[0].trim() : ''
  return first || req.socket?.remoteAddress || 'unknown'
}

/** 같은 이름의 값이 두 번 오면 거부한다(RFC 6749 §3.1) */
const fromSearchParams = (sp) => {
  const params = {}
  let duplicate = false
  for (const [k, v] of sp) {
    if (Object.prototype.hasOwnProperty.call(params, k)) duplicate = true
    params[k] = v
  }
  return { params, duplicate }
}

const readRaw = async (req) => {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.length > BODY_MAX ? null : req.rawBody.toString('utf8')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > BODY_MAX) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** 본문 → { params, json, bodyError, tooLarge, duplicate } */
const readBody = async (req) => {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  const json = type === 'application/json'
  // Express 가 이미 풀어 둔 본문(Cloud Functions)
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    const params = {}
    for (const [k, v] of Object.entries(req.body)) params[k] = json || typeof v !== 'object' ? v : undefined
    return { params, json, bodyError: false, duplicate: !json && Object.values(req.body).some(Array.isArray) }
  }
  const text = await readRaw(req)
  if (text === null) return { tooLarge: true }
  if (json) {
    try {
      const v = JSON.parse(text || 'null')
      if (!v || typeof v !== 'object' || Array.isArray(v)) return { params: {}, json, bodyError: true }
      return { params: v, json, bodyError: false }
    } catch {
      return { params: {}, json, bodyError: true }
    }
  }
  return { ...fromSearchParams(new URLSearchParams(text)), json: false, bodyError: false }
}

const defaultLog = (o) => console.log(JSON.stringify(o))

// @MX:ANCHOR: [AUTO] 커넥터 HTTP 처리기 — OAuth 경로 7개와 /mcp 토큰 확인의 유일한 진입점 (M5 도구 처리·M7 함수 export 가 이것을 붙인다)
// @MX:REASON: 모든 응답의 no-store·IP 한도·환경 거부·/mcp 401 과 매 호출 자격 재확인이 여기서만 걸린다. 경로를 우회하는 다른 진입점을 만들면 이 보호가 빠진다
/**
 * @param {object} deps
 * @param {object} [deps.env] resolveEnvironment 결과 — 없으면 envSource(기본 process.env)로 만든다
 * @param {object} [deps.envSource]
 * @param {object} [deps.db] Firestore(Admin 또는 가짜) — 없으면 Admin 기본값
 * @param {()=>number} [deps.now]
 * @param {Function} [deps.verifyIdToken] (token, checkRevoked) → 해독값
 * @param {{getAuthUser:Function, getUserDoc:Function}} [deps.accountDeps]
 * @param {{getDocument:Function}} [deps.reader] 사용자 자격 Firestore 읽기
 * @param {{getIdToken:Function, invalidate:Function}} [deps.tokenProvider]
 * @param {typeof fetch} [deps.cimdFetch]
 * @param {(req, res, ctx:{family, account, store, reader, tokenProvider, now, log, limits})=>Promise<void>|null} [deps.handleMcp]
 *   MCP 처리 — 주지 않으면(undefined) M5 MCP 서버(server.js), null 이면 503(시험용)
 * @param {(entry:object)=>void} [deps.log]
 * @param {object} [deps.limits]
 */
const createMcpHttpHandler = (deps = {}) => {
  let env = deps.env || null
  let envError = null
  if (!env) {
    try { env = resolveEnvironment(deps.envSource || process.env) } catch (e) { envError = e }
  }
  if (env && !env.appOrigin) { envError = new Error('appOrigin 없음'); env = null }

  let ctx = null
  const build = () => {
    if (ctx) return ctx
    const needAdmin = !deps.db || !deps.verifyIdToken || !deps.accountDeps || !deps.reader || !deps.tokenProvider
    const admin = needAdmin ? require('./oauth/adminDeps').createAdminDeps(env) : {}
    const now = deps.now || Date.now
    const pick = (k) => deps[k] || admin[k]
    const store = createOAuthStore({ db: pick('db'), now })
    const log = deps.log || defaultLog
    const accountDeps = pick('accountDeps')
    const tokenProvider = pick('tokenProvider')
    const reader = pick('reader')
    ctx = {
      env, now, store, log, accountDeps, reader, tokenProvider,
      verifyIdToken: pick('verifyIdToken'),
      limits: { ...DEFAULT_LIMITS, ...(deps.limits || {}) },
      resolver: createClientResolver({ fetchImpl: deps.cimdFetch || globalThis.fetch, now, getDcrClient: store.getDcrClient }),
      // 매 호출·갱신 재확인 — 자격이 없으면 그 uid 의 커넥터 계열 전부 폐기(M3 onDeny 연결)
      recheckDeps: {
        getAuthUser: accountDeps.getAuthUser,
        getUserDoc: accountDeps.getUserDoc,
        facilityExists: facilityExistsAsUser({ tokenProvider, reader }),
        onDeny: async (uid, reason) => {
          await store.revokeAllForUid(uid, reason)
          if (typeof tokenProvider.invalidate === 'function') tokenProvider.invalidate(uid)
        }
      },
      // 감사 기록 — 토큰·코드·개시표·ID 토큰 값은 넣지 않는다. 같은 내용을 구조화 로그로도 남긴다
      audit: async (e) => {
        const entry = {
          kind: 'oauth', name: e.name, uid: e.uid || null, email: e.email || null, facilityId: e.facilityId || null,
          argsSummary: e.argsSummary || {}, returnedDocIds: [], outcome: e.outcome, denyReason: e.denyReason || null
        }
        try { log({ ...entry, at: new Date(now()).toISOString() }) } catch {}
        try { await store.writeAudit(entry) } catch (err) { try { log({ kind: 'oauth', name: 'audit_write_failed', message: String(err?.message || err) }) } catch {} }
      }
    }
    return ctx
  }

  const unauthorized = (res, invalidToken) => sendJson(res, 401, { error: invalidToken ? 'invalid_token' : 'unauthorized' }, {
    'WWW-Authenticate': meta.wwwAuthenticate(env, { invalidToken })
  })

  const handleMcpRoute = async (req, res, c) => {
    const m = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/.exec(String(req.headers.authorization || ''))
    if (!m) return unauthorized(res, false)
    const family = await c.store.validateAccessToken(m[1], meta.resourceOf(env))
    if (!family) return unauthorized(res, true)
    const re = await recheckForCall(family, c.recheckDeps)
    if (!re.ok) {
      await c.audit({ name: 'mcp_auth', outcome: 'denied', denyReason: re.reason, uid: family.uid, email: family.email, facilityId: family.facilityId, argsSummary: { clientId: family.clientId } })
      return unauthorized(res, true)
    }
    // 처리기를 주지 않으면 M5 MCP 서버를 쓴다(M7 함수 export 의 기본값). 시험은 함수를 넣거나 null 로 503 을 본다
    const handleMcp = deps.handleMcp === undefined ? require('./server').handleMcpRequest : deps.handleMcp
    if (typeof handleMcp !== 'function') return sendJson(res, 503, { error: 'mcp_not_ready' })
    return handleMcp(req, res, {
      family, account: re.account, store: c.store, reader: c.reader, tokenProvider: c.tokenProvider, now: c.now, log: c.log, limits: c.limits
    })
  }

  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Pragma', 'no-cache')
    try {
      if (!env) return sendJson(res, 500, { error: 'server_error' })
      const c = build()
      const url = new URL(req.url || '/', 'http://local')
      const path = url.pathname.replace(/\/+$/, '') || '/'
      const method = String(req.method || 'GET').toUpperCase()

      if (method === 'GET' && (path === meta.PRM_PATH || path === `${meta.PRM_PATH}/mcp`)) return sendJson(res, 200, meta.protectedResourceMetadata(env))
      if (method === 'GET' && path === meta.AS_PATH) return sendJson(res, 200, meta.authorizationServerMetadata(env))
      if (path === '/mcp') return await handleMcpRoute(req, res, c)

      const isAuthorize = path === '/oauth/authorize'
      if (!isAuthorize && !POST_ROUTES[path]) return sendJson(res, 404, { error: 'not_found' })
      if (method !== (isAuthorize ? 'GET' : 'POST')) {
        res.setHeader('Allow', isAuthorize ? 'GET' : 'POST')
        return sendJson(res, 405, { error: 'method_not_allowed' })
      }

      const ip = clientIp(req)
      const hit = await c.store.hitRateLimit('oauth-ip', ip, c.limits.oauthPerIpPerMin, MINUTE)
      if (!hit.allowed) {
        await c.audit({ name: path.slice('/oauth/'.length), outcome: 'denied', denyReason: 'ip_rate_limited' })
        return sendJson(res, 429, { error: 'rate_limited' }, { 'Retry-After': String(hit.retryAfterSec) })
      }

      if (isAuthorize) {
        const q = fromSearchParams(url.searchParams)
        if (q.duplicate) return sendJson(res, 400, { error: 'invalid_request' })
        return await handleAuthorize(req, res, c, q.params)
      }
      const body = await readBody(req)
      if (body.tooLarge) return sendJson(res, 413, { error: 'invalid_request' })
      if (body.duplicate) return sendJson(res, 400, { error: 'invalid_request' })
      return await POST_ROUTES[path](req, res, c, body.params, { ip, json: body.json, bodyError: body.bodyError })
    } catch (err) {
      try { (deps.log || defaultLog)({ kind: 'oauth', name: 'unhandled', message: String(err?.message || err) }) } catch {}
      if (!res.headersSent) return sendJson(res, 500, { error: 'server_error' })
      res.end()
    }
  }
}

module.exports = { createMcpHttpHandler, DEFAULT_LIMITS, clientIp }
