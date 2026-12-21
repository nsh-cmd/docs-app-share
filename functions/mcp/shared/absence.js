// 실효 부재 판정 — 앱 src/utils/docUtils.js isEffectivelyAbsent 의 이식본 (대결 기능의 단일 판정)
'use strict'
const { kstDateStr } = require('./kstDate')

// @MX:NOTE: [AUTO] "오늘"을 한국 날짜(+09:00 고정)로 계산한다 — Cloud Functions 는 UTC 라 앱(브라우저 로컬=한국)
//   방식을 그대로 옮기면 종료일 다음 날 09시까지 부재가 이어져, 대결자에게 비공개 문서가 9시간 더 보인다.
//   앱과 같은 결과인지는 tools/mcp-connector/check-parity.mjs 가 TZ=UTC·Asia/Seoul 로 대조한다.

/**
 * 지금 실제로 부재 중인지. absentUntil(YYYY-MM-DD) 당일까지 부재, 다음 날 00:00 KST 부터 해제. 종료일이 없으면 무기한 부재.
 * @param {object} userProfile users/{uid} 데이터
 * @param {number|Date} [now] 기준 시각(주입용, 생략하면 지금)
 */
const isEffectivelyAbsent = (userProfile, now) => {
  if (!userProfile?.isAbsent) return false
  if (!userProfile.absentUntil) return true
  return kstDateStr(now) <= userProfile.absentUntil
}

/**
 * 대결 판정용 프로필 맵 — 앱 MyDocs.vue collectApprovalDocs 와 같은 모양 { email: { isAbsent, delegateEmail } }.
 * @param {object[]} users 같은 시설 users 문서 데이터
 * @param {number|Date} [now]
 */
const buildProfileMap = (users, now) => {
  const map = {}
  for (const u of users || []) {
    if (u?.email) map[u.email] = { isAbsent: isEffectivelyAbsent(u, now), delegateEmail: u.delegateEmail || '' }
  }
  return map
}

module.exports = { isEffectivelyAbsent, buildProfileMap }
