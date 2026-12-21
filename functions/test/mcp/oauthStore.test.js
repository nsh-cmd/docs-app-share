// OAuth 저장소 경계 시험 — 수명·형식·폐기 가장자리 (plan §C.3·C.7, REQ-008·013·024)
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { createOAuthStore, LIFETIMES, COLLECTIONS } = require('../../mcp/oauth/store')
const { pkceS256 } = require('../../mcp/oauth/util')
const { createFakeFirestore } = require('./fakeFirestore')

const setup = () => {
  const clock = { t: Date.UTC(2026, 11, 11, 0, 0, 0) }
  const db = createFakeFirestore()
  return { clock, db, store: createOAuthStore({ db, now: () => clock.t }) }
}
const binding = (over = {}) => ({
  clientId: 'dcr_x', redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeChallenge: pkceS256('v'.repeat(43)),
  resource: 'http://127.0.0.1/mcp', uid: 'u1', email: 'u1@f.test', facilityId: 'F1', authTime: 1, ...over
})
const issue = async (s, over) => s.store.exchangeCode(await s.store.createCode(binding(over)), () => null)

test('db 없이 만들 수 없다', () => {
  assert.throws(() => createOAuthStore({}), /db/)
})

test('개시표 — 형식이 다른 ID·없는 ID 는 거부, 동의 값은 로그인 단계 전엔 없다', async () => {
  const s = setup()
  for (const bad of [undefined, '', 'x', 'g'.repeat(48), 'a'.repeat(47)]) {
    assert.equal((await s.store.peekState(bad)).reason, 'state_unknown')
    assert.equal((await s.store.beginConsent(bad, {})).reason, 'state_unknown')
    assert.equal((await s.store.takeConsent(bad, 'c')).reason, 'state_unknown')
  }
  assert.equal((await s.store.peekState('a'.repeat(48))).reason, 'state_unknown')
  const id = await s.store.createState({ clientId: 'c' })
  assert.equal((await s.store.takeConsent(id, '')).reason, 'consent_invalid')
  assert.equal((await s.store.takeConsent(id, 'whatever')).reason, 'consent_invalid')
})

test('동의 값은 5분 — 로그인 뒤 5분이 지나면 허용할 수 없다, 개시표 10분이 지나면 로그인할 수 없다', async () => {
  const s = setup()
  const id = await s.store.createState({ clientId: 'c' })
  const r = await s.store.beginConsent(id, { uid: 'u1' })
  assert.ok(r.ok)
  assert.equal((await s.store.beginConsent(id, { uid: 'u1' })).reason, 'state_used')
  assert.equal((await s.store.takeConsent(id, r.consentToken + 'x')).reason, 'consent_invalid')
  s.clock.t += LIFETIMES.consentMs
  assert.equal((await s.store.takeConsent(id, r.consentToken)).reason, 'consent_expired')

  const id2 = await s.store.createState({ clientId: 'c' })
  s.clock.t += LIFETIMES.stateMs
  assert.equal((await s.store.beginConsent(id2, {})).reason, 'state_expired')
  assert.equal((await s.store.takeConsent(id2, 'c')).reason, 'state_expired')
  assert.equal((await s.store.peekState(id2)).reason, 'state_expired')
})

test('DCR 클라이언트 — 형식이 다르거나 30일 지나면 없는 것으로 본다, 토큰 발급 때 수명이 다시 30일', async () => {
  const s = setup()
  const c = await s.store.registerClient({ clientName: 'A', redirectUris: ['x'] })
  assert.equal(await s.store.getDcrClient('dcr_short'), null)
  assert.equal(await s.store.getDcrClient(42), null)
  s.clock.t += LIFETIMES.clientIdleMs - 1000
  await s.store.touchClient(c.clientId)
  await s.store.touchClient('https://claude.ai/meta') // CIMD 는 저장하지 않는다 — 아무 일도 없다
  await s.store.touchClient('dcr_does-not-exist-000000000') // 없는 문서 갱신 실패는 삼킨다
  s.clock.t += 2000
  assert.equal((await s.store.getDcrClient(c.clientId)).clientName, 'A')
  assert.equal(await s.store.countActiveClients(), 1)
  s.clock.t += LIFETIMES.clientIdleMs
  assert.equal(await s.store.getDcrClient(c.clientId), null)
  assert.equal(await s.store.countActiveClients(), 0)
})

test('코드 교환 — 빈 값·모르는 값, 확인 실패는 코드를 소모하지 않는다', async () => {
  const s = setup()
  assert.equal((await s.store.exchangeCode('', () => null)).reason, 'code_unknown')
  assert.equal((await s.store.exchangeCode('nope', () => null)).reason, 'code_unknown')
  const code = await s.store.createCode(binding())
  assert.equal((await s.store.exchangeCode(code, () => 'pkce_mismatch')).reason, 'pkce_mismatch')
  assert.ok((await s.store.exchangeCode(code, () => null)).ok)
})

