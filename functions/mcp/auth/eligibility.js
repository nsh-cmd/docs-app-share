// 커넥터 자격 판정 — 인가(동의 화면 전)와 매 도구 호출 전, 두 곳에서 같은 기준으로 부른다 (REQ-MCP-011·012, plan §C.3).
//
// 자격(REQ-011): users/{uid}.active === true(명시) · role 이 pending 아닌 유효 역할 · facilityId 가 비지 않고 그 시설이 존재 · Auth 계정이 disabled 아님.
//   보안 규칙은 active 필드가 없는 옛 계정을 활성으로 보지만, 커넥터는 새 로그인 경로라 "명시적 true" 만 받는다.
// 매 호출 재확인(REQ-012): 위 자격 + Auth 토큰 무효화 시각이 계열 발급(로그인) 시각보다 뒤가 아닐 것 + Auth 이메일·users.facilityId 가 계열 기록과 같을 것.
//   어긋나면 거부하고 onDeny(uid, reason) 로 그 uid 의 커넥터 계열 전체 폐기를 요청한다(저장소 쪽 폐기는 M4 의 토큰 저장 모듈).
//
// Admin SDK 는 users/{uid} 와 Auth 계정 상태를 읽는 데만 쓴다(REQ-016 허용 목록).
// 시설 존재 확인은 Admin 이 아니라 그 직원의 ID 토큰으로 facilities/{fid} 를 읽어서 한다(plan §C.2 — Admin 용도를 넓히지 않음).
// 계정 쪽 확인을 모두 통과한 뒤에만 시설을 확인한다 — 자격 없는 계정으로 사용자 토큰을 만들지 않기 위함이다.
'use strict'

const VALID_ROLES = Object.freeze(['user', 'receiver', 'reviewer', 'admin', 'superadmin'])

const REASONS = Object.freeze({
  NO_AUTH_USER: 'no_auth_user',
  AUTH_DISABLED: 'auth_disabled',
  NO_EMAIL: 'no_email',
  NO_USER_DOC: 'no_user_doc',
  INACTIVE: 'inactive',
  PENDING: 'pending',
  INVALID_ROLE: 'invalid_role',
  NO_FACILITY: 'no_facility',
  FACILITY_NOT_FOUND: 'facility_not_found',
  TOKENS_REVOKED: 'tokens_revoked',
  EMAIL_CHANGED: 'email_changed',
  FACILITY_CHANGED: 'facility_changed',
  FAMILY_INVALID: 'family_invalid'
})

const NO_FACILITY_MESSAGE = '소속 시설이 없어 연결할 수 없습니다'
const MESSAGES = Object.freeze({
  [REASONS.NO_FACILITY]: NO_FACILITY_MESSAGE,
  [REASONS.FACILITY_NOT_FOUND]: NO_FACILITY_MESSAGE,
  [REASONS.INACTIVE]: '승인된 활성 계정만 연결할 수 있습니다',
  [REASONS.PENDING]: '승인된 활성 계정만 연결할 수 있습니다',
  [REASONS.AUTH_DISABLED]: '사용이 중지된 계정입니다'
})
/** 사용자에게 보여 줄 안내 — 거부 사유를 자세히 밝히지 않는 기본 문구로 떨어진다 */
const denyMessage = (reason) => MESSAGES[reason] || '이 계정으로는 연결할 수 없습니다'

const deny = (reason) => ({ ok: false, reason })
const nonEmpty = (s) => typeof s === 'string' && s !== ''

/**
 * 순수 판정 — Admin SDK 로 읽어 온 값만 본다.
 * @param {{uid:string, authUser:object|null, userDoc:object|null}} a
 */
const evaluateAccount = ({ uid, authUser, userDoc }) => {
  if (!authUser) return deny(REASONS.NO_AUTH_USER)
  if (authUser.disabled === true) return deny(REASONS.AUTH_DISABLED)
  if (!nonEmpty(authUser.email)) return deny(REASONS.NO_EMAIL)
  if (!userDoc) return deny(REASONS.NO_USER_DOC)
  if (userDoc.active !== true) return deny(REASONS.INACTIVE)
  if (userDoc.role === 'pending') return deny(REASONS.PENDING)
  if (!VALID_ROLES.includes(userDoc.role)) return deny(REASONS.INVALID_ROLE)
  if (!nonEmpty(userDoc.facilityId)) return deny(REASONS.NO_FACILITY)
  return {
    ok: true,
    account: {
      uid,
      email: authUser.email, // 보안 규칙이 보는 값(request.auth.token.email)과 같은 출처
      name: userDoc.name || '',
      role: userDoc.role,
      facilityId: userDoc.facilityId,
      canReceive: userDoc.canReceive === true
    }
  }
}

const loadAccount = async (uid, deps) => {
  const [authUser, userDoc] = await Promise.all([deps.getAuthUser(uid), deps.getUserDoc(uid)])
  return evaluateAccount({ uid, authUser, userDoc })
}

