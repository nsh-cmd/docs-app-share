<template>
  <div class="doc-sheet-root" :data-page-count="pageCount" :data-footer-moved="footerMoved ? '1' : '0'">
    <!-- ───────── 측정용 원본 (화면 밖·보이지 않음, 폭 186mm) ─────────
         공문서 표준 양식 (R033): 기관명 / 수신 / (경유) / 제목 / 본문 / 붙임 / 결재란 / 시행 / 기관정보.
         세 묶음으로 나눠 그린다 — 머리(1쪽 위) · 본문(쪽마다 이어짐) · 꼬리(마지막 쪽 맨 아래).
         여기 그린 것을 재서 쪽을 나누고, 아래 쪽 상자에 복제해 보여 준다 (인쇄·PDF 도 그 쪽 상자). -->
    <div ref="srcEl" class="doc-src" aria-hidden="true">
      <!-- 머리 -->
      <div ref="headEl" class="doc-flow-group">
        <DocSheetHeader :s="s" />
      </div>

      <!-- 본문 -->
      <div ref="bodyEl" class="doc-flow-group print-body py-5 space-y-4">
        <p v-if="s.contentMissing" class="text-[14px] text-slate-600">본문이 저장되지 않은 문서입니다.</p>
        <template v-else>
          <!-- 붙임이 없으면 본문 마지막 줄 끝에 '끝.' 이 붙는다 (행정업무운영편람) — 붙이는 것은 부모(Print)가 한다 -->
          <p v-if="s.proposalReason" class="text-[14px] text-slate-900 whitespace-pre-wrap break-words leading-[1.9]">{{ s.proposalReason }}</p>
          <!-- 편집기 본문(bodyFormat:'html')은 살균된 HTML. 옛 plain text 문서는 그대로 pre-wrap (하위호환) -->
          <div v-if="s.bodyHtml" class="doc-body-html text-[14px] text-slate-900 break-words leading-[1.9]" v-html="s.bodyHtml"></div>
          <p v-else-if="s.bodyText" class="text-[14px] text-slate-900 whitespace-pre-wrap break-words leading-[1.9]">{{ s.bodyText }}</p>
          <!-- 보고 서식은 본문이 구글 문서에 있다 — 문서에 남는 것은 링크·사본·요약이다 -->
          <p v-if="s.summary" class="text-[14px] text-slate-900 whitespace-pre-wrap break-words leading-[1.9]">{{ s.summary }}</p>
          <p v-if="s.gdocUrl" class="text-[13px] text-slate-700 break-all">문서 링크: {{ s.gdocUrl }}</p>
          <p v-if="s.snapshotFileName" class="text-[13px] text-slate-700 break-words">PDF 사본: {{ s.snapshotFileName }}</p>
        </template>

        <!-- 붙임 — '끝.' 은 마지막 붙임 줄 끝에 두 칸 띄우고 붙는다 (샘플 두 건 모두 이 형태).
             파일 이름 앞의 번호·「붙임」은 떼고 번호는 여기서 매긴다. 하나면 번호 없이 (attachmentLines — 2026-10-28).
             「붙임」 뒤 두 칸·둘째 줄 내어쓰기는 AttachmentLines (v2.1.62) -->
        <div v-if="s.attachments.length > 0" class="pt-2">
          <AttachmentLines :list="s.attachments" class="text-[14px] text-slate-900 leading-[1.9]" />
        </div>
      </div>

      <!-- 꼬리 — 한 덩어리로 마지막 쪽 맨 아래 -->
      <div ref="footEl" class="doc-flow-group">
        <DocSheetFooter :s="s" />
      </div>
    </div>

    <!-- ───────── 쪽 상자 (A4) — 화면 미리보기 = 인쇄 = 드라이브 PDF ─────────
         안의 내용은 스크립트가 원본을 복제해 채운다 (Vue 가 관리하지 않는 영역). 좁은 화면에서는 비율대로 줄여 보여 준다. -->
    <div ref="previewEl" class="doc-preview">
      <div ref="pagesEl" class="doc-pages"></div>
    </div>
  </div>
