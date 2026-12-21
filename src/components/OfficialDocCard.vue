<template>
  <!-- 공문 서식 카드 (R080) — 결재 화면(DocDetailModal)과 상신 확인 미리보기(Draft)가 **같은 컴포넌트**를 쓴다.
       인쇄(Print.vue)·포털 수신 카드와 요소 배치를 맞춘다: 로고 머리 → 수신/제목 → 본문 → 붙임·끝. →
       (외부발송) 발신명의+직인 → 시행 → 하단 기관정보. ER-011 교훈: 같은 서식이 여러 곳에 복제되면 한 곳만 빠진다. -->
  <div class="bg-white rounded-xl border border-slate-200 shadow-sm px-6 py-6 max-h-[65vh] overflow-y-auto">
    <!-- 로고 머리 (R048 인쇄 서식 승계) — 시설 로고가 있으면 글자 기관명을 대신한다 -->
    <div v-if="org.logoImage || org.corpLogoImage" class="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
      <img v-if="org.corpLogoImage" :src="org.corpLogoImage" alt=""
        class="h-[40px] max-w-[96px] object-contain object-left justify-self-start">
      <span v-else></span>
      <img v-if="org.logoImage" :src="org.logoImage" alt=""
        class="h-[58px] max-w-[200px] object-contain col-start-2">
      <p v-else class="col-start-2 text-center text-[19px] font-bold tracking-[0.3em] text-slate-900 break-words">{{ org.orgName || '기관명' }}</p>
      <span></span>
    </div>
    <p v-else class="text-center text-[19px] font-bold tracking-[0.3em] text-slate-900 break-words">{{ org.orgName || '기관명' }}</p>
    <div class="border-t-2 border-slate-800 mt-3 mb-3"></div>
    <p class="text-[13px] text-slate-900 flex"><span class="inline-block w-14 font-bold shrink-0">수신</span>
      <span class="break-words">{{ isOutbound ? ((recipients || []).join(', ') || '-') : '내부결재' }}</span></p>
    <p class="text-[13px] text-slate-900 flex mt-0.5"><span class="inline-block w-14 shrink-0">(경유)</span></p>
    <p class="text-[13px] text-slate-900 flex mt-1"><span class="inline-block w-14 font-bold shrink-0">제목</span><span class="break-words font-bold">{{ title || '(제목 없음)' }}</span></p>
    <div class="border-t border-slate-300 mt-3 mb-4"></div>
    <!-- 품의서 사유 → 본문 → 보고 링크·요약 순 (서식별 있는 것만 그려진다) -->
    <p v-if="proposalReason" class="text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed mb-3">{{ proposalReason }}</p>
    <div v-if="body && bodyFormat === 'html'" class="doc-body-html text-sm text-slate-800 break-words leading-relaxed" v-html="cardBodyHtml"></div>
    <p v-else-if="body" class="text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">{{ body }}{{ attachments.length === 0 ? '  끝.' : '' }}</p>
    <p v-if="gdocUrl" class="text-[13px] text-slate-700 break-all mt-3">문서 링크:
      <a :href="gdocUrl" target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:underline">{{ gdocUrl }}</a></p>
    <p v-if="snapshotFileName || snapshotFileId" class="text-[13px] text-slate-700 mt-1">📄 PDF 사본: {{ snapshotFileName || 'PDF 사본' }}</p>
    <p v-if="summary" class="text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed mt-3">{{ summary }}</p>
    <!-- 붙임 — 마지막 항목 뒤 두 칸 '끝.' (R069와 같은 규칙). 이름 앞 번호·「붙임」은 떼고, 하나면 번호 없이 (attachmentLines) -->
    <div v-if="attachments.length" class="mt-5">
      <AttachmentLines :list="attachments" class="text-sm text-slate-800 leading-[1.9]" />
    </div>
    <!-- 발신명의 + 시설 직인 (외부발송만 — R066·R031). 직인은 직함 글자 위에 겹친다.
         보기 전용 카드라 상신 직후부터 보여 준다 — 실제 날인·발송은 Print의 완결 관문만.
         서명 이미지는 없다 (외부 공문은 성명 옆 서명을 찍지 않는다). -->
    <div v-if="isOutbound" class="flex justify-center mt-6 mb-1">
      <div class="relative inline-block">
        <p class="text-[17px] font-bold tracking-[0.4em] text-slate-900">{{ senderTitle }}</p>
        <img v-if="org.stampImage" :src="org.stampImage" alt="직인"
          class="absolute top-1/2 -translate-y-1/2 -right-3 h-[52px] w-[52px] object-contain opacity-90">
        <p v-else class="absolute top-1/2 -translate-y-1/2 -right-14 text-[10px] text-slate-300 whitespace-nowrap">직인 미등록</p>
      </div>
    </div>
    <!-- 결재란 — 인쇄(Print.approvalLine)와 같은 구성: 담당자(기안자) → 결재선(자동생략 제외, 기안자 중복 제외).
         서명 이미지는 인쇄에만 찍는다 (카드는 미리보기·결재 화면 — 서명 컬렉션을 매번 읽지 않는다). 대결은 '(○○○ 대결)' -->
    <div v-if="approvalLine.length" class="mt-5">
      <div class="h-2.5 bg-slate-200"></div>
      <div class="grid items-center gap-x-2 pt-1.5" :style="{ gridTemplateColumns: `repeat(${approvalLine.length}, minmax(0, 1fr))` }">
        <div v-for="(p, idx) in approvalLine" :key="idx" class="min-w-0 overflow-hidden">
          <p class="text-[12px] text-slate-900 whitespace-nowrap truncate">{{ p.title }} {{ p.name }}<span v-if="p.approved" class="text-emerald-600 ml-0.5">✓</span></p>
          <p v-if="p.delegatedByName" class="text-[10px] text-slate-500 truncate">({{ p.delegatedByName }} 대결)</p>
        </div>
      </div>
      <p class="text-[12px] text-slate-900 mt-0.5">협조자</p>
    </div>
    <div class="border-t border-slate-300 mt-2 pt-1.5">
      <p class="text-[12px] text-slate-700"><span class="inline-block w-12">시행</span>{{ docNo || '-' }}<span v-if="issueDateText"> ({{ issueDateText }})</span></p>
    </div>
    <!-- 하단 기관정보 — 인쇄 서식과 같은 단일 원천(orgFooterParts). 설정이 비어 있으면 그 줄만 빠진다 -->
    <div v-if="footer.address || footer.contact || footer.homepage" class="border-t border-slate-800 mt-2 pt-1.5 space-y-0.5">
      <div class="flex items-baseline justify-between gap-4">
        <p class="text-[11px] text-slate-700 break-words">
          <span v-if="footer.zip" class="inline-block min-w-[60px]">{{ footer.zip }}</span>
          <span>{{ footer.address }}</span>
        </p>
        <p v-if="footer.homepage" class="text-[11px] text-slate-700 break-all shrink-0">/ {{ footer.homepage }}</p>
      </div>
      <div class="flex items-baseline justify-between gap-4">
        <p class="text-[11px] text-slate-700">{{ footer.contact }}</p>
        <p v-if="footer.email" class="text-[11px] text-slate-700 break-all shrink-0">/ {{ footer.email }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { sanitizeHtml } from '../utils/sanitizeHtml'
import { appendEndMarkHtml, isAutoSkipped, stepTitle } from '../utils/docUtils'
import { orgFooterParts } from '../utils/facility'
import AttachmentLines from './AttachmentLines.vue'

const props = defineProps({
  // 시설 식별 재료 — settingsStore(자기 시설) 또는 같은 모양의 객체. orgName·orgHeadTitle·logoImage·corpLogoImage·stampImage + 기관정보 필드
  org: { type: Object, default: () => ({}) },
  isOutbound: { type: Boolean, default: false },
  title: { type: String, default: '' },
  recipients: { type: Array, default: () => [] },
  proposalReason: { type: String, default: '' },
  body: { type: String, default: '' },
  bodyFormat: { type: String, default: '' },
  gdocUrl: { type: String, default: '' },
  snapshotFileName: { type: String, default: '' },
  snapshotFileId: { type: String, default: '' },
  summary: { type: String, default: '' },
  attachments: { type: Array, default: () => [] },
  docNo: { type: String, default: '' },
  issueDate: { type: String, default: '' },   // YYYY-MM-DD
  // 결재란 재료 — 기안자와 결재선(상신 미리보기는 자동생략 적용된 submitReviewSteps, 상세는 문서의 reviewSteps)
  drafterName: { type: String, default: '' },
  drafterEmail: { type: String, default: '' },
  reviewSteps: { type: Array, default: () => [] }
})

// 결재란 — Print.approvalLine 과 같은 규칙 (담당자 먼저, 자동생략·기안자 단계 제외). 단계 이름은 stepTitle(label 우선)
const approvalLine = computed(() => {
  if (!props.drafterName && !props.drafterEmail && !props.reviewSteps.length) return []
  // 담당자(기안자)는 문서를 작성해 올린 사람이므로 항상 확인 표시가 붙는다 (담당자만 ✓가 없었다)
  const line = [{ title: '담당자', name: props.drafterName || props.drafterEmail || '-', approved: true, delegatedByName: '' }]
  props.reviewSteps.filter(s => !isAutoSkipped(s)).forEach(s => {
    if (s.email && s.email === props.drafterEmail) return
    line.push({ title: stepTitle(s), name: (s.name || '미지정').replace(/ *\(자동생략\)/, ''), approved: !!s.isApproved, delegatedByName: s.delegatedByName || '' })
  })
  return line
})

// R069 — 붙임이 있으면 '끝.'은 붙임 마지막 줄에, 없으면 본문 끝에 (Print와 같은 규칙). 표시 직전에 살균한다.
const cardBodyHtml = computed(() => {
  const html = sanitizeHtml(props.body || '')
  return props.attachments.length ? html : appendEndMarkHtml(html)
})
// 발신명의 = 시설명 + 직함 (R066 — 「예시빌리지원장」). Print.senderTitle 과 같은 조립 규칙
const senderTitle = computed(() => `${props.org.orgName || ''}${props.org.orgHeadTitle || ''}`)
const footer = computed(() => orgFooterParts(props.org))
const issueDateText = computed(() => {
  if (!props.issueDate) return ''
  const [y, m, d] = String(props.issueDate).split('-')
  return y && m && d ? `${y}. ${Number(m)}. ${Number(d)}.` : props.issueDate
})
</script>

<style scoped>
/* 편집기 본문(HTML) 서식 — v-html 이라 :deep() 로 겨냥한다. DocDetailModal(포털 카드)·Print 와 같은 규칙. */
.doc-body-html :deep(table) { border-collapse: collapse; width: 100%; margin: 6px 0; table-layout: fixed; }
.doc-body-html :deep(th), .doc-body-html :deep(td) { border: 1px solid #cbd5e1; padding: 4px 7px; vertical-align: top; word-break: break-word; }
.doc-body-html :deep(th) { background: #f1f5f9; font-weight: 700; }
.doc-body-html :deep(ul) { list-style: disc; padding-left: 1.4em; }
.doc-body-html :deep(ol) { list-style: decimal; padding-left: 1.4em; }
.doc-body-html :deep(h1), .doc-body-html :deep(h2), .doc-body-html :deep(h3) { font-weight: 700; margin: 10px 0 4px; }
.doc-body-html :deep(p) { margin: 3px 0; }
.doc-body-html :deep(blockquote) { border-left: 3px solid #cbd5e1; padding-left: 10px; color: #475569; margin: 6px 0; }
/* 공백·빈 줄 보존 — 편집기(Toast UI)는 연속 공백·빈 줄을 그대로 보여 주는데, 여기서 일반 HTML로
   그리면 브라우저가 연속 공백을 한 칸으로 줄이고 빈 <p>는 높이 0이 된다. 그러면 편집기에서 맞춘 들여쓰기·정렬이
   인쇄물·드라이브 PDF(인쇄 화면 캡처)에서 무너진다. pre-wrap = 공백은 그대로, 줄바꿈은 자동. */
.doc-body-html :deep(p), .doc-body-html :deep(li), .doc-body-html :deep(td), .doc-body-html :deep(th),
.doc-body-html :deep(h1), .doc-body-html :deep(h2), .doc-body-html :deep(h3), .doc-body-html :deep(blockquote) { white-space: pre-wrap; }
.doc-body-html :deep(p:empty)::before { content: '\00a0'; }
</style>