const withFacility = async (result, deps) => {
  const { uid, email, facilityId } = result.account
  return (await deps.facilityExists({ uid, email, facilityId })) ? result : deny(REASONS.FACILITY_NOT_FOUND)
}

// @MX:ANCHOR: [AUTO] 커넥터 자격 판정 — 인가 단계(checkEligibility)와 매 도구 호출(recheckForCall) 두 진입점이 같은 evaluateAccount 를 쓴다
// @MX:REASON: 한쪽만 고치면 인가는 막히는데 기존 토큰은 계속 쓰이는(또는 그 반대) 틈이 생긴다. active 명시·시설 존재 확인을 빼면 승인 안 된 계정이 들어온다
/**
 * 인가 단계 자격 확인 (REQ-011).
 * @param {string} uid
 * @param {{getAuthUser:Function, getUserDoc:Function, facilityExists:Function}} deps
 */
const checkEligibility = async (uid, deps) => {
  if (!nonEmpty(uid)) return deny(REASONS.NO_AUTH_USER)
  const r = await loadAccount(uid, deps)
  return r.ok ? withFacility(r, deps) : r
}

const toMs = (v) => {
  if (typeof v === 'number') return v
  if (v instanceof Date) return v.getTime()
  if (typeof v === 'string') return Date.parse(v)
  return NaN
}

/**
 * 매 도구 호출 전 재확인 (REQ-012). 조회 시설은 언제나 지금의 users/{uid}.facilityId (account.facilityId).
 * @param {{uid:string, email:string, facilityId:string, issuedAt:number|string|Date, authTime?:number}} family 토큰 계열 기록
 * @param {{getAuthUser:Function, getUserDoc:Function, facilityExists:Function, onDeny?:Function}} deps
 */
const recheckForCall = async (family, deps) => {
  const issuedAt = toMs(family?.issuedAt)
  if (!family || !nonEmpty(family.uid) || !nonEmpty(family.email) || !nonEmpty(family.facilityId) || !Number.isFinite(issuedAt)) {
    return deny(REASONS.FAMILY_INVALID)
  }
  const finish = async (r) => {
    if (!r.ok && typeof deps.onDeny === 'function') await deps.onDeny(family.uid, r.reason)
    return r
  }

  const [authUser, userDoc] = await Promise.all([deps.getAuthUser(family.uid), deps.getUserDoc(family.uid)])
  const r = evaluateAccount({ uid: family.uid, authUser, userDoc })
  if (!r.ok) return finish(r)

  // 토큰 무효화 시각(초 단위로 잘린 값)과 계열의 발급·로그인 시각 중 이른 쪽을 비교한다.
  // Firebase verifyIdToken(checkRevoked) 과 같이 "무효화 시각이 더 뒤"일 때만 폐기로 본다(같은 초는 통과).
  const validAfter = Date.parse(authUser.tokensValidAfterTime)
  const loginMs = Number.isFinite(family.authTime) ? family.authTime * 1000 : Infinity
  if (Number.isFinite(validAfter) && validAfter > Math.min(issuedAt, loginMs)) return finish(deny(REASONS.TOKENS_REVOKED))
  if (r.account.email !== family.email) return finish(deny(REASONS.EMAIL_CHANGED))
  if (r.account.facilityId !== family.facilityId) return finish(deny(REASONS.FACILITY_CHANGED))
  return finish(await withFacility(r, deps))
}

/**
 * 시설 존재 확인 — 그 직원의 ID 토큰으로 facilities/{fid} 를 읽는다(시설 마스터는 규칙상 공개 읽기).
 * @param {{tokenProvider:{getIdToken:Function}, reader:{getDocument:Function}}} o
 */
const facilityExistsAsUser = ({ tokenProvider, reader }) => async ({ uid, email, facilityId }) => {
  const idToken = await tokenProvider.getIdToken(uid, email)
  return (await reader.getDocument(idToken, `facilities/${facilityId}`)) !== null
}

/** 운영용 의존성 — Admin SDK 로 Auth 계정·users 문서를 읽는다 (지연 로드) */
const adminAccountDeps = () => {
  const { getApps, initializeApp } = require('firebase-admin/app')
  if (!getApps().length) initializeApp()
  const { getAuth } = require('firebase-admin/auth')
  const { getFirestore } = require('firebase-admin/firestore')
  return {
    getAuthUser: async (uid) => {
      try {
        return await getAuth().getUser(uid)
      } catch (e) {
        if (e?.code === 'auth/user-not-found') return null
        throw e
      }
    },
    getUserDoc: async (uid) => {
      const snap = await getFirestore().doc(`users/${uid}`).get()
      return snap.exists ? snap.data() : null
    }
  }
}

module.exports = {
  evaluateAccount, checkEligibility, recheckForCall, facilityExistsAsUser, adminAccountDeps,
  denyMessage, REASONS, VALID_ROLES, NO_FACILITY_MESSAGE
}