test('갱신 회전 — 모르는 값·접근 토큰 값·폐기된 계열·폐기된 토큰·결속 불일치', async () => {
  const s = setup()
  assert.equal((await s.store.lookupRefresh('')).reason, 'token_unknown')
  assert.equal((await s.store.rotateRefresh('', () => null)).reason, 'token_unknown')
  const a = await issue(s)
  assert.equal((await s.store.lookupRefresh(a.accessToken)).reason, 'token_unknown')
  assert.equal((await s.store.rotateRefresh(a.accessToken, () => null)).reason, 'token_unknown')
  assert.equal((await s.store.rotateRefresh(a.refreshToken, () => 'client_mismatch')).reason, 'client_mismatch')
  assert.ok((await s.store.lookupRefresh(a.refreshToken)).ok)

  const b = await issue(s)
  await s.store.revokeFamily(b.family.familyId, 'test')
  assert.equal((await s.store.revokeFamily(b.family.familyId, 'again')), false)
  assert.equal((await s.store.rotateRefresh(b.refreshToken, () => null)).reason, 'family_revoked')

  // 토큰만 폐기된(계열은 살아 있는) 갱신 토큰
  const c = await issue(s)
  const { sha256Hex } = require('../../mcp/oauth/util')
  await s.db.collection(COLLECTIONS.tokens).doc(sha256Hex(c.refreshToken)).update({ revoked: true })
  assert.equal((await s.store.rotateRefresh(c.refreshToken, () => null)).reason, 'token_revoked')

  // 계열 문서가 사라진(만료 삭제된) 토큰
  const d = await issue(s)
  await s.db.collection(COLLECTIONS.families).doc(d.family.familyId).delete()
  assert.equal((await s.store.rotateRefresh(d.refreshToken, () => null)).reason, 'token_unknown')
  assert.equal((await s.store.lookupRefresh(d.refreshToken)).reason, 'token_unknown')
  assert.equal(await s.store.validateAccessToken(d.accessToken, binding().resource), null)
})

test('접근 토큰 확인 — 접두가 다른 값·갱신 토큰 값·계열 폐기는 거부', async () => {
  const s = setup()
  const a = await issue(s)
  const res = binding().resource
  assert.equal(await s.store.validateAccessToken(42, res), null)
  assert.equal(await s.store.validateAccessToken('abc', res), null)
  assert.equal(await s.store.validateAccessToken('mcp_at_unknown', res), null)
  assert.equal(await s.store.validateAccessToken(a.refreshToken, res), null)
  assert.equal((await s.store.validateAccessToken(a.accessToken, res)).uid, 'u1')
  await s.store.revokeFamily(a.family.familyId, 't')
  assert.equal(await s.store.validateAccessToken(a.accessToken, res), null)
})

test('폐기 — 빈 값·모르는 값, uid 전체 폐기는 그 uid 만, 다시 하면 0', async () => {
  const s = setup()
  assert.deepEqual(await s.store.revokeToken('', 'c'), { revoked: false })
  assert.deepEqual(await s.store.revokeToken('nope', 'c'), { revoked: false })
  assert.equal(await s.store.revokeFamily('', 'x'), false)
  assert.equal(await s.store.revokeFamily('missing', 'x'), false)
  assert.equal(await s.store.revokeAllForUid('', 'x'), 0)
  await issue(s)
  await issue(s)
  await issue(s, { uid: 'u2' })
  assert.equal(await s.store.revokeAllForUid('u1', 'inactive'), 2)
  assert.equal(await s.store.revokeAllForUid('u1', 'inactive'), 0)
  const fams = s.db.dump(COLLECTIONS.families)
  assert.deepEqual(fams.filter(f => f.revoked).map(f => f.uid).sort(), ['u1', 'u1'])
  assert.ok(fams.filter(f => f.uid === 'u1').every(f => f.revokeReason === 'inactive'))
})

test('호출 횟수 — 문서 ID 에 IP 원문이 없다, 창이 끝나면 다시 0', async () => {
  const s = setup()
  for (let i = 0; i < 3; i++) await s.store.hitRateLimit('b', '198.51.100.1', 3, 60000)
  const over = await s.store.hitRateLimit('b', '198.51.100.1', 3, 60000)
  assert.equal(over.allowed, false)
  assert.ok(over.retryAfterSec >= 1 && over.retryAfterSec <= 60)
  assert.ok(!JSON.stringify(s.db.dump(COLLECTIONS.rateLimits)).includes('198.51.100.1'))
  s.clock.t += 60000
  assert.equal((await s.store.hitRateLimit('b', '198.51.100.1', 3, 60000)).allowed, true)
})
