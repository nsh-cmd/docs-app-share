// 붙임 한 개의 크기 한도 — storage.rules 의 upload/·portal/ 한도(request.resource.size < 30MB)와 반드시 같은 값.
// 규칙은 한도를 넘는 파일을 "권한 없음(storage/unauthorized)"으로만 거부해 사용자가 원인을 알 수 없었다
// (2026-10-26 사진이 많은 한글 파일 상신 실패). 그래서 고르는 순간과 올리기 직전에 화면이 먼저 걸러 이유를 알린다.
// 규칙의 숫자를 바꾸면 이 값도 바꿔야 한다 — tools/check-upload-limit.mjs(npm test)가 두 값이 어긋나면 실패한다.
// 파이어베이스 설정에 의존하지 않는다(검사에서 그대로 불러 쓴다).
export const UPLOAD_MAX_BYTES = 30 * 1024 * 1024

const LIMIT_MB = UPLOAD_MAX_BYTES / (1024 * 1024)
// 붙임을 고르는 모든 곳(기안 붙임·접수·문서 상세의 첨부 추가) 옆에 이 문구를 그대로 보여 준다 — 한도를 미리 알게
export const UPLOAD_LIMIT_LABEL = `파일당 최대 ${LIMIT_MB}MB`

const mb = (bytes) => (bytes / (1024 * 1024)).toFixed(1)

/** 고른 파일 목록을 받아들일 것과 거절할 것(안내 문구)으로 나눈다 — 거절한 파일은 목록에 아예 넣지 않는다 */
export const splitBySize = (files) => {
  const accepted = []
  const rejected = []
  for (const f of files || []) {
    const msg = oversizeMessage(f)
    if (msg) rejected.push(msg); else accepted.push(f)
  }
  return { accepted, rejected }
}

/** 한도를 넘는 파일이면 안내 문구, 아니면 '' (크기 정보가 없으면 판정하지 않는다). 규칙이 "<" 라서 정확히 30MB 도 거부다. */
export const oversizeMessage = (file) => {
  if (!file || typeof file.size !== 'number' || file.size < UPLOAD_MAX_BYTES) return ''
  return `붙임 '${file.name}'(${mb(file.size)}MB)이 ${LIMIT_MB}MB를 넘어 올릴 수 없어요. 사진을 줄이거나 PDF로 바꾸거나 나눠서 올려 주세요.`
}

/** 연결이 불안정해 끝까지 못 보냈을 때의 안내 (v2.1.63 — 영어 원문 "Max retry time for operation exceeded" 대신) */
const networkMessage = (file) => file?.name
  ? `인터넷 연결이 불안정해 붙임 '${file.name}'을 다 보내지 못했어요. 연결을 확인하고 다시 시도해 주세요.`
  : '인터넷 연결이 불안정해 붙임을 다 보내지 못했어요. 연결을 확인하고 다시 시도해 주세요.'

/**
 * 업로드 오류를 사람이 알 수 있는 말로. 해당 없으면 null(원래 오류 그대로).
 *  · storage/unauthorized + 한도 넘는 파일 → 크기 안내 (규칙이 크기를 "권한 없음"으로만 거부한다)
 *  · storage/retry-limit-exceeded → 연결 안내 (SDK 가 재시도 시간을 다 씀 = 연결이 끊기거나 너무 느림)
 *  · storage/unknown + 오프라인 → 연결 안내 (온라인이면 원인을 단정하지 않는다)
 * @param {{ online?: boolean }} [env] 시험용 — 생략하면 브라우저의 navigator.onLine 을 본다
 */
export const explainUploadError = (err, file, env) => {
  const code = err?.code
  if (code === 'storage/unauthorized') return oversizeMessage(file) || null
  if (code === 'storage/retry-limit-exceeded') return networkMessage(file)
  if (code === 'storage/unknown') {
    const online = env && typeof env.online === 'boolean'
      ? env.online
      : (typeof navigator === 'undefined' || navigator.onLine !== false)
    return online ? null : networkMessage(file)
  }
  return null
}
