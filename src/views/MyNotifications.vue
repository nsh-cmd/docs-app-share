<template>
  <div class="p-4 md:p-8 pb-20 max-w-2xl mx-auto">
    <header class="mb-6">
      <h1 class="text-2xl font-bold text-slate-900">내 알림</h1>
      <p class="text-sm text-slate-500 mt-1">결재·접수 알림을 이 기기의 알림(푸시)으로 받습니다.</p>
    </header>

    <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 md:p-6 space-y-5">

      <!-- 이 기기 상태 (기준 7 — 꺼져 있으면 본인 눈에 보인다) -->
      <div>
        <p class="text-xs font-semibold text-slate-600 mb-2">이 기기의 푸시 알림</p>
        <div class="flex items-center justify-between gap-3 border border-slate-200 rounded-xl bg-slate-50/60 px-4 py-3.5">
          <div class="min-w-0">
            <p class="text-sm font-semibold" :class="enabledHere ? 'text-emerald-700' : 'text-slate-500'">
              {{ enabledHere ? '✅ 켜져 있음' : '🔕 꺼져 있음' }}
            </p>
            <p class="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              {{ enabledHere ? '결재·접수 알림이 이 기기에 도착합니다.' : '켜면 앱을 닫아 두어도 알림이 옵니다. 기기마다 따로 켭니다.' }}
            </p>
          </div>
          <button @click="toggleHere" :disabled="busy"
            class="shrink-0 px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition shadow-sm disabled:opacity-50"
            :class="enabledHere ? 'bg-white border border-red-200 text-red-600 hover:bg-red-50' : 'bg-indigo-600 text-white hover:bg-indigo-700'">
            {{ busy ? '처리 중...' : (enabledHere ? '이 기기에서 끄기' : '이 기기에서 켜기') }}
          </button>
        </div>
        <p v-if="!supported" class="text-[11px] text-amber-600 bg-amber-50 border border-amber-100 rounded-xl px-4 py-2.5 mt-2 leading-relaxed">
          이 브라우저는 푸시를 지원하지 않아요. 휴대폰은 <strong>안드로이드 크롬</strong>에서 켜거나, <strong>아이폰은 사파리 공유 → 홈 화면에 추가</strong>한 뒤 그 앱에서 켜 주세요.
        </p>
        <p v-if="error" class="text-xs text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3 mt-2 leading-relaxed">{{ error }}</p>
        <p v-if="notice" class="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3 mt-2">{{ notice }}</p>
      </div>

      <!-- 받는 시간·종류 (기준 8 — 전부 끄기 말고 고를 수 있게) -->
      <div class="border-t border-slate-100 pt-5">
        <p class="text-xs font-semibold text-slate-600 mb-1">받는 시간</p>
        <p class="text-[11px] text-slate-400 mb-3">쉬는 시간의 알림을 막습니다. 문서·기록에는 영향이 없고, 알림만 조용해집니다.</p>
        <div class="space-y-2.5">
          <label class="flex items-center justify-between gap-3 cursor-pointer">
            <span class="text-sm text-slate-700">🌙 야간(21시~다음날 8시)에는 받지 않기</span>
            <input type="checkbox" v-model="prefs.quietNight" @change="savePrefs" class="w-5 h-5 accent-indigo-600">
          </label>
          <label class="flex items-center justify-between gap-3 cursor-pointer">
            <span class="text-sm text-slate-700">🛌 주말(토·일)에는 받지 않기</span>
            <input type="checkbox" v-model="prefs.quietWeekend" @change="savePrefs" class="w-5 h-5 accent-indigo-600">
          </label>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-5">
        <p class="text-xs font-semibold text-slate-600 mb-1">받는 종류</p>
        <p class="text-[11px] text-slate-400 mb-3">끄면 그 종류의 푸시만 오지 않습니다.</p>
        <div class="space-y-2.5">
          <label class="flex items-center justify-between gap-3 cursor-pointer">
            <span class="text-sm text-slate-700">✍️ 결재 (상신·승인·반려)</span>
            <input type="checkbox" v-model="kindApproval" @change="savePrefs" class="w-5 h-5 accent-indigo-600">
          </label>
          <label class="flex items-center justify-between gap-3 cursor-pointer">
            <span class="text-sm text-slate-700">📥 접수·배정 (새 공문 도착·담당 지정)</span>
            <input type="checkbox" v-model="kindInbound" @change="savePrefs" class="w-5 h-5 accent-indigo-600">
          </label>
        </div>
        <p class="text-[11px] text-slate-400 mt-3 leading-relaxed">
          알림 제목에는 문서 제목·이용자 이름이 들어가지 않습니다 — 잠금화면에 개인정보가 보이지 않게 하기 위해서예요.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuthStore } from '../store/auth'
import { pushSupported, pushEnabledHere, enablePush, disablePush } from '../utils/push'

const authStore = useAuthStore()
const supported = ref(true)
// 계정 기준 판정 — 같은 기기라도 "이 계정 문서"에 토큰이 등록돼 있어야 켜진 것이다 (계정 전환 함정)
const enabledHere = ref(pushEnabledHere(authStore.profile))
const busy = ref(false)
const error = ref('')
const notice = ref('')

// 저장 구조: users/{uid}.notifyPrefs = { enabled?, quietNight, quietWeekend, kinds: { approval, inbound } }
// enabled 는 이 화면에선 기기 단위 켜기/끄기로 대신한다 (전 기기 일괄 끄기는 종류를 전부 끄면 된다)
const prefs = ref({ quietNight: false, quietWeekend: false, kinds: { approval: true, inbound: true } })
const kindApproval = computed({
  get: () => prefs.value.kinds?.approval !== false,
  set: v => { prefs.value.kinds = { ...(prefs.value.kinds || {}), approval: v } }
})
const kindInbound = computed({
  get: () => prefs.value.kinds?.inbound !== false,
  set: v => { prefs.value.kinds = { ...(prefs.value.kinds || {}), inbound: v } }
})

onMounted(async () => {
  supported.value = await pushSupported()
  const saved = authStore.profile?.notifyPrefs
  if (saved) prefs.value = { quietNight: !!saved.quietNight, quietWeekend: !!saved.quietWeekend, kinds: { approval: saved.kinds?.approval !== false, inbound: saved.kinds?.inbound !== false } }
})

const toggleHere = async () => {
  busy.value = true; error.value = ''; notice.value = ''
  try {
    if (enabledHere.value) {
      await disablePush()
      notice.value = '이 기기의 알림을 껐습니다.'
      enabledHere.value = false
    } else {
      await enablePush()
      notice.value = '켜졌습니다. 결재·접수 알림이 이 기기로 옵니다.'
      enabledHere.value = true
    }
    // authStore.profile 은 서버 문서의 사본이라 방금 넣은 토큰이 없다 — 재조회로 fcmTokens 를 최신화
    if (authStore.user?.uid) authStore.fetchProfile(authStore.user.uid).catch(() => {})
  } catch (e) {
    error.value = e?.message || '설정에 실패했습니다.'
  } finally { busy.value = false }
}

const savePrefs = async () => {
  error.value = ''
  try {
    const uid = authStore.user?.uid
    if (!uid) return
    await updateDoc(doc(db, 'users', uid), { notifyPrefs: JSON.parse(JSON.stringify(prefs.value)) })
    if (authStore.profile) authStore.profile.notifyPrefs = JSON.parse(JSON.stringify(prefs.value))
  } catch (e) {
    error.value = '설정 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.'
  }
}
</script>
