// 공문 1면 표시값(sheetModel) 조립 검사 — src/utils/sheetModel.js
// 사용법: node tools/check-sheet-model.mjs   (npm test 에 포함)
//
// 배경: 상신 확인 모달의 미리보기에 공개여부(「/ 공개」)가 빠져 있었다.
//   미리보기는 결재 카드(OfficialDocCard)로, 인쇄는 Print.vue 가 따로 조립한 값으로 그렸다 — 조립이 둘이라 한쪽만 빠졌다.
//   → 인쇄(Print)·상신 미리보기(Draft)·편집기 쪽 보기가 **같은 함수**로 표시값을 만든다.
//   여기서 시험하는 규칙은 Print.vue 가 그동안 쓰던 그대로다(수신 '내부결재'·'끝.' 위치·서명 유무·결재란 크기·공개구분).
import './lib/src-import.mjs'

const { buildSheetModel, buildApprovalLine, lineSizeFor, formatIssueDate, SIZE_BY_COUNT, SIZE_CROWDED, SENDER_BLOCK } =
  await import('../src/utils/sheetModel.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}
// '끝.' 붙이기는 브라우저(DOMParser) 함수라 대역을 쓴다 — 불렸는지만 본다
const endMark = (html) => `${html}[끝]`
const build = (o) => buildSheetModel(o, { appendEndMark: endMark })

const org = {
  orgName: '예시빌리지', orgHeadTitle: '원장', logoImage: '', corpLogoImage: '', stampImage: 'data:stamp',
  orgZipCode: '12345', orgAddress: '예시시 견본로 1', orgPhone: '000-000-0000', orgFax: '', orgEmail: 'a@b.c',
  orgHomepage: '', orgDisclosure: '공개'
}

// ── 결재란: 담당자(기안자) 먼저, 자동생략 빼고, 기안자가 결재선에 또 있으면 한 번만 ──
const steps = [
  { level: 1, label: '팀장', name: '이팀장', email: 't@x' },
  { level: 2, label: '', name: '박국장 (자동생략)', email: 'p@x' },
  { level: 3, label: '원장', name: '최원장', email: 'c@x', delegatedByName: '김대결' },
  { level: 4, label: '담당', name: '김담당', email: 'd@x' }   // 기안자 본인 단계
]
const sigs = { 'd@x': 'S-d', 't@x': 'S-t', 'c@x': 'S-c' }
{
  const line = buildApprovalLine({ drafterName: '김담당', drafterEmail: 'd@x', steps, withSign: true, signatureOf: (e) => sigs[e] || '' })
  expect('A1 결재란 순서·서명·대결', line, [
    { title: '담당자', name: '김담당', signature: 'S-d', delegatedByName: '' },
    { title: '팀장', name: '이팀장', signature: 'S-t', delegatedByName: '' },
    { title: '원장', name: '최원장', signature: 'S-c', delegatedByName: '김대결' }
  ])
  const noSign = buildApprovalLine({ drafterName: '', drafterEmail: 'd@x', steps, withSign: false, signatureOf: (e) => sigs[e] })
  expect('A2 외부발송 — 서명 없음, 이름 없으면 이메일', noSign.map(p => [p.name, p.signature]), [['d@x', ''], ['이팀장', ''], ['최원장', '']])
  expect('A3 기안자 정보도 없으면 -', buildApprovalLine({ steps: [] })[0].name, '-')
}

// ── 결재란 크기 세트 (인원수) ──
expect('S1 2인', lineSizeFor(2), SIZE_BY_COUNT[2])
expect('S2 3인', lineSizeFor(3), SIZE_BY_COUNT[3])
expect('S3 4인', lineSizeFor(4), SIZE_BY_COUNT[4])
expect('S4 1인은 2인 세트', lineSizeFor(1), SIZE_BY_COUNT[2])
expect('S5 5인 이상은 빽빽 세트', lineSizeFor(5), SIZE_CROWDED)

// ── 시행일 ──
expect('D1 2026-10-28', formatIssueDate('2026-10-28'), '2026. 10. 28.')
expect('D2 2026-01-05', formatIssueDate('2026-01-05'), '2026. 1. 5.')
expect('D3 비어 있음', formatIssueDate(''), '')
expect('D4 모양이 다르면 그대로', formatIssueDate('2026/10/28'), '2026/10/28')

// ── 내부문서 ──
{
  const s = build({
    isOutbound: false, recipients: ['무시'], refs: ['무시'], title: '견본', org,
    body: '<p>본문</p>', bodyFormat: 'html', bodyHtml: '<p>본문</p>', attachments: [],
    approvalLine: [{ title: '담당자', name: 'a' }, { title: '원장', name: 'b' }, { title: 'x', name: 'c' }],
    draftNo: '조직-3', effectiveDate: '2026-10-28', disclosure: '비공개', disclosureReason: '6'
  })
  expect('I1 수신은 내부결재', s.recipientsText, '내부결재')
  expect('I2 참조 없음', s.refsText, '')
  expect('I3 붙임 없으면 본문 끝에 끝.', s.bodyHtml, '<p>본문</p>[끝]')
  expect('I4 공개구분 + 호', s.disclosureText, '비공개(6)')
  expect('I5 3인 크기 세트', s.lineSize, SIZE_BY_COUNT[3])
  expect('I6 시행일', s.effectiveDateText, '2026. 10. 28.')
  expect('I7 번호', s.draftNo, '조직-3')
  expect('I8 발신명의', s.senderTitle, '예시빌리지원장')
  expect('I9 기관정보', [s.footer.zip, s.footer.contact, s.orgFooterEmpty], ['우12345', '전화번호 000-000-0000', false])
  expect('I10 로고 없음', s.hasLogo, false)
  expect('I11 본문 텍스트 없음', s.bodyText, '')
}

// ── 외부발송 ──
{
  const s = build({
    isOutbound: true, recipients: ['예시시장', '견본시장'], refs: ['복지과'], title: '', org: { ...org, logoImage: 'L' },
    body: '<p>본문</p>', bodyFormat: 'html', bodyHtml: '<p>본문</p>', attachments: [{ name: '1. 자료.xlsx', fileId: 'f' }],
    approvalLine: [{}, {}], draftNo: '', effectiveDate: '', disclosure: '', disclosureReason: ''
  })
  expect('O1 수신처', s.recipientsText, '예시시장, 견본시장')
  expect('O2 참조', s.refsText, '복지과')
  expect('O3 제목 없음', s.title, '(제목 없음)')
  expect('O4 붙임 있으면 본문에 끝. 없음', s.bodyHtml, '<p>본문</p>')
  expect('O5 붙임은 이름만 (기록 불변)', s.attachments, [{ name: '1. 자료.xlsx' }])
  expect('O6 공개구분 비면 시설 기본값', s.disclosureText, '공개')
  expect('O7 번호 없으면 -', s.draftNo, '-')
  expect('O8 로고 있음', s.hasLogo, true)
  expect('O9 직인·이름', [s.org.stampImage, s.org.orgName, s.isOutbound], ['data:stamp', '예시빌리지', true])
  const none = build({ isOutbound: true, recipients: [], org })
  expect('O10 수신처 없으면 -', none.recipientsText, '-')
}

// ── 옛 plain text 본문 · 보고 서식 꼬리 ──
{
  const t = build({ body: '첫 줄\n둘째 줄   ', bodyFormat: '', attachments: [], org })
  expect('T1 plain text 는 끝. 을 두 칸 띄워 붙인다', t.bodyText, '첫 줄\n둘째 줄  끝.')
  expect('T2 html 아님', t.bodyHtml, '')
  const g = build({ body: '<p>x</p>', bodyFormat: 'html', bodyHtml: '<p>x</p>', summary: '요약', org })
  expect('T3 요약이 있으면 본문에 끝. 없음', g.bodyHtml, '<p>x</p>')
  const r = build({ body: '', proposalReason: '사유', org })
  expect('T4 품의 사유', r.proposalReason, '사유')
  expect('T5 본문 없음 표시', build({ contentMissing: true, org }).contentMissing, true)
}

// ── 결재본 표시 · 기관정보 비어 있음 ──
{
  const s = build({ approvalCopy: true, isOutbound: true, org: {} })
  expect('C1 결재본', s.approvalCopy, true)
  expect('C2 기관정보 비어 있음', s.orgFooterEmpty, true)
  expect('C3 공개구분 없음', s.disclosureText, '')
}

// ── 발신명의·직인 (외부발송) — v2.1.62 사용자 피드백: 더 크게, 꼬리 묶음 위로 두 줄 띄워서 ──
//   글자 21px→약 25px(굵게·자간 그대로), 직인 58px→70px(같은 비율), 직인은 지금처럼 마지막 글자(직함 끝 「장」) 위에 겹친다.
//   명의와 회색 띠 사이는 본문 두 줄(14px × 줄높이 1.9 × 2 = 53.2px)로 고정 — 명의는 꼬리 묶음 안에 있어 쪽나눔 때 함께 움직인다.
{
  const sb = SENDER_BLOCK || {}
  expect('SB1 명의 글자 24~26px', sb.fontPx >= 24 && sb.fontPx <= 26, true)
  expect('SB2 직인 70px', sb.stampPx, 70)
  expect('SB3 명의~꼬리 간격 = 본문 두 줄 (53.2px)', Math.abs((sb.gapPx || 0) - 2 * 14 * 1.9) < 0.01, true)
  // 직인 가운데 = 마지막 글자 가운데 (글자 상자 오른쪽 끝에서 왼쪽으로 자간 + 글자 반 폭 — 글자 폭은 실측 em)
  expect('SB4a 한글 글자 폭(em) 0.8~1', sb.glyphEm >= 0.8 && sb.glyphEm <= 1, true)
  const charCenterFromRight = sb.trackingEm * sb.fontPx + sb.glyphEm * sb.fontPx / 2
  const stampCenterFromRight = sb.stampPx / 2 - (sb.stampRightPx || 0)
  expect('SB4 직인이 마지막 글자 위에 겹친다 (가운데 차 1px 이하)', Math.abs(charCenterFromRight - stampCenterFromRight) <= 1, true)
  // 직인이 위로 삐져나와도 본문을 덮지 않는다 — (직인 − 글줄) / 2 ≤ 명의 위 여백
  expect('SB5 직인 위쪽 넘침 ≤ 명의 위 여백', (sb.stampPx - sb.fontPx * (sb.lineHeight || 1.5)) / 2 <= (sb.topPx || 0), true)
  // 꼬리(DocSheetFooter)가 이 값으로 그린다 — 화면 상수(21px·58px)가 남아 있으면 측정·인쇄·편집기 안내선이 이 값과 어긋난다
  const fs = await import('node:fs')
  const footer = fs.readFileSync(new URL('../src/components/DocSheetFooter.vue', import.meta.url), 'utf8')
  expect('SB6 꼬리가 SENDER_BLOCK 으로 그린다', footer.includes('SENDER_BLOCK'), true)
  expect('SB7 옛 고정 크기(21px·58px)가 남지 않았다', /text-\[21px\]|h-\[58px\]/.test(footer), false)
}

if (failures.length) {
  console.error(`✗ 공문 표시값 검사 실패 ${failures.length}/${count}`)
  failures.forEach(f => console.error('  - ' + f))
  process.exit(1)
}
console.log(`✓ 공문 표시값 검사 ${count}건 통과 (결재란·크기 세트·시행일·내부/외부·끝.·공개구분)`)
