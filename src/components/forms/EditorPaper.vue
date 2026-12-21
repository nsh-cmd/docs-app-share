<template>
  <!-- 편집기 A4 쪽 보기 (쪽나눔 2단계, 종이 크기 그대로)
       회색 바탕 위 흰 A4 종이 한 장. 종이 안의 머리·본문·꼬리 폭과 서식은 인쇄 시트(OfficialDocSheet)와 같다:
         · 머리 = DocSheetHeader (지금 입력한 수신·참조·제목으로 그린 읽기 전용 머리 — 1쪽 본문 자리가 실제와 같아진다)
         · 본문 = 폭 186mm, 인쇄 본문 묶음과 같은 클래스(print-body py-5 space-y-4) + 같은 본문 서식(docBodyType.css)
           → 줄바꿈이 인쇄와 같다. 품의 사유·붙임 줄도 인쇄처럼 본문 앞뒤에 (읽기 전용) 그린다.
         · 꼬리 = DocSheetFooter 를 보이지 않게 그려 높이만 잰다 (외부발송 발신명의·직인, 결재 인원별 서명 크기, 기관정보 줄바꿈)
       잰 값을 인쇄와 같은 엔진(paginate)에 넣어 쪽 경계 점선과 마지막 쪽 꼬리 자리를 덧그린다.
       덧그림은 모두 이 컴포넌트의 겹층(편집 내용 밖)이라 TipTap 문서·저장 HTML 에 들어가지 않는다.
       좁은 화면에서는 종이 전체를 transform 으로 줄인다 — 배치 크기는 그대로라 잰 값이 달라지지 않는다(잴 때 배율로 나눈다). -->
  <div ref="boxEl" class="paper-box">
    <div class="paper-fit" :style="fitStyle">
      <div ref="paperEl" class="paper" :style="paperStyle">
        <!-- 머리 (읽기 전용) -->
        <div ref="headEl" class="doc-flow-group paper-readonly" title="수신·참조·제목은 위 입력칸에서 고칩니다">
          <DocSheetHeader :s="sheet" />
        </div>

        <!-- 본문 — 인쇄 시트의 본문 묶음과 같은 구조·클래스 -->
        <div ref="bodyEl" class="doc-flow-group print-body py-5 space-y-4">
          <p v-if="sheet.proposalReason" class="paper-readonly text-[14px] text-slate-900 whitespace-pre-wrap break-words leading-[1.9]"
            title="품의 사유 — 위 입력칸에서 고칩니다">{{ sheet.proposalReason }}</p>
          <slot />
          <div v-if="sheet.attachments.length > 0" class="pt-2 paper-readonly" title="붙임은 아래 붙임 파일에서 고칩니다">
            <AttachmentLines :list="sheet.attachments" class="text-[14px] text-slate-900 leading-[1.9]" />
          </div>
        </div>

        <!-- 마지막 쪽 맨 아래까지 종이를 늘린다 -->
        <div :style="{ height: tailPx + 'px' }"></div>

        <!-- 꼬리 — 높이만 잰다 (보이지 않음). 종이 안에 있어야 줄인 배율이 같이 걸린다 -->
        <div ref="footEl" class="doc-flow-group paper-measure" aria-hidden="true">
          <DocSheetFooter :s="sheet" />
        </div>

        <!-- 안내 겹층 — 쪽 경계 점선 · 꼬리 자리 (편집 내용 밖, 클릭은 통과) -->
        <div v-if="guides" class="paper-guides" aria-hidden="true">
          <div v-for="b in guides.breaks" :key="'b' + b.page" class="guide-break" :style="{ top: px(bodyTop + b.y) }" :data-page="b.page">
            <span class="guide-label">{{ b.label }}<template v-if="b.footerOnly"> · {{ guides.movedNote }}</template></span>
          </div>
          <div class="guide-footer" :class="{ moved: guides.footerMoved }"
            :style="{ top: px(bodyTop + guides.footer.top), height: px(guides.footer.height) }">
            <span>{{ guides.footer.label }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// 편집기 A4 쪽 보기 — 측정·쪽 배정은 인쇄와 같은 함수(layoutFlow → paginate), 좌표 옮기기는 pageGuides(순수).
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { layoutFlow, MM, PAGE_CONTENT_MM } from '../../utils/paginateDom'
import { pageGuides } from '../../utils/pageGuides'
import AttachmentLines from '../AttachmentLines.vue'
import DocSheetHeader from '../DocSheetHeader.vue'
import DocSheetFooter from '../DocSheetFooter.vue'

const props = defineProps({
  editor: { type: Object, default: null },   // TipTap Editor — 내용이 바뀌면 다시 잰다
  sheet: { type: Object, required: true }    // sheetModel.buildSheetModel 결과 (본문 제외)
})
const emit = defineEmits(['layout'])

const boxEl = ref(null)
const paperEl = ref(null)
const headEl = ref(null)
const bodyEl = ref(null)
const footEl = ref(null)

const scale = ref(1)
const fitH = ref(0)
const tailPx = ref(0)
const bodyTop = ref(0)
const guides = ref(null)
const lastLayout = ref(null)
let lastReport = ''

const px = (v) => `${Math.round(v * 100) / 100}px`
const paperStyle = computed(() => (scale.value < 1
  ? { transform: `scale(${scale.value})`, marginLeft: 0, marginRight: 0 }
  : {}))
const fitStyle = computed(() => (scale.value < 1 ? { height: `${fitH.value}px` } : {}))

// 좁은 화면 — 종이(210mm)를 상자 폭에 맞춰 줄인다. 배치 크기(offsetWidth/Height)는 그대로다.
const fit = () => {
  const box = boxEl.value, paper = paperEl.value
  if (!box || !paper) return
  const cs = getComputedStyle(box)
  const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
  const s = Math.min(1, avail / (paper.offsetWidth || 1))
  scale.value = s > 0 ? s : 1
  fitH.value = paper.offsetHeight * scale.value
}

const relayout = () => {
  if (!paperEl.value || !bodyEl.value || !headEl.value || !footEl.value) return null
  fit()
  const rect = paperEl.value.getBoundingClientRect()
  const k = rect.width && paperEl.value.offsetWidth ? rect.width / paperEl.value.offsetWidth : 1
  const layout = layoutFlow({ headerEl: headEl.value, bodyEl: bodyEl.value, footerEl: footEl.value }, { scale: k })
  const { headerH, footerH, bodyH } = layout.measured
  const capacity = PAGE_CONTENT_MM * MM
  const g = pageGuides(layout, { capacity, headerH, footerH })
  bodyTop.value = bodyEl.value.offsetTop   // 종이(position: relative) 기준, transform 과 무관
  tailPx.value = Math.max(0, g.paperBottom - bodyH)
  guides.value = g
  lastLayout.value = layout
  // 결과가 바뀐 때만 알린다 — 부모가 알림마다 다시 그려도 되먹임이 생기지 않게
  const report = {
    pageCount: layout.pageCount, footerMoved: layout.footerMoved,
    breaks: g.breaks.map(b => b.y), headerH, footerH, bodyH,
    pages: layout.pages.map(p => ({ from: p.from, to: p.to, footer: p.footer }))
  }
  const sig = JSON.stringify(report)
  if (sig !== lastReport) { lastReport = sig; emit('layout', report) }
  nextTick(fit)   // 종이 높이가 바뀌었다 — 줄인 상자 높이를 맞춘다
  return layout
}

// 글자를 칠 때마다 재지 않고 잠깐 모았다가 잰다 (120ms). 바뀜이 끊이지 않아도(빠른 연속 입력 등) 0.5초 안에는 한 번 잰다.
let timer = null
let firstAt = 0
const schedule = () => {
  const now = Date.now()
  if (!timer) firstAt = now
  clearTimeout(timer)
  const wait = now - firstAt >= 500 ? 0 : 120
  timer = setTimeout(() => { timer = null; relayout() }, wait)
}

watch(() => props.sheet, () => nextTick(schedule), { deep: true })

let resizeObserver = null
let mutationObserver = null
let lastWidth = 0
const onFonts = () => schedule()
const onResize = () => {
  const w = boxEl.value?.clientWidth || 0
  if (w === lastWidth) return   // 높이만 바뀐 것(종이를 늘린 결과)은 다시 재지 않는다 — 되먹임 방지
  lastWidth = w
  schedule()
}
const bindEditor = (ed, old) => {
  old?.off?.('update', schedule)
  ed?.on?.('update', schedule)
  if (ed) schedule()   // 편집기가 늦게 만들어지면(useEditor 는 마운트 뒤) 그때 다시 잰다
}
watch(() => props.editor, bindEditor)

onMounted(() => {
  bindEditor(props.editor)
  paperEl.value.addEventListener('load', schedule, true)   // 로고·서명 그림이 늦게 들어오면 머리·꼬리 높이가 바뀐다
  document.fonts?.addEventListener?.('loadingdone', onFonts)
  document.fonts?.ready?.then?.(schedule)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(boxEl.value)
  }
  // 머리·본문·꼬리의 DOM 이 바뀌면(편집기 화면이 붙음·글자 입력·표 조작·'끝.' 장식·서명 그림) 다시 잰다.
  // 안내 겹층과 꼬리 늘림 칸은 지켜보지 않는다 — 그것들은 잰 결과로 바뀌는 것이라 되먹임이 된다.
  if (typeof MutationObserver !== 'undefined') {
    mutationObserver = new MutationObserver(schedule)
    for (const el of [headEl.value, bodyEl.value, footEl.value]) {
      mutationObserver.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'src', 'colspan', 'rowspan', 'colwidth'] })
    }
  }
  window.addEventListener('resize', onResize)
  nextTick(relayout)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  timer = null
  props.editor?.off?.('update', schedule)
  paperEl.value?.removeEventListener('load', schedule, true)
  document.fonts?.removeEventListener?.('loadingdone', onFonts)
  resizeObserver?.disconnect()
  mutationObserver?.disconnect()
  window.removeEventListener('resize', onResize)
})

