// 로그인·동의·오류 화면 HTML 과 보안 헤더 (REQ-MCP-004·005·006, plan §C.2)
//
// 로그인 화면은 함수가 직접 내려준다. 앱 번들·앱의 로그인 상태와 섞이지 않도록:
//   · 이름 붙인 Firebase 앱('mcp-login') + inMemoryPersistence — 앱([DEFAULT])의 IndexedDB 세션을 읽지도 쓰지도 않는다.
//   · 매 인가마다 비밀번호를 새로 입력한다(입력란 비움, 자동 로그인 없음).
//   · 웹 설정은 서버 환경 표에서 넣는다 — 요청값으로 바꿀 수 없다.
//   · 프레임 안에서 띄울 수 없다(frame-ancestors 'none' + X-Frame-Options DENY) — 클릭재킹 방지.
'use strict'
const crypto = require('crypto')
const { escapeHtml, jsonForScript } = require('./util')

// 앱이 쓰는 firebase 웹 SDK 와 같은 판(루트 package.json firebase 12.12.0)
const FIREBASE_SDK_VERSION = '12.12.0'
const SDK_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`

const STYLE = `body{font-family:system-ui,-apple-system,"Malgun Gothic",sans-serif;background:#f5f6f8;margin:0;padding:24px;color:#1f2933}
main{max-width:420px;margin:40px auto;background:#fff;border-radius:12px;padding:28px;box-shadow:0 2px 12px rgba(0,0,0,.08)}
h1{font-size:20px;margin:0 0 16px}label{display:block;margin:12px 0 4px;font-size:14px}
input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #c5cbd3;border-radius:8px;font-size:15px}
button{margin-top:18px;padding:11px 18px;border:0;border-radius:8px;font-size:15px;cursor:pointer}
.primary{background:#2563eb;color:#fff;width:100%}.deny{background:#e5e7eb;color:#111}.allow{background:#2563eb;color:#fff}
.warn{background:#fff7ed;border:1px solid #fdba74;border-radius:8px;padding:10px;margin:14px 0;font-weight:600}
.muted{color:#52606d;font-size:13px}dl{margin:0}dt{font-size:13px;color:#52606d;margin-top:10px}dd{margin:2px 0 0;font-weight:600}
.row{display:flex;gap:10px}.row button{flex:1}#msg{color:#b91c1c;min-height:20px;margin-top:10px;font-size:14px}`

const nonceOf = () => crypto.randomBytes(16).toString('base64')

const page = (title, body, nonce) => `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title>
<style nonce="${nonce}">${STYLE}</style></head>
<body><main>${body}</main></body></html>`

/**
 * 화면 응답 헤더. 스크립트는 nonce 붙은 것과 gstatic SDK 만, 연결은 Auth 주소만, 폼 제출은 자기 자신(+동의 화면은 리디렉션 주소)만.
 * @param {{nonce:string, connectSrc?:string[], formAction?:string[]}} o
 */
const securityHeaders = ({ nonce, connectSrc = [], formAction = [] }) => ({
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' ${SDK_BASE}/`,
    `style-src 'nonce-${nonce}'`,
    `connect-src ${connectSrc.length ? connectSrc.join(' ') : "'none'"}`,
    "img-src 'self' data:",
    `form-action 'self'${formAction.length ? ' ' + formAction.join(' ') : ''}`,
    "frame-ancestors 'none'",
    "base-uri 'none'"
  ].join('; '),
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store'
})

const sendHtml = (res, status, html, headers) => {
  res.statusCode = status
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  res.end(html)
}

/** Auth 에뮬레이터 주소 — demo- 행에서만(identityToolkitUrl 이 에뮬레이터를 가리킬 때) */
const authEmulatorOrigin = (env) => (env.isEmulator ? new URL(env.identityToolkitUrl).origin : null)
// 화면이 연결할 수 있는 곳 — 환경 표가 정한 Auth 주소 하나뿐(주소 문자열은 config/environments.js 에만 둔다).
// 로그인 직후 받은 ID 토큰을 그대로 쓰므로(강제 갱신 없음) 토큰 갱신 주소는 필요 없다.
const authConnectOrigin = (env) => new URL(env.identityToolkitUrl).origin

// @MX:WARN: [AUTO] 로그인 화면 — 이름 붙인 앱·메모리 보관·프레임 금지·nonce CSP 가 함께 있어야 앱 세션 분리와 클릭재킹 방어가 성립한다
// @MX:REASON: getAuth()([DEFAULT]) 나 기본 persistence 로 바꾸면 앱에 로그인된 직원은 비밀번호 없이 동의 화면까지 가고, frame-ancestors 를 풀면 남의 페이지 안에서 동의를 누르게 만들 수 있다
/**
 * @param {object} o
 * @param {object} o.env resolveEnvironment 결과
 * @param {string} o.stateId 인가 개시표 ID
 * @param {string} o.clientName 클라이언트가 스스로 밝힌 이름
 */
const renderLoginPage = (res, { env, stateId, clientName }) => {
  const nonce = nonceOf()
  const emulator = authEmulatorOrigin(env)
  const cfg = { firebase: env.webConfig, authEmulator: emulator }
  const body = `<h1>예시빌리지 공문서 — 커넥터 로그인</h1>
<p class="muted">「${escapeHtml(clientName || '이름 없는 클라이언트')}」(클라이언트가 스스로 밝힌 이름)가 공문서 읽기 권한을 요청했습니다.
앱에 로그인돼 있어도 여기서는 비밀번호를 다시 입력해야 합니다.</p>
<form id="f" method="post" action="/oauth/login" autocomplete="off">
<input type="hidden" name="state_id" value="${escapeHtml(stateId)}">
<input type="hidden" name="id_token" id="id_token">
<label for="email">이메일</label><input id="email" type="email" autocomplete="off" required>
<label for="password">비밀번호</label><input id="password" type="password" autocomplete="off" required>
<button class="primary" type="submit">로그인</button><div id="msg"></div>
</form>
<script type="application/json" id="mcp-config">${jsonForScript(cfg)}</script>
<script type="module" nonce="${nonce}">
import { initializeApp } from '${SDK_BASE}/firebase-app.js'
import { initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, connectAuthEmulator } from '${SDK_BASE}/firebase-auth.js'
const cfg = JSON.parse(document.getElementById('mcp-config').textContent)
const app = initializeApp(cfg.firebase, 'mcp-login')
const auth = initializeAuth(app, { persistence: inMemoryPersistence })
if (cfg.authEmulator) connectAuthEmulator(auth, cfg.authEmulator, { disableWarnings: true })
const form = document.getElementById('f')
const msg = document.getElementById('msg')
form.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  msg.textContent = ''
  const pw = document.getElementById('password')
  try {
    const cred = await signInWithEmailAndPassword(auth, document.getElementById('email').value, pw.value)
    document.getElementById('id_token').value = await cred.user.getIdToken()
    pw.value = ''
    await auth.signOut()
    form.submit()
  } catch (e) {
    pw.value = ''
    msg.textContent = '이메일 또는 비밀번호가 맞지 않습니다'
  }
})
</script>`
  sendHtml(res, 200, page('커넥터 로그인', body, nonce), securityHeaders({ nonce, connectSrc: [authConnectOrigin(env)] }))
}

/**
 * 동의 화면 (REQ-MCP-006)
 * @param {{stateId, consentToken, clientName, redirectUri, account:{name,email}, facilityName}} o
 */
const renderConsentPage = (res, { stateId, consentToken, clientName, redirectUri, account, facilityName }) => {
  const nonce = nonceOf()
  const host = new URL(redirectUri).host
  const body = `<h1>커넥터 연결 허용</h1>
<div class="warn">이 연결을 지금 직접 시작한 경우에만 허용하세요</div>
<dl>
<dt>요청한 클라이언트 (클라이언트가 스스로 밝힌 이름)</dt><dd>${escapeHtml(clientName || '이름 없는 클라이언트')}</dd>
<dt>돌아갈 주소</dt><dd>${escapeHtml(host)}</dd>
<dt>직원</dt><dd>${escapeHtml(account.name)} (${escapeHtml(account.email)})</dd>
<dt>시설</dt><dd>${escapeHtml(facilityName || '')}</dd>
<dt>권한</dt><dd>읽기 전용 — 내 권한으로 볼 수 있는 공문서만 조회합니다. 등록·수정·삭제는 할 수 없습니다.</dd>
</dl>
<form method="post" action="/oauth/consent">
<input type="hidden" name="state_id" value="${escapeHtml(stateId)}">
<input type="hidden" name="consent" value="${escapeHtml(consentToken)}">
<div class="row">
<button class="deny" type="submit" name="decision" value="deny">거부</button>
<button class="allow" type="submit" name="decision" value="allow">허용</button>
</div>
</form>`
  const redirectOrigin = new URL(redirectUri).origin
  sendHtml(res, 200, page('커넥터 연결 허용', body, nonce), securityHeaders({ nonce, formAction: [redirectOrigin] }))
}

/** 오류 화면 — 클라이언트로 돌려보낼 수 없을 때(주소 미검증 등) 또는 로그인 단계 거부 */
const renderErrorPage = (res, status, message) => {
  const nonce = nonceOf()
  const body = `<h1>연결할 수 없습니다</h1><p>${escapeHtml(message)}</p><p class="muted">이 창을 닫고 Claude 에서 다시 연결을 시작하세요.</p>`
  sendHtml(res, status, page('연결할 수 없습니다', body, nonce), securityHeaders({ nonce }))
}

module.exports = { renderLoginPage, renderConsentPage, renderErrorPage, securityHeaders, FIREBASE_SDK_VERSION }
