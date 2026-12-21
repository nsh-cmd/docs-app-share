<template>
  <div class="min-h-screen bg-slate-50/50 flex font-sans">
    <!-- 모바일 오버레이 -->
    <div v-if="sidebarOpen" class="fixed inset-0 bg-black/30 z-20 md:hidden" @click="sidebarOpen = false"></div>

    <!-- 사이드바 -->
    <aside
      class="w-[260px] bg-white border-r border-slate-200 flex flex-col transition-all duration-300 shadow-[4px_0_24px_rgba(0,0,0,0.02)]
             fixed inset-y-0 left-0 z-30 -translate-x-full md:translate-x-0 md:static md:z-10 print:hidden"
      :class="{ 'translate-x-0': sidebarOpen }"
    >
      <div class="p-7 border-b border-slate-100 flex items-center justify-between">
        <h2 class="font-bold text-[19px] text-slate-800 flex items-center gap-3 tracking-tight">
          <span class="p-2 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl text-white shadow-sm">
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
          </span>
          {{ displayOrgName }}
        </h2>
        <button @click="sidebarOpen = false" class="md:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
      </div>

      <!-- 중앙관리자 시설 전환 -->
      <div v-if="isSuperadmin" class="px-5 pt-4">
        <label class="text-[11px] font-bold text-indigo-400 mb-1.5 uppercase tracking-widest pl-1 flex items-center gap-1">🏢 현재 시설</label>
        <select v-model="currentFacility" :disabled="facilityOptions.length === 0"
          class="w-full border border-indigo-200 bg-indigo-50/40 rounded-xl px-3 py-2.5 text-sm font-semibold text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:opacity-60">
          <!-- 제휴기관만 있으면 고를 것이 없다 — 빈 셀렉트를 보여주면 로딩 실패로 오해한다 -->
          <option v-if="facilityOptions.length === 0" :value="''">조회 가능한 시설이 없습니다</option>
          <option v-for="f in facilityOptions" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>
      </div>

      <!-- R071 — 알림함 벨: 아코디언 밖 상시 노출 (접힌 섹션 안에 있으면 새 알림을 못 본다) -->
      <div class="px-5 pt-4 space-y-1">
        <router-link :to="{ name: 'NotificationInbox' }" @click="sidebarOpen = false"
          class="w-full px-4 py-2.5 rounded-2xl text-[13px] font-semibold transition-all flex items-center gap-2.5"
          :class="$route.name === 'NotificationInbox' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'">
          <span class="text-base">🔔</span>
          <span class="flex-1">알림함</span>
          <span v-if="inboxUnread > 0" class="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
            {{ inboxUnread > 99 ? '99+' : inboxUnread }}
          </span>
        </router-link>
        <!-- R082 — 내 문서함도 상시 노출: 결재 대기 배지가 접힌 섹션에 묻히면 놓친다 -->
        <router-link v-if="canSeeMenu(MYDOCS_MENU)" :to="{ name: 'MyDocs' }" @click="sidebarOpen = false"
          class="w-full px-4 py-2.5 rounded-2xl text-[13px] font-semibold transition-all flex items-center gap-2.5"
          :class="$route.name === 'MyDocs' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'">
          <span class="text-base">📄</span>
          <span class="flex-1">내 문서함</span>
          <span v-if="unreadMyDocsCount > 0" class="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
            {{ unreadMyDocsCount }}
          </span>
        </router-link>
      </div>

      <!-- 3단 구조: 앱 그룹 > 업무 섹션 > 메뉴 (T025 + R060). 그룹이 하나여도 구조를 유지한다 — 앱이 붙을 자리다.
           섹션은 업무 연관성으로 묶는다(R060) — 메뉴가 12개를 넘으며 훑어 찾기가 어려워진 문제의 해법. -->
      <div class="p-5 flex-1 overflow-y-auto">
        <div v-for="group in visibleGroups" :key="group.key" class="mb-5 last:mb-0">
          <p class="text-[11px] font-bold text-slate-400 mb-3 uppercase tracking-widest pl-1 flex items-center gap-1.5">
            <span class="w-1 h-3 bg-indigo-300 rounded-full"></span>{{ group.name }}
          </p>
          <div v-for="section in group.sections" :key="section.key" class="mb-3 last:mb-0">
            <!-- R074 — 섹션 아코디언: 메뉴가 늘어 2중 스크롤이 생겨, 이름 있는 섹션은 눌러서 펼친다.
                 홈 섹션(이름 없음)은 상시 노출, 현재 화면이 속한 섹션은 자동으로 펼쳐진다. -->
            <!-- R082 — 섹션 제목 시인성: 크기·명도를 올려 큰 카테고리가 먼저 읽히게 -->
            <button v-if="section.name" @click="toggleSection(section.key)"
              class="w-full flex items-center justify-between mt-3 mb-1.5 pl-3 pr-3 py-2 rounded-xl transition group"
              :class="openSection === section.key ? 'bg-indigo-50/60' : 'hover:bg-slate-50'">
              <span class="text-[13px] font-extrabold tracking-wide"
                :class="openSection === section.key ? 'text-indigo-600' : 'text-slate-600'">{{ section.name }}</span>
              <svg class="w-4 h-4 transition-transform" :class="openSection === section.key ? 'rotate-180 text-indigo-500' : 'text-slate-400'"
                fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"></path></svg>
            </button>
            <div v-show="!section.name || openSection === section.key" class="space-y-1.5">
              <router-link v-for="menu in section.menus" :key="menu.to + (menu.query?.form || '')" :to="{ name: menu.to, query: menu.query }"
                class="w-full text-left px-4 py-3 rounded-2xl text-[14px] font-semibold transition-all flex items-center gap-3"
                :class="[ isMenuActive(menu) ? 'bg-indigo-50 text-indigo-700 shadow-sm shadow-indigo-100/50' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800' ]"
                @click="sidebarOpen = false">
                <span class="text-lg opacity-90">{{ menu.icon }}</span>
                <span class="flex-1">{{ menu.name }}</span>
                <span v-if="menu.beta" class="beta-ribbon bg-gradient-to-r from-rose-500 to-orange-400 text-white">BETA</span>
                <span v-if="menu.to === 'MyDocs' && unreadMyDocsCount > 0" class="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
                  {{ unreadMyDocsCount }}
                </span>
              </router-link>
            </div>
          </div>
        </div>
      </div>

      <div class="p-5 border-t border-slate-100 bg-slate-50/50">
        <div class="flex items-center gap-3.5 mb-5 pl-1">
          <div class="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-100 to-blue-50 text-indigo-600 flex justify-center items-center font-bold text-sm shadow-sm border border-white">
            {{ userInitial }}
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-[14px] font-bold text-slate-800 truncate tracking-tight">{{ authStore.profile?.name || '로딩중...' }}</p>
            <p class="text-[12px] font-medium text-slate-400 truncate">{{ authStore.user?.email }}</p>
          </div>
        </div>
        <button v-if="canSetOwnAbsence" @click="openAbsenceModal" class="w-full border rounded-xl py-2.5 text-[13px] font-semibold transition-all shadow-sm flex items-center justify-center gap-2 mb-2"
          :class="isEffectivelyAbsent(authStore.profile) ? 'border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'">
          🏖️ {{ isEffectivelyAbsent(authStore.profile) ? '부재 중 (설정 변경)' : '내 부재 설정' }}
        </button>
        <AiConnectorDisconnect />
        <button @click="handleLogout" class="w-full border border-slate-200 bg-white text-slate-600 rounded-xl py-2.5 text-[13px] font-semibold hover:bg-slate-50 hover:text-slate-900 transition-all shadow-sm flex items-center justify-center gap-2">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path></svg>
          로그아웃
        </button>
        <p class="text-center text-[11px] text-slate-300 mt-3 font-mono tracking-tight">
          v{{ APP_VERSION }} <span class="text-slate-200">({{ APP_VERSION_DATE }})</span>
        </p>
      </div>
    </aside>

    <!-- 내 부재 설정 모달 -->
    <div v-if="showAbsenceModal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div class="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 class="font-bold text-slate-800">🏖️ 내 부재 설정</h3>
          <button @click="showAbsenceModal = false" class="text-slate-400 hover:text-slate-600 transition">✕</button>
        </div>
        <div class="p-6 space-y-4">
          <div class="flex items-center gap-3 bg-orange-50 border border-orange-100 rounded-xl px-4 py-3">
            <input type="checkbox" id="myAbsent" v-model="absenceForm.isAbsent" class="w-4 h-4 accent-orange-500 cursor-pointer">
            <label for="myAbsent" class="text-sm text-orange-800 font-medium cursor-pointer select-none">부재 중 (휴가·출장 등)</label>
          </div>
          <div v-if="absenceForm.isAbsent" class="space-y-3">
            <div>
              <label class="text-xs font-semibold text-slate-600 block mb-1">대리 결재자 *</label>
              <select v-model="absenceForm.delegateEmail" class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400">
                <option value="">-- 선택하세요 --</option>
                <option v-for="u in myDelegateCandidates" :key="u.email" :value="u.email">{{ u.name }} ({{ u.department || roleLabelMap[u.role] }})</option>
              </select>
              <p class="text-[11px] text-slate-400 mt-1">검토자·관리자만 지정할 수 있습니다.</p>
            </div>
            <div>
              <label class="text-xs font-semibold text-slate-600 block mb-1">부재 종료일 <span class="font-normal text-slate-400">(선택 — 비워두면 무기한)</span></label>
              <input type="date" v-model="absenceForm.absentUntil" :min="todayStr" class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400">
              <p class="text-[11px] text-slate-400 mt-1">종료일이 지나면 자동으로 해제됩니다.</p>
            </div>
          </div>
          <p v-if="absenceError" class="text-xs text-red-500">{{ absenceError }}</p>
          <div class="flex gap-3 pt-1">
            <button @click="showAbsenceModal = false" class="flex-1 border border-slate-200 text-slate-600 rounded-xl py-2.5 text-sm font-semibold hover:bg-slate-50 transition">취소</button>
            <button @click="saveMyAbsence" :disabled="absenceSaving" class="flex-1 bg-orange-500 text-white rounded-xl py-2.5 text-sm font-semibold hover:bg-orange-600 transition shadow-sm disabled:opacity-50">
              {{ absenceSaving ? '저장 중...' : '저장하기' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 메인 컨텐츠 영역 -->
    <main class="flex-1 overflow-y-auto w-full h-screen relative">
      <!-- 새 버전 안내 띠 — 강제 새로고침은 하지 않는다. 누를 때만, 또는 작성 화면이 아닌 곳에서 화면을 옮길 때만 적용 -->
      <div v-if="newVersion" class="sticky top-0 z-20 bg-indigo-600 text-white px-4 py-2 flex items-center justify-between gap-3 text-[13px] print:hidden">
        <span>🆕 새 버전(v{{ newVersion }})이 나왔습니다. 작성 중인 내용이 없을 때 새로고침해 주세요.</span>
        <button @click="applyNewVersion" class="shrink-0 bg-white text-indigo-700 font-bold px-3 py-1 rounded-lg hover:bg-indigo-50 transition">새로고침</button>
      </div>
      <!-- 모바일 상단 바 -->
      <div class="sticky top-0 z-10 bg-white/80 backdrop-blur-sm border-b border-slate-100 px-4 py-3 flex items-center gap-3 md:hidden print:hidden">
        <!-- 모바일에서 메뉴로 들어가는 유일한 입구 — 터치 크기를 44px 로 (T026) -->
        <button @click="sidebarOpen = true" class="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition-colors">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
        </button>
        <span class="text-[15px] font-bold text-slate-800">{{ displayOrgName }}</span>
      </div>
      <router-view />
    </main>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../store/auth'
import { useSettingsStore } from '../store/settings'
import { useFacilitiesStore } from '../store/facilities'
import { db } from '../firebase/config'
import { collection, query, where, getDocs, doc, updateDoc, onSnapshot } from 'firebase/firestore'
import { hasUnreadComment, isEffectivelyAbsent, isMyApprovalTurn } from '../utils/docUtils'
import { localDateStr } from '../utils/kstDate'
import { APP_VERSION, APP_VERSION_DATE } from '../changelog'
import AiConnectorDisconnect from './AiConnectorDisconnect.vue'

// ── 새 버전 감지 (항상 최신 화면이되 작성 중 내용은 지키기) ──
// /version.json(빌드마다 생성, 캐시 금지)을 5분마다·탭을 다시 볼 때 읽어 내 번들 버전과 비교한다.
// 다르면 띠만 띄우고, 자동 새로고침은 **작성 화면(기안)이 아닌 곳에서 화면을 옮기는 순간**에만 한다 — 저장할 것이 없는 때.
const newVersion = ref('')
const UNSAFE_ROUTES = new Set(['Draft'])   // 이 화면에 있거나 들어가는 중이면 절대 자동 새로고침하지 않는다
const checkVersion = async () => {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return
    const { version } = await r.json()
    if (version && version !== APP_VERSION) newVersion.value = version
  } catch (e) { /* 네트워크 실패는 무시 — 다음 주기에 다시 */ }
}
const applyNewVersion = () => window.location.reload()
let versionTimer = null
const onVisible = () => { if (document.visibilityState === 'visible') checkVersion() }
onMounted(() => {
  checkVersion()
  versionTimer = setInterval(checkVersion, 5 * 60 * 1000)
  document.addEventListener('visibilitychange', onVisible)
  // 옛 화면이 배포 뒤 예전 번들 조각을 찾다 실패하면(Vite 지연 로드) 한 번만 새로고침해 복구한다
  window.addEventListener('vite:preloadError', () => {
    if (sessionStorage.getItem('preloadReloaded')) return
    sessionStorage.setItem('preloadReloaded', '1')
    window.location.reload()
  })
})
onUnmounted(() => { if (versionTimer) clearInterval(versionTimer); document.removeEventListener('visibilitychange', onVisible) })


const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const facilitiesStore = useFacilitiesStore()
const router = useRouter()
const route = useRoute()

const sidebarOpen = ref(false)

// 내 문서함 배지 — **실시간** (확인 후 새로고침해야 숫자가 바뀌던 문제).
// 세 가지 실시간 구독을 합쳐 "내가 할 일" 문서 수를 센다 (문서 ID 로 중복 제거):
//   ① 내가 담당자인 수신 공문 — 배정 미확인 또는 새 코멘트 (기존 기준)
//   ② 내가 기안한 결재 문서 — 새 코멘트 (기안자에게 달린 결재자 코멘트)
//   ③ 결재 권한자만: 결재중인 내부·외부발송 중 내 차례(대결 포함) — 내 문서함 칩 '내 결재 차례'와 같은 함수
// 코멘트 읽음은 내 프로필(commentReads)에 남으므로 authStore.profile 이 바뀌면 computed 가 다시 센다 → 새로고침 불필요.
const badgeAssignee = ref([])
const badgeDrafts = ref([])
const badgeTurnCandidates = ref([])
const badgeProfileMap = ref({})
let badgeUnsubs = []
const startBadgeSubscriptions = () => {
  badgeUnsubs.forEach(u => u()); badgeUnsubs = []
  badgeAssignee.value = []; badgeDrafts.value = []; badgeTurnCandidates.value = []
  const email = authStore.user?.email
  const facilityId = authStore.activeFacilityId
  if (!email || !facilityId) return
  const col = collection(db, 'documents')
  const toList = (s) => s.docs.map(d => ({ id: d.id, ...d.data() }))
  badgeUnsubs.push(onSnapshot(
    query(col, where('assigneeEmail', '==', email), where('facilityId', '==', facilityId)),
    s => { badgeAssignee.value = toList(s) }, () => { badgeAssignee.value = [] }))
  badgeUnsubs.push(onSnapshot(
    query(col, where('facilityId', '==', facilityId), where('docType', 'in', ['internal', 'outbound']), where('drafterEmail', '==', email)),
    s => { badgeDrafts.value = toList(s) }, () => { badgeDrafts.value = [] }))
  if (['reviewer', 'admin', 'superadmin'].includes(authStore.profile?.role)) {
    // 대결 판정용 부재·대리인 맵 (1회 읽기 — 부재 설정은 드물게 바뀐다)
    getDocs(query(collection(db, 'users'), where('facilityId', '==', facilityId))).then(us => {
      const m = {}
      us.docs.forEach(u => { const ud = u.data(); if (ud.email) m[ud.email] = { isAbsent: isEffectivelyAbsent(ud), delegateEmail: ud.delegateEmail || '' } })
      badgeProfileMap.value = m
    }).catch(() => {})
    badgeUnsubs.push(onSnapshot(
      query(col, where('facilityId', '==', facilityId), where('docType', 'in', ['internal', 'outbound']), where('status', '==', '결재중')),
      s => { badgeTurnCandidates.value = toList(s) }, () => { badgeTurnCandidates.value = [] }))
  }
}
const unreadMyDocsCount = computed(() => {
  const email = authStore.user?.email
  const viewer = authStore.commentViewer
  const ids = new Set()
  badgeAssignee.value.forEach(d => { if (!d.assigneeReadAt || hasUnreadComment(d, viewer)) ids.add(d.id) })
  badgeDrafts.value.forEach(d => { if (d.status !== '작성중' && hasUnreadComment(d, viewer)) ids.add(d.id) })
  badgeTurnCandidates.value.forEach(d => { if (isMyApprovalTurn(d, email, badgeProfileMap.value)) ids.add(d.id) })
  return ids.size
})
onMounted(startBadgeSubscriptions)
watch(() => [authStore.user?.email, authStore.activeFacilityId, authStore.profile?.role], startBadgeSubscriptions)
onUnmounted(() => { badgeUnsubs.forEach(u => u()); badgeUnsubs = [] })

// R071 — 알림함 미읽음 배지. 실시간 구독이라 새 알림이 오면 벨 숫자가 바로 변한다.
const inboxUnread = ref(0)
let unsubInbox = null
onMounted(() => {
  const uid = authStore.user?.uid
  if (!uid) return
  unsubInbox = onSnapshot(
    query(collection(db, 'users', uid, 'notifications'), where('read', '==', false)),
    (snap) => { inboxUnread.value = snap.size },
    () => { inboxUnread.value = 0 }   // 구독 오류는 배지만 0 — 앱은 계속
  )
})
onUnmounted(() => { if (unsubInbox) unsubInbox() })

// ── 내 부재 설정 (셀프서비스) ──
// 결재 체인에 실질적으로 참여 가능한 역할만 노출 (대리인 후보와 동일 기준)
const canSetOwnAbsence = computed(() => ['reviewer', 'admin', 'superadmin'].includes(authStore.profile?.role))
const roleLabelMap = { superadmin: '중앙관리자', admin: '관리자', receiver: '접수자', reviewer: '검토자', user: '담당자' }
// ER-029 — 로컬(한국) 날짜. toISOString 은 UTC 라 00~09시에는 어제가 되어 어제를 종료일로 고를 수 있었다.
const todayStr = localDateStr()

const showAbsenceModal = ref(false)
const absenceSaving = ref(false)
const absenceError = ref('')
const absenceForm = ref({ isAbsent: false, delegateEmail: '', absentUntil: '' })
const myDelegateCandidates = ref([])

const openAbsenceModal = async () => {
  absenceError.value = ''
  absenceForm.value = {
    isAbsent: authStore.profile?.isAbsent || false,
    delegateEmail: authStore.profile?.delegateEmail || '',
    absentUntil: authStore.profile?.absentUntil || ''
  }
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', authStore.activeFacilityId)))
    myDelegateCandidates.value = snap.docs
      .map(d => d.data())
      .filter(u => ['reviewer', 'admin', 'superadmin'].includes(u.role) && u.active && u.email !== authStore.user?.email)
  } catch (e) {
    myDelegateCandidates.value = []
  }
  showAbsenceModal.value = true
}

