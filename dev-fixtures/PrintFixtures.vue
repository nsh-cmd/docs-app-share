<template>
  <div class="p-6 max-w-[calc(210mm+4rem)] mx-auto print:p-0 print:max-w-none">
    <header class="mb-6 print:hidden">
      <h1 class="text-xl font-bold text-slate-900">[개발 전용] 공문 쪽나눔 견본</h1>
      <p class="text-[13px] text-slate-500 mt-1">
        Firestore 를 쓰지 않는 고정 견본입니다. 견본 하나만 보려면 <code>?only=1</code> · <code>?only=2</code> · <code>?only=3</code>.
        인쇄 미리보기(Ctrl+P)는 실제 인쇄와 같은 쪽 상자를 씁니다.
        드라이브 PDF 경로(쪽마다 캡처)는 아래 버튼 또는 <code>?capture=1</code>.
      </p>
      <button class="mt-2 text-[13px] font-semibold border border-slate-300 rounded-lg px-3 py-1.5 hover:bg-slate-50" @click="captureAll">
        PDF 경로로 캡처 (쪽마다 그림 한 장)</button>
      <pre id="results" class="mt-3 text-[11px] bg-slate-900 text-slate-100 rounded-lg p-3 overflow-auto">{{ resultsText }}</pre>
    </header>

    <!-- 한글 표 붙여넣기 — 실제 편집기에 합성 paste 이벤트를 보내 transformPastedHTML 경로를 그대로 탄다 -->
    <section v-if="!only || only === 2" class="mb-8 print:hidden">
      <h2 class="text-sm font-bold text-slate-700 mb-2">편집기 — 한글 표 붙여넣기 결과</h2>
      <div ref="editorWrap"><RichEditor v-model="pasted" /></div>
    </section>

    <section v-for="f in visible" :key="f.id" class="mb-10 print:mb-0">
      <h2 class="text-sm font-bold text-slate-700 mb-2 print:hidden">견본 {{ f.id }} — {{ f.label }}
        <span class="font-normal text-slate-500">({{ stats[f.id]?.pageCount ?? '…' }}쪽{{ stats[f.id]?.footerMoved ? ' · 꼬리 새 쪽' : '' }})</span></h2>
      <OfficialDocSheet :ref="(el) => (sheetRefs[f.id] = el)" :s="f.sheet" @paginated="(r) => (stats[f.id] = r)" />
      <!-- 드라이브 PDF 와 같은 캡처 결과 (Print.vue archivePdf 가 이 그림들을 A4 PDF 한 쪽씩에 붙인다) -->
      <div v-if="shots[f.id]" class="mt-3 flex flex-wrap gap-3 print:hidden">
        <img v-for="(u, i) in shots[f.id]" :key="i" :src="u" class="w-[260px] border border-slate-300 shadow-sm" :alt="`캡처 ${i + 1}쪽`">
      </div>
    </section>
  </div>
</template>

<script setup>
// 개발 전용 견본: 1쪽 내부문서 / 한글 표가 든 2쪽 내부문서 / 2쪽 외부발송(긴 표가 행 경계에서 갈림)
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import OfficialDocSheet from '../src/components/OfficialDocSheet.vue'
import RichEditor from '../src/components/forms/RichEditor.vue'
import { sanitizeHtml } from '../src/utils/sanitizeHtml'
import { HANCOM_TABLE_HTML } from './hancomSample'

const only = Number(new URLSearchParams(location.search).get('only') || 0)

