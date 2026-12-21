<template>
  <div class="p-4 md:p-8 pb-20">
    <header class="mb-6 md:mb-8">
      <h1 class="text-2xl font-bold text-gray-900">대시보드</h1>
      <p class="text-sm text-gray-500 mt-1">오늘의 공문서 현황을 확인하세요.</p>
    </header>

      <div class="grid grid-cols-1 md:grid-cols-4 gap-6">
        <!-- Stat Cards -->
        <div class="bg-white p-7 rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] relative overflow-hidden group">
          <div class="absolute top-0 right-0 w-24 h-24 bg-slate-50 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110"></div>
          <p class="text-[13px] text-slate-500 mb-2 font-semibold relative z-10">접수대기</p>
          <p class="text-4xl font-extrabold text-slate-800 tracking-tight relative z-10">{{ stats.wait }}</p>
        </div>
        <div class="bg-white p-7 rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] relative overflow-hidden group">
          <div class="absolute top-0 right-0 w-24 h-24 bg-amber-50 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110"></div>
          <p class="text-[13px] text-amber-600 mb-2 font-semibold relative z-10">배정완료</p>
          <p class="text-4xl font-extrabold text-slate-800 tracking-tight relative z-10">{{ stats.assigned }}</p>
        </div>
        <div class="bg-white p-7 rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] relative overflow-hidden group">
          <div class="absolute top-0 right-0 w-24 h-24 bg-indigo-50 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110"></div>
          <p class="text-[13px] text-indigo-600 mb-2 font-semibold relative z-10">처리중</p>
          <p class="text-4xl font-extrabold text-slate-800 tracking-tight relative z-10">{{ stats.processing }}</p>
        </div>
        <div class="bg-white p-7 rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] relative overflow-hidden group">
          <div class="absolute top-0 right-0 w-24 h-24 bg-emerald-50 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110"></div>
          <p class="text-[13px] text-emerald-600 mb-2 font-semibold relative z-10">완료</p>
          <p class="text-4xl font-extrabold text-slate-800 tracking-tight relative z-10">{{ stats.done }}</p>
        </div>
      </div>

      <!-- R077 — 내 처리 대기: 완료보다 먼저 보여야 하는 것들 (내 차례 미결재 + 안 읽은 코멘트).
           최근 목록에서 뒤로 밀려도 여기 남는다 — 전용 조회라 창(limit) 밖 문서도 잡는다. -->
      <div v-if="pendingMine.length > 0 || unreadMine.length > 0"
        class="mt-6 md:mt-8 bg-white rounded-3xl border border-rose-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] p-5 md:p-7 w-full overflow-hidden">
        <h2 class="text-[16px] font-bold text-slate-800 mb-4 flex items-center gap-2">
          <span class="w-1.5 h-4 bg-rose-500 rounded-full"></span>내 처리 대기
          <span class="text-[12px] font-semibold text-rose-500">{{ pendingMine.length + unreadMine.length }}건</span>
        </h2>
        <div class="divide-y divide-slate-50">
          <div v-for="d in pendingMine" :key="'p' + d.id" @click="goToSearch(d)"
            class="flex items-center gap-3 px-1 py-3 hover:bg-slate-50/80 active:bg-slate-50 cursor-pointer transition-colors">
            <span class="shrink-0 px-2 py-0.5 text-[11px] font-bold rounded-md bg-rose-50 text-rose-600 border border-rose-100">내 결재 차례</span>
            <span class="text-[11px] font-mono font-bold text-indigo-600 shrink-0">{{ d.receiptNo || d.draftNo }}</span>
            <span class="text-[13px] font-semibold text-slate-800 truncate">{{ d.title }}</span>
            <span class="ml-auto text-[11px] text-slate-400 shrink-0 hidden md:block">{{ formatDate(d.reviewRequestedAt || d.createdAt) }} 상신</span>
          </div>
          <div v-for="d in unreadMine" :key="'u' + d.id" @click="goToSearch(d)"
            class="flex items-center gap-3 px-1 py-3 hover:bg-slate-50/80 active:bg-slate-50 cursor-pointer transition-colors">
            <span class="shrink-0 px-2 py-0.5 text-[11px] font-bold rounded-md bg-amber-50 text-amber-600 border border-amber-100">안 읽은 코멘트</span>
            <span class="text-[11px] font-mono font-bold text-indigo-600 shrink-0">{{ d.receiptNo || d.draftNo }}</span>
            <span class="text-[13px] font-semibold text-slate-800 truncate">{{ d.title }}</span>
          </div>
        </div>
      </div>

      <div class="mt-6 md:mt-8 bg-white rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] p-5 md:p-7 w-full overflow-hidden">
        <h2 class="text-[16px] font-bold text-slate-800 mb-4 md:mb-5 flex items-center gap-2">
          <span class="w-1.5 h-4 bg-indigo-500 rounded-full"></span>최근 등록된 문서
          <!-- R076 — 표시 개수는 본인이 고른다 (관리자 피드백: 5개는 부족). 기기별 기억(localStorage) -->
          <select :value="recentLimit" @change="changeRecentLimit($event.target.value)"
            class="ml-auto text-[12px] font-semibold text-slate-500 border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-400">
            <option :value="5">5개</option>
            <option :value="10">10개</option>
            <option :value="15">15개</option>
          </select>
        </h2>

        <!-- 모바일 카드뷰 -->
        <div class="md:hidden divide-y divide-slate-50">
          <div v-if="recentDocs.length === 0" class="py-10 text-center text-slate-400 text-[13px]">최근 등록된 문서가 없습니다.</div>
          <div v-for="d in recentDocs" :key="d.id" @click="goToSearch(d)" class="px-1 py-4 active:bg-slate-50 cursor-pointer">
            <div class="flex items-center justify-between mb-2">
              <span class="flex items-center gap-1.5"><span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ d.receiptNo }}</span><span v-if="d.inboundNo" class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">{{ d.inboundNo }}</span></span>
              <span class="px-2 py-0.5 text-[11px] font-bold rounded-md" :class="{
                'bg-slate-100 text-slate-600': d.status === '접수대기',
                'bg-amber-100 text-amber-700': d.status === '배정완료',
                'bg-indigo-100 text-indigo-700': d.status === '처리중' || d.status === '검토중',
                'bg-emerald-100 text-emerald-700': d.status === '완료'
              }">{{ d.status }}</span>
            </div>
            <p class="text-[14px] font-bold text-slate-800 mb-1 leading-snug line-clamp-1">{{ d.title }}</p>
            <div class="text-[12px] text-slate-500 mb-1">
              {{ d.senderOrg || '-' }}<span v-if="d.senderDocNo" class="font-mono text-slate-400 ml-1 text-[11px]"> · {{ d.senderDocNo }}</span>
            </div>
            <div class="flex flex-wrap items-center gap-x-2 text-[12px] text-slate-500 mb-2">
              <span>{{ d.categoryName || '-' }}</span>
              <span class="text-slate-300">·</span>
              <span>담당: <span class="font-semibold text-slate-700">{{ d.assigneeName || '미배정' }}</span></span>
              <span v-if="d.assigneeName" class="text-slate-300">·</span>
              <span v-if="d.assigneeName" class="text-[11px]" :class="d.assigneeReadAt ? 'text-emerald-500' : 'text-slate-400'">{{ d.assigneeReadAt ? '읽음' : '미확인' }}</span>
            </div>
            <div v-if="d.reviewSteps && d.reviewSteps.length > 0" class="flex flex-wrap gap-1.5">
              <span v-for="(step, idx) in d.reviewSteps" :key="idx"
                    class="px-1.5 py-0.5 text-[10px] rounded-md border font-medium"
                    :class="isAutoSkipped(step) ? 'bg-amber-50 text-amber-700 border-amber-200' : (step.isApproved ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : (isStepRead(d, step) ? 'bg-indigo-50 text-indigo-600 border-indigo-100' : 'bg-slate-50 text-slate-400 border-slate-200'))">
                {{ stepTitle(step) }}{{ step.name ? '(' + step.name.replace(/ *\(자동생략\)/, '') + ')' : '' }}{{ isAutoSkipped(step) ? ' 생략' : (step.isApproved ? '✓' : '') }}
              </span>
            </div>
          </div>
        </div>

        <!-- 데스크톱 테이블 -->
        <div class="hidden md:block overflow-x-auto -mx-7 px-7">
          <table class="w-full text-left whitespace-nowrap">
            <thead>
              <tr class="text-[12px] text-slate-400 border-b border-slate-100 uppercase tracking-wider">
                <th class="px-4 py-3 font-semibold">접수번호</th>
                <th class="px-4 py-3 font-semibold">분류</th>
                <th class="px-4 py-3 font-semibold min-w-[130px]">발신기관<span class="block text-[10px] font-normal text-slate-400 normal-case tracking-normal">발신문서번호</span></th>
                <th class="px-4 py-3 font-semibold min-w-[200px]">제목 및 개요</th>
                <th class="px-4 py-3 font-semibold">담당자</th>
                <th class="px-4 py-3 font-semibold">검토 상태</th>
                <th class="px-4 py-3 font-semibold">진행 상태</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-50">
              <tr v-for="d in recentDocs" :key="d.id" @click="goToSearch(d)" class="hover:bg-slate-50/80 transition-colors cursor-pointer group">
                <td class="px-4 py-4">
                  <div class="text-[10px] font-mono font-bold text-indigo-600">{{ d.receiptNo }}</div>
                  <div v-if="d.inboundNo" class="text-[10px] font-bold text-emerald-700">{{ d.inboundNo }}</div>
                  <div class="text-[10px] text-slate-400 mt-0.5">{{ formatDate(d.receiptDate) }}</div>
                </td>
                <td class="px-4 py-4 text-[13px] text-slate-500">{{ d.categoryName || '-' }}</td>
                <td class="px-4 py-4 whitespace-normal">
                  <p class="text-[13px] text-slate-600 line-clamp-1">{{ d.senderOrg || '-' }}</p>
                  <p v-if="d.senderDocNo" class="text-[10px] font-mono text-slate-500 mt-0.5">{{ d.senderDocNo }}</p>
                  <p v-if="d.senderDocDate" class="text-[10px] text-slate-400">{{ formatDateStr(d.senderDocDate) }}</p>
                </td>
                <td class="px-4 py-4 whitespace-normal">
                  <p class="text-[14px] font-bold text-slate-800 line-clamp-1 group-hover:text-indigo-600 transition-colors">{{ d.title }}</p>
                  <p class="text-[12px] text-slate-500 mt-0.5 line-clamp-1">{{ d.note || '특이사항 없음' }}</p>
                </td>
                <td class="px-4 py-4">
                  <div class="flex items-center gap-2">
                    <span class="text-[13px] text-slate-700 font-semibold">{{ d.assigneeName || '미배정' }}</span>
                    <span v-if="d.assigneeName" class="text-[10px] px-1.5 py-0.5 rounded-md border font-medium" :class="d.assigneeReadAt ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-400 border-slate-200'">
                      {{ d.assigneeReadAt ? '읽음' : '미확인' }}
                    </span>
                  </div>
                </td>
                <td class="px-4 py-4">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span v-if="!d.reviewSteps || d.reviewSteps.length === 0" class="text-[12px] text-slate-400">-</span>
                    <span v-for="(step, idx) in d.reviewSteps" :key="idx"
                          class="px-1.5 py-0.5 text-[10px] rounded-md border font-medium"
                          :class="isAutoSkipped(step) ? 'bg-amber-50 text-amber-700 border-amber-200' : (step.isApproved ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : (isStepRead(d, step) ? 'bg-indigo-50 text-indigo-600 border-indigo-100' : 'bg-slate-50 text-slate-400 border-slate-200'))"
                          :title="stepTitle(step) + '(' + (step.name || '미지정').replace(/ *\(자동생략\)/, '') + ') ' + (isAutoSkipped(step) ? '검토생략' : (step.isApproved ? '승인완료' : (isStepRead(d, step) ? '확인중' : '미확인')))">
                      {{ stepTitle(step) }}{{ step.name ? '(' + step.name.replace(/ *\(자동생략\)/, '') + ')' : '' }}{{ isAutoSkipped(step) ? ' 검토생략' : (step.isApproved ? '✓' : '') }}
                    </span>
                  </div>
                </td>
                <td class="px-4 py-4">
                  <span class="px-2.5 py-1 text-[11px] font-bold rounded-lg" :class="{
                    'bg-slate-100 text-slate-600': d.status === '접수대기',
                    'bg-amber-100 text-amber-700': d.status === '배정완료',
                    'bg-indigo-100 text-indigo-700': d.status === '처리중',
                    'bg-emerald-100 text-emerald-700': d.status === '완료',
                    'bg-indigo-100 text-indigo-700': d.status === '검토중'
                  }">{{ d.status }}</span>
                </td>
              </tr>
              <tr v-if="recentDocs.length === 0">
                <td colspan="7" class="px-4 py-10 text-center text-slate-400 text-[13px]">최근 등록된 문서가 없습니다.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../store/auth'
