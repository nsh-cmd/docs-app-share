// 자격 판정(functions/mcp/auth/eligibility.js) 단위 시험 — REQ-MCP-011·012, AC-MCP-011·012 의 판정 부분
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  evaluateAccount, checkEligibility, recheckForCall, denyMessage, facilityExistsAsUser, REASONS, NO_FACILITY_MESSAGE
} = require('../../mcp/auth/eligibility')

const ISSUED = Date.parse('2026-12-11T01:00:00Z')
const authUser = (o = {}) => ({ uid: 'uA', email: 'a@f1.test', disabled: false, tokensValidAfterTime: 'Thu, 10 Dec 2026 00:00:00 GMT', ...o })
const userDoc = (o = {}) => ({ email: 'a@f1.test', name: '에이', role: 'user', facilityId: 'F1', active: true, ...o })

// 가짜 의존성 — 어떤 함수가 몇 번 불렸는지 남긴다
const deps = ({ auth = authUser(), user = userDoc(), facility = true } = {}) => {
  const calls = { getAuthUser: 0, getUserDoc: 0, facilityExists: [], onDeny: [] }
  return {
    calls,
    getAuthUser: async () => { calls.getAuthUser++; return auth },
    getUserDoc: async () => { calls.getUserDoc++; return user },
    facilityExists: async (a) => { calls.facilityExists.push(a); return facility },
    onDeny: async (uid, reason) => { calls.onDeny.push([uid, reason]) }
  }
}
const family = (o = {}) => ({ uid: 'uA', email: 'a@f1.test', facilityId: 'F1', issuedAt: ISSUED, authTime: Math.floor(ISSUED / 1000) - 30, ...o })

test('AC-MCP-011 — 자격 없는 여섯 계정은 모두 거부된다 (판정 부분)', () => {
  const cases = [
    ['P(pending)', { user: userDoc({ role: 'pending', active: false }) }, REASONS.INACTIVE],
    ['P(pending, active 가 true 여도)', { user: userDoc({ role: 'pending' }) }, REASONS.PENDING],
    ['active 필드 없음', { user: (() => { const u = userDoc(); delete u.active; return u })() }, REASONS.INACTIVE],
    ['active: false', { user: userDoc({ active: false }) }, REASONS.INACTIVE],
    ['active: "true" (문자열)', { user: userDoc({ active: 'true' }) }, REASONS.INACTIVE],
    ['Auth disabled', { auth: authUser({ disabled: true }) }, REASONS.AUTH_DISABLED],
    ['S0 superadmin 시설 빈 값', { user: userDoc({ role: 'superadmin', facilityId: '' }) }, REASONS.NO_FACILITY],
    ['facilityId 없음', { user: userDoc({ facilityId: undefined }) }, REASONS.NO_FACILITY],
    ['알 수 없는 역할', { user: userDoc({ role: 'root' }) }, REASONS.INVALID_ROLE],
    ['users 문서 없음', { user: null }, REASONS.NO_USER_DOC],
    ['Auth 계정 없음', { auth: null }, REASONS.NO_AUTH_USER],
    ['Auth 이메일 없음', { auth: authUser({ email: undefined }) }, REASONS.NO_EMAIL]
  ]
  for (const [label, o, reason] of cases) {
    const r = evaluateAccount({ uid: 'uA', authUser: o.auth === undefined ? authUser() : o.auth, userDoc: o.user === undefined ? userDoc() : o.user })
    assert.equal(r.ok, false, label)
    assert.equal(r.reason, reason, label)
  }
})

test('자격 있는 계정 — 계정 요약을 돌려준다 (이메일은 Auth 기준)', () => {
  for (const role of ['user', 'receiver', 'reviewer', 'admin', 'superadmin']) {
    const r = evaluateAccount({ uid: 'uA', authUser: authUser(), userDoc: userDoc({ role, canReceive: true }) })
    assert.equal(r.ok, true, role)
    assert.deepEqual(r.account, { uid: 'uA', email: 'a@f1.test', name: '에이', role, facilityId: 'F1', canReceive: true })
  }
  const r = evaluateAccount({ uid: 'uA', authUser: authUser(), userDoc: userDoc() })
  assert.equal(r.account.canReceive, false)
})

