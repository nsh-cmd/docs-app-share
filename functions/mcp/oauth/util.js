// OAuth 모듈 공통 도구 — 난수·해시·PKCE·HTML 이스케이프·HTTP 응답 (SPEC-MCP-CONNECTOR-001 M4)
// 이 파일은 값을 기록하지 않는다. 토큰·코드 원문은 만들어 돌려줄 뿐, 저장은 해시로만 한다(store.js).
'use strict'
const crypto = require('crypto')

/** 추측 불가능한 값 — 32바이트 base64url(43자) */
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url')
const randomHex = (bytes) => crypto.randomBytes(bytes).toString('hex')
const sha256Hex = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')

/** PKCE S256 — base64url(SHA-256(code_verifier)) (RFC 7636 §4.2) */
const pkceS256 = (verifier) => crypto.createHash('sha256').update(String(verifier), 'ascii').digest('base64url')
// RFC 7636 §4.1 — unreserved 문자 43~128자
const VERIFIER_SHAPE = /^[A-Za-z0-9\-._~]{43,128}$/
const CHALLENGE_SHAPE = /^[A-Za-z0-9_-]{43}$/

/** 길이가 달라도 예외 없이 상수 시간 비교 */
const safeEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ha = crypto.createHash('sha256').update(a).digest()
  const hb = crypto.createHash('sha256').update(b).digest()
  return crypto.timingSafeEqual(ha, hb) && a.length === b.length
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])
/** <script type="application/json"> 안에 넣는 JSON — 태그를 닫지 못하게 < 를 바꾼다 */
const jsonForScript = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

/** Date·Firestore Timestamp·숫자 → 밀리초 */
const toMs = (v) => {
  if (typeof v === 'number') return v
  if (v instanceof Date) return v.getTime()
  if (v && typeof v.toMillis === 'function') return v.toMillis()
  return NaN
}

const sendJson = (res, status, obj, headers = {}) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  res.end(JSON.stringify(obj))
}
const redirect = (res, location) => {
  res.statusCode = 302
  res.setHeader('Location', location)
  res.end()
}
/** OAuth 오류 리디렉션 — 이미 검증을 마친 redirect_uri 에만 쓴다 */
const redirectWith = (res, redirectUri, params) => {
  const u = new URL(redirectUri)
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, v)
  redirect(res, u.toString())
}

module.exports = {
  randomToken, randomHex, sha256Hex, pkceS256, VERIFIER_SHAPE, CHALLENGE_SHAPE, safeEqual,
  escapeHtml, jsonForScript, toMs, sendJson, redirect, redirectWith
}