import { db } from '../firebase/config'
import { collection, query, where, orderBy, limit, getDocs, getCountFromServer } from 'firebase/firestore'
import { isAutoSkipped, stepTitle, hasUnreadComment, isStepRead } from '../utils/docUtils'
import { DOC_TYPE, isApprovalDoc, isPortalPending } from '../utils/docTypes'

const authStore = useAuthStore()
const router = useRouter()

const stats = ref({ wait: 0, assigned: 0, processing: 0, done: 0 })
const recentDocs = ref([])

// R076 — 최근 문서 표시 개수 (5/10/15). 기기별 선택이라 localStorage.
const LIMIT_KEY = 'dash_recent_limit'
const recentLimit = ref([5, 10, 15].includes(Number(localStorage.getItem(LIMIT_KEY))) ? Number(localStorage.getItem(LIMIT_KEY)) : 5)
const changeRecentLimit = (v) => {
  recentLimit.value = Number(v)
  localStorage.setItem(LIMIT_KEY, String(recentLimit.value))
  loadData()
}

// R077 — 내 처리 대기: ①내 차례 미결재 ②안 읽은 코멘트 (담당 문서)
const pendingMine = ref([])
const unreadMine = ref([])

// 다음 미승인·비생략 단계가 나인가 — DocDetailModal의 결재 차례 판정과 같은 규칙
const isMyTurn = (d) => {
  const steps = d.reviewSteps || []
  const next = steps.find(s => !s.isApproved && !isAutoSkipped(s))
  return !!next && next.email === authStore.user?.email
}

