<template>
  <div class="p-6 mx-auto max-w-[1760px]">
    <header class="mb-6">
      <h1 class="text-xl font-bold text-slate-900">[개발 전용] 편집기 A4 쪽 보기 견본</h1>
      <p class="text-[13px] text-slate-500 mt-1 leading-relaxed">
        Firestore 를 쓰지 않는 고정 견본입니다. 왼쪽은 기안 화면의 편집기(A4 쪽 보기), 오른쪽은 같은 내용·같은 서식 값으로 그린 인쇄 시트입니다.
        편집기의 쪽 경계(파란 점선)와 인쇄 쪽 경계를 본문 띠 좌표로 견줘 <code>#results</code> 에 JSON 으로 냅니다.
        견본 하나만 보려면 <code>?only=1</code>~<code>?only=4</code>. 상신 확인 모달 미리보기는 <code>?modal=N</code> (예: <code>?only=3&amp;modal=3</code>).
        맨 아래 「저장 HTML 왕복」은 저장본을 쪽 보기·기본 보기에 다시 열어 getHTML() 이 그대로인지 봅니다.
      </p>
      <pre id="results" class="mt-3 text-[11px] bg-slate-900 text-slate-100 rounded-lg p-3 overflow-auto max-h-[420px]">{{ resultsText }}</pre>
    </header>

    <!-- 한글 표 붙여넣기 — 견본 2 에 넣을 표를 실제 붙여넣기 경로(transformPastedHTML)로 만든다 -->
    <div ref="pasteWrap" class="absolute -left-[10000px] w-[800px]" aria-hidden="true"><RichEditor v-model="pasted" /></div>

    <section v-for="f in visible" :key="f.id" class="mb-12" :data-fixture="f.id">
      <h2 class="text-sm font-bold text-slate-700 mb-2">견본 {{ f.id }} — {{ f.label }}
        <span class="font-normal text-slate-500">(편집기 {{ ed[f.id]?.pageCount ?? '…' }}쪽 · 인쇄 {{ pr[f.id]?.pageCount ?? '…' }}쪽{{ pr[f.id]?.footerMoved ? ' · 꼬리 새 쪽' : '' }})</span></h2>
      <div class="flex flex-wrap gap-6 items-start">
        <div class="w-[860px] max-w-full fixture-editor">
          <p class="text-[12px] font-semibold text-slate-500 mb-1">편집기 (A4 쪽 보기)</p>
          <RichEditor v-if="ready" :ref="(el) => (edRefs[f.id] = el)" v-model="bodies[f.id]" :sheet="editorSheets[f.id]" @layout="(r) => (ed[f.id] = r)" />
        </div>
        <div class="w-[800px] max-w-full fixture-print">
          <p class="text-[12px] font-semibold text-slate-500 mb-1">인쇄 시트 (같은 엔진)</p>
          <OfficialDocSheet v-if="ready" :s="printSheets[f.id]" @paginated="(r) => (pr[f.id] = r)" />
        </div>
      </div>
    </section>

    <!-- 상신 확인 모달 — ?modal=N 이면 견본 N 의 상신 미리보기(인쇄와 같은 A4 쪽 상자 + 공개여부 줄)를 띄운다. 상신은 하지 않는다 -->
    <SubmitConfirmModal v-if="modalId && ready" form-label="견본" :title="FIXTURES[modalId - 1].input.title"
      :review-steps="steps" expected-no="견본-7" :disclosure="printSheets[modalId].disclosureText" retention="10년"
      @cancel="modalId = 0" @confirm="modalId = 0">
      <template #preview><OfficialDocSheet :s="printSheets[modalId]" /></template>
    </SubmitConfirmModal>

    <!-- 저장 HTML 왕복 — 기존 저장본을 편집기(쪽 보기·기본 보기)에 열었을 때 getHTML() 이 그대로인가 -->
    <section v-if="!only" class="mb-12 roundtrip">
      <h2 class="text-sm font-bold text-slate-700 mb-2">저장 HTML 왕복</h2>
      <div v-for="(r, i) in roundSamples" :key="'rt' + i + '-' + rtPhase" class="grid grid-cols-2 gap-4 mb-4">
        <RichEditor :ref="(el) => (rtPaper[i] = el)" :model-value="r.html" :sheet="rtSheet"
          @update:model-value="() => (rtEmits[i] = (rtEmits[i] || 0) + 1)" />
        <RichEditor :ref="(el) => (rtPlain[i] = el)" :model-value="r.html"
          @update:model-value="() => (rtEmits[i] = (rtEmits[i] || 0) + 1)" />
      </div>
    </section>
  </div>
</template>

