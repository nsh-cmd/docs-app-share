<template>
  <!-- 붙임 파일 — 기안문·품의서·외부공문 공용 (R091).
       상신 시 드라이브 `{분류}/{기안번호}/`로 실제 업로드된다. 파일 실체(File)는 브라우저 메모리에만 있어
       임시저장에 남지 않는다 — 상신 전에 화면을 떠나면 다시 선택. 이미 올라간 붙임(회수·반려 후 복원)은
       '업로드됨 ✓'으로 함께 보인다 (ER-013). 여기서 삭제하면 문서 기록에서 빠진다.
       **이 목록의 순서가 곧 공문의 붙임 번호다** — 여러 개를 한꺼번에 넣으면 윈도우가 이름순으로 넘기므로 ↑↓로 맞춘다. -->
  <div>
    <label class="text-xs font-semibold text-slate-600 block mb-2">📎 붙임 파일 <span class="text-slate-400 font-normal text-[10px]">(선택)</span></label>
    <button
      type="button"
      @click="fileInput.click()"
      @dragover.prevent="isDragOver = true"
      @dragleave.prevent="isDragOver = false"
      @drop.prevent="onDrop"
      class="w-full border-2 border-dashed rounded-xl px-6 py-6 min-h-[44px] text-center transition"
      :class="isDragOver ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50'">
      <p class="text-sm text-slate-500">파일을 <span class="text-blue-600 font-semibold">끌어다 놓거나 클릭하여 선택</span></p>
      <p class="text-[11px] text-slate-400 mt-1"><span class="font-semibold text-slate-500">{{ UPLOAD_LIMIT_LABEL }}</span> · 상신할 때 드라이브에 올라가요 · 상신 전에 화면을 떠나면 다시 선택해야 해요</p>
    </button>
    <input ref="fileInput" type="file" multiple class="hidden" @change="onPick">
    <!-- 30MB 이상은 저장소 규칙이 "권한 없음"으로만 거부한다 — 고르는 순간 이유를 알리고 목록에 넣지 않는다 -->
    <p v-if="rejectNotice" class="mt-2 text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 leading-relaxed whitespace-pre-line">{{ rejectNotice }}</p>

    <div v-if="modelValue.length > 0" class="mt-3 space-y-2">
      <p v-if="modelValue.length > 1" class="text-[11px] text-slate-400">공문에는 이 순서대로 붙임 1, 2, 3…으로 적힙니다. ▲▼로 순서를 바꿀 수 있어요.</p>
      <div v-for="(file, idx) in modelValue" :key="idx"
        class="flex items-center gap-2 bg-slate-50 rounded-lg pl-1.5 pr-4 py-1.5 border border-slate-100">
        <OrderButtons v-if="modelValue.length > 1" :index="idx" :total="modelValue.length" @move="d => move(idx, d)" />
        <span class="text-[12px] font-bold text-slate-400 w-5 text-center shrink-0">{{ idx + 1 }}</span>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-slate-800 truncate">{{ file.name }}</p>
          <p class="text-[11px] text-slate-400">{{ file.size ? formatSize(file.size) + ' · ' : '' }}{{ file.status === 'uploaded' ? '업로드됨 ✓' : '상신 시 업로드' }}</p>
        </div>
        <button type="button" @click="remove(idx)"
          class="text-red-400 hover:text-red-600 text-xs font-semibold shrink-0 ml-3 px-2 min-h-[44px] transition">삭제</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import OrderButtons from '../OrderButtons.vue'
import { moveItem } from '../../utils/listOrder'
import { splitBySize, UPLOAD_LIMIT_LABEL } from '../../utils/uploadLimit'

const props = defineProps({
  modelValue: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:modelValue'])

const fileInput = ref(null)
const isDragOver = ref(false)
const rejectNotice = ref('')

const formatSize = (bytes) => {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

// 파일 실체(_file)를 함께 보존한다 — 상신 시 Draft.vue 가 드라이브에 올린다.
// (_file 은 Firestore 저장 직전에 제거된다 — content 저장은 attachments 자체를 뺀다)
const add = (files) => {
  const { accepted, rejected } = splitBySize(files)
  rejectNotice.value = rejected.join('\n')
  const picked = accepted.map(f => ({ name: f.name, size: f.size, status: 'pending', _file: f }))
  if (picked.length > 0) emit('update:modelValue', [...props.modelValue, ...picked])
}
const onPick = (e) => {
  add(Array.from(e.target.files))
  e.target.value = ''
}
const onDrop = (e) => {
  isDragOver.value = false
  add(Array.from(e.dataTransfer?.files || []))
}
const remove = (idx) => emit('update:modelValue', props.modelValue.filter((_, i) => i !== idx))
const move = (idx, dir) => emit('update:modelValue', moveItem(props.modelValue, idx, dir))
</script>
