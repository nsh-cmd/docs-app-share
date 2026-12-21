import { createRouter, createWebHistory } from 'vue-router'
import Login from '../views/Login.vue'
import MainLayout from '../components/MainLayout.vue'
import Dashboard from '../views/Dashboard.vue'
import Users from '../views/Users.vue'
import Settings from '../views/Settings.vue'
import Facilities from '../views/Facilities.vue'
import Receive from '../views/docs/Receive.vue'
import Assign from '../views/docs/Assign.vue'
import MyDocs from '../views/docs/MyDocs.vue'
import Register from '../views/docs/Register.vue'
import InternalRegister from '../views/docs/InternalRegister.vue'
import OutboundRegister from '../views/docs/OutboundRegister.vue'
import Draft from '../views/docs/Draft.vue'
import Print from '../views/docs/Print.vue'
import Search from '../views/Search.vue'
import SetupWizard from '../views/SetupWizard.vue'
import PatchNotes from '../views/PatchNotes.vue'
import PendingApproval from '../views/PendingApproval.vue'

// 공문서 앱 화면 (T024 · F009 자리 예약).
// 통합포털로 커지면 앱이 여러 개가 된다 → 지금 화면들을 `/docs/*` 로 모아 **다른 앱이 붙을 자리**를 비워 둔다.
// 이 배열이 단일 원천이다: 구 경로 리다이렉트도 여기서 자동으로 만들어진다 (아래).
// meta.roles — 화면을 여는 것 자체를 막는 라우터 가드용(F-2). 사이드바 메뉴 숨김(MainLayout canSeeMenu)과
// 같은 기준이다: 메뉴에 안 보이는 화면을 주소로 직접 쳐서 들어가는 경로를 닫는다. canReceive 는 아래 가드가
// Receive/Assign 에 한해 추가로 허용하고, superadmin 은 admin 화면을 함께 본다(가드 로직 참조).
const DOCS_CHILDREN = [
  { path: '', name: 'Dashboard', component: Dashboard },
  { path: 'users', name: 'Users', component: Users, meta: { roles: ['admin'] } },
  { path: 'facilities', name: 'Facilities', component: Facilities, meta: { superadminOnly: true } },
  { path: 'settings', name: 'Settings', component: Settings, meta: { roles: ['admin'] } },
  // 보존기간 만료 문서 (v2.1.62) — 관리자 전용 목록·일괄 채우기
  { path: 'retention', name: 'RetentionExpiry', component: () => import('../views/docs/RetentionExpiry.vue'), meta: { roles: ['admin'] } },
  // 오류 기록 (v2.1.63) — 관리자 전용. 직원 화면에서 난 오류(붙임 업로드 실패 등)를 본다
  { path: 'error-logs', name: 'ErrorLogs', component: () => import('../views/ErrorLogs.vue'), meta: { roles: ['admin'] } },
  { path: 'my-signature', name: 'MySignature', component: () => import('../views/MySignature.vue') },
  { path: 'my-notifications', name: 'MyNotifications', component: () => import('../views/MyNotifications.vue') },
  { path: 'notifications', name: 'NotificationInbox', component: () => import('../views/NotificationInbox.vue') },
  { path: 'receive', name: 'Receive', component: Receive, meta: { roles: ['admin', 'receiver'] } },
  { path: 'assign', name: 'Assign', component: Assign, meta: { roles: ['admin', 'receiver'] } },
  { path: 'mydocs', name: 'MyDocs', component: MyDocs },
  { path: 'register', name: 'Register', component: Register },
  { path: 'internal-register', name: 'InternalRegister', component: InternalRegister },
  { path: 'outbound-register', name: 'OutboundRegister', component: OutboundRegister },
  { path: 'draft', name: 'Draft', component: Draft },
  { path: 'print/:id', name: 'Print', component: Print },
  { path: 'search', name: 'Search', component: Search },
  { path: 'patches', name: 'PatchNotes', component: PatchNotes }
]

// 구 경로(`/mydocs` 등) → 새 경로. **직원들 북마크와 이미 공유된 링크가 죽으면 안 된다.**
//
// 손으로 적지 않고 DOCS_CHILDREN 에서 만드는 이유: 화면을 추가할 때 리다이렉트를 빠뜨리면
// 그 화면만 구 주소가 죽는데, 그건 **새 화면에서는 아무도 눈치채지 못한다**(구 주소를 쓰는 사람이 아직 없으므로).
//
// name 으로 되돌리는 이유: `print/:id` 같은 파라미터를 경로 문자열로 조립하면 어긋난다.
// 이름으로 넘기면 vue-router 가 파라미터를 그대로 채운다 (query 도 함께 넘겨 검색 링크를 보존).
const LEGACY_REDIRECTS = DOCS_CHILDREN
  .filter(c => c.path !== '')
  .map(c => ({
    path: '/' + c.path,
    redirect: (to) => ({ name: c.name, params: to.params, query: to.query })
  }))

const routes = [
  { path: '/login', name: 'Login', component: Login },
  // 개인정보처리방침 — 로그인 없이 열려야 한다 (OAuth 동의 화면이 이 주소를 요구한다).
  // 가드의 초기설정·미승인 리다이렉트에서도 제외한다 (main.js PUBLIC_PATHS).
  { path: '/privacy', name: 'Privacy', component: () => import('../views/Privacy.vue') },
  { path: '/setup', name: 'Setup', component: SetupWizard },
  { path: '/pending', name: 'PendingApproval', component: PendingApproval, meta: { requiresAuth: true } },
  {
    path: '/docs',
    component: MainLayout,
    meta: { requiresAuth: true },
    children: DOCS_CHILDREN
  },
  ...LEGACY_REDIRECTS,
  // 포털 홈이 들어설 자리. v2.0 에는 앱이 하나뿐이라 공문서로 바로 보낸다.
  { path: '/', redirect: { name: 'Dashboard' } },
  { path: '/:catchAll(.*)', redirect: '/' }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

export default router