</template>

<script setup>
// 공문 1면 — 쪽나눔 시트 (2쪽 공문 인쇄 시 결재란·기관정보가 2쪽 한가운데에 붙음)
// 데이터 읽기는 하지 않는다 — 부모(Print)가 만든 표시용 값(sheet)만 받아 그린다. 그래서 개발용 견본 화면이
// Firestore 없이 같은 컴포넌트를 그릴 수 있다 (dev-fixtures/print.html).
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { layoutFlow, renderPages } from '../utils/paginateDom'
import AttachmentLines from './AttachmentLines.vue'
import DocSheetHeader from './DocSheetHeader.vue'
import DocSheetFooter from './DocSheetFooter.vue'

defineProps({
  // { approvalCopy, isOutbound, recipientsText, refsText, title, org:{logoImage,corpLogoImage,orgName,stampImage},
  //   hasLogo, senderTitle, contentMissing, proposalReason, bodyHtml, bodyText, summary, gdocUrl, snapshotFileName,
  //   attachments:[{name}], approvalLine, lineSize, draftNo, effectiveDateText, footer, disclosureText, orgFooterEmpty }
  s: { type: Object, required: true }
})
const emit = defineEmits(['paginated'])

const srcEl = ref(null)
const headEl = ref(null)
const bodyEl = ref(null)
const footEl = ref(null)
const previewEl = ref(null)
const pagesEl = ref(null)
const pageCount = ref(0)
const footerMoved = ref(false)

const groups = () => ({ headerEl: headEl.value, bodyEl: bodyEl.value, footerEl: footEl.value })

// 좁은 화면에서는 쪽 상자(210mm)를 비율대로 줄여 보여 준다. transform 은 배치 크기를 바꾸지 않으므로
// 측정·캡처(offsetWidth)에는 영향이 없다. 인쇄에서는 CSS 가 풀어 준다.
const fitPreview = () => {
  const box = previewEl.value, pages = pagesEl.value
  if (!box || !pages) return
  const s = Math.min(1, box.clientWidth / (pages.offsetWidth || 1))
  pages.style.transform = s < 1 ? `scale(${s})` : ''
  box.style.height = s < 1 ? `${pages.offsetHeight * s}px` : ''
}

// 지금 그려진 원본으로 바로 쪽을 나눈다 (동기 — beforeprint 안에서도 부른다)
const paginateNow = () => {
  if (!srcEl.value || !pagesEl.value) return null
  const layout = layoutFlow(groups())
  renderPages(pagesEl.value, groups(), layout)
  pageCount.value = layout.pageCount
  footerMoved.value = layout.footerMoved
  fitPreview()
  // pages·measured 는 견본 화면(dev-fixtures/editor.html)이 편집기 쪽 경계와 견줘 보는 값이다
  emit('paginated', { pageCount: layout.pageCount, footerMoved: layout.footerMoved, pages: layout.pages, measured: layout.measured })
  return layout
}

// 원본이 바뀌면(서명·로고 로드, 결재본 전환 등) 잠깐 모았다가 다시 나눈다.
// requestAnimationFrame 은 숨은 프레임(PDF 자동 보관)에서 오지 않으므로 setTimeout 을 쓴다 (Print.vue waitFonts 와 같은 이유).
let timer = null
const schedule = () => {
  clearTimeout(timer)
  timer = setTimeout(paginateNow, 30)
}

/** 그림이 다 들어온 뒤 쪽을 다시 나눈다. 캡처·인쇄 전에 부른다. */
const refresh = async () => {
  await nextTick()
  const imgs = srcEl.value ? [...srcEl.value.querySelectorAll('img')] : []
  await Promise.all(imgs.map(img => (img.complete ? null : img.decode().catch(() => {}))))
  clearTimeout(timer)
  return paginateNow()
}