const loadPending = async () => {
  const myEmail = authStore.user?.email
  if (!myEmail) return
  try {
    // 'in'+orderBy는 복합 색인이 필요해 상태별 등호 조회로 나눈다 (통계 집계와 같은 패턴 — 색인 추가 불필요)
    const statuses = ['결재중', '검토중', '처리중']
    const snaps = await Promise.all(statuses.map(status => getDocs(query(
      collection(db, 'documents'),
      where('facilityId', '==', authStore.activeFacilityId),
      where('status', '==', status)
    ))))
    const inFlight = snaps.flatMap(s => s.docs.map(d => ({ id: d.id, ...d.data() })))
    pendingMine.value = inFlight.filter(isMyTurn)
      .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0))   // 오래 기다린 것 먼저

    // 안 읽은 코멘트 — 내가 담당자인 문서에서 (완료된 문서도 코멘트는 남는다)
    const mineSnap = await getDocs(query(
      collection(db, 'documents'),
      where('facilityId', '==', authStore.activeFacilityId),
      where('assigneeEmail', '==', myEmail)
    ))
    const myTurnIds = new Set(pendingMine.value.map(d => d.id))
    unreadMine.value = mineSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(d => hasUnreadComment(d, authStore.commentViewer) && !myTurnIds.has(d.id))
  } catch (e) {
    console.error('내 처리 대기 조회 실패', e)
  }
}

