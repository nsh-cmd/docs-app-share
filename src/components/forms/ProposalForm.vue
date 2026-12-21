<template>
  <div class="space-y-6">
    <!-- 제목·시행일: 데스크톱 2열 / 모바일 1열 -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
      <div>
        <label class="text-xs font-semibold text-slate-600 block mb-1">문서 제목 <span class="text-red-500">*</span></label>
        <input
          :value="modelValue.title || ''"
          @input="set('title', $event.target.value)"
          @blur="touched.title = true"
          class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
          placeholder="품의 제목을 입력하세요">
        <p v-if="errors.title" class="text-red-500 text-xs mt-1">{{ errors.title }}</p>
      </div>
      <div>
        <label class="text-xs font-semibold text-slate-600 block mb-1">시행일 <span class="text-red-500">*</span></label>
        <input
          type="date"
          :value="modelValue.effectiveDate || ''"
          @input="set('effectiveDate', $event.target.value)"
          @blur="touched.effectiveDate = true"
          class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
        <p v-if="errors.effectiveDate" class="text-red-500 text-xs mt-1">{{ errors.effectiveDate }}</p>
      </div>
    </div>

    <div>
      <label class="text-xs font-semibold text-slate-600 block mb-1">품의 사유 <span class="text-red-500">*</span></label>
      <textarea
        rows="4"
        :value="modelValue.proposalReason || ''"
        @input="set('proposalReason', $event.target.value)"
        @blur="touched.proposalReason = true"
        class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
        placeholder="이 지출·구매가 왜 필요한지 적어 주세요..."></textarea>
      <p v-if="errors.proposalReason" class="text-red-500 text-xs mt-1">{{ errors.proposalReason }}</p>
    </div>

    <div>
      <label class="text-xs font-semibold text-slate-600 block mb-1">본문 <span class="text-red-500">*</span></label>
      <RichEditor :model-value="modelValue.body || ''" @update:model-value="onBody" />
      <p v-if="errors.body" class="text-red-500 text-xs mt-1">{{ errors.body }}</p>
    </div>

    <!-- 붙임 파일 — 상신 시 드라이브 `내부/{기안번호}/`로 실제 업로드된다 (기안문과 동일 통로) -->
    <AttachmentPicker :model-value="attachments" @update:model-value="v => set('attachments', v)" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import RichEditor from './RichEditor.vue'
import AttachmentPicker from './AttachmentPicker.vue'
import { isBlankHtml } from '../../utils/sanitizeHtml'

const props = defineProps({
  modelValue: { type: Object, default: () => ({}) }
})
const emit = defineEmits(['update:modelValue'])

const touched = ref({})

// 부모 객체를 직접 바꾸지 않는다 — 항상 사본을 만들어 emit 한다.
const set = (key, value) => emit('update:modelValue', { ...props.modelValue, [key]: value })
const onBody = (html) => { touched.value.body = true; set('body', html) }

const attachments = computed(() => props.modelValue.attachments || [])

const errors = computed(() => ({
  title: touched.value.title && !(props.modelValue.title || '').trim() ? '문서 제목을 입력해 주세요.' : '',
  effectiveDate: touched.value.effectiveDate && !props.modelValue.effectiveDate ? '시행일을 선택해 주세요.' : '',
  proposalReason: touched.value.proposalReason && !(props.modelValue.proposalReason || '').trim() ? '품의 사유를 입력해 주세요.' : '',
  body: touched.value.body && isBlankHtml(props.modelValue.body) ? '본문을 입력해 주세요.' : ''
}))
</script>
