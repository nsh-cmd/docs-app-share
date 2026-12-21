// MCP 서버 — 읽기 전용 도구 6종을 상태 없는 Streamable HTTP(JSON 응답)로 연다 (SPEC-MCP-CONNECTOR-001 M5, REQ-MCP-014·015·024·025).
//
// 요청 하나마다 서버 하나·전송 하나를 새로 만들고 끝나면 닫는다(sessionIdGenerator 없음 → 세션 상태가 남지 않는다).
// 이 처리기 앞에서 http.js 가 Bearer 토큰 확인과 매 호출 자격 재확인을 이미 마쳤다 — ctx.account 는 재확인한 계정이다.
// 도구 실행 순서: 호출 한도(uid 10분 60회) → 도구 찾기 → 실행(그 직원의 ID 토큰으로 읽기) → 감사 한 줄 + 로그 한 줄.
// SDK 는 처음 요청 때 불러온다(OAuth 경로만 쓰는 콜드 스타트를 가볍게).
'use strict'
const { hitToolRateLimit, TOOL_LIMIT_DEFAULT } = require('./ops/rateLimit')
const { createToolAuditor } = require('./ops/audit')
const { defaultLog } = require('./ops/log')
const { ToolArgError, collectDocIds } = require('./tools/common')

const TOOLS = [
  require('./tools/searchDocuments'),
  require('./tools/getDocument'),
  require('./tools/approvalInbox'),
  require('./tools/register'),
  require('./tools/numberGaps'),
  require('./tools/retentionExpiry')
]
const BY_NAME = Object.fromEntries(TOOLS.map(t => [t.name, t]))
const SERVER_INFO = Object.freeze({ name: 'facility-docs', version: '1.0.0' })
const BODY_MAX = 64 * 1024
const FORWARD_HEADERS = ['accept', 'content-type', 'mcp-protocol-version']

// @MX:ANCHOR: [AUTO] 도구 등록표 — tools/list 가 내보내는 6개와 tools/call 이 실행하는 6개가 이 한 목록에서 나온다
// @MX:REASON: 모든 도구에 읽기 전용·비파괴·닫힌 세계 표시를 붙이는 유일한 곳이다(AC-MCP-014). 도구를 다른 경로로 등록하면 표시와 감사·한도가 빠진다
const TOOL_DEFINITIONS = TOOLS.map(t => Object.freeze({
  name: t.name,
  title: t.title,
  description: t.description,
  inputSchema: t.inputSchema,
  annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}))

const textResult = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }], structuredContent: obj })
const errorResult = (message) => ({ content: [{ type: 'text', text: message }], isError: true })

/**
 * 도구 호출 하나 — 한도·실행·감사.
 * @param {string} name
 * @param {object} args
 * @param {{account:object, store:object, reader:object, tokenProvider:object, now:()=>number, limits?:object}} ctx
 * @param {Function} audit createToolAuditor 결과
 */
const callTool = async (name, args, ctx, audit) => {
  const { account } = ctx
  const rl = await hitToolRateLimit(ctx.store, account.uid, ctx.limits?.toolPerUidPer10Min ?? TOOL_LIMIT_DEFAULT)
  if (!rl.allowed) {
    await audit({ account, name, args, outcome: 'denied', denyReason: 'tool_rate_limited' })
    return errorResult(`도구 호출 한도(10분 60회)를 넘었습니다. ${rl.retryAfterSec}초 뒤 다시 시도하세요.`)
  }
  const tool = BY_NAME[name]
  if (!tool) {
    await audit({ account, name, args, outcome: 'error', denyReason: 'unknown_tool' })
    return errorResult('알 수 없는 도구입니다.')
  }
  // @MX:WARN: [AUTO] 하위 읽기는 이 호출의 직원 ID 토큰으로만 — 토큰 받기를 호출 밖(모듈·서버 수준)으로 옮기면 동시 호출끼리 토큰이 섞인다
  // @MX:REASON: 보안 규칙이 곧 권한 경계다(REQ-MCP-015). 다른 직원의 토큰으로 읽으면 그 직원이 볼 수 있는 문서가 샌다(AC-MCP-015(3))
  const toolCtx = {
    account,
    reader: ctx.reader,
    now: ctx.now,
    getIdToken: () => ctx.tokenProvider.getIdToken(account.uid, account.email)
  }
  try {
    const result = await tool.run(args || {}, toolCtx)
    if (result && result.allowed === false) {
      await audit({ account, name, args, outcome: 'denied', denyReason: 'no_permission' })
      return textResult(result)
    }
    await audit({ account, name, args, outcome: 'ok', returnedDocIds: collectDocIds(result) })
    return textResult(result)
  } catch (err) {
    if (err instanceof ToolArgError) {
      await audit({ account, name, args, outcome: 'error', denyReason: 'invalid_argument' })
      return errorResult(err.message)
    }
    await audit({ account, name, args, outcome: 'error', denyReason: 'internal' })
    return errorResult('도구를 실행하지 못했습니다. 잠시 뒤 다시 시도하세요.')
  }
}

