// 도구 ② 문서 상세 — 문서 + (결재 문서면) 본문 content/main 을 그 직원의 ID 토큰으로 읽는다 (REQ-MCP-016·017·018·019).
//
// "없는 문서"와 같은 응답을 돌려주는 경우: 정말 없음, 보안 규칙 거부(읽기 결과 null), 다른 시설 문서(superadmin 도 자기 시설만),
// 범위 필터의 숨김(비공개·남의 작성중). 네 경우의 응답 모양이 한 글자도 다르지 않아야 한다 — 존재 여부가 새지 않게.
// 대결자 판정에 필요한 부재자 프로필(users 시설 쿼리)은 결재 권한이 있고, 범위 필터에 걸린 문서일 때만 읽는다(앱 MyDocs 와 같은 조건).
'use strict'
const { VIEWS, decide, canApprove } = require('../policy/scope')
const { redactDoc } = require('../policy/redact')
const { buildProfileMap } = require('../shared/absence')
const { ToolArgError, buildQuery, readerFor, flat } = require('./common')

const ID_SHAPE = /^[A-Za-z0-9_-]{1,128}$/
const APPROVAL_TYPES = ['internal', 'outbound']
const NOT_FOUND = Object.freeze({ found: false, message: '문서를 찾을 수 없습니다' })

// @MX:NOTE: [AUTO] 숨김·규칙 거부·다른 시설·없음이 모두 이 한 모양으로 나간다 — 응답 차이로 문서 존재를 알아낼 수 없게 (AC-MCP-015(1)·016)
const notFound = () => ({ ...NOT_FOUND })

const run = async (args, ctx) => {
  const { account } = ctx
  const id = args.id
  if (typeof id !== 'string' || !ID_SHAPE.test(id)) throw new ToolArgError('id 는 문서 ID(영문·숫자·_·-, 128자 이하)여야 합니다')
  const rd = readerFor(ctx)
  const got = await rd.get(`documents/${id}`)
  if (!got) return notFound()
  const doc = flat(got)
  if (doc.facilityId !== account.facilityId) return notFound()

  let verdict = decide(doc, account, { view: VIEWS.DETAIL })
  if (verdict !== 'visible' && canApprove(account)) {
    // 대결 차례인 대결자는 당사자다 — 부재자 프로필(한국 날짜 기준)을 읽어 한 번 더 판정한다
    const users = await rd.query(buildQuery('users', [['facilityId', '==', account.facilityId]]))
    const profileMap = buildProfileMap(users.map(u => u.data), ctx.now())
    verdict = decide(doc, account, { view: VIEWS.DETAIL, profileMap })
  }
  if (verdict !== 'visible') return notFound()

  let body
  if (APPROVAL_TYPES.includes(doc.docType)) {
    const content = await rd.get(`documents/${id}/content/main`)
    body = typeof content?.data?.body === 'string' ? content.data.body : undefined
  }
  return { found: true, document: redactDoc(doc, VIEWS.DETAIL, { body }) }
}

module.exports = {
  name: 'get_document',
  title: '문서 상세',
  description: '문서 ID 하나의 상세(번호·제목·상태·결재선·첨부 이름과 크기·본문 글자, 본문은 20,000자까지)를 돌려줍니다. ' +
    '볼 수 없거나 없는 문서는 found 가 false 입니다.',
  inputSchema: {
    type: 'object',
    properties: {
      id: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,128}$', description: '문서 ID (검색·결재함·대장 결과의 id)' }
    },
    required: ['id'],
    additionalProperties: false
  },
  run
}
