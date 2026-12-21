// OAuth 서버 전용 기록 저장소 — 개시표·클라이언트·인가 코드·토큰·토큰 계열·호출 횟수·감사 기록 (plan §C.3·C.7, REQ-007·008·023·024)
//
// 지키는 것:
//   · 코드·토큰은 원문을 저장하지 않는다. 문서 ID = SHA-256(원문), 원문은 만든 순간 한 번만 돌려준다.
//   · 모든 기록에 expireAt(Date → Firestore Timestamp) — 콘솔 TTL 정책 대상. 수명은 LIFETIMES 한곳에서 정한다.
//   · 이 컬렉션들은 보안 규칙 catch-all 거부라 클라이언트가 읽고 쓸 수 없다(규칙 무변경). Admin SDK 로만 다룬다.
//   · db 는 Admin Firestore(운영·에뮬레이터) 또는 시험용 가짜 — 같은 표면(doc·collection·where·runTransaction·batch)만 쓴다.
'use strict'
const { randomToken, randomHex, sha256Hex, toMs } = require('./util')

const MIN = 60 * 1000
const DAY = 24 * 60 * MIN
const LIFETIMES = Object.freeze({
  stateMs: 10 * MIN, // 인가 개시표
  consentMs: 5 * MIN, // 로그인 뒤 동의 값
  codeMs: 60 * 1000, // 인가 코드
  accessMs: 60 * MIN, // 접근 토큰
  refreshIdleMs: 14 * DAY, // 갱신 토큰 — 마지막 사용 뒤
  refreshAbsoluteMs: 30 * DAY, // 갱신 토큰 — 최초 인가 뒤
  clientIdleMs: 30 * DAY, // 쓰이지 않은 동적 등록 클라이언트
  rateExtraMs: DAY, // 호출 횟수 창 종료 + 1일
  auditMs: 365 * DAY // 감사 기록 1년
})

const COLLECTIONS = Object.freeze({
  states: 'mcpOAuthStates',
  clients: 'mcpOAuthClients',
  codes: 'mcpOAuthCodes',
  tokens: 'mcpTokens',
  families: 'mcpTokenFamilies',
  rateLimits: 'mcpRateLimits',
  audit: 'mcpAuditLog'
})

const STATE_ID_SHAPE = /^[0-9a-f]{48}$/
const fail = (reason) => ({ ok: false, reason })

/**
 * @param {{db:object, now?:()=>number}} o
 */
