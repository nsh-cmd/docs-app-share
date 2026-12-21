import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './style.css'
import { useAuthStore } from './store/auth'
import { useSettingsStore } from './store/settings'
import { useFacilitiesStore } from './store/facilities'
import { logError, setErrorLogContext, ERROR_KIND } from './utils/errorLog'
import { APP_VERSION } from './changelog'

// R075 PWA — 서비스워커를 부팅 때 미리 등록한다.
// 지금까지는 [내 알림]에서 푸시를 켤 때만 등록됐는데, 설치형(PWA)·푸시 안정성을 위해
// 항상 등록해 둔다. 실패해도 앱은 정상 동작한다 (미지원 브라우저 무시).
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/firebase-messaging-sw.js').catch(() => {})
}

const pinia = createPinia()
const app = createApp(App)

app.use(pinia)

const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const facilitiesStore = useFacilitiesStore()

// 화면 오류 기록 (v2.1.63) — 브라우저 안에서만 난 오류는 서버 기록에 남지 않는다.
//   맥락(시설·역할·경로·버전)은 여기서 넣어 준다. 로그인 전·승인 대기·시설 모름이면 logError 가 알아서 건너뛴다.
//   기록은 폭주 방지(같은 오류 1분 1번, 페이지당 20건)가 걸려 있고, 실패해도 화면 동작에 영향이 없다.
setErrorLogContext(() => ({
  facilityId: authStore.activeFacilityId,
  role: authStore.profile?.role || '',
  route: router.currentRoute.value?.fullPath || '',
  appVersion: APP_VERSION
}))
// 처리기를 두면 Vue 가 대신 콘솔에 찍어 주지 않는다 — 원래처럼 콘솔에도 남긴다
app.config.errorHandler = (err, instance, info) => {
  console.error(err)
  const comp = instance?.$options?.name || instance?.$options?.__name || ''
  logError({ kind: ERROR_KIND.VUE, where: `화면 오류 · ${[comp, info].filter(Boolean).join(' · ')}`, error: err })
}
// 아무도 받지 않은 Promise 실패 — 기본 동작(콘솔 표시)은 그대로 두고 기록만 남긴다
window.addEventListener('unhandledrejection', (ev) => {
  logError({ kind: ERROR_KIND.UNHANDLED, where: '처리 안 된 오류(Promise)', error: ev?.reason })
})

// 로그인 사용자의 현재 시설 확정 + 시설 설정 로드
async function loadFacilityContext() {
  if (!authStore.user || !authStore.profile) return
  await facilitiesStore.loadFacilities()

  if (authStore.isSuperadmin) {
    // superadmin: 선택된 시설이 없거나 유효하지 않으면 첫 시설로 기본 설정.
    //
    // 판정 목록이 viewableList 인 것이 T023 의 핵심이다 — 제휴기관은 '유효하지 않은' 선택으로 본다.
    // 선택값은 localStorage 에 남아 있으므로, 시설이 나중에 제휴기관으로 바뀌면
    // **이미 저장된 선택이 그대로 살아남는다.** 그 상태로는 모든 화면이 권한 오류로 빈다
    //   (규칙이 읽기를 거부하는데 화면은 계속 그 시설을 조회하므로).
    // 여기서 함께 걸러야 전환 목록에서 감추는 것과 실제 조회 대상이 어긋나지 않는다.
    const valid = facilitiesStore.viewableList.some(f => f.id === authStore.selectedFacilityId)
    if (!valid) {
      const first = facilitiesStore.viewableList[0]
      authStore.setActiveFacility(first ? first.id : '')
    }
  }
  await settingsStore.loadFacilitySettings(authStore.activeFacilityId)
}

authStore.init().then(async () => {
  // settings/orgInfo(전역)로 초기설정 완료 여부 판단 (비로그인도 읽기 가능)
  await settingsStore.loadSettings()
  await loadFacilityContext()

  // 로그인·초기설정·승인 상태와 무관하게 항상 열려야 하는 경로.
  // 개인정보처리방침은 구글 OAuth 동의 화면이 참조하므로 어떤 상태에서도 리다이렉트하지 않는다.
  const PUBLIC_PATHS = ['/privacy']

  router.beforeEach(async (to, from, next) => {
    if (PUBLIC_PATHS.includes(to.path)) return next()

    const isLoggedIn = !!authStore.user
    const isSetupDone = settingsStore.isInitialized

    // 로그인됐는데 이 시설의 설정이 아직 안 실렸으면 로드 (로그인 직후 · 시설 전환 대응)
    //
    // ⛔ 판정 기준을 `!facilitiesStore.isLoaded` 로 두면 안 된다.
    //    로그인 화면이 회원가입 시설 드롭다운을 채우려고 시설 목록을 **미리** 불러 두기 때문에
    //    (Login.vue), 로그인하는 순간 이미 isLoaded 가 true 다 → 이 분기를 건너뛰고
    //    시설 설정이 영원히 비어 있게 된다. 그러면 알림 주소도 비어 있어 슬랙·구글 챗 알림이
    //    **오류 없이 조용히 안 나간다**(ER-004). 새로고침하면 부팅 경로로 실려서 낫는다.
    //
    // 그래서 "목록을 실었는가"가 아니라 **"이 시설의 설정을 실었는가"**로 판정한다.
    // superadmin 이 시설을 바꿔도 값이 달라지므로 자동으로 다시 실린다.
    if (isLoggedIn && authStore.profile && settingsStore.loadedFacilityId !== authStore.activeFacilityId) {
      await loadFacilityContext()
    }

    // 1. 초기설정 미완료 → /setup
    if (!isSetupDone && to.path !== '/setup') {
      return next('/setup')
    }

    // 2. 초기설정 완료 후 /setup 재접근 → 관리자/중앙관리자만 허용
    if (to.path === '/setup' && isSetupDone) {
      const role = authStore.profile?.role
      if (role !== 'admin' && role !== 'superadmin') return next('/')
    }

    // 3. 인증 필요 + 미로그인
    if (to.meta.requiresAuth && !isLoggedIn) {
      return next('/login')
    }

    // 4. 로그인 상태에서 로그인 페이지 접근
    if (to.path === '/login' && isLoggedIn) {
      return next('/')
    }

    // 5. 미승인(pending) 격리
    const isPending = isLoggedIn && authStore.profile?.role === 'pending'
    if (isPending && to.path !== '/pending') return next('/pending')
    if (!isPending && to.path === '/pending') return next('/')

    // 6. superadmin 전용 경로 보호
    if (to.meta.superadminOnly && !authStore.isSuperadmin) return next('/')

    // 7. 역할 제한 화면 보호 (F-2) — 사이드바 메뉴 숨김(MainLayout canSeeMenu)과 같은 기준을
    //    라우터에서도 강제한다. 메뉴에 안 보이는 관리자 화면(설정·사용자·배정 등)을 주소로 직접 쳐서
    //    들어가는 경로를 닫는다. 설정 화면엔 Slack/구글챗 Webhook 이 노출되므로 특히 중요.
    if (to.meta.roles) {
      const role = authStore.profile?.role || 'user'
      const canReceive = authStore.profile?.canReceive || false
      let allowed = false
      if (role === 'superadmin') allowed = to.meta.roles.includes('superadmin') || to.meta.roles.includes('admin')
      else if (to.meta.roles.includes(role)) allowed = true
      else if (canReceive && (to.name === 'Receive' || to.name === 'Assign')) allowed = true
      if (!allowed) return next('/')
    }

    next()
  })

  app.use(router)
  app.mount('#app')
})