const saveMyAbsence = async () => {
  absenceError.value = ''
  const absent = absenceForm.value.isAbsent
  if (absent && !absenceForm.value.delegateEmail) {
    absenceError.value = '부재 중으로 설정하려면 대리 결재자를 지정해야 합니다.'
    return
  }
  const delegateUser = absent ? myDelegateCandidates.value.find(u => u.email === absenceForm.value.delegateEmail) : null
  if (absent && !delegateUser) {
    absenceError.value = '대리 결재자를 찾을 수 없습니다. 다시 선택해주세요.'
    return
  }
  absenceSaving.value = true
  try {
    const updates = {
      isAbsent: absent,
      delegateEmail: absent ? delegateUser.email : '',
      delegateName: absent ? delegateUser.name : '',
      absentUntil: absent ? (absenceForm.value.absentUntil || '') : ''
    }
    await updateDoc(doc(db, 'users', authStore.user.uid), updates)
    Object.assign(authStore.profile, updates)
    showAbsenceModal.value = false
  } catch (e) {
    absenceError.value = '저장 중 오류가 발생했습니다.'
  } finally {
    absenceSaving.value = false
  }
}

// 중앙관리자 시설 전환
const isSuperadmin = computed(() => authStore.isSuperadmin)
// 제휴기관은 전환 목록에 넣지 않는다 (T023 — 이유는 store/facilities.js viewableList 주석)
const facilityOptions = computed(() => facilitiesStore.viewableList)
const currentFacility = computed({
  get: () => authStore.activeFacilityId,
  set: (fid) => {
    authStore.setActiveFacility(fid)
    // 모든 화면·설정이 새 시설 기준으로 다시 로드되도록 새로고침
    window.location.reload()
  }
})

