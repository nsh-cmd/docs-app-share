// 직원 본인의 Firebase ID 토큰 만들기 — 커넥터가 Firestore 를 "그 직원 자격으로" 읽기 위한 토큰 (plan §C.4 3단계, REQ-016).
//
// 흐름: Admin SDK createCustomToken(uid, { email }) → Identity Toolkit signInWithCustomToken(환경 표의 Web API 키) → ID 토큰.
//   · email 을 개발자 클레임으로 늘 넣는다 — 보안 규칙이 request.auth.token.email 로 기안자·담당자를 가리기 때문이다.
//     (M1 판정 규칙 (나) 를 방어적으로 적용. 시험 프로젝트 확인(커스텀 토큰 ID 토큰에 email 이 저절로 실리는지)은 아직 대기)
//   · 받은 ID 토큰은 uid 마다 메모리에 두고 만료 5분 전까지 다시 쓴다. 인스턴스마다 캐시가 따로 산다(maxInstances 3).
//   · MCP 접근 토큰은 여기 들어오지 않는다. 교환 요청에도 Authorization 헤더를 싣지 않는다(REQ-010).
// Admin SDK 를 쓰는 곳은 auth/** 뿐이다(plan §C.4(5)).
'use strict'

class UserTokenError extends Error {
  constructor (code, message, extra = {}) {
    super(message)
    this.name = 'UserTokenError'
    this.code = code
    Object.assign(this, extra)
  }
}

const REFRESH_MARGIN_MS = 5 * 60 * 1000

// Admin SDK 는 실제로 토큰이 필요할 때만 불러온다 (배포 분석 시간·시험 격리)
const adminCreateCustomToken = (uid, claims) => {
  const { getApps, initializeApp } = require('firebase-admin/app')
  const { getAuth } = require('firebase-admin/auth')
  if (!getApps().length) initializeApp()
  return getAuth().createCustomToken(uid, claims)
}

/** JWT 본문(서명 검증 없이) — 방금 Identity Toolkit 에서 받은 값의 내용 대조용 */
const decodePayload = (jwt) => {
  try {
    const part = String(jwt).split('.')[1]
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

// Identity Toolkit 오류 본문 중 "USER_DISABLED" 같은 대문자 코드만 꺼낸다 (원문·토큰은 싣지 않는다)
const errorCodeOf = (body) => {
  const m = /^[A-Z_]+/.exec(String(body?.error?.message || ''))
  return m ? m[0] : null
}

// @MX:WARN: [AUTO] uid 별 ID 토큰 캐시 — 키는 uid, 값에 이메일·만료를 함께 두고 받은 토큰의 sub·aud·email 을 대조한다
// @MX:REASON: 다른 uid 의 토큰이 섞이거나 무효화 뒤에도 옛 토큰이 남으면 다른 직원 권한으로 문서를 읽게 된다
/**
 * @param {object} o
 * @param {{projectId:string, apiKey:string, identityToolkitUrl:string}} o.env resolveEnvironment() 결과
 * @param {(uid:string, claims:object)=>Promise<string>} [o.createCustomToken] 기본은 Admin SDK
 * @param {typeof fetch} [o.fetchImpl]
 * @param {()=>number} [o.now]
 */
const createUserTokenProvider = ({ env, createCustomToken = adminCreateCustomToken, fetchImpl = globalThis.fetch, now = Date.now } = {}) => {
  if (!env || !env.identityToolkitUrl || !env.apiKey || !env.projectId) {
    throw new UserTokenError('ENV_INVALID', '환경 표의 Identity Toolkit 주소·키가 없습니다')
  }
  const cache = new Map()      // uid → { token, email, expiresAt }
  const pending = new Map()    // uid → { email, promise }
  const generation = new Map() // uid → 무효화 횟수 (진행 중 교환 결과를 버리기 위함)
  const gen = (uid) => generation.get(uid) || 0

  const mint = async (uid, email) => {
    const startGen = gen(uid)
    const customToken = await createCustomToken(uid, { email })
    const url = `${env.identityToolkitUrl}/accounts:signInWithCustomToken?key=${encodeURIComponent(env.apiKey)}`
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
      signal: AbortSignal.timeout(10_000)
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new UserTokenError('SIGN_IN_FAILED', `사용자 토큰 교환 실패 (HTTP ${res.status})`, { status: res.status, detail: errorCodeOf(body) })
    }
    const idToken = body.idToken
    const p = decodePayload(idToken)
    if (!p) throw new UserTokenError('TOKEN_MISMATCH', '받은 ID 토큰을 읽을 수 없습니다')
    if (p.sub !== uid || p.aud !== env.projectId) throw new UserTokenError('TOKEN_MISMATCH', '받은 ID 토큰의 사용자·프로젝트가 요청과 다릅니다')
    if (typeof p.email !== 'string' || p.email === '') throw new UserTokenError('EMAIL_CLAIM_MISSING', '받은 ID 토큰에 email 클레임이 없습니다')
    if (p.email !== email) throw new UserTokenError('TOKEN_MISMATCH', '받은 ID 토큰의 이메일이 요청과 다릅니다')

    const byExp = Number.isFinite(p.exp) ? p.exp * 1000 : Infinity
    const byExpiresIn = Number.isFinite(Number(body.expiresIn)) ? now() + Number(body.expiresIn) * 1000 : Infinity
    const expiresAt = Math.min(byExp, byExpiresIn)
    if (!Number.isFinite(expiresAt)) throw new UserTokenError('TOKEN_MISMATCH', '받은 ID 토큰의 만료 시각이 없습니다')
    if (gen(uid) === startGen) cache.set(uid, { token: idToken, email, expiresAt })
    return idToken
  }

  const getIdToken = async (uid, email) => {
    if (typeof uid !== 'string' || uid === '' || typeof email !== 'string' || email === '') {
      throw new UserTokenError('BAD_INPUT', 'uid 와 email 이 필요합니다')
    }
    const hit = cache.get(uid)
    if (hit && hit.email === email && now() < hit.expiresAt - REFRESH_MARGIN_MS) return hit.token
    const inflight = pending.get(uid)
    if (inflight && inflight.email === email) return inflight.promise
    const promise = mint(uid, email).finally(() => {
      if (pending.get(uid)?.promise === promise) pending.delete(uid)
    })
    pending.set(uid, { email, promise })
    return promise
  }

  /** 그 uid 의 캐시를 지운다 — 자격 거부·계열 폐기 때 부른다 */
  const invalidate = (uid) => {
    generation.set(uid, gen(uid) + 1)
    cache.delete(uid)
    pending.delete(uid)
  }

  return { getIdToken, invalidate, size: () => cache.size }
}

module.exports = { createUserTokenProvider, UserTokenError, REFRESH_MARGIN_MS }
