#!/usr/bin/env node
/**
 * 승인 함수(approveReview)의 "선언 범위 밖 변수 사용" 검사.
 *
 * 왜 스크립트인가: ER-028 — v2.1.42(ER-021)에서 결재선 변수 `reviewSteps` 를 트랜잭션 콜백 **안으로**
 * 옮겼는데, 승인 뒤 알림·푸시·PDF 보관 코드는 콜백 **밖에서** 그 이름을 계속 썼다.
 * 실행하면 ReferenceError 인데, 그 블록을 감싼 catch 가 콘솔 경고 한 줄로 삼켜 버려
 * 화면에는 "승인 완료"만 떴다. 빌드도 통과하고 사람 눈에도 안 보여 몇 주 동안 알림이 안 나갔다.
 * 이 실수는 사람이 읽어서는 잘 안 잡힌다 — 그래서 기계가 범위(scope)를 직접 따진다.
 *
 * 하는 일: DocDetailModal.vue 의 <script> 를 구문 분석해서, 아래 TARGETS 에 적힌 함수 안의
 * 지정 이름 참조마다 "그 참조를 감싸는 블록·함수(맨 위 모듈까지) 어딘가에 선언이 있는가"를 확인한다.
 * `a.reviewSteps` 같은 속성 이름, `{ reviewSteps: … }` 같은 객체 키는 참조가 아니므로 세지 않는다.
 *
 * 사용법: node tools/check-approve-scope.mjs   (또는 npm run check:approve-scope)
 * 종료코드 0 = 위반 없음 / 1 = 위반 있음 (목록 출력)
 *
 * 이름 추가: 트랜잭션 콜백 안에서만 선언되는 이름을 TARGETS 목록에 더 적으면 함께 검사된다.
 */

import fs from 'fs'
import { parse as parseSfc } from '@vue/compiler-sfc'
import { parse as parseJs } from '@babel/parser'

const FILE = 'src/components/DocDetailModal.vue'

// 검사할 함수 → 그 함수 안에서 "선언 범위 밖 사용"을 잡을 이름들.
// reviewSteps·fresh·snap 은 승인 트랜잭션 콜백 안에서만 선언된다.
const TARGETS = {
  approveReview: ['reviewSteps', 'fresh', 'snap'],
  // R094 — 승인 취소도 같은 틀(트랜잭션 콜백 안에서만 fresh·snap·r 선언, 밖에서는 result 만 쓴다)
  cancelApproval: ['fresh', 'snap', 'r'],
}

const SKIP_KEYS = new Set(['type', 'loc', 'start', 'end', 'range', 'extra',
  'leadingComments', 'trailingComments', 'innerComments'])
const isNode = (v) => v && typeof v === 'object' && typeof v.type === 'string'
const isFunction = (n) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod|ClassPrivateMethod)$/.test(n.type)

// 구조 분해까지 포함해 패턴이 만드는 이름들
const patternNames = (p, out = []) => {
  if (!p) return out
  switch (p.type) {
    case 'Identifier': out.push(p.name); break
    case 'ObjectPattern': p.properties.forEach(pr => patternNames(pr.type === 'RestElement' ? pr.argument : pr.value, out)); break
    case 'ArrayPattern': p.elements.forEach(e => patternNames(e, out)); break
    case 'RestElement': patternNames(p.argument, out); break
    case 'AssignmentPattern': patternNames(p.left, out); break
  }
  return out
}

// 문장 목록에 직접 선언된 이름 (let/const/var/function/class/import)
const stmtDecls = (stmts, out) => {
  for (const s of stmts) {
    const d = (s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration') && s.declaration ? s.declaration : s
    if (d.type === 'VariableDeclaration') d.declarations.forEach(x => patternNames(x.id, out))
    else if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) out.push(d.id.name)
    else if (d.type === 'ImportDeclaration') d.specifiers.forEach(sp => out.push(sp.local.name))
  }
  return out
}

// var 는 함수 단위로 끌어올려진다 — 안쪽 함수로는 들어가지 않고 모은다
const hoistedVars = (node, out = []) => {
  if (!isNode(node)) return out
  if (node.type === 'VariableDeclaration' && node.kind === 'var') node.declarations.forEach(x => patternNames(x.id, out))
  for (const k of Object.keys(node)) {
    if (SKIP_KEYS.has(k)) continue
    const v = node[k]
    for (const c of Array.isArray(v) ? v : [v]) if (isNode(c) && !isFunction(c)) hoistedVars(c, out)
  }
  return out
}

const declCache = new Map()
const declaredIn = (n) => {
  if (declCache.has(n)) return declCache.get(n)
  let names = []
  if (n.type === 'Program') names = [...stmtDecls(n.body, []), ...hoistedVars(n)]
  else if (n.type === 'BlockStatement' || n.type === 'StaticBlock') names = stmtDecls(n.body, [])
  else if (isFunction(n)) {
    n.params.forEach(p => patternNames(p.type === 'TSParameterProperty' ? p.parameter : p, names))
    if (n.id && n.type === 'FunctionExpression') names.push(n.id.name)
    names.push('arguments', ...hoistedVars(n.body))
  } else if (n.type === 'ForStatement' && n.init?.type === 'VariableDeclaration') stmtDecls([n.init], names)
  else if ((n.type === 'ForInStatement' || n.type === 'ForOfStatement') && n.left.type === 'VariableDeclaration') stmtDecls([n.left], names)
  else if (n.type === 'CatchClause' && n.param) patternNames(n.param, names)
  else if (n.type === 'SwitchStatement') n.cases.forEach(c => stmtDecls(c.consequent, names))
  else if (n.type === 'ClassExpression' && n.id) names.push(n.id.name)
  const set = new Set(names)
  declCache.set(n, set)
  return set
}