test('checkEligibility — 없는 시설이면 거부 (R3-1: 시설 존재 확인), 앞 단계에서 걸리면 시설 확인도 하지 않는다', async () => {
  const gone = deps({ facility: false })
  const r = await checkEligibility('uA', gone)
  assert.deepEqual([r.ok, r.reason], [false, REASONS.FACILITY_NOT_FOUND])
  assert.deepEqual(gone.calls.facilityExists, [{ uid: 'uA', email: 'a@f1.test', facilityId: 'F1' }])

  const inactive = deps({ user: userDoc({ active: false }) })
  assert.equal((await checkEligibility('uA', inactive)).reason, REASONS.INACTIVE)
  assert.equal(inactive.calls.facilityExists.length, 0, '자격 없는 계정으로 사용자 토큰을 만들지 않는다')

  const ok = deps()
  const good = await checkEligibility('uA', ok)
  assert.equal(good.ok, true)
  assert.equal(good.account.facilityId, 'F1')
})

test('checkEligibility — uid 가 비면 조회하지 않고 거부', async () => {
  const d = deps()
  assert.equal((await checkEligibility('', d)).reason, REASONS.NO_AUTH_USER)
  assert.equal(d.calls.getAuthUser, 0)
})

test('S0·없는 시설 계정은 "소속 시설이 없어 연결할 수 없습니다" 안내', () => {
  assert.equal(NO_FACILITY_MESSAGE, '소속 시설이 없어 연결할 수 없습니다')
  assert.equal(denyMessage(REASONS.NO_FACILITY), NO_FACILITY_MESSAGE)
  assert.equal(denyMessage(REASONS.FACILITY_NOT_FOUND), NO_FACILITY_MESSAGE)
  assert.notEqual(denyMessage(REASONS.INACTIVE), NO_FACILITY_MESSAGE)
  assert.equal(typeof denyMessage('whatever'), 'string')
})

test('AC-MCP-012 — 매 호출 재확인: 변화가 없으면 통과하고 조회 시설은 지금의 users.facilityId', async () => {
  const d = deps()
  const r = await recheckForCall(family(), d)
  assert.equal(r.ok, true)
  assert.equal(r.account.facilityId, 'F1')
  assert.equal(d.calls.onDeny.length, 0)
})

test('AC-MCP-012 — (1) 비활성 (2) Auth disabled (3) 토큰 무효화 시각 갱신 (4) 이메일 변경 (5) 시설 변경 (6) 시설 삭제 → 거부 + 그 uid 전체 폐기 요청', async () => {
  const later = new Date(ISSUED + 60_000).toUTCString()
  const cases = [
    ['(1) active:false', deps({ user: userDoc({ active: false }) }), REASONS.INACTIVE],
    ['(2) disabled', deps({ auth: authUser({ disabled: true }) }), REASONS.AUTH_DISABLED],
    ['(3) 비밀번호 변경·세션 폐기', deps({ auth: authUser({ tokensValidAfterTime: later }) }), REASONS.TOKENS_REVOKED],
    ['(4) Auth 이메일 변경', deps({ auth: authUser({ email: 'new@f1.test' }) }), REASONS.EMAIL_CHANGED],
    ['(5) facilityId 변경', deps({ user: userDoc({ facilityId: 'F2' }) }), REASONS.FACILITY_CHANGED],
    ['(6) 시설 삭제', deps({ facility: false }), REASONS.FACILITY_NOT_FOUND],
    ['pending 으로 되돌림', deps({ user: userDoc({ role: 'pending' }) }), REASONS.PENDING]
  ]
  for (const [label, d, reason] of cases) {
    const r = await recheckForCall(family(), d)
    assert.deepEqual([r.ok, r.reason], [false, reason], label)
    assert.deepEqual(d.calls.onDeny, [['uA', reason]], label)
  }
})