defineExpose({ relayout, schedule, lastLayout, guides })
</script>

<style scoped>
.paper-box { background: #e2e8f0; padding: 14px; }
.paper-fit { position: relative; }
/* A4 한 장 = 210×297mm, 여백 15mm(위아래)·12mm(좌우) → 본문 186mm (인쇄 @page 와 같다).
   테두리(border)는 쓰지 않는다 — 내용 폭이 186mm 보다 좁아지면 줄바꿈이 인쇄와 달라진다. 그림자·윤곽선은 배치에 영향이 없다 */
.paper {
  box-sizing: border-box; width: 210mm; min-height: 297mm; padding: 15mm 12mm; margin: 0 auto;
  background: #fff; position: relative; transform-origin: top left;
  box-shadow: 0 2px 14px rgba(15, 23, 42, 0.12); outline: 1px solid #cbd5e1;
}
/* 묶음마다 독립 서식 맥락 — 인쇄 시트와 같다 (잰 높이 = 쪽 상자 안에서의 높이) */
.doc-flow-group { display: flow-root; }
.paper-readonly { user-select: none; cursor: default; }
.paper-readonly :deep(*) { color: #475569; }
/* 꼬리 측정용 — 본문과 같은 폭, 보이지 않음 (display:none 이면 잴 수 없다) */
.paper-measure { position: absolute; left: 12mm; top: 0; width: 186mm; visibility: hidden; pointer-events: none; }

/* 안내 겹층 */
.paper-guides { position: absolute; inset: 0; pointer-events: none; }
.guide-break { position: absolute; left: 0; right: 0; height: 0; border-top: 1px dashed #3b82f6; }
.guide-label {
  position: absolute; right: 2mm; top: -8px; font-size: 10px; line-height: 15px; font-weight: 700;
  color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 0 5px; white-space: nowrap;
}
.guide-footer {
  position: absolute; left: 12mm; width: 186mm; box-sizing: border-box;
  background: repeating-linear-gradient(135deg, rgba(148, 163, 184, 0.10) 0 8px, rgba(148, 163, 184, 0.18) 8px 16px);
  border: 1px dashed #94a3b8; border-radius: 4px;
  display: flex; align-items: center; justify-content: center;
}
.guide-footer span { font-size: 12px; font-weight: 600; color: #64748b; background: rgba(255, 255, 255, 0.85); padding: 1px 8px; border-radius: 6px; }

/* 편집 중 표시 — 배치에 영향 없는 것만 (셀 선택 · '끝.' 자리 · 셀 기준 위치) */
:deep(.doc-body-html td), :deep(.doc-body-html th) { position: relative; }
:deep(.doc-body-html .selectedCell)::after { content: ''; position: absolute; inset: 0; background: rgba(59, 130, 246, 0.12); pointer-events: none; }
:deep(.doc-endmark) { color: #94a3b8; }
</style>
<style scoped src="../docBodyType.css"></style>