<script setup>
// 개발 전용 견본: 편집기 쪽 경계 = 인쇄 쪽 경계 확인 + 저장 HTML 왕복 확인 (Firebase 없음)
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import OfficialDocSheet from '../src/components/OfficialDocSheet.vue'
import RichEditor from '../src/components/forms/RichEditor.vue'
import SubmitConfirmModal from '../src/components/forms/SubmitConfirmModal.vue'
import { sanitizeHtml } from '../src/utils/sanitizeHtml'
import { buildSheetModel, buildApprovalLine } from '../src/utils/sheetModel'
import { HANCOM_TABLE_HTML } from './hancomSample'

const only = Number(new URLSearchParams(location.search).get('only') || 0)
const modalId = ref(Number(new URLSearchParams(location.search).get('modal') || 0))
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

// 서명·직인 대역 그림 (실제 사람 서명이 아니다). 기안 화면의 빈 서명 자리와 같은 120×40 크기
const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
const sig = (t) => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><path d="M5 30 C 25 5, 45 40, 65 15 S 100 30, 115 10" stroke="#1e3a8a" stroke-width="3" fill="none"/><text x="60" y="38" font-size="9" fill="#64748b" text-anchor="middle">${t}</text></svg>`)
const stamp = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect x="4" y="4" width="72" height="72" rx="4" fill="none" stroke="#dc2626" stroke-width="4"/><text x="40" y="47" font-size="16" fill="#dc2626" text-anchor="middle" font-weight="700">직인</text></svg>')

const org = {
  orgName: '예시빌리지', orgHeadTitle: '원장', logoImage: '', corpLogoImage: '', stampImage: stamp,
  orgZipCode: '12345', orgAddress: '예시도 예시시 견본로 123 (견본동)', orgPhone: '000-000-0000', orgFax: '000-000-0001',
  orgEmail: 'office@example.org', orgHomepage: 'https://example.org', orgDisclosure: '공개'
}
const steps = [
  { level: 1, label: '팀장', name: '이팀장', email: 't@x' },
  { level: 2, label: '사무국장', name: '박국장', email: 'p@x' },
  { level: 3, label: '원장', name: '최원장', email: 'c@x' }
]
const para = (n, prefix) => Array.from({ length: n }, (_, i) =>
  `<p>${prefix} ${i + 1}. 이 문단은 쪽나눔 확인용 견본 문장입니다. 글줄이 쪽 경계에서 반으로 잘리지 않고, 결재란과 기관정보 묶음이 마지막 쪽 맨 아래에 붙는지 봅니다.</p>`).join('')
const OLD_TABLE = '<table style="min-width: 75px"><colgroup><col style="min-width: 25px"><col style="min-width: 25px"><col style="min-width: 25px"></colgroup><tbody>' +
  '<tr><th colspan="1" rowspan="1"><p>항목</p></th><th colspan="1" rowspan="1"><p>금액</p></th><th colspan="1" rowspan="1"><p>비고</p></th></tr>' +
  '<tr><td colspan="1" rowspan="1"><p>간식비</p></td><td colspan="1" rowspan="1"><p>120,000원</p></td><td colspan="1" rowspan="1"><p>10월분</p></td></tr></tbody></table>'

// 한글 붙여넣기 결과 (견본 2·왕복 견본에 쓴다)
const pasted = ref('')
const pasteWrap = ref(null)
const pasteReport = ref(null)

const FIXTURES = [
  { id: 1, label: '1쪽 내부문서 · 옛 방식 표 · 붙임 없음(본문 끝에 끝.)', input: { title: '10월 간식비 지출 결의' },
    body: () => '<p>1. 관련: 2026년 운영 계획</p><p>2. 10월 간식비를 아래와 같이 지출하고자 합니다.</p>' + OLD_TABLE },
  { id: 2, label: '2쪽 내부문서 · 한글에서 붙인 표 · 붙임 2건(앞머리 번호 정리)', input: {
      title: '하반기 소방 대피 훈련 계획', attachments: [{ name: '1. 훈련 계획.hwp' }, { name: '붙임2_대피 경로도.pdf' }] },
    body: () => para(9, '가') + (pasted.value || '<p>(붙여넣기 대기 중)</p>') + para(8, '나') },
  { id: 3, label: '2쪽 외부발송 · 긴 표 · 붙임 3건(두 칸·내어쓰기·긴 이름 줄바꿈) · 비공개(6)', input: {
      isOutbound: true, recipients: ['예시시장(복지정책과장)'], refs: ['견본 참조처'], title: '프로그램 참여자 현황 제출',
      attachments: [{ name: '① 참여자 현황.hwp' }, { name: '2. 프로그램별 회차 및 참여 인원 세부 내역(2026년 3분기, 기관 내부 집계 기준).xlsx' }, { name: '붙임3_사진 자료.pdf' }],
      disclosure: '비공개', disclosureReason: '6' },
    body: () => '<p>1. 귀 기관의 무궁한 발전을 기원합니다.</p><p>2. 요청하신 프로그램 참여자 현황을 아래와 같이 제출합니다.</p>' +
      '<table><tbody><tr><th><p>연번</p></th><th><p>프로그램</p></th><th><p>회차</p></th><th><p>참여 인원</p></th></tr>' +
      // 21행 — v2.1.62 발신명의를 키우고 두 줄 띄워 꼬리가 242.7px 가 됐다. 24행이면 꼬리가 3쪽으로 넘어가 「2쪽 외부발송」 견본이 아니게 된다
      Array.from({ length: 21 }, (_, i) => `<tr><td><p>${i + 1}</p></td><td><p>견본 프로그램 ${i + 1}${i % 5 === 0 ? ' (두 줄이 되도록 긴 이름을 붙인 행입니다)' : ''}</p></td><td><p>${(i % 4) + 1}회</p></td><td><p>${10 + i}명</p></td></tr>`).join('') +
      '</tbody></table>' },
  { id: 4, label: '1쪽을 거의 채운 내부문서 — 결재란이 다음 쪽으로', input: { title: '결재란 넘어감 견본' },
    body: () => para(13, '다') }
]
const visible = computed(() => FIXTURES.filter(f => !only || f.id === only))

const sheetInput = (f) => {
  const isOutbound = !!f.input.isOutbound
  return {
    isOutbound, recipients: f.input.recipients || [], refs: f.input.refs || [], title: f.input.title, org,
    attachments: f.input.attachments || [],
    approvalLine: buildApprovalLine({ drafterName: '김담당', drafterEmail: 'd@x', steps, withSign: !isOutbound, signatureOf: (e) => sig(e) }),
    draftNo: isOutbound ? '예시빌리지-7' : '조직지원-12', effectiveDate: '2026-10-28',
    disclosure: f.input.disclosure || '공개', disclosureReason: f.input.disclosureReason || ''
  }
}
// 편집기는 본문 없이(본문은 편집기 자신), 인쇄는 편집기가 내놓은 HTML 을 살균해서 — 기안 화면·Print 와 같은 조립
const editorSheet = (f) => buildSheetModel(sheetInput(f))
const printSheet = (f) => {
  const body = bodies[f.id] || ''
  return buildSheetModel({ ...sheetInput(f), body, bodyFormat: 'html', bodyHtml: sanitizeHtml(body) })
}
// 그릴 때마다 새 객체를 만들면 자식이 매번 다시 그려져 쪽나눔이 끝없이 다시 돈다 — 견본마다 computed 로 고정한다
const editorSheets = computed(() => Object.fromEntries(FIXTURES.map(f => [f.id, editorSheet(f)])))
const printSheets = computed(() => Object.fromEntries(FIXTURES.map(f => [f.id, printSheet(f)])))

const bodies = reactive({})
const ready = ref(false)
const ed = reactive({})
const edRefs = {}   // 컴포넌트 인스턴스 — 반응형으로 감싸지 않는다
const pr = reactive({})

// 왕복 견본
const rtSheet = buildSheetModel({ title: '왕복', org, approvalLine: buildApprovalLine({ drafterName: '김담당', steps }) })
const roundSamples = ref([])
const rtPaper = {}
const rtPlain = {}
const rtEmits = reactive({})
const roundtrip = ref(null)
const rtPhase = ref(0)
const FORMATTED = '<p style="text-align: center"><strong>가운데 굵게</strong></p><p data-indent="2" style="margin-left: 4em">들여쓰기 두 단</p>' +
  '<p><span style="font-size: 12pt">12pt</span> <span style="color: #dc2626">빨강</span> <u>밑줄</u> <s>취소</s></p>' +
  '<ul><li><p>글머리</p></li></ul><ol><li><p>번호</p></li></ol><p></p><p>  띄어쓰기   그대로</p>'

const round = (v) => Math.round(v * 10) / 10
const cutsOf = (pages) => (pages || []).slice(0, -1).map(p => round(p.to))
const compare = computed(() => {
  const out = {}
  for (const f of visible.value) {
    const e = ed[f.id], p = pr[f.id]
    if (!e || !p) continue
    const ec = e.pages.slice(0, -1).map(x => round(x.to))
    const pc = cutsOf(p.pages)
    out[f.id] = {
      editor: { pageCount: e.pageCount, footerMoved: e.footerMoved, cuts: ec, headerH: round(e.headerH), footerH: round(e.footerH) },
      print: { pageCount: p.pageCount, footerMoved: p.footerMoved, cuts: pc, headerH: round(p.measured.headerH), footerH: round(p.measured.footerH) },
      same: e.pageCount === p.pageCount && e.footerMoved === p.footerMoved && ec.length === pc.length,
      maxCutDiffPx: ec.length === pc.length ? Math.max(0, ...ec.map((c, i) => Math.abs(c - pc[i]))) : null
    }
  }
  return out
})
const resultsText = computed(() => JSON.stringify({ compare: compare.value, roundtrip: roundtrip.value, paste: pasteReport.value }, null, 1))

const simulatePaste = async () => {
  let pm = null
  for (let i = 0; i < 50 && !(pm = pasteWrap.value?.querySelector('.ProseMirror')); i++) await sleep(100)
  if (!pm) { pasteReport.value = { error: '편집기를 찾지 못함' }; return }
  pm.focus()
  const dt = new DataTransfer()
  dt.setData('text/html', HANCOM_TABLE_HTML)
  dt.setData('text/plain', '구분 훈련 내용 담당')
  pm.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  for (let i = 0; i < 30 && !pasted.value; i++) await sleep(100)
  pasteReport.value = { ok: !!pasted.value, cellsWithColwidth: (pasted.value.match(/colwidth=/g) || []).length }
}

const runRoundtrip = async () => {
  roundSamples.value = [
    { name: '옛 방식 표 + 문단 (예전 TipTap 저장본 그대로)', html: '<p>1. 관련</p>' + OLD_TABLE + '<p>  끝.</p>' },
    { name: '한글 표 (1단계 colwidth·cellStyle 저장본)', html: pasted.value },
    { name: '서식 (정렬·들여쓰기·크기·색·밑줄·목록·빈 줄·연속 공백)', html: FORMATTED }
  ]
  // 1차: 원본 문자열을 기본 보기 편집기에 열어 "저장본"(편집기가 내놓는 HTML)을 얻는다 — 실제 저장값이 이 꼴이다
  await nextTick()
  await sleep(800)
  const raw = roundSamples.value.map(s => s.html)
  const stored = roundSamples.value.map((s, i) => rtPlain[i]?.editor?.getHTML() || '')
  // 2차: 저장본을 쪽 보기·기본 보기 편집기에 **새로** 연다 (다시 마운트)
  for (const k of Object.keys(rtEmits)) delete rtEmits[k]
  roundSamples.value = roundSamples.value.map((s, i) => ({ ...s, html: stored[i] }))
  rtPhase.value = 1
  await nextTick()
  await sleep(1500)   // 쪽 보기 측정·'끝.' 장식이 다 돈 뒤에 읽는다
  roundtrip.value = roundSamples.value.map((s, i) => {
    const paperHtml = rtPaper[i]?.editor?.getHTML()
    const plainHtml = rtPlain[i]?.editor?.getHTML()
    return {
      name: s.name,
      // 쪽 보기로 연 저장본이 손대지 않으면 그대로인가 (getHTML === 저장본)
      paperSame: paperHtml === s.html,
      plainSame: plainHtml === s.html,
      // 여는 동안 저장값 갱신(update:modelValue)이 한 번도 없었나 — 없으면 상신·임시저장은 저장본 문자열을 그대로 쓴다
      updatesOnMount: rtEmits[i] || 0,
      // 참고: 원본 문자열이 1차에서 이미 편집기 꼴과 같았나 (예전 TipTap 저장본은 style 끝 ';' 등이 다를 수 있다)
      rawEqualsStored: raw[i] === stored[i],
      hasEndMarkDecoration: !!rtPaper[i]?.$el?.parentElement?.querySelector?.('.doc-endmark'),
      length: s.html.length,
      ...(paperHtml === s.html ? {} : { stored: s.html, got: paperHtml })
    }
  })
}

onMounted(async () => {
  const st = document.createElement('style')
  st.textContent = '@page { size: A4 portrait; margin: 15mm 12mm; }'
  document.head.appendChild(st)
  if (!only || only === 2) await simulatePaste()
  // 견본 2 는 붙여넣기 결과가 있어야 만든다. 편집기에 넣은 본문 = 저장본처럼 한 번 정규화된 HTML
  for (const f of FIXTURES) bodies[f.id] = f.body()
  ready.value = true
  // 인쇄 쪽에는 편집기가 내놓은 HTML(저장되는 값)을 준다 — 편집기 정규화(표 colgroup 등)까지 같은 것으로 견준다
  await sleep(400)
  for (const f of visible.value) { const h = edRefs[f.id]?.editor?.getHTML(); if (h) bodies[f.id] = h }
  if (!only) {
    // 한글 표 저장본은 붙여넣기 편집기가 내놓은 HTML 그대로다(1단계에서 저장되던 모양)
    await sleep(500)
    await runRoundtrip()
  }
})
</script>