const displayOrgName = computed(() => {
  return settingsStore.orgName || '공문서 관리'
})

// 브라우저 탭 제목에도 미확인 개수 표시 (슬랙을 안 봐도 탭만 보고 알 수 있도록)
watch(unreadMyDocsCount, (count) => {
  document.title = count > 0 ? `(${count}) ${displayOrgName.value} 공문서 관리` : `${displayOrgName.value} 공문서 관리`
}, { immediate: true })

// 사이드바 2단화 (T025 · F009 자리 예약).
//
// v2.0 은 앱이 '공문서' 하나뿐이라 그룹이 겉보기로는 군더더기다. 그래도 지금 그룹 구조로 두는 것이
// F009 '자리 예약'의 실체다 — v2.1 에서 Drive·Calendar 가 붙을 때 **이 배열에 항목 하나를 더하면 끝**이고,
// 사이드바 구조를 다시 짜지 않는다 (메뉴가 늘어난 뒤에 2단화하는 것이 훨씬 비싸다).
//
// `to` 는 경로가 아니라 **라우트 이름**이다 — T024 로 경로가 /docs/* 로 옮겨졌고, 또 옮겨질 수 있다.
// 이름으로 두면 경로가 바뀌어도 사이드바가 조용히 죽지 않는다.
// R060 — 메뉴가 12개를 넘어 섹션으로 묶는다. 라우트·권한은 그대로, 배치만 바뀐다.
// R082 — 섹션 기준을 외부/내부로 재편: 홈(무제목) / 외부문서 / 내부문서 / 관리 / 내 메뉴.
// 알림함·내 문서함은 아코디언 밖 상시 영역(배지가 접힌 섹션에 묻히면 안 된다).
const APP_GROUPS = [
  {
    key: 'docs',
    name: '공문서',
    sections: [
      {
        key: 'home', name: '',   // 첫 화면·검색 — 제목 없이 맨 위
        menus: [
          { to: 'Dashboard', name: '대시보드', icon: '📊', roles: ['admin', 'receiver', 'reviewer'] },
          { to: 'Search', name: '문서 검색', icon: '🔍', roles: ['admin', 'receiver', 'reviewer', 'user'] }
        ]
      },
      // R082 — 섹션 기준을 '외부/내부'로: 밖에서 오가는 것(수신·발송)과
      // 안에서 도는 것(기안·결재)을 가른다. 내 문서함은 상시 영역(알림함 아래)으로 승격 — 여기엔 없다.
      {
        key: 'external', name: '외부문서',
        menus: [
          { to: 'Receive', name: '문서 접수', icon: '📥', roles: ['admin', 'receiver'] },
          { to: 'Assign', name: '배정 관리', icon: '📋', roles: ['admin', 'receiver'] },
          // R083 — 외부발송 기안 진입을 외부에. 같은 기안 화면을 외부발송 서식으로 연다
          { to: 'Draft', name: '발송 작성', icon: '📤', roles: ['admin', 'receiver', 'reviewer', 'user'], query: { form: 'official' }, beta: true },
          { to: 'Register', name: '문서접수대장', icon: '📒', roles: ['admin', 'receiver', 'reviewer', 'user'] },
          { to: 'OutboundRegister', name: '발송대장', icon: '📮', roles: ['admin', 'receiver', 'reviewer', 'user'], beta: true }
        ]
      },
      {
        key: 'internal', name: '내부문서',
        menus: [
          { to: 'Draft', name: '내부 기안', icon: '✍️', roles: ['admin', 'receiver', 'reviewer', 'user'], beta: true },
          { to: 'InternalRegister', name: '내부문서대장', icon: '📑', roles: ['admin', 'receiver', 'reviewer', 'user'], beta: true }
        ]
      },
      {
        key: 'admin', name: '관리',
        menus: [
          { to: 'Facilities', name: '시설 관리', icon: '🏢', roles: ['superadmin'] },
          { to: 'Users', name: '사용자 관리', icon: '👥', roles: ['admin'] },
          { to: 'Settings', name: '설정', icon: '⚙️', roles: ['admin'] },
          { to: 'RetentionExpiry', name: '보존기간 만료 문서', icon: '🗄', roles: ['admin'] },
          { to: 'ErrorLogs', name: '오류 기록', icon: '🧯', roles: ['admin'] }
        ]
      },
      {
        key: 'personal', name: '내 메뉴',
        menus: [
          { to: 'MySignature', name: '내 서명', icon: '🖋', roles: ['admin', 'receiver', 'reviewer', 'user'], beta: true },
          { to: 'MyNotifications', name: '내 알림', icon: '🔔', roles: ['admin', 'receiver', 'reviewer', 'user'], beta: true },
          { to: 'PatchNotes', name: '공지·패치 내역', icon: '📢', roles: ['admin', 'receiver', 'reviewer', 'user'] }
        ]
      }
    ]
  }
]

