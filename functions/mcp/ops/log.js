// 구조화 로그 — 도구 호출 한 번에 한 줄 JSON (REQ-MCP-025, AC-MCP-025(1)).
// 감사 기록과 같은 항목을 남기되, 검색어는 원문 대신 **길이만** 남긴다(감사에는 100자까지 원문). 본문·제목·토큰·비밀번호는 어느 쪽에도 없다.
'use strict'

const defaultLog = (o) => console.log(JSON.stringify(o))

/** 감사용 인자 요약 → 로그용 인자 요약: query 를 queryLength 로 바꾼다 */
const logArgs = (argsSummary = {}) => {
  const out = {}
  for (const [k, v] of Object.entries(argsSummary)) {
    if (k === 'query') out.queryLength = typeof v === 'string' ? v.length : 0
    else out[k] = v
  }
  return out
}

/**
 * 감사 항목 → 로그 한 줄.
 * @param {object} entry ops/audit 가 만든 항목 (queryLength 는 잘리기 전 원래 길이)
 * @param {number} atMs
 */
const toLogEntry = (entry, atMs) => {
  const { queryLength, ...rest } = entry
  const argsSummary = logArgs(entry.argsSummary)
  if (Number.isInteger(queryLength)) argsSummary.queryLength = queryLength
  return { ...rest, argsSummary, at: new Date(atMs).toISOString() }
}

module.exports = { defaultLog, logArgs, toLogEntry }
