<template>
  <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
    <button
      v-for="opt in options"
      :key="opt.value"
      type="button"
      :disabled="disabled"
      :aria-pressed="modelValue === opt.value"
      @click="$emit('update:modelValue', opt.value)"
      class="text-left rounded-xl border-2 px-4 py-3 min-h-[44px] shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
      :class="modelValue === opt.value
        ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'"
    >
      <span class="flex items-center gap-2">
        <span class="text-lg shrink-0">{{ opt.icon }}</span>
        <span class="text-sm font-bold">{{ opt.label }}</span>
        <span v-if="modelValue === opt.value" class="ml-auto text-[11px] font-bold shrink-0">선택됨 ✓</span>
      </span>
      <span class="block text-[11px] mt-1" :class="modelValue === opt.value ? 'text-indigo-600' : 'text-slate-400'">
        {{ opt.desc }}
      </span>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { DOC_FORM, DOC_FORM_LABEL } from '../../utils/docTypes'

const props = defineProps({
  modelValue: { type: String, default: DOC_FORM.DRAFT },
  disabled: { type: Boolean, default: false },
  // R084 — 진입 전용화: 내부 기안에는 내부 3종만, 발송 작성에는 외부발송만 보인다 (null = 전부)
  allowed: { type: Array, default: null }
})
defineEmits(['update:modelValue'])

// 선택 상태는 테두리(2px) · 배경 · 글자색 3중으로 표시한다 (색만으로 구분하지 않는다).
const ALL_OPTIONS = [
  { value: DOC_FORM.DRAFT, label: DOC_FORM_LABEL.draft, icon: '📝', desc: '내부 결재를 받는 일반 문서' },
  { value: DOC_FORM.PROPOSAL, label: DOC_FORM_LABEL.proposal, icon: '💰', desc: '지출·구매 승인을 받는 문서' },
  { value: DOC_FORM.REPORT, label: DOC_FORM_LABEL.report, icon: '📊', desc: '구글 문서로 쓰고 PDF 사본을 남기는 보고' },
  { value: DOC_FORM.OFFICIAL, label: DOC_FORM_LABEL.official, icon: '📮', desc: '외부기관으로 나가는 공문 (결재 후 직인 날인·발송)' }
]
const options = computed(() =>
  props.allowed ? ALL_OPTIONS.filter(o => props.allowed.includes(o.value)) : ALL_OPTIONS)
</script>
