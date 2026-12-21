<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
    <!-- 미리보기(slot)가 있으면 A4 한 장(210mm)이 줄지 않고 들어갈 만큼 넓힌다 — 결재자가 볼 공문 모양을 상신 전에 기안자가 먼저 본다.
         미리보기가 인쇄와 같은 A4 쪽 상자가 됐다 — 화면이 좁을 때만 쪽 상자가 비율대로 줄어든다. -->
    <div class="bg-white rounded-2xl shadow-2xl w-full overflow-hidden max-h-[94vh] flex flex-col" :class="$slots.preview ? 'max-w-[calc(210mm+3rem)]' : 'max-w-sm'">
      <div class="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
        <h3 class="font-bold text-slate-800">📤 상신 확인</h3>
        <button @click="$emit('cancel')" class="text-slate-400 hover:text-slate-600 transition min-h-[44px] px-2">✕</button>
      </div>
      <div class="p-6 space-y-4 overflow-y-auto">
        <div v-if="$slots.preview">
          <p class="text-xs font-semibold text-slate-500 mb-2">인쇄·드라이브 PDF 와 같은 모양입니다 — 쪽나눔·붙임·수신처·공개여부를 확인한 뒤 상신하세요</p>
          <div class="bg-slate-100 rounded-xl py-3">
            <slot name="preview" />
          </div>
        </div>
        <dl class="space-y-2.5 text-sm">
          <div class="flex gap-3">
            <dt class="w-14 shrink-0 text-xs font-semibold text-slate-400 pt-0.5">서식</dt>
            <dd class="font-semibold text-slate-800">{{ formLabel }}</dd>
          </div>
          <div class="flex gap-3">
            <dt class="w-14 shrink-0 text-xs font-semibold text-slate-400 pt-0.5">제목</dt>
            <dd class="font-semibold text-slate-800 break-all">{{ title || '(제목 없음)' }}</dd>
          </div>
          <!-- 부여될 번호 — 카운터를 읽기만 해서 계산한 예정 번호. 동시 상신이면 하나 뒤로 밀릴 수 있다 -->
          <div v-if="notice" class="text-[12px] text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2 mb-3 leading-relaxed">{{ notice }}</div>
          <div v-if="expectedNo" class="flex gap-3">
            <dt class="w-14 shrink-0 text-xs font-semibold text-slate-400 pt-0.5">번호</dt>
            <dd class="font-semibold text-slate-800">{{ expectedNo }} <span class="text-[11px] font-normal text-slate-400">{{ expectedNoFixed ? '' : '(예정 — 상신 순서에 따라 하나 뒤로 밀릴 수 있어요)' }}</span></dd>
          </div>
          <div class="flex gap-3">
            <dt class="w-14 shrink-0 text-xs font-semibold text-slate-400 pt-0.5">결재선</dt>
            <dd class="text-slate-700 leading-relaxed">{{ lineSummary }}</dd>
          </div>
          <!-- 공개여부 (R047) — 공문 하단 기관정보 줄 끝에 찍히는 값 그대로 (2026-10-28) -->
          <div v-if="disclosure" class="flex gap-3">
            <dt class="w-14 shrink-0 text-xs font-semibold text-slate-400 pt-0.5">공개여부</dt>
            <dd class="font-semibold text-slate-800">{{ disclosure }}</dd>
          </div>
          <!-- 보존기간 (v2.1.62) — 상신 뒤에는 관리자만 바꿀 수 있다 -->
          <div v-if="retention" class="flex gap-3">
            <dt class="w-14 shrink-0 text-xs font-semibold text-slate-400 pt-0.5">보존기간</dt>
            <dd class="font-semibold text-slate-800">{{ retention }} <span class="text-[11px] font-normal text-slate-400">(완결 다음 해부터 · 상신 뒤에는 관리자만 변경)</span></dd>
          </div>
        </dl>

        <p class="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 leading-relaxed">
          상신 후에도 결재자가 아직 아무도 승인하지 않았다면 직접 <strong>회수</strong>할 수 있어요.
          승인이 시작된 뒤에는 결재자에게 <strong>반려</strong>를 요청하세요.
        </p>

        <!-- R081 — 붙임 업로드 진행 표시 (접수 화면과 같은 모양). 오래 걸릴 때 멈춘 게 아님을 보여준다 -->
        <div v-if="uploadProgress && !uploadError" class="bg-orange-50 rounded-xl p-4 border border-orange-200">
          <div class="flex items-center gap-3">
            <svg class="w-5 h-5 text-orange-500 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
            </svg>
            <div class="flex-1">
              <p class="text-xs text-orange-800 font-semibold">{{ uploadProgress }}</p>
              <div class="w-full bg-orange-200 rounded-full h-1.5 mt-1.5">
                <div class="bg-orange-500 h-1.5 rounded-full transition-all" :style="{ width: uploadPercent + '%' }"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- 업로드 실패 — 모달을 닫지 않고 여기서 알린다. [상신하기]를 다시 누르면 실패한 파일부터 재시도된다 -->
        <div v-if="uploadError" class="bg-red-50 rounded-xl px-4 py-3 border border-red-200">
          <p class="text-xs text-red-700 font-semibold leading-relaxed">⚠️ {{ uploadError }}</p>
          <p class="text-[11px] text-red-500 mt-1">[상신하기]를 다시 누르면 실패한 파일부터 다시 올려요. 문서번호는 그대로 유지됩니다.</p>
        </div>

        <div class="flex gap-3 pt-1">
          <button @click="$emit('cancel')" :disabled="submitting"
            class="flex-1 border border-slate-200 text-slate-600 rounded-xl py-2.5 min-h-[44px] text-sm font-semibold hover:bg-slate-50 transition disabled:opacity-50">
            취소
          </button>
          <button @click="$emit('confirm')" :disabled="submitting"
            class="flex-1 bg-blue-600 text-white rounded-xl py-2.5 min-h-[44px] text-sm font-semibold hover:bg-blue-700 transition shadow-sm disabled:opacity-50">
            {{ submitting ? '상신 중...' : '상신하기' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  formLabel: { type: String, default: '' },
  title: { type: String, default: '' },
  reviewSteps: { type: Array, default: () => [] },
  submitting: { type: Boolean, default: false },
  // R081 — 붙임 업로드 진행·오류 (Draft.vue 가 채운다)
  uploadProgress: { type: String, default: '' },
  uploadPercent: { type: Number, default: 0 },
  uploadError: { type: String, default: '' },
  // 부여될 번호 — Draft.vue 가 카운터를 읽어 계산. expectedNoFixed 는 재상신(이미 번호 있음)일 때 true
  expectedNo: { type: String, default: '' },
  expectedNoFixed: { type: Boolean, default: false },
  // ER-020 — 상신과 동시에 완결되는 경우(기안자가 그 결재선의 마지막 결재권자) 미리 알린다
  notice: { type: String, default: '' },
  // 공개여부 표시값 — 예: '공개' · '비공개(6)' (disclosureLabel)
  disclosure: { type: String, default: '' },
  // 보존기간 표시값 — 예: '3년' (retentionLabel)
  retention: { type: String, default: '' }
})
defineEmits(['confirm', 'cancel'])

const lineSummary = computed(() => {
  const names = props.reviewSteps.map(s => s.name || s.label).filter(Boolean)
  return names.length ? names.join(' → ') : '설정된 결재선이 없습니다.'
})
</script>
