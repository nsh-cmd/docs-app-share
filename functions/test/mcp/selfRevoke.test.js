// 「AI 커넥터 연결 해제」 callable 시험 — 호출자 자신의 커넥터 계열만 폐기 (plan §C.7a, REQ-MCP-013, AC-MCP-013(2)(3))
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { createOAuthStore, COLLECTIONS } = require('../../mcp/oauth/store')
const { pkceS256 } = require('../../mcp/oauth/util')
const { createSelfRevokeHandler } = require('../../mcp/selfRevoke')
const { createFakeFirestore } = require('./fakeFirestore')

const RESOURCE = 'http://127.0.0.1/mcp'
const setup = () => {
  const clock = { t: Date.UTC(2026, 11, 11, 0, 0, 0) }
  const db = createFakeFirestore()
  const store = createOAuthStore({ db, now: () => clock.t })
  const logs = []
  const handler = createSelfRevokeHandler({ store, log: (o) => logs.push(o), now: () => clock.t })
  return { clock, db, store, logs, handler }
}
// 인가 코드 → 토큰 한 벌(계열 하나)
const issue = async (s, uid) => {
  const code = await s.store.createCode({
    clientId: 'dcr_x', redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeChallenge: pkceS256('v'.repeat(43)),
    resource: RESOURCE, uid, email: `${uid}@f.test`, facilityId: 'F1', authTime: 1
  })
  const r = await s.store.exchangeCode(code, () => null)
  assert.equal(r.ok, true)
  return r
}
const callAs = (uid, data = {}) => ({ auth: uid ? { uid, token: { email: `${uid}@f.test` } } : undefined, data })

test('로그인하지 않은 호출은 unauthenticated 오류 — 아무것도 폐기하지 않는다', async () => {
  const s = setup()
  const c = await issue(s, 'uC')
  for (const req of [callAs(null), callAs(null, { uid: 'uC' }), {}, undefined, { auth: { uid: '' } }]) {
    await assert.rejects(() => s.handler(req), (e) => e.code === 'unauthenticated')
  }
  assert.ok(await s.store.validateAccessToken(c.accessToken, RESOURCE))
  assert.equal(s.db.dump(COLLECTIONS.audit).length, 0)
})

test('C 의 커넥터 계열을 모두 폐기하고 수를 돌려준다 — B 의 토큰은 계속 동작 (AC-MCP-013(2))', async () => {
  const s = setup()
  const c1 = await issue(s, 'uC')
  const c2 = await issue(s, 'uC')
  const b1 = await issue(s, 'uB')
  const out = await s.handler(callAs('uC'))
  assert.deepEqual(out, { revoked: 2 })
  assert.equal(await s.store.validateAccessToken(c1.accessToken, RESOURCE), null)
  assert.equal(await s.store.validateAccessToken(c2.accessToken, RESOURCE), null)
  assert.equal((await s.store.rotateRefresh(c2.refreshToken, () => null)).ok, false)
  assert.ok(await s.store.validateAccessToken(b1.accessToken, RESOURCE))
  const fams = s.db.dump(COLLECTIONS.families)
  assert.ok(fams.filter(f => f.uid === 'uC').every(f => f.revoked === true && f.revokeReason === 'self_revoke'))
  assert.ok(fams.filter(f => f.uid === 'uB').every(f => f.revoked === false))
})

test('인자로 넣은 다른 uid 는 무시하고 호출자 자신만 대상이 된다 (AC-MCP-013(3))', async () => {
  const s = setup()
  await issue(s, 'uC')
  const b1 = await issue(s, 'uB')
  for (const data of [{ uid: 'uB' }, { targetUid: 'uB', uid: 'uB' }, 'uB', ['uB'], null]) {
    await s.handler(callAs('uC', data))
  }
  assert.ok(await s.store.validateAccessToken(b1.accessToken, RESOURCE), 'B 의 토큰은 그대로')
  assert.ok(s.db.dump(COLLECTIONS.families).filter(f => f.uid === 'uB').every(f => f.revoked === false))
  const audits = s.db.dump(COLLECTIONS.audit)
  assert.ok(audits.length >= 1 && audits.every(a => a.uid === 'uC'), JSON.stringify(audits.map(a => a.uid)))
})

