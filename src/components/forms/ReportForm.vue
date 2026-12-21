<template>
  <div class="space-y-6">
    <!-- PDF 사본 안내: 왜 상신이 막히는지 상시 노출한다 (버튼 옆이 아니라 폼 상단) -->
    <div v-if="!modelValue.snapshotFileId" class="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3.5">
      <p class="text-sm font-bold text-amber-900">PDF 사본이 없으면 상신할 수 없어요</p>
      <p class="text-xs text-amber-800 mt-1 leading-relaxed">
        결재 시점의 내용을 남기려면 PDF 사본이 필요해요. 구글 문서에서 [파일 → 다운로드 → PDF]로 받아 첨부해 주세요.
      </p>
      <p class="text-[11px] text-amber-700 mt-2 leading-relaxed">
        링크만 두면 결재가 끝난 뒤 본문이 바뀌어도 알 수 없고, 작성자가 퇴사하면 문서가 사라져요. PDF 사본이 결재 시점을 그대로 남깁니다.
      </p>
    </div>
    <div v-else class="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3.5">
      <p class="text-sm font-bold text-emerald-900">✅ PDF 사본이 첨부됐어요. 상신할 수 있어요.</p>
      <p class="text-xs text-emerald-800 mt-1 leading-relaxed">결재 시점의 내용이 이 사본으로 남습니다.</p>
    </div>

    <!-- 제목·시행일: 데스크톱 2열 / 모바일 1열 -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
      <div>
        <label class="text-xs font-semibold text-slate-600 block mb-1">문서 제목 <span class="text-red-500">*</span></label>
        <input
          :value="modelValue.title || ''"
          @input="set('title', $event.target.value)"
          @blur="touched.title = true"
          class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
          placeholder="보고 제목을 입력하세요">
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
      <label class="text-xs font-semibold text-slate-600 block mb-1">구글 문서 링크 <span class="text-red-500">*</span></label>
      <input
        :value="modelValue.gdocUrl || ''"
        @input="set('gdocUrl', $event.target.value)"
        @blur="touched.gdocUrl = true"
        class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
        placeholder="https://docs.google.com/document/d/...">
      <p v-if="errors.gdocUrl" class="text-red-500 text-xs mt-1">{{ errors.gdocUrl }}</p>
    </div>

    <!-- PDF 사본: 선택·파일명 표시까지만 (업로드는 별도 작업) -->
    <div>
      <label class="text-xs font-semibold text-slate-600 block mb-2">📄 PDF 사본 <span class="text-red-500">*</span></label>
      <button
        type="button"
        @click="fileInput.click()"
        class="w-full border-2 border-dashed rounded-xl px-6 py-6 min-h-[44px] text-center transition"
        :class="modelValue.snapshotFileId ? 'border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50' : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50'">
        <p class="text-sm text-slate-500">PDF 파일을 <span class="text-blue-600 font-semibold">클릭하여 선택</span></p>
        <p class="text-[11px] text-slate-400 mt-1">지금은 파일명만 기록돼요 (업로드 미구현)</p>
      </button>
      <input ref="fileInput" type="file" accept="application/pdf,.pdf" class="hidden" @change="pickSnapshot">

      <div v-if="modelValue.snapshotFileId" class="mt-3 flex items-center justify-between bg-slate-50 rounded-lg px-4 py-2.5 border border-slate-100">
        <div class="min-w-0">
          <p class="text-sm font-medium text-slate-800 truncate">{{ modelValue.snapshotFileName || 'PDF 사본' }}</p>
          <p class="text-[11px] text-slate-400">업로드 미구현 · 임시 식별자 {{ modelValue.snapshotFileId }}</p>
        </div>
        <button type="button" @click="clearSnapshot"
          class="text-red-400 hover:text-red-600 text-xs font-semibold shrink-0 ml-3 px-2 min-h-[44px] transition">삭제</button>
      </div>
      <p v-if="errors.snapshotFileId" class="text-red-500 text-xs mt-1">{{ errors.snapshotFileId }}</p>
    </div>

    <div>
      <label class="text-xs font-semibold text-slate-600 block mb-1">요약 <span class="text-slate-400 font-normal text-[10px]">(선택)</span></label>
      <textarea
        rows="4"
        :value="modelValue.summary || ''"
        @input="set('summary', $event.target.value)"
        class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
        placeholder="결재자가 먼저 볼 요약을 적어 주세요..."></textarea>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  modelValue: { type: Object, default: () => ({}) }
})
const emit = defineEmits(['update:modelValue'])

const fileInput = ref(null)
const touched = ref({})

// 부모 객체를 직접 바꾸지 않는다 — 항상 사본을 만들어 emit 한다.
const set = (key, value) => emit('update:modelValue', { ...props.modelValue, [key]: value })

const errors = computed(() => ({
  title: touched.value.title && !(props.modelValue.title || '').trim() ? '문서 제목을 입력해 주세요.' : '',
  effectiveDate: touched.value.effectiveDate && !props.modelValue.effectiveDate ? '시행일을 선택해 주세요.' : '',
  gdocUrl: gdocUrlError.value,
  snapshotFileId: touched.value.snapshotFileId && !props.modelValue.snapshotFileId ? 'PDF 사본을 첨부해 주세요.' : ''
}))

const gdocUrlError = computed(() => {
  if (!touched.value.gdocUrl) return ''
  const url = (props.modelValue.gdocUrl || '').trim()
  if (!url) return '구글 문서 링크를 입력해 주세요.'
  if (!url.includes('docs.google.com')) return 'docs.google.com 으로 시작하는 구글 문서 링크인지 확인해 주세요.'
  return ''
})

// 실제 업로드는 별도 작업이라 지금은 임시 식별자만 넣는다.
// 식별자와 파일명은 한 번에 emit 한다 (두 번 나눠 emit 하면 첫 값이 덮여 사라진다).
const pickSnapshot = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  touched.value.snapshotFileId = true
  emit('update:modelValue', {
    ...props.modelValue,
    snapshotFileId: `pending-${Date.now()}`,
    snapshotFileName: file.name
  })
}

const clearSnapshot = () => {
  touched.value.snapshotFileId = true
  const { snapshotFileId, snapshotFileName, ...rest } = props.modelValue
  emit('update:modelValue', rest)
}
</script>
