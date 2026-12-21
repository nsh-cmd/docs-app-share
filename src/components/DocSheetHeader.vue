<template>
  <!-- 공문 1면 머리 — 결재본 표시 · 로고/기관명 · 수신/참조/(경유)/제목.
       인쇄·드라이브 PDF(OfficialDocSheet)와 편집기 쪽 보기(EditorPaper)가 같은 것을 그린다 — 머리 높이를 재서 1쪽 본문 자리를 정하므로
       두 곳이 다르면 편집기 쪽 안내선이 인쇄와 어긋난다. 부모가 display:flow-root 묶음으로 감싼다(여백이 묶음 밖으로 새지 않게). -->
  <!-- R090 결재본 — 발송본과 헷갈리지 않게 머리에 밝힌다. 결재본에는 직인을 찍지 않는다(밖으로 나가는 문서가 아니다) -->
  <p v-if="s.approvalCopy" class="text-right text-[11px] font-bold text-slate-700 mb-2 tracking-wide">결재 원본 · 내부 보관용 (발송본 아님)</p>

  <!-- 로고 (R048). 샘플: 법인 로고가 작게 왼쪽에, 시설 로고가 크게 가운데.
       시설 로고가 있으면 그것이 기관명을 대신하므로 글자 기관명은 넣지 않는다 (샘플에도 없다). -->
  <div v-if="s.hasLogo" class="grid grid-cols-[1fr_auto_1fr] items-end gap-3 mb-4">
    <img v-if="s.org.corpLogoImage" :src="s.org.corpLogoImage" alt=""
      class="h-[46px] max-w-[110px] object-contain object-left justify-self-start">
    <span v-else></span>
    <img v-if="s.org.logoImage" :src="s.org.logoImage" alt=""
      class="h-[68px] max-w-[230px] object-contain col-start-2">
    <p v-else class="col-start-2 text-[20px] font-bold tracking-[0.3em] text-slate-900">{{ s.org.orgName || '' }}</p>
    <span></span>
  </div>
  <p v-else class="text-center text-[20px] font-bold tracking-[0.3em] text-slate-900 mb-5">{{ s.org.orgName || '' }}</p>

  <!-- 수신 / 경유 / 제목 -->
  <div class="border-t-2 border-b border-slate-800 py-2.5 space-y-1">
    <p class="text-[14px] text-slate-900 flex"><span class="inline-block w-16 font-bold shrink-0">수신</span><span class="break-words">{{ s.recipientsText }}</span></p>
    <p v-if="s.refsText" class="text-[14px] text-slate-900 flex"><span class="inline-block w-16 font-bold shrink-0">참조</span><span class="break-words">{{ s.refsText }}</span></p>
    <p class="text-[14px] text-slate-900"><span class="inline-block w-16 font-bold">(경유)</span></p>
    <p class="text-[14px] text-slate-900 flex"><span class="inline-block w-16 font-bold shrink-0">제목</span><span class="break-words">{{ s.title }}</span></p>
  </div>
</template>

<script setup>
// s = sheetModel.buildSheetModel 의 결과 (읽기 없음)
defineProps({ s: { type: Object, required: true } })
</script>