// ER-024 — 그 문서를 **바로 연다**.
// 전에는 통합검색으로 번호를 넘겼는데, 검색은 최근 100건만 훑으므로 오래 멈춰 있던 문서(정작 여기 뜨는 문서)가
// "결과 없음"으로 나왔다.
// 내 문서함의 `?doc=` 딥링크는 문서를 직접 읽어 여는 길이라 문서 나이와 무관하다.
const goToSearch = (doc) => {
  router.push({ name: 'MyDocs', query: { doc: doc.id } })
}


const formatDate = (dateObj) => {
  if (!dateObj) return '-'
  const d = dateObj?.toDate ? dateObj.toDate() : new Date(dateObj)
  return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`
}

const formatDateStr = (str) => {
  if (!str) return ''
  const [y, m, d] = str.split('-').map(Number)
  return `${y}.${m}.${d}`
}

const userInitial = computed(() => {
  return authStore.profile?.name ? authStore.profile.name.charAt(0) : 'U'
})

const handleLogout = async () => {
  await authStore.logout()
  router.push('/login')
}

// 통계 카드의 4개 상태. 순서가 stats 키(wait·assigned·processing·done)와 대응한다.
// ⚠️ 이 4개는 모두 수신 공문 상태다. 내부문서 상태('작성중'·'결재중'·'완결')와 겹치지 않으므로
//    status 등호 필터만으로 유형이 자동으로 갈린다 — docType 조건이 필요 없다.
//    나중에 상태값을 추가할 때 이 성질이 깨지면(두 유형이 같은 상태값을 쓰면) 여기에 docType 조건을 넣어야 한다.
const STAT_STATUSES = ['접수대기', '배정완료', '처리중', '완료']

// 폴백용 — 최신 50건 스냅샷 안에서 세는 기존 방식. 창(limit 50) 밖의 문서는 빠지므로 근사치다.
const countFromSnapshot = (snap) => {
  const counts = [0, 0, 0, 0]
  snap.forEach(docSnap => {
    const data = docSnap.data()
    if (isApprovalDoc(data)) return   // v2.1: 외부발송도 수신 현황판에서 제외
    if (isPortalPending(data)) return // 배치 ⑥: 접수 전(포털도착) 문서는 접수 화면에서만
    const i = STAT_STATUSES.indexOf(data.status)
    if (i >= 0) counts[i]++
  })
  return counts
}

// R086 — 시설 전체 조회 자격 (Search·대장 화면들과 같은 식). '+접수' 권한자는 역할이 user 라도
// 접수 업무를 하므로 이 현황판이 필요하다 — 규칙의 documents read 분기와 같은 기준.
const canFacilityWide = computed(() =>
  ['admin', 'superadmin', 'receiver', 'reviewer'].includes(authStore.profile?.role) ||
  authStore.profile?.canReceive === true)

const loadData = async () => {
  // 전체 조회 자격이 없는 일반 담당자에게는 내 문서함이 그 사람의 현황판이다
  if (!canFacilityWide.value) {
    router.replace({ name: 'MyDocs' })
    return
  }

  try {
    const q = query(collection(db, 'documents'), where('facilityId', '==', authStore.activeFacilityId), orderBy('createdAt', 'desc'), limit(50))
    const snap = await getDocs(q)

    const docs = []

    snap.forEach(docSnap => {
      const data = docSnap.data()
      // 대시보드는 수신 공문 현황판이다 — 같은 documents 컬렉션에 있는 내부문서는 목록·통계 양쪽에서 제외한다.
      // docType이 없는 레거시 수신 공문은 계속 포함되어야 하므로 'internal'만 제외한다 (inbound만 남기면 레거시가 사라진다).
      if (isApprovalDoc(data)) return   // v2.1: 외부발송도 수신 현황판에서 제외
      if (isPortalPending(data)) return // 배치 ⑥: 접수 전(포털도착) 문서는 접수 화면에서만

      if (docs.length < recentLimit.value) docs.push({ id: docSnap.id, ...data })   // R076 — 선택 개수만큼
    })

    recentDocs.value = docs

    // 통계는 서버 집계로 센다 — 스냅샷 안에서 세면 내부문서가 limit(50) 창을 잡아먹은 만큼
    // 오래된 수신 공문이 밀려나 숫자가 조용히 줄어든다. 집계는 창 크기와 무관하게 정확하다.
    let counts
    try {
      const snaps = await Promise.all(STAT_STATUSES.map(status =>
        getCountFromServer(query(
          collection(db, 'documents'),
          where('facilityId', '==', authStore.activeFacilityId),
          where('status', '==', status)
        ))
      ))
      counts = snaps.map(s => s.data().count)
    } catch (aggError) {
      // 집계가 실패해도 화면은 죽지 않게 기존(근사치) 방식으로 되돌린다
      console.error('Dashboard stats aggregation failed — snapshot fallback', aggError)
      counts = countFromSnapshot(snap)
    }
    stats.value = { wait: counts[0], assigned: counts[1], processing: counts[2], done: counts[3] }
  } catch (error) {
    console.error("Dashboard dataload error", error)
  }
}

onMounted(() => {
  loadData()
  loadPending()   // R077 — 통계·목록과 병렬로
})
</script>
