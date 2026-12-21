<template>
  <!-- 공문 1면 꼬리 — (외부발송) 발신명의·직인 → 회색 띠·결재란·협조자 → 시행/접수 → 기관정보(공개구분).
       인쇄·드라이브 PDF(OfficialDocSheet)와 편집기 쪽 보기(EditorPaper)·상신 미리보기가 같은 것을 그린다 — 꼬리 높이를 재서
       마지막 쪽 자리를 정하므로 두 곳이 다르면 편집기 안내선이 인쇄와 어긋난다. 부모가 display:flow-root 묶음으로 감싼다. -->
  <!-- 발신명의 + 시설 직인 (외부발송 전용, R031) — 직인은 완결·발송완료 문서에만 찍힌다 (부모의 printable 관문).
       직인은 명의 끝 글자(직함) **위에 겹쳐** 찍는다 (R066 — 실제 공문 날인 관행).
       v2.1.62 — 글자 25px·직인 70px, 회색 띠 위로 본문 두 줄(53.2px) 띄움. 크기·간격은 sheetModel.SENDER_BLOCK 하나에서 온다 -->
  <div v-if="s.isOutbound" class="flex justify-center" :style="{ marginTop: `${SB.topPx}px`, marginBottom: `${SB.gapPx}px` }">
    <div class="relative inline-block">
      <p class="font-bold text-slate-900"
        :style="{ fontSize: `${SB.fontPx}px`, letterSpacing: `${SB.trackingEm}em`, lineHeight: SB.lineHeight }">{{ s.senderTitle }}</p>
      <img v-if="s.org.stampImage && !s.approvalCopy" :src="s.org.stampImage" alt="직인"
        class="absolute top-1/2 -translate-y-1/2 object-contain opacity-90"
        :style="{ right: `${-SB.stampRightPx}px`, width: `${SB.stampPx}px`, height: `${SB.stampPx}px` }">
      <p v-else-if="!s.approvalCopy" class="absolute top-1/2 -translate-y-1/2 -right-16 text-[10px] text-slate-300 print:hidden">직인 미등록</p>
    </div>
  </div>

  <!-- 결재란 — 샘플의 회색 띠 구분선. 담당자(기안자)가 맨 앞에 오고, 서명은 이름 **오른쪽 옆**에 찍힌다 -->
  <div class="h-3 bg-slate-200"></div>
  <div class="pt-2">
    <!-- 한 줄에 고정한다 — 결재란이 두 줄로 넘어가면 공문 서식이 아니다.
         칸은 인원수만큼 균등 분할하고, 글자·서명 크기를 인원수에 맞춰 줄인다 (2·3·4인 세트). -->
    <div class="approval-line grid items-center gap-x-2"
      :style="{ gridTemplateColumns: `repeat(${s.approvalLine.length}, minmax(0, 1fr))` }">
      <div v-for="(p, idx) in s.approvalLine" :key="idx" class="flex items-center gap-1 min-w-0 overflow-hidden">
        <span class="text-slate-900 whitespace-nowrap truncate" :style="{ fontSize: s.lineSize.name }">{{ p.title }} {{ p.name }}</span>
        <img v-if="p.signature" :src="p.signature" alt="" class="object-contain object-left shrink-0 -my-1"
          :style="{ height: s.lineSize.sig, maxWidth: s.lineSize.sigW }">
        <span v-if="p.delegatedByName" class="text-slate-600 whitespace-nowrap truncate" :style="{ fontSize: s.lineSize.note }">({{ p.delegatedByName }} 대결)</span>
      </div>
    </div>
    <p class="text-[13px] text-slate-900 mt-0.5">협조자</p>
  </div>

  <!-- 시행 / 접수 -->
  <div class="flex items-baseline gap-x-16 mt-0.5">
    <p class="text-[13px] text-slate-900"><span class="inline-block w-12">시행</span>{{ s.draftNo }}<span v-if="s.effectiveDateText"> ({{ s.effectiveDateText }})</span></p>
    <p class="text-[13px] text-slate-900">접수</p>
  </div>

  <!-- 기관정보 — 샘플처럼 좌우로 벌린다 (주소는 왼쪽, 홈페이지는 오른쪽 끝) -->
  <div class="border-t border-slate-800 mt-1.5 pt-1.5 space-y-0.5">
    <div class="flex items-baseline justify-between gap-4">
      <p class="text-[12px] text-slate-800 break-words">
        <span v-if="s.footer.zip" class="inline-block min-w-[70px]">{{ s.footer.zip }}</span>
        <span>{{ s.footer.address }}</span>
      </p>
      <p v-if="s.footer.homepage" class="text-[12px] text-slate-800 break-all shrink-0">/ {{ s.footer.homepage }}</p>
    </div>
    <div class="flex items-baseline justify-between gap-4">
      <p class="text-[12px] text-slate-800">{{ s.footer.contact }}</p>
      <p class="text-[12px] text-slate-800 break-all shrink-0">
        <span v-if="s.footer.email">/ {{ s.footer.email }}</span>
        <span v-if="s.disclosureText" class="ml-6">/ {{ s.disclosureText }}</span>
      </p>
    </div>
    <p v-if="s.orgFooterEmpty" class="text-[12px] text-slate-400 print:hidden">
      설정 &gt; 기관 정보에 주소·전화 등을 입력하면 이 자리에 표시됩니다.
    </p>
  </div>
</template>

<script setup>
// s = sheetModel.buildSheetModel 의 결과 (읽기 없음)
import { SENDER_BLOCK as SB } from '../utils/sheetModel'
defineProps({ s: { type: Object, required: true } })
</script>
