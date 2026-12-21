<template>
  <!-- R091 — 붙임 순서 ↑↓. 맨 위·맨 아래에서는 해당 쪽 버튼이 비활성이다 -->
  <div class="flex flex-col shrink-0">
    <button type="button" @click.stop="$emit('move', -1)" :disabled="index === 0"
      :aria-label="`${index + 1}번 위로`"
      class="w-7 h-6 flex items-center justify-center rounded text-[11px] text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-25 disabled:hover:bg-transparent transition">▲</button>
    <button type="button" @click.stop="$emit('move', 1)" :disabled="index === total - 1"
      :aria-label="`${index + 1}번 아래로`"
      class="w-7 h-6 flex items-center justify-center rounded text-[11px] text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-25 disabled:hover:bg-transparent transition">▼</button>
  </div>
</template>

<script setup>
defineProps({
  index: { type: Number, required: true },
  total: { type: Number, required: true }
})
defineEmits(['move'])
</script>
