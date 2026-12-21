// 사용자 ID 토큰 발급·캐시(functions/mcp/auth/userToken.js) 단위 시험 — REQ-MCP-010·016, AC-MCP-015(3)
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { fakeIdToken, recordingFetch } = require('./jwt')
const { createUserTokenProvider, UserTokenError } = require('../../mcp/auth/userToken')

const env = Object.freeze({
  projectId: 'demo-mcp', apiKey: 'demo-key',
  identityToolkitUrl: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1'
})
const T0 = Date.parse('2026-12-11T00:00:00Z')

// 가짜 Identity Toolkit — 커스텀 토큰 'ct:<uid>:<email>' 을 받아 그 uid 의 ID 토큰을 돌려준다
const toolkit = (over = {}) => recordingFetch(async (url, init) => {
  const { token } = JSON.parse(init.body)
  const [, uid, email] = token.split(':')
  const payload = { sub: uid, user_id: uid, aud: 'demo-mcp', email, exp: Math.floor(T0 / 1000) + 3600, ...(over.payload?.(uid) || {}) }
  if (over.status) return { status: over.status, body: { error: { message: 'USER_DISABLED : secret-detail' } } }
  return { body: { idToken: fakeIdToken(payload), refreshToken: 'r', expiresIn: '3600' } }
})
const customTokens = () => {
  const fn = async (uid, claims) => { fn.calls.push([uid, claims]); return `ct:${uid}:${claims.email}` }
  fn.calls = []
  return fn
}
const sub = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).sub

test('커스텀 토큰에 email 개발자 클레임을 넣고, 환경 표의 Identity Toolkit 주소·키로 교환한다', async () => {
  const fetchImpl = toolkit(); const ct = customTokens()
  const p = createUserTokenProvider({ env, createCustomToken: ct, fetchImpl, now: () => T0 })
  const t = await p.getIdToken('uA', 'a@f1.test')
  assert.equal(sub(t), 'uA')
  assert.deepEqual(ct.calls, [['uA', { email: 'a@f1.test' }]])
  assert.equal(fetchImpl.calls.length, 1)
  assert.equal(fetchImpl.calls[0].url, 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key')
  assert.equal(fetchImpl.calls[0].init.method, 'POST')
  assert.equal(fetchImpl.calls[0].init.headers.Authorization, undefined, '교환 요청에 Authorization 헤더를 싣지 않는다')
  assert.deepEqual(JSON.parse(fetchImpl.calls[0].init.body), { token: 'ct:uA:a@f1.test', returnSecureToken: true })
})

test('같은 uid 는 만료 5분 전까지 캐시를 쓰고, 그 뒤에는 새로 받는다', async () => {
  const fetchImpl = toolkit(); let now = T0
  const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl, now: () => now })
  const t1 = await p.getIdToken('uA', 'a@f1.test')
  now = T0 + 54 * 60 * 1000
  assert.equal(await p.getIdToken('uA', 'a@f1.test'), t1)
  assert.equal(fetchImpl.calls.length, 1)
  now = T0 + 55 * 60 * 1000
  await p.getIdToken('uA', 'a@f1.test')
  assert.equal(fetchImpl.calls.length, 2, '만료 5분 전에 갱신')
})

test('uid 마다 따로 캐시한다 — 동시에 불러도 서로의 토큰이 섞이지 않는다', async () => {
  const fetchImpl = toolkit()
  const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl, now: () => T0 })
  const [ta, tb, ta2] = await Promise.all([p.getIdToken('uA', 'a@f1.test'), p.getIdToken('uB', 'b@f1.test'), p.getIdToken('uA', 'a@f1.test')])
  assert.equal(sub(ta), 'uA'); assert.equal(sub(tb), 'uB'); assert.equal(ta2, ta)
  assert.equal(fetchImpl.calls.length, 2, '같은 uid 동시 요청은 한 번만 교환')
  assert.equal(p.size(), 2)
})

