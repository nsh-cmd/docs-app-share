<template>
  <!-- 「AI 커넥터 연결 해제」 (SPEC-MCP-CONNECTOR-001 M6) — 모든 직원이 보는 사이드바 버튼. 내 계정의 커넥터 연결만 끊는다 -->
  <button @click="disconnect" :disabled="busy"
    class="w-full border border-slate-200 bg-white text-slate-600 rounded-xl py-2.5 text-[13px] font-semibold hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all shadow-sm flex items-center justify-center gap-2 mb-2 disabled:opacity-50">
    🤖 {{ busy ? '해제하는 중…' : 'AI 커넥터 연결 해제' }}
  </button>
</template>

<script setup>
import { ref } from 'vue'
import { useDialog } from '../composables/useDialog'
import { revokeMyAiConnector } from '../utils/aiConnector'

const { showAlert, showConfirm } = useDialog()
const busy = ref(false)

const disconnect = async () => {
  if (busy.value) return
  const ok = await showConfirm('AI 커넥터 연결 해제', 'Claude 같은 AI 도구에 내 계정을 연결해 두었다면 모두 끊습니다. 끊으면 그 AI 도구는 더 이상 문서를 읽지 못하고, 다시 쓰려면 AI 도구에서 새로 연결하면 됩니다. 계속할까요?', { confirmText: '연결 해제' })
  if (!ok) return
  busy.value = true
  try {
    const n = await revokeMyAiConnector()
    if (n > 0) await showAlert('연결 해제 완료', `AI 커넥터 연결 ${n}개를 끊었습니다.`, 'success')
    else await showAlert('연결 해제 완료', '끊을 AI 커넥터 연결이 없습니다.', 'info')
  } catch (e) {
    await showAlert('연결 해제 실패', '연결을 끊지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'error')
  } finally {
    busy.value = false
  }
}
</script>