// R074 — 아코디언 상태: 한 번에 한 섹션만 연다 (전부 열리면 2중 스크롤이 재발한다).
// 현재 화면이 속한 섹션은 라우트가 바뀔 때 자동으로 열린다 — 사용자가 "내가 어디 있는지"를 잃지 않게.
const openSection = ref('')
// R083 — 기안 화면이 두 섹션에 있다(외부=?form=official / 내부). 활성·자동펼침 판정에 쿼리를 함께 본다.
const menuMatchesRoute = (m) => {
  if (m.to !== route.name) return false
  if (m.to !== 'Draft') return true
  const official = route.query.form === 'official'
  return m.query?.form === 'official' ? official : !official
}
const isMenuActive = (m) => menuMatchesRoute(m)
const sectionOfRoute = () => {
  for (const g of APP_GROUPS) {
    for (const s of g.sections) {
      if (s.name && s.menus.some(menuMatchesRoute)) return s.key
    }
  }
  return ''
}
watch(() => [route.name, route.query.form], () => { openSection.value = sectionOfRoute() }, { immediate: true })
// 새 버전이 있고, 떠나는 화면·들어가는 화면 모두 작성 화면이 아니면 이동 직후 조용히 새로고침 (작성 중 내용을 잃을 일이 없는 순간)
watch(() => route.name, (to, from) => {
  if (!newVersion.value) return
  if (UNSAFE_ROUTES.has(to) || UNSAFE_ROUTES.has(from)) return
  window.location.reload()
})
const toggleSection = (key) => { openSection.value = openSection.value === key ? '' : key }