const src = fs.readFileSync(FILE, 'utf8')
const { descriptor, errors } = parseSfc(src, { filename: FILE })
if (errors.length) { console.error(`❌ ${FILE} 구문 분석 실패:`, errors[0]?.message || errors[0]); process.exit(1) }
const block = descriptor.scriptSetup || descriptor.script
if (!block) { console.error(`❌ ${FILE} 에 <script> 가 없습니다.`); process.exit(1) }
// 스크립트 내용의 1번째 줄 = <script> 태그가 있는 줄 → .vue 파일 기준 줄 번호로 바꾼다
const lineOffset = block.loc.start.line - 1
const ast = parseJs(block.content, { sourceType: 'module', plugins: ['jsx', 'typescript'] })

const violations = []
const found = new Set()

// 참조(값을 읽거나 쓰는 자리)만 따라간다. 선언 자리·속성 이름·객체 키는 건너뛴다.
const walk = (node, ancestors, target) => {
  if (!isNode(node)) return
  // 검사 대상 함수에 들어서는 순간을 기록한다: const approveReview = async (…) => { … }
  if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && TARGETS[node.id.name] && node.init && isFunction(node.init)) {
    found.add(node.id.name)
    walkPatternDefaults(node.id, [...ancestors, node], target)
    walk(node.init, [...ancestors, node], { fn: node.id.name, names: TARGETS[node.id.name] })
    return
  }
  if (node.type === 'FunctionDeclaration' && node.id && TARGETS[node.id.name]) {
    found.add(node.id.name)
    target = { fn: node.id.name, names: TARGETS[node.id.name] }
  }
  const here = [...ancestors, node]
  const w = (c) => walk(c, here, target)
  switch (node.type) {
    case 'Identifier':
      if (target && target.names.includes(node.name)) {
        const bound = [...ancestors].reverse().some(a => declaredIn(a).has(node.name))
        if (!bound) violations.push(`${FILE}:${node.loc.start.line + lineOffset} '${node.name}' — 선언 범위 밖에서 사용`)
      }
      return
    case 'VariableDeclarator': walkPatternDefaults(node.id, here, target); w(node.init); return
    case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
    case 'ObjectMethod': case 'ClassMethod': case 'ClassPrivateMethod':
      if (node.computed) w(node.key)
      node.params.forEach(p => walkPatternDefaults(p, here, target)); w(node.body); return
    case 'CatchClause': walkPatternDefaults(node.param, here, target); w(node.body); return
    case 'MemberExpression': case 'OptionalMemberExpression':
      w(node.object); if (node.computed) w(node.property); return
    case 'ObjectProperty': case 'ClassProperty': case 'ClassPrivateProperty':
      if (node.computed) w(node.key)
      w(node.value); return
    case 'LabeledStatement': w(node.body); return
    case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty':
    case 'ImportDeclaration': case 'ExportSpecifier': return
    case 'ClassDeclaration': case 'ClassExpression': w(node.superClass); w(node.body); return
  }
  for (const k of Object.keys(node)) {
    if (SKIP_KEYS.has(k)) continue
    const v = node[k]
    if (Array.isArray(v)) v.forEach(w); else w(v)
  }
}

// 선언 패턴 안에서는 이름 자체가 아니라 기본값·계산된 키만 참조다
const walkPatternDefaults = (p, ancestors, target) => {
  if (!p) return
  switch (p.type) {
    case 'ObjectPattern': p.properties.forEach(pr => {
      if (pr.type === 'RestElement') return walkPatternDefaults(pr.argument, ancestors, target)
      if (pr.computed) walk(pr.key, ancestors, target)
      walkPatternDefaults(pr.value, ancestors, target)
    }); break
    case 'ArrayPattern': p.elements.forEach(e => walkPatternDefaults(e, ancestors, target)); break
    case 'RestElement': walkPatternDefaults(p.argument, ancestors, target); break
    case 'AssignmentPattern': walkPatternDefaults(p.left, ancestors, target); walk(p.right, ancestors, target); break
  }
}

walk(ast.program, [], null)

const missing = Object.keys(TARGETS).filter(n => !found.has(n))
if (missing.length) {
  // 함수 이름이 바뀌면 검사가 조용히 통과해 버리므로 실패로 알린다
  console.error(`❌ 검사 대상 함수를 찾지 못했습니다: ${missing.join(', ')} — TARGETS 를 고쳐 주세요.`)
  process.exit(1)
}
if (violations.length) {
  console.error(`❌ 선언 범위 밖 변수 사용 ${violations.length}건 (실행 시 ReferenceError):\n`)
  violations.forEach(v => console.error('  ' + v))
  console.error('\n트랜잭션 안에서 선언한 값은 밖에서 쓸 수 없습니다. 함수 범위 변수(savedSteps·savedIdx 등)로 옮겨 쓰세요.')
  process.exit(1)
}
console.log(`✅ 선언 범위 밖 변수 사용 없음 (${Object.entries(TARGETS).map(([f, ns]) => `${f}: ${ns.join('·')}`).join(' / ')})`)
