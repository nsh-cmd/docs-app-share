<template>
  <div class="p-8 pb-20 max-w-3xl mx-auto">
    <header class="mb-8">
      <div class="flex items-center gap-3">
        <div class="p-2.5 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl text-white shadow-sm">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"></path>
          </svg>
        </div>
        <div>
          <h1 class="text-2xl font-bold text-slate-900">공지 · 패치 내역</h1>
          <p class="text-sm text-slate-500 mt-0.5">
            현재 버전:
            <span class="font-mono font-bold text-indigo-600">v{{ APP_VERSION }}</span>
            <span class="text-slate-400 ml-1">({{ APP_VERSION_DATE }})</span>
          </p>
        </div>
      </div>
    </header>

    <!-- 공지사항 (R054) — 관리자가 올리는 공지 한 칸. 같은 시설 전 직원이 본다. 편집은 관리자만. -->
    <section
      v-if="noticeText || isAdmin"
      class="mb-6 rounded-3xl border shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-hidden"
      :class="noticeText ? 'border-amber-200 bg-amber-50/60' : 'border-dashed border-slate-200 bg-slate-50/40'"
    >
      <div class="px-7 py-5">
        <!-- 보기 -->
        <template v-if="!editing">
          <div class="flex items-start gap-3">
            <span class="text-lg leading-none mt-0.5">📢</span>
            <div class="flex-1 min-w-0">
              <p v-if="noticeText" class="text-[15px] text-slate-800 font-medium whitespace-pre-line leading-relaxed">{{ noticeText }}</p>
              <p v-else class="text-[14px] text-slate-400">등록된 공지가 없습니다. {{ isAdmin ? '오른쪽 버튼으로 공지를 올릴 수 있어요.' : '' }}</p>
              <p v-if="noticeText && noticeUpdatedAt" class="text-[12px] text-slate-400 mt-2">
                {{ formatWhen(noticeUpdatedAt) }}{{ noticeUpdatedBy ? ' · ' + noticeUpdatedBy : '' }}
              </p>
            </div>
            <button
              v-if="isAdmin"
              @click="startEdit"
              class="shrink-0 min-h-[36px] px-3 rounded-lg text-[13px] font-semibold text-amber-700 bg-white border border-amber-200 hover:bg-amber-50 transition"
            >{{ noticeText ? '수정' : '공지 올리기' }}</button>
          </div>
        </template>

        <!-- 편집 (관리자) -->
        <template v-else>
          <label class="block text-[13px] font-semibold text-slate-600 mb-2">📢 공지사항 (전 직원에게 보입니다)</label>
          <textarea
            v-model="draft"
            rows="3"
            :maxlength="MAX_NOTICE"
            placeholder="예: 8/20(수) 오전 서버 점검이 있습니다. 그 시간에는 접속이 잠시 끊길 수 있어요."
            class="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400 transition resize-none leading-relaxed"
          ></textarea>
          <div class="flex items-center gap-2 mt-3 flex-wrap">
            <span class="text-[12px] text-slate-400 mr-auto">{{ draft.length }}/{{ MAX_NOTICE }}자</span>
            <button
              @click="cancelEdit"
              class="min-h-[40px] px-4 rounded-xl text-[13px] font-semibold text-slate-500 bg-white border border-slate-200 hover:bg-slate-50 transition"
            >취소</button>
            <button
              @click="saveNotice"
              :disabled="saving"
              class="min-h-[40px] px-5 rounded-xl text-[13px] font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 transition shadow-sm"
            >{{ saving ? '저장 중…' : '저장' }}</button>
          </div>
          <p class="text-[12px] text-slate-400 mt-2">내용을 비우고 저장하면 공지가 내려갑니다.</p>
        </template>
      </div>
    </section>

    <div class="space-y-5">
      <div
        v-for="(release, idx) in CHANGELOG"
        :key="release.version"
        class="bg-white rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-hidden"
      >
        <div
          class="px-7 py-5 border-b border-slate-50 flex items-center gap-4"
          :class="idx === 0 ? 'bg-gradient-to-r from-indigo-50/80 to-blue-50/40' : 'bg-slate-50/30'"
        >
          <div class="flex items-center gap-3">
            <span class="font-mono font-bold text-lg text-slate-800">v{{ release.version }}</span>
            <span
              v-if="idx === 0"
              class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-600 text-white shadow-sm"
            >최신</span>
          </div>
          <span class="text-[13px] text-slate-400 font-medium ml-auto">{{ release.date }}</span>
        </div>
        <ul class="px-7 py-5 space-y-2.5">
          <li
            v-for="change in release.changes"
            :key="change"
            class="flex items-start gap-3 text-[14px] text-slate-700 leading-relaxed"
          >
            <span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0"></span>
            {{ change }}
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { getDoc, setDoc } from 'firebase/firestore'
import { APP_VERSION, APP_VERSION_DATE, CHANGELOG } from '../changelog'
import { settingsDocRef } from '../utils/facility'
import { useAuthStore } from '../store/auth'
import { useDialog } from '../composables/useDialog'

const authStore = useAuthStore()
const { showAlert } = useDialog()
const MAX_NOTICE = 500

// 공지는 시설별 설정 문서 하나(settings/notice)에 담는다 — 규칙상 같은 시설 전원이 읽고 관리자만 쓴다.
const noticeText = ref('')
const noticeUpdatedAt = ref(null)
const noticeUpdatedBy = ref('')
const editing = ref(false)
const draft = ref('')
const saving = ref(false)

const isAdmin = computed(() => ['admin', 'superadmin'].includes(authStore.profile?.role))

const formatWhen = (v) => {
  const d = v?.toDate?.() || (v ? new Date(v) : null)
  if (!d || isNaN(d)) return ''
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const loadNotice = async () => {
  try {
    const snap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'notice'))
    if (snap.exists()) {
      const d = snap.data()
      noticeText.value = d.text || ''
      noticeUpdatedAt.value = d.updatedAt || null
      noticeUpdatedBy.value = d.updatedByName || d.updatedBy || ''
    }
  } catch (e) {
    console.error('공지 로드 실패:', e)
  }
}

const startEdit = () => { draft.value = noticeText.value; editing.value = true }
const cancelEdit = () => { editing.value = false }

const saveNotice = async () => {
  if (saving.value) return
  saving.value = true
  try {
    const text = draft.value.trim()
    await setDoc(
      settingsDocRef(authStore.activeFacilityId, 'notice'),
      { text, updatedAt: new Date(), updatedBy: authStore.user?.email || '', updatedByName: authStore.profile?.name || '' },
      { merge: true }
    )
    noticeText.value = text
    noticeUpdatedAt.value = new Date()
    noticeUpdatedBy.value = authStore.profile?.name || authStore.user?.email || ''
    editing.value = false
  } catch (e) {
    console.error('공지 저장 실패:', e)
    await showAlert('저장 실패', '공지를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error')
  } finally {
    saving.value = false
  }
}

onMounted(loadNotice)
</script>