const createOAuthStore = ({ db, now = Date.now } = {}) => {
  if (!db) throw new Error('OAuth 저장소에 db 가 없습니다')
  const ref = (col, id) => db.collection(col).doc(id)
  const at = (ms) => new Date(ms)

  // ── 인가 개시표 ──
  /** @returns {Promise<string>} 48자 hex 개시표 ID */
  const createState = async (fields) => {
    const id = randomHex(24)
    const t = now()
    await ref(COLLECTIONS.states, id).set({ ...fields, stage: 'login', createdAt: t, expireAt: at(t + LIFETIMES.stateMs) })
    return id
  }

  /** 개시표 읽기 — 형식·만료 확인만(소모 안 함) */
  const peekState = async (stateId) => {
    if (typeof stateId !== 'string' || !STATE_ID_SHAPE.test(stateId)) return fail('state_unknown')
    const snap = await ref(COLLECTIONS.states, stateId).get()
    if (!snap.exists) return fail('state_unknown')
    const s = snap.data()
    if (now() >= toMs(s.expireAt)) return fail('state_expired')
    return { ok: true, state: s }
  }

  /** 로그인 성공 — 개시표를 'consent' 단계로 넘기고 일회용 동의 값(5분)을 만든다. 같은 개시표로 두 번 로그인할 수 없다 */
  const beginConsent = async (stateId, info) => {
    if (typeof stateId !== 'string' || !STATE_ID_SHAPE.test(stateId)) return fail('state_unknown')
    const r = ref(COLLECTIONS.states, stateId)
    const consentToken = randomToken(32)
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(r)
      if (!snap.exists) return fail('state_unknown')
      const s = snap.data()
      const t = now()
      if (t >= toMs(s.expireAt)) return fail('state_expired')
      if (s.stage !== 'login') return fail('state_used')
      const next = { ...info, stage: 'consent', consentHash: sha256Hex(consentToken), consentExpireAt: t + LIFETIMES.consentMs }
      tx.update(r, next)
      return { ok: true, state: { ...s, ...next }, consentToken }
    })
  }

  /** 「허용」·「거부」 — 동의 값이 맞으면 개시표를 지우고(일회용) 내용을 돌려준다 */
  const takeConsent = async (stateId, consentToken) => {
    if (typeof stateId !== 'string' || !STATE_ID_SHAPE.test(stateId)) return fail('state_unknown')
    if (typeof consentToken !== 'string' || consentToken === '') return fail('consent_invalid')
    const r = ref(COLLECTIONS.states, stateId)
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(r)
      if (!snap.exists) return fail('state_unknown')
      const s = snap.data()
      const t = now()
      if (t >= toMs(s.expireAt)) return fail('state_expired')
      if (s.stage !== 'consent') return fail('consent_invalid')
      if (s.consentHash !== sha256Hex(consentToken)) return fail('consent_invalid')
      if (t >= s.consentExpireAt) return fail('consent_expired')
      tx.delete(r)
      return { ok: true, state: s }
    })
  }

  // ── 동적 등록 클라이언트 ──
  const registerClient = async ({ clientName, redirectUris }) => {
    const clientId = `dcr_${randomToken(18)}`
    const t = now()
    const doc = { kind: 'dcr', clientName, redirectUris, createdAt: t, lastUsedAt: t, expireAt: at(t + LIFETIMES.clientIdleMs) }
    await ref(COLLECTIONS.clients, clientId).set(doc)
    return { clientId, ...doc }
  }
  const getDcrClient = async (clientId) => {
    if (typeof clientId !== 'string' || !/^dcr_[A-Za-z0-9_-]{24}$/.test(clientId)) return null
    const snap = await ref(COLLECTIONS.clients, clientId).get()
    if (!snap.exists) return null
    const c = snap.data()
    if (now() >= toMs(c.expireAt)) return null
    return { clientId, clientName: c.clientName || '', redirectUris: c.redirectUris || [], kind: 'dcr' }
  }
  /** 만료되지 않은 동적 등록 클라이언트 수 (TTL 삭제가 늦어도 정확하도록 expireAt 로 센다) */
  const countActiveClients = async () => {
    const snap = await db.collection(COLLECTIONS.clients).where('expireAt', '>', at(now())).count().get()
    return snap.data().count
  }
  /** 토큰 발급·갱신 때 — 30일 미사용 TTL 을 뒤로 민다 */
  const touchClient = async (clientId) => {
    if (typeof clientId !== 'string' || !clientId.startsWith('dcr_')) return
    const t = now()
    await ref(COLLECTIONS.clients, clientId).update({ lastUsedAt: t, expireAt: at(t + LIFETIMES.clientIdleMs) }).catch(() => {})
  }

  // ── 인가 코드 ──
  /** @param {{clientId,redirectUri,codeChallenge,resource,uid,email,facilityId,authTime}} binding */
  const createCode = async (binding) => {
    const code = randomToken(32)
    const t = now()
    await ref(COLLECTIONS.codes, sha256Hex(code)).set({ ...binding, used: false, familyId: null, createdAt: t, expireAt: at(t + LIFETIMES.codeMs) })
    return code
  }

  const newTokenDocs = (tx, family, t) => {
    const accessToken = `mcp_at_${randomToken(32)}`
    const refreshToken = `mcp_rt_${randomToken(32)}`
    const common = { familyId: family.familyId, uid: family.uid, clientId: family.clientId, resource: family.resource, issuedAt: t, revoked: false }
    tx.set(ref(COLLECTIONS.tokens, sha256Hex(accessToken)), { ...common, kind: 'access', expireAt: at(t + LIFETIMES.accessMs) })
    const refreshExp = Math.min(t + LIFETIMES.refreshIdleMs, toMs(family.absoluteExpireAt))
    tx.set(ref(COLLECTIONS.tokens, sha256Hex(refreshToken)), { ...common, kind: 'refresh', used: false, expireAt: at(refreshExp) })
    return { accessToken, refreshToken }
  }

  // @MX:WARN: [AUTO] 인가 코드 교환 — 일회용 표시·재사용 감지·계열 생성이 한 거래 안에서 일어나야 한다
  // @MX:REASON: 거래를 나누면 같은 코드를 동시에 두 번 바꿔 토큰 두 벌을 받거나, 재사용을 감지하고도 계열 폐기를 놓친다
  /**
   * @param {string} code 원문
   * @param {(codeDoc:object)=>string|null} verify 결속값·PKCE 확인 — 실패 사유 또는 null
   */
  const exchangeCode = async (code, verify) => {
    if (typeof code !== 'string' || code === '') return fail('code_unknown')
    const r = ref(COLLECTIONS.codes, sha256Hex(code))
    const out = await db.runTransaction(async (tx) => {
      const snap = await tx.get(r)
      if (!snap.exists) return fail('code_unknown')
      const c = snap.data()
      if (c.used) return { ok: false, reason: 'code_reused', familyId: c.familyId }
      const t = now()
      if (t >= toMs(c.expireAt)) return fail('code_expired')
      const why = verify(c)
      if (why) return fail(why)
      const familyId = randomHex(16)
      const family = {
        familyId, uid: c.uid, email: c.email, facilityId: c.facilityId, clientId: c.clientId, resource: c.resource,
        issuedAt: t, authTime: c.authTime, absoluteExpireAt: at(t + LIFETIMES.refreshAbsoluteMs), expireAt: at(t + LIFETIMES.refreshAbsoluteMs), revoked: false
      }
      tx.update(r, { used: true, familyId })
      tx.set(ref(COLLECTIONS.families, familyId), family)
      return { ok: true, family, ...newTokenDocs(tx, family, t) }
    })
    if (!out.ok && out.reason === 'code_reused' && out.familyId) await revokeFamily(out.familyId, 'code_reused')
    return out
  }

  const readFamily = async (familyId) => {
    if (typeof familyId !== 'string' || familyId === '') return null
    const snap = await ref(COLLECTIONS.families, familyId).get()
    return snap.exists ? snap.data() : null
  }

  /** 갱신 토큰 조회 — 소모하지 않는다. 계열 폐기·만료·재사용은 rotateRefresh 가 다시 확인한다 */
  const lookupRefresh = async (refreshToken) => {
    if (typeof refreshToken !== 'string' || refreshToken === '') return fail('token_unknown')
    const snap = await ref(COLLECTIONS.tokens, sha256Hex(refreshToken)).get()
    if (!snap.exists || snap.data().kind !== 'refresh') return fail('token_unknown')
    const tok = snap.data()
    const family = await readFamily(tok.familyId)
    if (!family) return fail('token_unknown')
    return { ok: true, token: tok, family }
  }

  // @MX:WARN: [AUTO] 갱신 회전 — 쓴 갱신 토큰이 다시 오면 계열 전체를 폐기한다
  // @MX:REASON: 재사용 감지를 빼거나 거래 밖에서 used 를 표시하면 훔친 갱신 토큰이 정상 사용자와 나란히 계속 살아남는다
  /** @param {(tok:object, family:object)=>string|null} verify client_id·resource 결속 확인 */
  const rotateRefresh = async (refreshToken, verify) => {
    if (typeof refreshToken !== 'string' || refreshToken === '') return fail('token_unknown')
    const r = ref(COLLECTIONS.tokens, sha256Hex(refreshToken))
    const out = await db.runTransaction(async (tx) => {
      const snap = await tx.get(r)
      if (!snap.exists || snap.data().kind !== 'refresh') return fail('token_unknown')
      const tok = snap.data()
      const fref = ref(COLLECTIONS.families, tok.familyId)
      const fsnap = await tx.get(fref)
      if (!fsnap.exists) return fail('token_unknown')
      const family = fsnap.data()
      if (family.revoked) return fail('family_revoked')
      if (tok.used) return { ok: false, reason: 'refresh_reused', familyId: tok.familyId }
      if (tok.revoked) return fail('token_revoked')
      const why = verify(tok, family)
      if (why) return fail(why)
      const t = now()
      if (t >= toMs(tok.expireAt)) return fail('refresh_idle_expired')
      if (t >= toMs(family.absoluteExpireAt)) return fail('refresh_absolute_expired')
      tx.update(r, { used: true, usedAt: t })
      return { ok: true, family, ...newTokenDocs(tx, family, t) }
    })
    if (!out.ok && out.reason === 'refresh_reused') await revokeFamily(out.familyId, 'refresh_reused')
    return out
  }

  /** MCP 요청의 접근 토큰 확인 — 발급·종류·폐기·만료·계열·resource 가 모두 맞을 때만 계열을 돌려준다 */
  const validateAccessToken = async (accessToken, resource) => {
    if (typeof accessToken !== 'string' || !accessToken.startsWith('mcp_at_')) return null
    const snap = await ref(COLLECTIONS.tokens, sha256Hex(accessToken)).get()
    if (!snap.exists) return null
    const tok = snap.data()
    if (tok.kind !== 'access' || tok.revoked || now() >= toMs(tok.expireAt) || tok.resource !== resource) return null
    const family = await readFamily(tok.familyId)
    if (!family || family.revoked || family.resource !== resource) return null
    return family
  }

  const revokeFamily = async (familyId, reason) => {
    if (typeof familyId !== 'string' || familyId === '') return false
    const r = ref(COLLECTIONS.families, familyId)
    const snap = await r.get()
    if (!snap.exists || snap.data().revoked) return false
    await r.update({ revoked: true, revokedAt: now(), revokeReason: String(reason || '') })
    return true
  }

  /** 그 uid 의 커넥터 계열 전부 폐기 — 자격 재확인 거부·「연결 해제」에서 쓴다. 폐기한 수를 돌려준다 */
  const revokeAllForUid = async (uid, reason) => {
    if (typeof uid !== 'string' || uid === '') return 0
    const snap = await db.collection(COLLECTIONS.families).where('uid', '==', uid).get()
    const live = snap.docs.filter(d => d.data().revoked !== true)
    if (!live.length) return 0
    const b = db.batch()
    const t = now()
    for (const d of live) b.update(d.ref, { revoked: true, revokedAt: t, revokeReason: String(reason || '') })
    await b.commit()
    return live.length
  }

  /** RFC 7009 — 접근 토큰은 그 토큰만, 갱신 토큰은 계열 전체. 다른 클라이언트의 토큰이면 아무것도 하지 않는다 */
  const revokeToken = async (token, clientId) => {
    if (typeof token !== 'string' || token === '') return { revoked: false }
    const r = ref(COLLECTIONS.tokens, sha256Hex(token))
    const snap = await r.get()
    if (!snap.exists) return { revoked: false }
    const tok = snap.data()
    if (typeof clientId === 'string' && clientId !== '' && clientId !== tok.clientId) return { revoked: false, reason: 'client_mismatch' }
    if (tok.kind === 'refresh') {
      await revokeFamily(tok.familyId, 'revocation_endpoint')
    } else {
      await r.update({ revoked: true, revokedAt: now() })
    }
    return { revoked: true, kind: tok.kind, uid: tok.uid, clientId: tok.clientId }
  }

  // ── 호출 횟수 (고정 창) ──
  /**
   * @param {string} bucket 'oauth-ip' 등
   * @param {string} subject IP·uid — 문서 ID 에는 해시로만 들어간다
   */
  const hitRateLimit = async (bucket, subject, limit, windowMs) => {
    const t = now()
    const windowStart = Math.floor(t / windowMs) * windowMs
    const r = ref(COLLECTIONS.rateLimits, sha256Hex(`${bucket}|${subject}|${windowStart}`))
    const count = await db.runTransaction(async (tx) => {
      const snap = await tx.get(r)
      const n = (snap.exists ? Number(snap.data().count) || 0 : 0) + 1
      tx.set(r, { bucket, count: n, windowStart, expireAt: at(windowStart + windowMs + LIFETIMES.rateExtraMs) })
      return n
    })
    return { allowed: count <= limit, retryAfterSec: Math.max(1, Math.ceil((windowStart + windowMs - t) / 1000)) }
  }

  // ── 감사 기록 ──
  const writeAudit = async (entry) => {
    const t = now()
    await db.collection(COLLECTIONS.audit).doc().set({ ...entry, at: at(t), expireAt: at(t + LIFETIMES.auditMs) })
  }

  return {
    createState, peekState, beginConsent, takeConsent,
    registerClient, getDcrClient, countActiveClients, touchClient,
    createCode, exchangeCode, lookupRefresh, rotateRefresh, validateAccessToken,
    readFamily, revokeFamily, revokeAllForUid, revokeToken,
    hitRateLimit, writeAudit
  }
}

module.exports = { createOAuthStore, LIFETIMES, COLLECTIONS }