/** 쪽마다 그림 한 장 (드라이브 PDF 용) — 297mm 마다 잘라 붙이던 방식을 대신한다. */
const capturePages = async () => {
  await refresh()
  const { captureElementCanvas } = await import('../utils/docCapture')
  const out = []
  for (const page of [...pagesEl.value.children]) {
    await Promise.all([...page.querySelectorAll('img')].map(i => i.decode().catch(() => {})))
    out.push(await captureElementCanvas(page, { scale: 2 }))
  }
  return out
}

let observer = null
let resizeObserver = null
const onFonts = () => schedule()
onMounted(() => {
  observer = new MutationObserver(schedule)
  observer.observe(srcEl.value, { subtree: true, childList: true, attributes: true, characterData: true })
  srcEl.value.addEventListener('load', schedule, true)   // 로고·서명 그림이 늦게 들어오면 높이가 바뀐다
  document.fonts?.addEventListener?.('loadingdone', onFonts)
  window.addEventListener('beforeprint', paginateNow)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(fitPreview)
    resizeObserver.observe(previewEl.value)
  }
  paginateNow()
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  observer?.disconnect()
  resizeObserver?.disconnect()
  document.fonts?.removeEventListener?.('loadingdone', onFonts)
  window.removeEventListener('beforeprint', paginateNow)
})

defineExpose({ refresh, capturePages, pageCount })
</script>

<style scoped>
.doc-sheet-root { position: relative; }

/* 측정용 원본 — 화면 밖에서 실제로 배치돼야 잴 수 있다 (display:none 금지). 쪽 상자와 같은 폭·같은 세로 흐름. */
.doc-src {
  position: absolute; left: -10000px; top: 0;
  width: 186mm; visibility: hidden; pointer-events: none;
  display: flex; flex-direction: column;
}
/* 묶음마다 독립 서식 맥락 — 안쪽 여백(margin)이 묶음 밖으로 새지 않아, 잰 높이 = 쪽 상자 안에서의 높이 */
.doc-flow-group { display: flow-root; }

/* 쪽 상자: A4 한 장 = 210×297mm, 여백 15mm(위아래)·12mm(좌우) → 내용 186×267mm */
.doc-pages { width: 210mm; transform-origin: top left; }
.doc-pages :deep(.doc-page) {
  box-sizing: border-box; width: 210mm; height: 297mm; padding: 15mm 12mm;
  display: flex; flex-direction: column; overflow: hidden;
  /* 테두리(border)는 쓰지 않는다 — 1px 이라도 내용 폭이 186mm 보다 좁아져 잰 것과 줄바꿈이 달라진다. 윤곽선(outline)은 배치에 영향이 없다 */
  background: #fff; box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06); outline: 1px solid #f1f5f9;
  margin-bottom: 16px;
}
.doc-pages :deep(.doc-page > *) { flex-shrink: 0; }
.doc-pages :deep(.doc-page-window) { overflow: hidden; }
.doc-pages :deep(.doc-page-spacer) { flex: 1 1 auto; }

@media print {
  .doc-src { display: none !important; }
  .doc-preview { height: auto !important; }
  .doc-pages { transform: none !important; width: auto; }
  /* 인쇄는 @page 여백(15mm 12mm — Print.vue ensurePortraitPage)이 쪽 여백이다 → 상자는 내용 영역만.
     높이를 267mm 에서 0.5mm 줄인 것은 반올림으로 빈 쪽이 끼는 것을 막기 위해서다 (쪽 배정은 266mm 로 계산). */
  .doc-pages :deep(.doc-page) {
    width: 186mm; height: 266.5mm; padding: 0; margin: 0;
    box-shadow: none; outline: 0;
    break-after: page; page-break-after: always;
  }
  .doc-pages :deep(.doc-page:last-child) { break-after: auto; page-break-after: auto; }
}

/* 공문 본문(편집기 HTML) 서식은 docBodyType.css 하나로 — 편집기 쪽 보기(EditorPaper)도 같은 파일을 쓴다 (2026-10-28 쪽나눔 2단계) */
</style>
<style scoped src="./docBodyType.css"></style>
