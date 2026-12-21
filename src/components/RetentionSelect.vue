<template>
  <!-- 보존기간 선택 — 기안·접수·설정 기본값·문서 상세(관리자)가 같은 것을 쓴다.
       고른 단계의 책정기준(공공기록물법 시행령 [별표 1] 요약)을 바로 아래에 보여 준다. -->
  <div class="space-y-1.5">
    <select :value="modelValue || ''" :disabled="disabled" @change="$emit('update:modelValue', $event.target.value)"
      class="w-full border border-slate-200 rounded-xl px-4 py-3 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:bg-slate-50 disabled:text-slate-500"
      :class="compact ? '!py-2 !min-h-0 !rounded-lg !px-3' : ''">
      <option value="">{{ placeholder }}</option>
      <option v-for="t in RETENTION_TIERS" :key="t.code" :value="t.code">
        {{ t.label }}{{ t.code === defaultCode ? ' (기본값)' : '' }}
      </option>
    </select>
    <p v-if="showHelp && criteria" class="text-xs text-slate-500 leading-relaxed bg-slate-50 rounded-xl px-3 py-2">{{ criteria }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { RETENTION_TIERS, retentionCriteria } from '../utils/retention'

const props = defineProps({
  modelValue: { type: String, default: '' },
  defaultCode: { type: String, default: '' },     // 시설 기본값 — 목록에 「(기본값)」으로 표시
  disabled: { type: Boolean, default: false },
  placeholder: { type: String, default: '보존기간을 고르세요' },
  showHelp: { type: Boolean, default: true },
  compact: { type: Boolean, default: false }
})
defineEmits(['update:modelValue'])
const criteria = computed(() => retentionCriteria(props.modelValue))
</script>
