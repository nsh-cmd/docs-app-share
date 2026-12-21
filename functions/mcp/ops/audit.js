// 도구 감사 기록 — 도구 호출 한 번에 서버 전용 컬렉션 mcpAuditLog 한 줄 + 구조화 로그 한 줄 (REQ-MCP-024·025, AC-MCP-024(5)).
//
// 항목: { at, expireAt(=at+1년), uid, email, facilityId, kind:'tool', name, argsSummary, returnedDocIds, outcome, denyReason }
//   at·expireAt 은 oauth/store.writeAudit 가 붙인다(OAuth 감사와 같은 약속).
// argsSummary 는 도구 입력 정의에 있는 이름만, 글자는 100자까지. 검색어 원문은 감사에만(100자), 로그에는 길이만(ops/log).
// 감사 쓰기가 실패해도 도구 응답은 막지 않는다 — 실패를 로그로 남긴다.
'use strict'
const { defaultLog, toLogEntry } = require('./log')

const ARG_TEXT_MAX = 100
const NAME_MAX = 64
const RETURNED_IDS_MAX = 200
const ARG_KEYS = ['query', 'dateFrom', 'dateTo', 'docType', 'id', 'register', 'year', 'series', 'cumulative']

/** 인자 요약 — 알려진 이름의 짧은 값만 (객체·배열은 남기지 않는다) */
const summarizeArgs = (args) => {
  const out = {}
  if (!args || typeof args !== 'object') return out
  for (const k of ARG_KEYS) {
    const v = args[k]
    if (typeof v === 'string') out[k] = v.slice(0, ARG_TEXT_MAX)
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v
  }
  return out
}

const safeName = (name) => (typeof name === 'string' ? name.slice(0, NAME_MAX) : '')

/**
 * @param {{store:{writeAudit:Function}, log?:Function, now?:()=>number}} deps
 * @returns {(e:{account:object, name:string, args:object, outcome:'ok'|'denied'|'error', denyReason?:string, returnedDocIds?:string[]})=>Promise<void>}
 */
const createToolAuditor = ({ store, log = defaultLog, now = Date.now }) => async (e) => {
  const account = e.account || {}
  const entry = {
    kind: 'tool',
    name: safeName(e.name),
    uid: account.uid || null,
    email: account.email || null,
    facilityId: account.facilityId || null,
    argsSummary: summarizeArgs(e.args),
    returnedDocIds: (e.returnedDocIds || []).slice(0, RETURNED_IDS_MAX),
    outcome: e.outcome,
    denyReason: e.denyReason || null
  }
  const queryLength = typeof e.args?.query === 'string' ? e.args.query.length : undefined
  try { log(toLogEntry({ ...entry, queryLength }, now())) } catch {}
  try {
    await store.writeAudit(entry)
  } catch (err) {
    try { log({ kind: 'tool', name: 'audit_write_failed', errorCode: String(err?.code || err?.name || 'error') }) } catch {}
  }
}

module.exports = { createToolAuditor, summarizeArgs, ARG_TEXT_MAX }
