// 붙임 표시 정리 검사 — src/utils/attachments.js 의 순수 함수
// 사용법: node tools/check-attachments.mjs   (npm test 에 포함)
//
// 배경 (2026-10-28 사용자 요청): 파일 이름에 직원들이 번호·「붙임」을 붙여 올리는 일이 잦아
//   공문 붙임 줄이 「붙임 1. 1. 자료.xlsx 1부.」·「2. 붙임2_계획서.hwp 1부.」처럼 번호가 겹쳐 찍혔다.
//   → 표시할 때만 앞머리 번호·「붙임」을 떼고, 번호는 화면이 매긴다. 붙임이 하나면 번호를 쓰지 않는다
//     (「붙임  계획서.hwp 1부.  끝.」 — 행정업무운영편람). 드라이브 파일 이름·문서 기록은 그대로 둔다.
import './lib/src-import.mjs'

const { cleanAttachmentName, attachmentLines, ATTACHMENT_LEAD } = await import('../src/utils/attachments.js')

const failures = []
let count = 0
const expect = (label, got, want) => {
  count++
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) failures.push(`${label}\n      받음: ${g}\n      기대: ${w}`)
}

// ── 앞머리 번호·붙임 표시 떼기 ──
const cases = [
  ['1. 자료.xlsx', '자료.xlsx'],
  ['1.자료.xlsx', '자료.xlsx'],
  ['1) 명단.pdf', '명단.pdf'],
  ['(1) 명단.pdf', '명단.pdf'],
  ['① 명단.pdf', '명단.pdf'],
  ['⑫명단.pdf', '명단.pdf'],
  ['⑴ 명단.pdf', '명단.pdf'],
  ['붙임1. 계획서.hwp', '계획서.hwp'],
  ['붙임2_계획서.hwp', '계획서.hwp'],
  ['붙임 2_계획서.hwp', '계획서.hwp'],
  ['붙임-계획서.hwp', '계획서.hwp'],
  ['붙임 계획서.hwp', '계획서.hwp'],
  ['붙임: 계획서.hwp', '계획서.hwp'],
  ['[붙임] 계획서.hwp', '계획서.hwp'],
  ['[붙임1] 계획서.hwp', '계획서.hwp'],
  ['(붙임) 계획서.hwp', '계획서.hwp'],
  ['【붙임 3】계획서.hwp', '계획서.hwp'],
  ['붙임 1. 1) 계획서.hwp', '계획서.hwp'],           // 겹친 것도 모두
  ['[붙임] ① 계획서.hwp', '계획서.hwp'],
  ['1_ 계획서.hwp', '계획서.hwp'],
  ['3 - 계획서.hwp', '계획서.hwp'],
  ['１．자료.xlsx', '자료.xlsx'],                      // 전각 숫자·마침표
  ['（２）자료.xlsx', '자료.xlsx'],
  ['［붙임］자료.xlsx', '자료.xlsx'],
  ['붙임１－자료.xlsx', '자료.xlsx'],
  // 떼면 안 되는 것
  ['2024년 사업계획.hwp', '2024년 사업계획.hwp'],     // 숫자 뒤가 구분자가 아님
  ['2024.10 회의록.hwp', '2024.10 회의록.hwp'],       // 네 자리 숫자 — 날짜
  ['3.5 보고서.hwp', '3.5 보고서.hwp'],               // 소수
  ['1-1 명단.hwp', '1-1 명단.hwp'],                   // 1-1 은 번호가 아니라 이름의 일부
  ['붙임자료.hwp', '붙임자료.hwp'],                   // 「붙임」 뒤에 구분이 없음
  ['붙임.hwp', '붙임.hwp'],                           // 떼면 이름이 빈다
  ['1.hwp', '1.hwp'],                                 // 숫자뿐인 이름 — 확장자는 이름이 아니다
  ['1. .hwp', '1. .hwp'],                             // 떼면 비는 이름은 그대로
  ['①.pdf', '①.pdf'],
  ['(1)', '(1)'],
  ['계획서.hwp', '계획서.hwp'],
  ['  계획서.hwp  ', '계획서.hwp'],                   // 앞뒤 공백만 정리
  ['README', 'README'],
  ['', ''],
]
cases.forEach(([input, want], i) => expect(`N${i + 1} ${JSON.stringify(input)}`, cleanAttachmentName(input), want))
expect('N-null 이름 없음', cleanAttachmentName(undefined), '')

// ── 붙임 줄 만들기 ──
// 하나면 번호 없이: 붙임  이름 1부.  끝.
expect('L1 하나 — 번호 없음, 끝.', attachmentLines([{ name: '1. 계획서.hwp' }]),
  [{ label: '붙임', text: '계획서.hwp 1부.  끝.' }])
