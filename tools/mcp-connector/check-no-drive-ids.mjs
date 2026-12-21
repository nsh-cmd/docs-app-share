// 드라이브 식별자 누출 검사 (SPEC-MCP-CONNECTOR-001 AC-MCP-021) — 에뮬레이터·네트워크 없이 바로 돈다
// 사용: npm run check:mcp-drive-ids
//
// 도구 6종을 시험 고정 자료(functions/test/mcp/fixtures.js — d1 첨부에 드라이브 식별자, 본문에 드라이브 링크)에 대고
// 직원 여섯(A·B·B2·C·G·S) × 도구 인자 전부로 불러, 응답 전체를 문자열로 훑는다.
// 같은 검사를 보안 규칙 아래에서 하는 것은 check-tools-flow.mjs(npm run check:mcp-tools) 이다.
import { createRequire } from 'module'

const require = createRequire(new URL('../../functions/package.json', import.meta.url))
const fx = require('./test/mcp/fixtures')
const { createFakeReader } = require('./test/mcp/fakeReader')
const { TOOLS } = require('./mcp/server')

const DRIVE = /fileUrl|fileId|folderId|snapshotFileId|drive\.google\.com|docs\.google\.com|SECRET-/
const NOW = Date.parse('2026-12-11T03:00:00.000Z')
const ACCOUNTS = [
  { uid: 'uA', email: fx.A, role: 'user', canReceive: false },
  { uid: 'uB', email: fx.B, role: 'reviewer', canReceive: false },
  { uid: 'uB2', email: fx.B2, role: 'user', canReceive: true },
  { uid: 'uC', email: fx.C, role: 'reviewer', canReceive: false },
  { uid: 'uG', email: fx.G, role: 'reviewer', canReceive: false },
  { uid: 'uS', email: fx.S, role: 'superadmin', canReceive: false }
].map(a => ({ ...a, name: a.uid, facilityId: 'F1' }))
const ARGS = {
  search_documents: [{}, { query: '공문' }, { query: '붙임' }],
  get_document: Object.keys(fx.docs()).map(id => ({ id })),
  approval_inbox: [{}],
  get_register: [{ register: 'internal', year: 2026 }, { register: 'outbound', year: 2026 }, { register: 'inbound', dateFrom: '2026-01-01', dateTo: '2026-12-11' }],
  number_gaps: [{ series: 'internal', year: 2026 }, { series: 'outbound', year: 2026 }, { series: 'inbound', year: 2026 }],
  retention_expiry: [{ year: 2031 }, { year: 2026 }]
}

const reader = () => {
  const docs = fx.docs()
  for (const d of Object.values(docs)) {
    d.createdAt = '2026-12-01T00:00:00.000Z'
    if (d.docType !== 'inbound') d.attachments = [fx.driveAttachment()]
  }
  const users = {}
  fx.users().forEach((u, i) => { users[`users/u${i}`] = { ...u, facilityId: 'F1' } })
  const body = { body: '<p>본문 <a href="https://drive.google.com/file/d/SECRET-FILE">링크</a> <img src="https://docs.google.com/x"></p>' }
  const paths = { 'facilities/F1': { name: '에프원시설' }, 'facilities/F1/settings/categories': { items: [{ code: 'GEN', name: '일반' }] }, 'counters/F1_GEN_2026': { seq: 6 }, ...users }
  for (const id of Object.keys(docs)) paths[`documents/${id}/content/main`] = body
  return createFakeReader({ docs, paths })
}

let calls = 0
const leaks = []
for (const account of ACCOUNTS) {
  for (const t of TOOLS) {
    for (const args of ARGS[t.name]) {
      const out = JSON.stringify(await t.run(args, { account, reader: reader(), getIdToken: async () => `tok-${account.uid}`, now: () => NOW }))
      calls++
      if (DRIVE.test(out)) leaks.push(`${account.uid} ${t.name} ${JSON.stringify(args)}: ${out.match(DRIVE)[0]}`)
    }
  }
}
const coverage = Object.keys(ARGS).length === TOOLS.length && TOOLS.every(t => ARGS[t.name])
if (!coverage || leaks.length) {
  console.error(`✗ 드라이브 식별자 검사 실패 — 도구 범위 ${coverage ? '맞음' : '모자람'}, 누출 ${leaks.length}건\n  ${leaks.join('\n  ')}`)
  process.exit(1)
}
console.log(`✅ 도구 6종 × 직원 ${ACCOUNTS.length}명 × 인자 — 호출 ${calls}번 응답 전체에 드라이브 식별자 0건 (AC-MCP-021)`)
