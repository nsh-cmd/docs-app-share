// 붙임 크기 한도 검사 — 저장소 규칙(storage.rules upload/·portal/ 의 30MB)과 화면의 한도가 같은지,
// 한도를 넘는 파일에 원인이 담긴 안내가 나가는지 본다.
// 사용법: node tools/check-upload-limit.mjs   (npm test 에 포함)
//
// 배경: 사진이 많은 한글 파일(30MB 이상)을 붙여 상신하면 저장소 규칙이 거부해
//   "storage/unauthorized — User does not have permission"만 떴다. 권한 문제처럼 보여 원인을 알 수 없었다.
import fs from 'fs'
import './lib/src-import.mjs'

const { UPLOAD_MAX_BYTES, UPLOAD_LIMIT_LABEL, oversizeMessage, explainUploadError, splitBySize } = await import('../src/utils/uploadLimit.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}
const MB = 1024 * 1024
const file = (name, size) => ({ name, size })

// ── 한도 = 저장소 규칙의 값 (규칙을 고치면 이 검사가 어긋남을 알린다) ──
const rules = fs.readFileSync(new URL('../storage.rules', import.meta.url), 'utf8')
const limits = [...rules.matchAll(/request\.resource\.size < (\d+) \* 1024 \* 1024/g)].map(m => Number(m[1]) * MB)
expect('L1 storage.rules 의 크기 한도가 2곳(portal·upload) 있다', limits.length, 2)
expect('L2 화면 한도 = 규칙 한도 (모든 곳)', limits.every(v => v === UPLOAD_MAX_BYTES), true)
expect('L3 한도는 30MB', UPLOAD_MAX_BYTES, 30 * MB)

// ── 판정: 규칙은 "작다(<)"만 통과시킨다 → 정확히 30MB 도 거부 ──
expect('S1 29.9MB → 통과(안내 없음)', oversizeMessage(file('a.pdf', 30 * MB - 1)), '')
expect('S2 정확히 30MB → 거부 (규칙이 < 라서)', !!oversizeMessage(file('a.pdf', 30 * MB)), true)
expect('S3 크기 정보 없음 → 판정하지 않음', oversizeMessage(file('a.pdf', undefined)), '')
expect('S4 파일 없음 → 판정하지 않음', oversizeMessage(null), '')
expect('S5 안내 문구 — 파일 이름·크기·해결 방법',
  oversizeMessage(file('고정자산 폐기사진(가스보일러).hwp', 45.25 * MB)),
  "붙임 '고정자산 폐기사진(가스보일러).hwp'(45.3MB)이 30MB를 넘어 올릴 수 없어요. 사진을 줄이거나 PDF로 바꾸거나 나눠서 올려 주세요.")

// ── 업로드 오류 풀이: 큰 파일의 storage/unauthorized 는 크기 때문이다 ──
const unauth = { code: 'storage/unauthorized', message: 'Firebase Storage: User does not have permission' }
const big = file('큰파일.hwp', 31 * MB)
const small = file('작은파일.hwp', 1 * MB)
expect('E1 큰 파일 + storage/unauthorized → 크기 안내', explainUploadError(unauth, big), oversizeMessage(big))
expect('E2 작은 파일 + storage/unauthorized → 원래 오류 그대로(크기 탓이 아니다)', explainUploadError(unauth, small), null)
// E3 — 원래는 retry-limit-exceeded 로 시험했지만 v2.1.63 부터 그 코드는 네트워크 안내로 바뀐다(N1). 같은 뜻(풀이 대상 아님)을 취소 코드로 본다.
expect('E3 큰 파일 + 풀이 대상이 아닌 오류(취소) → 원래 오류 그대로', explainUploadError({ code: 'storage/canceled' }, big), null)
expect('E4 오류 없음 → null', explainUploadError(null, big), null)

// ── 네트워크 끊김 (v2.1.63) ──
//   "Firebase Storage: Max retry time for operation exceeded (storage/retry-limit-exceeded)" 영어 원문만 떠서 원인을 알 수 없었다.
//   저장소 SDK 가 재시도 시간을 다 써 버린 것 = 연결이 불안정해 파일을 끝까지 못 보냈다는 뜻이다.
const netMsg = (name) => `인터넷 연결이 불안정해 붙임 '${name}'을 다 보내지 못했어요. 연결을 확인하고 다시 시도해 주세요.`
const retry = { code: 'storage/retry-limit-exceeded', message: 'Firebase Storage: Max retry time for operation exceeded, please try again. (storage/retry-limit-exceeded)' }
expect('N1 retry-limit-exceeded → 연결 안내(파일 이름)', explainUploadError(retry, small), netMsg('작은파일.hwp'))
expect('N2 안내에 영어 원문·코드가 없다', /Firebase|storage\//.test(explainUploadError(retry, small)), false)
expect('N3 storage/unknown + 오프라인 → 연결 안내', explainUploadError({ code: 'storage/unknown' }, small, { online: false }), netMsg('작은파일.hwp'))
expect('N4 storage/unknown + 온라인 → 원래 오류 그대로(연결 탓이라 단정하지 않는다)', explainUploadError({ code: 'storage/unknown' }, small, { online: true }), null)
expect('N5 storage/canceled → 원래 오류 그대로', explainUploadError({ code: 'storage/canceled' }, small), null)
expect('N6 파일 정보 없음 + retry-limit → 이름 없이 연결 안내', explainUploadError(retry, null), '인터넷 연결이 불안정해 붙임을 다 보내지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
expect('N7 작은 파일 unauthorized 는 여전히 null (기존 동작 유지)', explainUploadError(unauth, small, { online: false }), null)

// ── 고를 때 거절: 한도 이상은 목록에 아예 들어가지 않는다 ──
{
  const { accepted, rejected } = splitBySize([small, big, file('딱30.pdf', 30 * MB)])
  expect('P1 고른 3개 중 작은 것 1개만 받아들임', accepted.map(f => f.name), ['작은파일.hwp'])
  expect('P2 거절 2개 — 이름·크기가 담긴 안내', rejected, [oversizeMessage(big), oversizeMessage(file('딱30.pdf', 30 * MB))])
  expect('P3 빈 목록', splitBySize([]), { accepted: [], rejected: [] })
}
expect('P4 한도 표시 문구', UPLOAD_LIMIT_LABEL, '파일당 최대 30MB')

// ── 붙임을 고르는 모든 화면이 같은 상수로 거르고 한도를 보여 주는가 (uploadViaFunction 으로 올리는 화면 전부) ──
//   화면마다 따로 둔 한도(옛 10MB — callable 본문 한계 시절 값)가 남으면 화면과 규칙이 다시 어긋난다.
const PICKERS = ['src/components/forms/AttachmentPicker.vue', 'src/views/docs/Receive.vue', 'src/components/DocDetailModal.vue']
for (const p of PICKERS) {
  const src = fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8')
  expect(`V1 ${p} — 공용 한도 함수로 거른다`, /splitBySize\(/.test(src), true)
  expect(`V2 ${p} — 고르는 곳 옆에 한도 표시`, /UPLOAD_LIMIT_LABEL/.test(src.split('<script')[0]), true)
  expect(`V3 ${p} — 화면 자체 크기 한도 없음`, /MAX_FILE_SIZE|10MB/.test(src), false)
}

if (failures.length) {
  console.error(`❌ 붙임 크기 한도 검사 실패 ${failures.length}/${count}건`)
  failures.forEach(f => console.error('  · ' + f))
  process.exit(1)
}
console.log(`✅ 붙임 크기 한도 ${count}개 기대대로 (storage.rules 30MB 와 같음)`)