test('받은 ID 토큰의 sub·aud·email 이 요청과 다르면 쓰지 않는다 (섞임 방지)', async () => {
  for (const [over, codeWant] of [
    [{ payload: () => ({ sub: 'uX', user_id: 'uX' }) }, 'TOKEN_MISMATCH'],
    [{ payload: () => ({ aud: 'other-project' }) }, 'TOKEN_MISMATCH'],
    [{ payload: () => ({ email: 'other@f1.test' }) }, 'TOKEN_MISMATCH'],
    [{ payload: () => ({ email: undefined }) }, 'EMAIL_CLAIM_MISSING']
  ]) {
    const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl: toolkit(over), now: () => T0 })
    await assert.rejects(p.getIdToken('uA', 'a@f1.test'), (e) => e instanceof UserTokenError && e.code === codeWant)
    assert.equal(p.size(), 0, '거부한 토큰은 캐시에 남기지 않는다')
  }
})

test('읽을 수 없는 ID 토큰·만료 시각 없는 토큰은 쓰지 않는다', async () => {
  for (const body of [{ idToken: 'not-a-jwt', expiresIn: '3600' }, { idToken: fakeIdToken({ sub: 'uA', aud: 'demo-mcp', email: 'a@f1.test' }) }]) {
    const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl: recordingFetch(() => ({ body })), now: () => T0 })
    await assert.rejects(p.getIdToken('uA', 'a@f1.test'), (e) => e.code === 'TOKEN_MISMATCH')
    assert.equal(p.size(), 0)
  }
})

test('이메일이 바뀌면 캐시된 토큰을 버리고 새 이메일로 받는다', async () => {
  const fetchImpl = toolkit()
  const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl, now: () => T0 })
  await p.getIdToken('uA', 'a@f1.test')
  const t = await p.getIdToken('uA', 'new@f1.test')
  assert.equal(JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).email, 'new@f1.test')
  assert.equal(fetchImpl.calls.length, 2)
})

test('invalidate 는 그 uid 의 캐시만 지우고, 진행 중이던 교환 결과도 버린다', async () => {
  let release
  const gate = new Promise(r => { release = r })
  const base = toolkit()
  const slow = async (url, init) => { await gate; return base(url, init) }
  const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl: slow, now: () => T0 })
  const pending = p.getIdToken('uA', 'a@f1.test')
  p.invalidate('uA')
  release()
  await pending
  assert.equal(p.size(), 0, '무효화 뒤 끝난 교환은 캐시에 들어가지 않는다')
  const fetchImpl = toolkit()
  const q = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl, now: () => T0 })
  await q.getIdToken('uA', 'a@f1.test'); await q.getIdToken('uB', 'b@f1.test')
  q.invalidate('uA')
  assert.equal(q.size(), 1)
  await q.getIdToken('uB', 'b@f1.test')
  assert.equal(fetchImpl.calls.length, 2, 'uB 캐시는 그대로')
})

test('교환 실패는 오류 코드만 남기고 응답 원문을 싣지 않는다', async () => {
  const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl: toolkit({ status: 400 }), now: () => T0 })
  await assert.rejects(p.getIdToken('uA', 'a@f1.test'), (e) => {
    assert.equal(e.code, 'SIGN_IN_FAILED')
    assert.equal(e.status, 400)
    assert.equal(e.detail, 'USER_DISABLED')
    assert.doesNotMatch(e.message, /secret-detail|ct:uA/)
    return true
  })
})

test('uid·email 이 비면 교환하지 않는다', async () => {
  const fetchImpl = toolkit()
  const p = createUserTokenProvider({ env, createCustomToken: customTokens(), fetchImpl, now: () => T0 })
  await assert.rejects(p.getIdToken('', 'a@f1.test'), (e) => e.code === 'BAD_INPUT')
  await assert.rejects(p.getIdToken('uA', ''), (e) => e.code === 'BAD_INPUT')
  assert.equal(fetchImpl.calls.length, 0)
})

test('환경에 Identity Toolkit 주소·키가 없으면 만들지 않는다', () => {
  assert.throws(() => createUserTokenProvider({ env: { projectId: 'p' } }), (e) => e instanceof UserTokenError && e.code === 'ENV_INVALID')
})
