<template>
  <!-- 공문 붙임 줄 — 「붙임␣␣파일명 1부.  끝.」 (붙임 뒤 두 칸). 둘 이상이면 둘째 줄부터 첫 붙임 이름의 첫 글자에 맞춘다(내어쓰기).
       인쇄·드라이브 PDF·상신 미리보기(OfficialDocSheet)·편집기 쪽 보기(EditorPaper)·결재 카드·문서 상세가 이것 하나를 쓴다 —
       쪽나눔 측정도 이 줄을 재므로, 곳마다 따로 그리면 편집기 안내선과 인쇄 쪽 경계가 어긋난다.
       글자 크기·색은 부르는 쪽이 class 로 준다(각 줄에 붙는다). -->
  <div v-for="(line, idx) in attachmentLines(list)" :key="idx" class="flex" v-bind="$attrs">
    <!-- 앞머리 「붙임␣␣」: 공백이 접히지 않게 whitespace-pre. 둘째 줄부터는 같은 글자를 invisible 로 둬 폭이 정확히 같다 -->
    <span class="whitespace-pre shrink-0" :class="{ invisible: !line.label }" :aria-hidden="!line.label">{{ ATTACHMENT_LEAD }}</span>
    <span class="break-words min-w-0">{{ line.text }}</span>
  </div>
</template>

<script setup>
import { attachmentLines, ATTACHMENT_LEAD } from '../utils/attachments'

defineOptions({ inheritAttrs: false })
// list = 문서의 붙임 기록 [{ name }] (바꾸지 않는다)
defineProps({ list: { type: Array, default: () => [] } })
</script>