// 둘 이상이면 1. 2. … 마지막 줄 끝에 끝.
expect('L2 여럿 — 번호는 화면이 매긴다', attachmentLines([{ name: '붙임2_계획서.hwp' }, { name: '① 명단.pdf' }, { name: '(3) 예산.xlsx' }]), [
  { label: '붙임', text: '1. 계획서.hwp 1부.' },
  { label: '', text: '2. 명단.pdf 1부.' },
  { label: '', text: '3. 예산.xlsx 1부.  끝.' }
])
// 이름이 같아도 둘 다 찍는다 (기록은 각각이다)
expect('L3 같은 이름 둘', attachmentLines([{ name: '1. 자료.xlsx' }, { name: '2. 자료.xlsx' }]), [
  { label: '붙임', text: '1. 자료.xlsx 1부.' },
  { label: '', text: '2. 자료.xlsx 1부.  끝.' }
])
expect('L4 숫자뿐인 이름', attachmentLines([{ name: '1.hwp' }]), [{ label: '붙임', text: '1.hwp 1부.  끝.' }])
expect('L5 없음', attachmentLines([]), [])
expect('L6 null', attachmentLines(null), [])
// 끝. 을 붙이지 않는 경우 (끝. 을 다른 곳에 둘 때)
expect('L7 끝 없이', attachmentLines([{ name: 'a.hwp' }, { name: 'b.hwp' }], { endMark: false }), [
  { label: '붙임', text: '1. a.hwp 1부.' },
  { label: '', text: '2. b.hwp 1부.' }
])
// 문자열 배열도 받는다
expect('L8 문자열 배열', attachmentLines(['붙임 계획서.hwp']), [{ label: '붙임', text: '계획서.hwp 1부.  끝.' }])
// 원본 기록은 바꾸지 않는다
{
  const rec = [{ name: '1. 자료.xlsx', fileId: 'x' }]
  attachmentLines(rec)
  expect('L9 원본 불변', rec, [{ name: '1. 자료.xlsx', fileId: 'x' }])
}

// ── 「붙임」 뒤 두 칸 + 내어쓰기 (2026-10-28 v2.1.61 상신 미리보기 피드백) ──
//   공문서 작성 관행: 「붙임」 다음 **두 칸**(2타) 띄우고 첫 붙임 이름. 둘 이상이면 다음 줄은 첫 붙임 이름의 첫 글자에 맞춘다.
//   전에는 「붙임」 칸을 56px(w-14) 로 잡아 이름까지 넓게 벌어졌다 → 「붙임␣␣」 글자 그대로를 앞머리로 쓰고(공백 보존),
//   둘째 줄부터는 같은 앞머리를 보이지 않게 둬 폭이 정확히 같다(글꼴이 바뀌어도 어긋나지 않는다).
expect('S1 앞머리 = 붙임 + 보통 공백 두 칸', ATTACHMENT_LEAD, '붙임  ')
expect('S2 앞머리 공백은 U+0020 두 개 (NBSP·탭 아님)', [...ATTACHMENT_LEAD.slice(2)].map(c => c.charCodeAt(0)), [32, 32])
{
  const fs = await import('node:fs')
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
  let comp = ''
  try { comp = read('src/components/AttachmentLines.vue') } catch { comp = '' }
  expect('S3 공용 붙임 줄 컴포넌트가 있다', comp.length > 0, true)
  // 공백이 접히지 않게 그린다 (HTML 은 연속 공백을 한 칸으로 접는다)
  expect('S4 앞머리를 공백 보존(whitespace-pre)으로 그린다', /whitespace-pre[^-]/.test(comp) && comp.includes('ATTACHMENT_LEAD'), true)
  // 둘째 줄부터는 같은 앞머리를 보이지 않게 — 첫 붙임 이름 첫 글자에 맞춘 내어쓰기
  expect('S5 둘째 줄부터 앞머리를 숨겨 내어쓴다(invisible)', /invisible/.test(comp), true)
  // 인쇄·PDF·상신 미리보기(OfficialDocSheet)·편집기 쪽 보기(EditorPaper)·결재 카드·문서 상세가 같은 컴포넌트를 쓴다
  for (const p of ['src/components/OfficialDocSheet.vue', 'src/components/forms/EditorPaper.vue',
    'src/components/OfficialDocCard.vue', 'src/components/DocDetailModal.vue']) {
    const src = read(p)
    expect(`S6 ${p} 가 AttachmentLines 를 쓴다`, src.includes('<AttachmentLines'), true)
    expect(`S7 ${p} 에 고정 폭 붙임 칸(w-12·w-14 label)이 남지 않았다`, /w-1[24][^"]*">\{\{ line\.label/.test(src), false)
  }
}

if (failures.length) {
  console.error(`✗ 붙임 표시 검사 실패 ${failures.length}/${count}`)
  failures.forEach(f => console.error('  - ' + f))
  process.exit(1)
}
console.log(`✓ 붙임 표시 검사 ${count}건 통과 (앞머리 번호·붙임 떼기, 하나는 번호 없음, 여럿은 1.~N., 끝.)`)
