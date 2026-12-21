import { ref } from 'vue'

/**
 * 앱 공용 다이얼로그 (단일 원천).
 *
 * **브라우저 기본 창(alert·confirm·prompt)은 쓰지 않는다.** 앱과 생김새가 달라 직원이
 * "시스템 경고"로 오해하고, 문구·줄바꿈도 통제할 수 없다. 모든 알림·확인·입력은 이 모달로 낸다.
 *
 * 왜 컴포저블인가: 같은 다이얼로그 코드가 화면 9곳에 복사돼 있었고, 그래서 어느 사본에도
 * '입력 받기'가 없어 결국 브라우저 prompt() 를 쓰게 됐다. 한 곳에 두면 그 구멍이 생기지 않는다.
 *
 * 사용법 (기존 지역 구현과 시그니처 동일 — 호출부를 고칠 필요 없다):
 *   const { showAlert, showConfirm, showPrompt } = useDialog()
 *   await showAlert('저장 완료', '분류를 저장했습니다.', 'success')
 *   if (!await showConfirm('삭제', '되돌릴 수 없습니다. 계속할까요?')) return
 *   const reason = await showPrompt('반송 사유', '대장에 그대로 남습니다.', { required: true })
 *   if (reason === null) return   // 취소
 */

// 앱 전체가 공유하는 상태 — AppDialog.vue 가 루트에서 한 번만 렌더한다
const dialog = ref({
  show: false,
  title: '',
  message: '',
  type: 'info',          // info | success | error
  mode: 'alert',         // alert | confirm | prompt
  inputValue: '',
  placeholder: '',
  required: false,
  multiline: false,
  confirmText: '확인',
  error: '',
  onConfirm: () => {},
  onCancel: () => {}
})

const close = () => { dialog.value.show = false }

export function useDialog() {
  /** 알림 1개 — 사용자가 [확인]을 누르면 resolve */
  const showAlert = (title, message, type = 'info') => new Promise((resolve) => {
    dialog.value = {
      ...dialog.value,
      show: true, title, message, type, mode: 'alert', error: '',
      onConfirm: () => { close(); resolve() },
      onCancel: () => { close(); resolve() }
    }
  })

  /** 확인 — true(확인) / false(취소) */
  const showConfirm = (title, message, opts = {}) => new Promise((resolve) => {
    dialog.value = {
      ...dialog.value,
      show: true, title, message,
      type: opts.type || 'info', mode: 'confirm', error: '',
      confirmText: opts.confirmText || '확인',
      onConfirm: () => { close(); resolve(true) },
      onCancel: () => { close(); resolve(false) }
    }
  })

  /**
   * 입력 받기 — 입력 문자열 / 취소하면 **null** (빈 문자열과 구분된다).
   * opts: { required, placeholder, defaultValue, multiline, type, confirmText }
   */
  const showPrompt = (title, message, opts = {}) => new Promise((resolve) => {
    dialog.value = {
      ...dialog.value,
      show: true, title, message,
      type: opts.type || 'info', mode: 'prompt', error: '',
      inputValue: opts.defaultValue || '',
      placeholder: opts.placeholder || '',
      required: !!opts.required,
      multiline: !!opts.multiline,
      confirmText: opts.confirmText || '확인',
      onConfirm: () => {
        const v = (dialog.value.inputValue || '').trim()
        // 필수인데 비었으면 닫지 않고 그 자리에서 알려 준다 (브라우저 prompt 로는 못 했던 것)
        if (dialog.value.required && !v) {
          dialog.value.error = '내용을 입력해 주세요.'
          return
        }
        close()
        resolve(v)
      },
      onCancel: () => { close(); resolve(null) }
    }
  })

  return { dialog, showAlert, showConfirm, showPrompt }
}
