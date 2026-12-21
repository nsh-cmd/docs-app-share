// 로컬(한국) 날짜·일시 문자열 도우미 (W6 · ER-029)
//
// ⛔ "오늘·지금"을 `new Date().toISOString().slice(0, 10|16)` 로 만들지 말 것 — 그것은 **UTC** 벽시계다.
//    한국(UTC+9)에서는 접수 기본 시각이 9시간 이르게 찍히고, 00:00~09:00 의 "오늘"이 전날이 된다
//    (포털 접수번호 날짜가 전날로 매겨지고, 부재 종료일 다음 날 09시까지 부재가 이어졌다).
// 시설은 한국에서 운영하므로 브라우저 로컬 시각 = 한국 시각이다. 그래서 오프셋(+9)을 박지 않고
//    로컬 getter(getFullYear·getMonth·getDate·getHours·getMinutes)로 만든다 — 해외 출장 중 접속하면
//    그 나라 날짜가 되지만, 그 경우에도 화면에 보이는 시계와 일치한다(사용자가 고친 값과 어긋나지 않음).
// 검사: tools/check-kst-date.mjs (npm test) — TZ=Asia/Seoul 고정, 새벽·자정·새해 시각.
//
// 순수 함수다(파이어베이스 의존 없음) — node 검사에서 그대로 불러 쓴다.

const pad2 = (n) => String(n).padStart(2, '0')

/** 로컬 날짜 'YYYY-MM-DD' (date 입력의 값·min, 날짜 비교용) */
export const localDateStr = (d = new Date()) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`

/** 로컬 일시 'YYYY-MM-DDTHH:mm' (datetime-local 입력의 값, 접수번호 날짜 원천) */
export const localDateTimeStr = (d = new Date()) =>
  `${localDateStr(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
