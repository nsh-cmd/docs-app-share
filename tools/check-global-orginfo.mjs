#!/usr/bin/env node
/**
 * 전역 settings/orgInfo 쓰기 검사 (C5 재발 방지).
 *
 * 왜 스크립트인가: 전역 `settings/orgInfo` 는 로그인 전에도 읽혀야 하는 문서라 규칙이 `allow read: if true` 다
 * (초기설정 완료 여부 판정 — store/settings.loadSettings, main.js). 그런데 초기 설치 마법사(SetupWizard.vue)가
 * 여기에 Slack 웹훅·Apps Script 주소·드라이브 폴더 ID 를 함께 쓰면, **인터넷의 누구나** 그 값을 읽을 수 있다.
 * 화면 코드 한 줄로 다시 생기는 실수라 기계가 본다.
 *
 * 하는 일: src/ 의 모든 .vue·.js 를 구문 분석해 `setDoc|updateDoc(doc(<db>, 'settings', 'orgInfo'), {…})` 를 찾고,
 * 그 객체의 키가 허용 목록(공개돼도 되는 부트스트랩 값)뿐인지 확인한다. 객체가 리터럴이 아니거나(변수·펼침 `...`)
 * 계산된 키면 확인할 수 없으므로 실패로 본다.
 *
 * 사용법: node tools/check-global-orginfo.mjs   (npm test 에 포함)
 * 종료코드 0 = 위반 없음 / 1 = 위반 있음
 */

import fs from 'fs'
import path from 'path'
import { parse as parseSfc } from '@vue/compiler-sfc'
import { parse as parseJs } from '@babel/parser'

// 공개돼도 되는 값만 — 비밀값·연동 주소(웹훅·토큰·Apps Script·드라이브 폴더)는 시설 설정(facilities/{id}/settings/orgInfo)에
const ALLOWED = new Set(['name', 'facilityType', 'isInitialized', 'initializedAt'])
const WRITERS = new Set(['setDoc', 'updateDoc'])

const files = []
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (/\.(vue|js)$/.test(e.name)) files.push(p)
  }
}
walk('src')

const scriptsOf = (file) => {
  const src = fs.readFileSync(file, 'utf8')
  if (!file.endsWith('.vue')) return [{ code: src, offset: 0 }]
  const { descriptor } = parseSfc(src, { filename: file })
  // offset: <script> 블록 시작 줄 — 보고하는 줄 번호를 파일 기준으로 맞춘다
  return [descriptor.script, descriptor.scriptSetup].filter(Boolean)
    .map(b => ({ code: b.content, offset: b.loc.start.line - 1 }))
}

const isStr = (n, v) => n && n.type === 'StringLiteral' && n.value === v
const isGlobalOrgInfoRef = (n) =>
  n && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'doc' &&
  n.arguments.length === 3 && isStr(n.arguments[1], 'settings') && isStr(n.arguments[2], 'orgInfo')

const visit = (node, fn) => {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(n => visit(n, fn)); return }
  if (typeof node.type === 'string') fn(node)
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k.endsWith('Comments')) continue
    visit(node[k], fn)
  }
}

const violations = []
let writes = 0
for (const file of files) {
  for (const { code, offset } of scriptsOf(file)) {
    let ast
    try { ast = parseJs(code, { sourceType: 'module', plugins: ['typescript'] }) } catch (e) {
      violations.push(`${file}: 구문 분석 실패 — ${e.message}`); continue
    }
    visit(ast, (n) => {
      if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier' || !WRITERS.has(n.callee.name)) return
      if (!isGlobalOrgInfoRef(n.arguments[0])) return
      writes++
      const line = (n.loc?.start.line || 0) + offset
      const obj = n.arguments[1]
      if (!obj || obj.type !== 'ObjectExpression') {
        violations.push(`${file}:${line} ${n.callee.name} 전역 orgInfo — 객체 리터럴이 아니라 키를 확인할 수 없음`); return
      }
      for (const p of obj.properties) {
        if (p.type !== 'ObjectProperty' || p.computed) {
          violations.push(`${file}:${line} 전역 orgInfo — 펼침(...)·계산된 키는 확인할 수 없음`); continue
        }
        const key = p.key.type === 'Identifier' ? p.key.name : p.key.value
        if (!ALLOWED.has(key)) violations.push(`${file}:${line} 전역 orgInfo 에 '${key}' — 로그인 없이 공개되는 문서다. 시설 설정(settingsDocRef)에 쓸 것`)
      }
    })
  }
}

if (violations.length) {
  console.error(`❌ 전역 settings/orgInfo 쓰기 위반 ${violations.length}건 (허용 키: ${[...ALLOWED].join(', ')})`)
  violations.forEach(v => console.error('  · ' + v))
  process.exit(1)
}
console.log(`✅ 전역 settings/orgInfo 쓰기 ${writes}곳 — 공개 허용 키만 씀 (${[...ALLOWED].join(', ')})`)
