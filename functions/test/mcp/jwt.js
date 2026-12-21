// 시험용 가짜 JWT — 서명은 검증하지 않는 자리(사용자 ID 토큰 모양 확인·내용 대조)에만 쓴다.
'use strict'

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')

/** 헤더·본문을 가진 가짜 ID 토큰. 서명 자리는 의미 없는 값이다. */
const fakeIdToken = (payload) => `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(payload)}.sig`

/** 가짜 fetch — 호출을 기록하고 handler 가 돌려준 { status, body } 로 응답한다 */
const recordingFetch = (handler) => {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const { status = 200, body = {} } = (await handler(String(url), init, calls.length)) || {}
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body)
    }
  }
  fn.calls = calls
  return fn
}

module.exports = { fakeIdToken, recordingFetch }
