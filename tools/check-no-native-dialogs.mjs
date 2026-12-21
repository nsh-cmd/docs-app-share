#!/usr/bin/env node
/**
 * 브라우저 기본 대화상자(alert·confirm·prompt) 사용 금지 검사.
 *
 * 왜 스크립트인가: "시스템 경고창 쓰지 말라"는 규칙이 **사람의 기억에만** 있어서 세 번 재발했다.
 * 규칙을 지키는 주체를 기억에서 기계로 옮긴다 — 새 코드가 규칙을 어기면 여기서 즉시 걸린다.
 *
 * 사용법: node tools/check-no-native-dialogs.mjs
 * 종료코드 0 = 위반 없음 / 1 = 위반 있음 (목록 출력)
 *
 * 대신 쓸 것: src/composables/useDialog.js 의 showAlert · showConfirm · showPrompt
 */

import fs from 'fs'
import path from 'path'

const SRC = path.resolve('src')

// showAlert(·showConfirm( 등은 걸리지 않아야 한다 → 앞 글자가 단어문자·점이면 제외.
// window.alert( 같은 형태는 걸려야 한다 → 'window.' 는 따로 잡는다.
const BARE = /(^|[^\w.])(alert|confirm|prompt)\s*\(/
const WINDOWED = /window\s*\.\s*(alert|confirm|prompt)\s*\(/

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? walk(p) : (/\.(vue|js|ts)$/.test(e.name) ? [p] : [])
})

const violations = []
for (const file of walk(SRC)) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)
  lines.forEach((line, i) => {
    // 주석 줄은 건너뛴다 (설명에서 이름을 언급할 수 있다)
    const t = line.trim()
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return
    if (BARE.test(line) || WINDOWED.test(line)) {
      violations.push(`${path.relative('.', file)}:${i + 1}  ${t.slice(0, 100)}`)
    }
  })
}

if (violations.length > 0) {
  console.error(`\n❌ 브라우저 기본 대화상자 ${violations.length}건 발견 — 앱 모달로 바꿔 주세요.`)
  console.error('   (src/composables/useDialog.js 의 showAlert / showConfirm / showPrompt 사용)\n')
  violations.forEach(v => console.error('   ' + v))
  console.error('')
  process.exit(1)
}
console.log('✅ 브라우저 기본 대화상자 없음 (전부 앱 모달)')