/** 본문 → { value } | { tooLarge } | { invalid } — Express 가 미리 풀어 둔 본문(Cloud Functions)은 그대로 쓴다 */
const readJsonBody = async (req) => {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return { value: req.body }
  let text
  if (Buffer.isBuffer(req.rawBody)) {
    if (req.rawBody.length > BODY_MAX) return { tooLarge: true }
    text = req.rawBody.toString('utf8')
  } else {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > BODY_MAX) return { tooLarge: true }
      chunks.push(chunk)
    }
    text = Buffer.concat(chunks).toString('utf8')
  }
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' ? { value: v } : { invalid: true }
  } catch {
    return { invalid: true }
  }
}

const sendRpcError = (res, status, code, message) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }))
}

/**
 * /mcp 요청 하나 (http.js 가 토큰 확인·자격 재확인을 마친 뒤 부른다).
 * @param {import('http').IncomingMessage} req node http 또는 Express 요청
 * @param {import('http').ServerResponse} res
 * @param {{account:object, store:object, reader:object, tokenProvider:object, now?:()=>number, log?:Function, limits?:object}} ctx
 */
const handleMcpRequest = async (req, res, ctx) => {
  const method = String(req.method || 'GET').toUpperCase()
  if (method !== 'POST') {
    // 상태 없는 서버 — 서버가 먼저 보내는 SSE 스트림(GET)·세션 끝내기(DELETE)는 없다
    res.setHeader('Allow', 'POST')
    return sendRpcError(res, 405, -32000, 'Method not allowed')
  }
  const body = await readJsonBody(req)
  if (body.tooLarge) return sendRpcError(res, 413, -32600, 'Request too large')
  if (body.invalid) return sendRpcError(res, 400, -32700, 'Parse error')

  const { Server } = require('@modelcontextprotocol/sdk/server/index.js')
  const { WebStandardStreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js')
  const { ListToolsRequestSchema, CallToolRequestSchema } = require('@modelcontextprotocol/sdk/types.js')

  const full = { now: Date.now, log: defaultLog, ...ctx }
  const audit = createToolAuditor({ store: full.store, log: full.log, now: full.now })
  const server = new Server(SERVER_INFO, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOL_DEFINITIONS }))
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    callTool(request.params.name, request.params.arguments || {}, full, audit))
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  try {
    await server.connect(transport)
    const headers = new Headers()
    for (const h of FORWARD_HEADERS) {
      const v = req.headers[h]
      if (typeof v === 'string') headers.set(h, v)
    }
    const response = await transport.handleRequest(new Request('http://local/mcp', { method: 'POST', headers }), { parsedBody: body.value })
    res.statusCode = response.status
    response.headers.forEach((v, k) => res.setHeader(k, v))
    res.end(await response.text())
  } finally {
    await server.close().catch(() => {})
  }
}

module.exports = { handleMcpRequest, callTool, TOOL_DEFINITIONS, TOOLS }