// 서명·직인 대역 그림 (실제 사람 서명이 아니다)
const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
const sig = (t) => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><path d="M5 30 C 25 5, 45 40, 65 15 S 100 30, 115 10" stroke="#1e3a8a" stroke-width="3" fill="none"/><text x="60" y="38" font-size="9" fill="#64748b" text-anchor="middle">${t}</text></svg>`)
const stamp = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect x="4" y="4" width="72" height="72" rx="4" fill="none" stroke="#dc2626" stroke-width="4"/><text x="40" y="47" font-size="16" fill="#dc2626" text-anchor="middle" font-weight="700">직인</text></svg>')

const SIZE_BY_COUNT = { 2: { name: '13px', note: '11px', sig: '34px', sigW: '130px' }, 3: { name: '13px', note: '11px', sig: '30px', sigW: '100px' }, 4: { name: '12px', note: '10px', sig: '26px', sigW: '68px' } }
const line4 = (withSign) => [
  { title: '담당자', name: '김담당', signature: withSign ? sig('담당') : '', delegatedByName: '' },
  { title: '팀장', name: '이팀장', signature: withSign ? sig('팀장') : '', delegatedByName: '' },
  { title: '사무국장', name: '박국장', signature: withSign ? sig('국장') : '', delegatedByName: '' },
  { title: '원장', name: '최원장', signature: withSign ? sig('원장') : '', delegatedByName: '' }
]
const footer = { zip: '우12345', address: '예시도 예시시 견본로 123 (견본동)', homepage: 'https://example.org', contact: '전화번호 000-000-0000 전송 000-000-0001', email: 'office@example.org' }
const base = (over) => ({
  approvalCopy: false, isOutbound: false, recipientsText: '내부결재', refsText: '', title: '견본 문서',
  org: { orgName: '예시빌리지', logoImage: '', corpLogoImage: '', stampImage: '' }, hasLogo: false, senderTitle: '',
  contentMissing: false, proposalReason: '', bodyHtml: '', bodyText: '', summary: '', gdocUrl: '', snapshotFileName: '',
  attachments: [], approvalLine: line4(true), lineSize: SIZE_BY_COUNT[4], draftNo: '견본-1', effectiveDateText: '2026. 10. 28.',
  footer, disclosureText: '공개', orgFooterEmpty: false, ...over
})

const para = (n, prefix) => Array.from({ length: n }, (_, i) =>
  `<p>${prefix} ${i + 1}. 이 문단은 쪽나눔 확인용 견본 문장입니다. 글줄이 쪽 경계에서 반으로 잘리지 않고, 결재란과 기관정보 묶음이 마지막 쪽 맨 아래에 붙는지 봅니다.</p>`).join('')

// 견본 1 — 1쪽 내부문서. 옛 방식 표(열 너비 없음 — TipTap 이 예전에 저장하던 그대로)가 예전처럼 그려지는지 함께 본다.
const OLD_TABLE = '<table style="min-width: 75px"><colgroup><col style="min-width: 25px"><col style="min-width: 25px"><col style="min-width: 25px"></colgroup><tbody>' +
  '<tr><th colspan="1" rowspan="1"><p>항목</p></th><th colspan="1" rowspan="1"><p>금액</p></th><th colspan="1" rowspan="1"><p>비고</p></th></tr>' +
  '<tr><td colspan="1" rowspan="1"><p>간식비</p></td><td colspan="1" rowspan="1"><p>120,000원</p></td><td colspan="1" rowspan="1"><p>10월분</p></td></tr></tbody></table>'

// 한글 붙여넣기 결과(편집기 출력)를 받는다 — 견본 2 본문에 끼운다
const pasted = ref('')
const editorWrap = ref(null)
const pasteReport = ref(null)

const fixtures = computed(() => {
  const tableHtml = pasted.value || '<p>(붙여넣기 대기 중)</p>'
  return [
    { id: 1, label: '1쪽 내부문서 · 옛 방식 표', sheet: base({
      title: '10월 간식비 지출 결의',
      bodyHtml: sanitizeHtml('<p>1. 관련: 2026년 운영 계획</p><p>2. 10월 간식비를 아래와 같이 지출하고자 합니다.</p>' + OLD_TABLE + '<p>  끝.</p>')
    }) },
    { id: 2, label: '2쪽 내부문서 · 한글에서 붙인 표', sheet: base({
      title: '하반기 소방 대피 훈련 계획',
      bodyHtml: sanitizeHtml(para(9, '가') + tableHtml + para(8, '나') + '<p>  끝.</p>')
    }) },
    { id: 3, label: '2쪽 외부발송 · 긴 표가 행 경계에서 갈림', sheet: base({
      isOutbound: true, recipientsText: '예시시장(복지정책과장)', refsText: '견본 참조처', title: '프로그램 참여자 현황 제출',
      org: { orgName: '예시빌리지', logoImage: '', corpLogoImage: '', stampImage: stamp }, senderTitle: '예시빌리지원장',
      approvalLine: line4(false),
      bodyHtml: sanitizeHtml('<p>1. 귀 기관의 무궁한 발전을 기원합니다.</p><p>2. 요청하신 프로그램 참여자 현황을 아래와 같이 제출합니다.</p>' +
        '<table><tbody><tr><th><p>연번</p></th><th><p>프로그램</p></th><th><p>회차</p></th><th><p>참여 인원</p></th></tr>' +
        // 20행 — v2.1.62 꼬리(발신명의 키움 + 두 줄 띄움, 203.5→242.7px)와 붙임 셋을 넣고도 2쪽·꼬리 2쪽 맨 아래가 되게 (24행이면 꼬리가 3쪽으로 넘어감)
        Array.from({ length: 20 }, (_, i) => `<tr><td><p>${i + 1}</p></td><td><p>견본 프로그램 ${i + 1}${i % 5 === 0 ? ' (두 줄이 되도록 긴 이름을 붙인 행입니다)' : ''}</p></td><td><p>${(i % 4) + 1}회</p></td><td><p>${10 + i}명</p></td></tr>`).join('') +
        '</tbody></table>'),
      // 붙임 셋 — 「붙임␣␣」 두 칸 + 둘째 줄부터 첫 이름 첫 글자에 맞춘 내어쓰기, 긴 이름의 줄바꿈도 같은 자리 (v2.1.62)
      attachments: [{ name: '참여자 현황.hwp' }, { name: '2. 프로그램별 회차 및 참여 인원 세부 내역(2026년 3분기, 기관 내부 집계 기준).xlsx' }, { name: '붙임3_사진 자료.pdf' }]
    }) }
  ]
})
const visible = computed(() => fixtures.value.filter(f => !only || f.id === only))
const stats = reactive({})
const sheetRefs = reactive({})
const shots = reactive({})
const captures = ref(null)
// 드라이브 PDF 경로: 쪽 상자를 한 장씩 캡처 (docCapture — html-to-image + Pretendard 임베드). 업로드는 하지 않는다.
const captureAll = async () => {
  const out = {}
  for (const f of visible.value) {
    const canvases = await sheetRefs[f.id].capturePages()
    shots[f.id] = canvases.map(c => c.toDataURL('image/jpeg', 0.8))
    out[f.id] = canvases.map(c => [c.width, c.height])
  }
  captures.value = out
}

const resultsText = computed(() => JSON.stringify({ pages: stats, paste: pasteReport.value, captures: captures.value }, null, 1))

// 한글 클립보드를 실제 붙여넣기처럼 보낸다 (Chromium 은 합성 paste 이벤트를 편집기가 처리한다)
const simulatePaste = async () => {
  let pm = null
  for (let i = 0; i < 50 && !(pm = editorWrap.value?.querySelector('.ProseMirror')); i++) await new Promise(r => setTimeout(r, 100))
  if (!pm) { pasteReport.value = { error: '편집기를 찾지 못함' }; return }
  pm.focus()
  const dt = new DataTransfer()
  dt.setData('text/html', HANCOM_TABLE_HTML)
  dt.setData('text/plain', '구분 훈련 내용 담당')
  pm.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  for (let i = 0; i < 30 && !pasted.value; i++) await new Promise(r => setTimeout(r, 100))
  const html = pasted.value
  if (!html) { pasteReport.value = { error: '붙여넣기가 처리되지 않음' }; return }
  const d = new DOMParser().parseFromString(html, 'text/html')
  const cells = [...d.querySelectorAll('td, th')]
  pasteReport.value = {
    tables: d.querySelectorAll('table').length,
    rows: d.querySelectorAll('tr').length,
    cells: cells.length,
    rowspanCells: cells.filter(c => Number(c.getAttribute('rowspan') || 1) > 1).length,
    cellsWithBorderStyle: cells.filter(c => /border-/.test(c.getAttribute('style') || '')).length,
    cellsWithVAlignMiddle: cells.filter(c => /vertical-align: middle/.test(c.getAttribute('style') || '')).length,
    cellsWithBackground: cells.filter(c => /background-color/.test(c.getAttribute('style') || '')).length,
    cellsWithColwidth: cells.filter(c => c.hasAttribute('colwidth')).length,
    colStyles: [...d.querySelectorAll('col')].map(c => c.getAttribute('style')),
    tableStyle: d.querySelector('table')?.getAttribute('style') || '',
    centeredParagraphs: d.querySelectorAll('p[style*="text-align: center"]').length,
    fontFamilyLeft: (html.match(/font-family/g) || []).length,
    classLeft: (html.match(/class=/g) || []).length,
    // 저장 전 살균(Draft.vue)을 거쳐도 셀 서식·열 너비가 그대로 남는가 — 속성 개수로 비교 (직렬화 차이는 무시)
    survivesSanitizer: ['style=', 'colwidth=', 'rowspan='].every(k =>
      (sanitizeHtml(html).split(k).length) === (html.split(k).length))
  }
}
onMounted(() => {
  // 인쇄 화면(Print.vue ensurePortraitPage)과 같은 용지 규칙 — style.css 의 가로(landscape) @page 를 이긴다
  const st = document.createElement('style')
  st.textContent = '@page { size: A4 portrait; margin: 15mm 12mm; }'
  document.head.appendChild(st)
  const run = async () => {
    if (!only || only === 2) await simulatePaste()
    if (new URLSearchParams(location.search).get('capture') === '1') {
      await new Promise(r => setTimeout(r, 300))
      await captureAll()
    }
  }
  run()
})
</script>