test('연결이 없으면 0 — 두 번 눌러도 오류 없이 0', async () => {
  const s = setup()
  assert.deepEqual(await s.handler(callAs('uC')), { revoked: 0 })
  await issue(s, 'uC')
  assert.deepEqual(await s.handler(callAs('uC')), { revoked: 1 })
  assert.deepEqual(await s.handler(callAs('uC')), { revoked: 0 })
})

test('감사 기록·로그 — 이름 self_revoke·폐기 수·결과가 남고 토큰 문자열은 없다', async () => {
  const s = setup()
  const c1 = await issue(s, 'uC')
  const c2 = await issue(s, 'uC')
  await s.handler(callAs('uC'))
  const audits = s.db.dump(COLLECTIONS.audit)
  assert.equal(audits.length, 1)
  const a = audits[0]
  assert.equal(a.kind, 'oauth')
  assert.equal(a.name, 'self_revoke')
  assert.equal(a.uid, 'uC')
  assert.equal(a.email, 'uC@f.test')
  assert.equal(a.outcome, 'success')
  assert.deepEqual(a.argsSummary, { revoked: 2 })
  assert.ok(a.expireAt instanceof Date && a.at instanceof Date)
  assert.equal(s.logs.length, 1)
  assert.equal(s.logs[0].name, 'self_revoke')
  assert.deepEqual(s.logs[0].argsSummary, { revoked: 2 })
  const blob = JSON.stringify(audits) + JSON.stringify(s.logs)
  for (const t of [c1.accessToken, c1.refreshToken, c2.accessToken, c2.refreshToken]) assert.ok(!blob.includes(t))
  assert.ok(!/mcp_(at|rt)_/.test(blob))
})

test('폐기 중 저장소 오류 — internal 오류, 감사에 error 결과(폐기 0)', async () => {
  const logs = []
  const audits = []
  const store = {
    revokeAllForUid: async () => { throw new Error('boom') },
    writeAudit: async (e) => { audits.push(e) }
  }
  const handler = createSelfRevokeHandler({ store, log: (o) => logs.push(o) })
  await assert.rejects(() => handler(callAs('uC')), (e) => e.code === 'internal')
  assert.equal(audits.length, 1)
  assert.equal(audits[0].outcome, 'error')
  assert.equal(audits[0].uid, 'uC')
  assert.deepEqual(audits[0].argsSummary, { revoked: 0 })
  assert.ok(logs.some(l => l.name === 'self_revoke' && l.outcome === 'error'))
})

test('감사 쓰기가 실패해도 폐기 결과는 돌려준다 — 실패는 로그로', async () => {
  const s = setup()
  await issue(s, 'uC')
  const logs = []
  const store = { revokeAllForUid: s.store.revokeAllForUid, writeAudit: async () => { throw Object.assign(new Error('x'), { code: 'unavailable' }) } }
  const handler = createSelfRevokeHandler({ store, log: (o) => logs.push(o) })
  assert.deepEqual(await handler(callAs('uC')), { revoked: 1 })
  assert.ok(logs.some(l => l.name === 'audit_write_failed'))
})

test('운영 진입점 — 모듈은 handleSelfRevoke 를 내보내고, 인증 없으면 Admin 을 건드리기 전에 거부한다', async () => {
  const mod = require('../../mcp/selfRevoke')
  assert.equal(typeof mod.handleSelfRevoke, 'function')
  await assert.rejects(() => mod.handleSelfRevoke({ data: { uid: 'uB' } }), (e) => e.code === 'unauthenticated')
})
