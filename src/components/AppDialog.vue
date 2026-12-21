<template>
  <!-- 앱 공용 다이얼로그 — App.vue 에서 한 번만 마운트된다 (모든 화면이 공유).
       생김새는 기존 화면들의 다이얼로그를 그대로 따랐다 — 바뀐 것은 '한 곳에 있다'는 점과 입력(prompt) 지원. -->
  <div v-if="dialog.show" class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
       @click.self="dialog.onCancel">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
      <div class="p-6">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
               :class="dialog.type === 'error' ? 'bg-red-100 text-red-600' : (dialog.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-blue-100 text-blue-600')">
            <svg v-if="dialog.type === 'error'" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
            <svg v-else-if="dialog.type === 'success'" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <svg v-else class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          </div>
          <h3 class="text-lg font-bold text-slate-900">{{ dialog.title }}</h3>
        </div>

        <p v-if="dialog.message" class="text-sm text-slate-600 mb-4 leading-relaxed whitespace-pre-line">{{ dialog.message }}</p>

        <!-- 입력 모드 (브라우저 prompt 대체). 여러 줄이면 textarea. -->
        <template v-if="dialog.mode === 'prompt'">
          <textarea v-if="dialog.multiline" ref="inputEl" v-model="dialog.inputValue" rows="3"
            :placeholder="dialog.placeholder"
            class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm mb-1 focus:outline-none focus:ring-2 focus:ring-blue-500 transition resize-none"></textarea>
          <input v-else ref="inputEl" v-model="dialog.inputValue" type="text"
            :placeholder="dialog.placeholder"
            @keyup.enter="dialog.onConfirm"
            class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm mb-1 focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
          <p v-if="dialog.error" class="text-xs text-red-600 mb-3">{{ dialog.error }}</p>
          <div v-else class="mb-4"></div>
        </template>

        <div class="flex justify-end gap-2">
          <button v-if="dialog.mode !== 'alert'" @click="dialog.onCancel"
            class="px-4 py-2 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition">취소</button>
          <button @click="dialog.onConfirm"
            class="px-4 py-2 min-h-[44px] text-white text-sm font-semibold rounded-xl transition shadow-sm"
            :class="dialog.type === 'error' ? 'bg-red-600 hover:bg-red-700' : (dialog.type === 'success' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700')">
            {{ dialog.mode === 'alert' ? '확인' : dialog.confirmText }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick } from 'vue'
import { useDialog } from '../composables/useDialog'

const { dialog } = useDialog()
const inputEl = ref(null)

// 입력 모드로 열리면 바로 타이핑할 수 있게 커서를 넣어 준다 (브라우저 prompt 의 유일한 장점 보전)
watch(() => dialog.value.show, async (open) => {
  if (open && dialog.value.mode === 'prompt') {
    await nextTick()
    inputEl.value?.focus()
  }
})
</script>
