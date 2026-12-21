// 한국 날짜 도우미 — 커넥터(Cloud Functions, UTC 런타임)용.
//
// 앱(src/utils/kstDate.js)은 브라우저 로컬 시각 = 한국 시각이라 로컬 getter 를 쓴다. 서버는 UTC 라서 그대로 옮기면
// 00:00~09:00 KST 의 "오늘"이 전날이 된다. 그래서 여기서는 +09:00 을 고정으로 더해 UTC getter 로 읽는다.
// 한국은 서머타임이 없으므로 고정 오프셋이 언제나 맞다. 시계(now)는 인자로 주입한다(시험에서 실제 대기 없이 경계 시각을 재현).
'use strict'

const KST_OFFSET_MS = 9 * 3600 * 1000
const DAY_MS = 24 * 3600 * 1000
const pad2 = (n) => String(n).padStart(2, '0')

const toMs = (now) => (now instanceof Date ? now.getTime() : (now == null ? Date.now() : Number(now)))

/** 한국 날짜 'YYYY-MM-DD' (now: 밀리초·Date, 생략하면 지금) */
const kstDateStr = (now) => {
  const d = new Date(toMs(now) + KST_OFFSET_MS)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

/** 한국 날짜 'YYYY-MM-DD' 의 자정(00:00 KST) 시각 */
const kstMidnight = (dateStr) => new Date(`${dateStr}T00:00:00+09:00`)

/** 한국 날짜 기준 n일 전 날짜 'YYYY-MM-DD' (검색 기본 기간의 하한 등) */
const kstDaysBefore = (n, now) => kstDateStr(kstMidnight(kstDateStr(now)).getTime() - n * DAY_MS)

module.exports = { KST_OFFSET_MS, kstDateStr, kstMidnight, kstDaysBefore }