test('토큰 무효화 시각은 계열 발급 시각과 로그인 시각 중 이른 쪽과 비교한다', async () => {
  // 로그인(authTime) 뒤·계열 발급(issuedAt) 전에 비밀번호가 바뀐 경우도 잡는다
  const between = new Date((Math.floor(ISSUED / 1000) - 10) * 1000).toUTCString()
  const r = await recheckForCall(family(), deps({ auth: authUser({ tokensValidAfterTime: between }) }))
  assert.equal(r.reason, REASONS.TOKENS_REVOKED)
  // 같은 초(초 단위로 잘린 값)는 Firebase verifyIdToken(checkRevoked) 과 같이 폐기로 보지 않는다
  const same = new Date((Math.floor(ISSUED / 1000) - 30) * 1000).toUTCString()
  assert.equal((await recheckForCall(family(), deps({ auth: authUser({ tokensValidAfterTime: same }) }))).ok, true)
  // 무효화 시각이 없거나 읽을 수 없으면 비교하지 않는다(다른 확인은 그대로)
  assert.equal((await recheckForCall(family(), deps({ auth: authUser({ tokensValidAfterTime: undefined }) }))).ok, true)
  // authTime 이 없으면 발급 시각으로 비교
  const after = new Date(ISSUED + 2000).toUTCString()
  assert.equal((await recheckForCall(family({ authTime: undefined }), deps({ auth: authUser({ tokensValidAfterTime: after }) }))).reason, REASONS.TOKENS_REVOKED)
  // 발급 시각은 ISO 문자열·Date 도 받는다
  assert.equal((await recheckForCall(family({ issuedAt: new Date(ISSUED).toISOString(), authTime: undefined }), deps())).ok, true)
})

test('재확인 — 계열 기록이 망가졌으면 거부(조회하지 않음)', async () => {
  for (const f of [null, {}, family({ uid: '' }), family({ email: '' }), family({ facilityId: '' }), family({ issuedAt: 'not-a-date' })]) {
    const d = deps()
    const r = await recheckForCall(f, d)
    assert.deepEqual([r.ok, r.reason], [false, REASONS.FAMILY_INVALID])
    assert.equal(d.calls.getAuthUser, 0)
  }
})

test('재확인 — 계정 쪽 변화가 먼저 걸리면 사용자 토큰(시설 확인)을 만들지 않는다', async () => {
  const d = deps({ auth: authUser({ email: 'new@f1.test' }) })
  await recheckForCall(family(), d)
  assert.equal(d.calls.facilityExists.length, 0)
})

test('onDeny 가 없어도 거부 결과는 돌려준다', async () => {
  const d = deps({ user: userDoc({ active: false }) })
  delete d.onDeny
  assert.equal((await recheckForCall(family(), d)).reason, REASONS.INACTIVE)
})

test('facilityExistsAsUser — 그 직원의 ID 토큰으로 facilities/{fid} 를 읽어 있으면 true', async () => {
  const seen = []
  const tokenProvider = { getIdToken: async (uid, email) => { seen.push(['token', uid, email]); return 'id-token-' + uid } }
  const reader = { getDocument: async (tok, path) => { seen.push(['read', tok, path]); return path === 'facilities/F1' ? { id: 'F1', data: {} } : null } }
  const exists = facilityExistsAsUser({ tokenProvider, reader })
  assert.equal(await exists({ uid: 'uA', email: 'a@f1.test', facilityId: 'F1' }), true)
  assert.equal(await exists({ uid: 'uA', email: 'a@f1.test', facilityId: 'F9' }), false)
  assert.deepEqual(seen[0], ['token', 'uA', 'a@f1.test'])
  assert.deepEqual(seen[1], ['read', 'id-token-uA', 'facilities/F1'])
})