// R082 — 상시 영역(알림함 아래)의 내 문서함. 권한은 섹션에 있던 시절과 동일하게 유지한다.
const MYDOCS_MENU = { to: 'MyDocs', roles: ['reviewer', 'user'] }

const canSeeMenu = (m) => {
  const role = authStore.profile?.role || 'user'
  const canReceive = authStore.profile?.canReceive || false
  // 중앙관리자: superadmin 전용 메뉴 + 관리자가 보는 모든 메뉴
  if (role === 'superadmin') return m.roles.includes('superadmin') || m.roles.includes('admin')
  if (m.roles.includes(role)) return true
  // 접수 권한이 추가 부여된 경우 접수·배정 메뉴 표시
  // R086 — 대시보드도 함께: 접수 업무를 하는데 접수 현황판이 없으면 배정 전 문서를 볼 창이 없다
  if (canReceive && ['Receive', 'Assign', 'Dashboard'].includes(m.to)) return true
  return false
}

// 볼 메뉴가 하나도 없는 섹션·그룹은 제목까지 감춘다 (빈 제목만 남는 것 방지)
const visibleGroups = computed(() =>
  APP_GROUPS
    .map(g => ({
      ...g,
      sections: g.sections
        .map(s => ({ ...s, menus: s.menus.filter(canSeeMenu) }))
        .filter(s => s.menus.length > 0)
    }))
    .filter(g => g.sections.length > 0)
)

const userInitial = computed(() => {
  return authStore.profile?.name ? authStore.profile.name.charAt(0) : 'U'
})

const handleLogout = async () => {
  await authStore.logout()
  router.push('/login')
}
</script>

<style scoped>
/* v2.0 신규 기능 표시용 리본 — 안착되면 beta 플래그와 함께 제거 */
.beta-ribbon {
  flex-shrink: 0;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.08em;
  padding: 2px 8px 2px 6px;
  clip-path: polygon(0 0, 100% 0, calc(100% - 5px) 50%, 100% 100%, 0 100%);
}
</style>
