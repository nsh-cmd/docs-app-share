// 외부 부품(firebase) 버전 짝 검사 — 알림 파일 버전 일치 · 서버 안내문 끝 번호 떼기 · 호출 창구 단일화.
// 사용법: node tools/check-firebase-compat.mjs   (npm test 에 포함)
import fs from 'fs'
import path from 'path'
import './lib/src-import.mjs'

const { stripHttpStatus } = await import('../src/utils/serverCall.js')
const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}

const config = fs.readFileSync('vite.config.js', 'utf8')
expect('알림 파일 버전은 설치된 firebase 를 따른다 (vite.config.js 에 숫자를 박지 않는다)',
  [...config.matchAll(/firebasejs\/([^/]+)\//g)].map(m => m[1]), ['${firebaseVersion}', '${firebaseVersion}'])

expect('안내문 끝 번호를 뗀다', stripHttpStatus('드라이브 연결이 끊겼습니다. [400]'), '드라이브 연결이 끊겼습니다.')
expect('안내문 속 대괄호는 남긴다', stripHttpStatus('관리자에게 [설정 > 드라이브 연결]을 요청해 주세요. [400]'),
  '관리자에게 [설정 > 드라이브 연결]을 요청해 주세요.')
expect('번호가 없으면 그대로', stripHttpStatus('다시 눌러 주세요. [계정 연결]'), '다시 눌러 주세요. [계정 연결]')
expect('빈 값', stripHttpStatus(undefined), '')

const direct = []
const walk = (dir) => {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name)
    if (d.isDirectory()) walk(p)
    else if (/\.(js|vue)$/.test(d.name) && d.name !== 'serverCall.js' &&
      /['"]firebase\/functions['"]/.test(fs.readFileSync(p, 'utf8'))) direct.push(p)
  }
}
walk('src')
expect('firebase/functions 를 직접 부르는 화면 코드 없음 (serverCall.js 만)', direct, [])

// 구글 부품(googleapis)은 읽기만 해도 기본 메모리(256MiB)를 넘긴다 — 쓰는 함수는 모두 512MiB 여야 한다
const blocks = fs.readFileSync('functions/index.js', 'utf8').split(/^(?=exports\.)/m).slice(1)
const google = blocks.filter(b => /\b(driveFor|oauthClient|loadGoogle)\(/.test(b))
expect('구글 부품을 쓰는 함수를 찾았다', google.length >= 5, true)
expect('구글 부품을 쓰는 함수는 메모리 512MiB', google
  .filter(b => !/memory: '512MiB'/.test(b.split('\n')[0])).map(b => b.match(/^exports\.(\w+)/)[1]), [])

if (failures.length) {
  console.error(`✗ firebase 버전 짝 검사 실패 ${failures.length}건\n` + failures.map(f => '  · ' + f).join('\n'))
  process.exit(1)
}
console.log(`✓ firebase 버전 짝 검사 ${count}건 통과 (알림 파일 버전·안내문 번호 떼기·호출 창구)`)
