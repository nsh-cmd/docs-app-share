<template>
  <div class="p-4 md:p-8 pb-20 max-w-6xl mx-auto">
    <header class="mb-8">
      <h1 class="text-2xl font-bold text-gray-900">문서 검색</h1>
      <p class="text-sm text-gray-500 mt-1">키워드, 날짜, 분류 등의 복합 조건을 통해 문서를 조회합니다.</p>
    </header>

    <div class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-7 mb-8">
      <form @submit.prevent="doSearch" class="grid grid-cols-1 md:grid-cols-6 gap-5">
        <div class="md:col-span-2">
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">검색어 (제목, 발신기관·기안자, 번호)</label>
          <input v-model="filters.keyword" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm" placeholder="검색어를 입력하세요">
        </div>
        
        <!-- R092 조회 기간 — 전에는 기간 없이 **최근 100건**만 훑어 오래된 문서가 검색되지 않았다.
             이제 고른 기간 안의 문서를 **모두** 찾는다. 기본은 최근 3개월 — 넓힐수록 읽는 양(사용량)이 늘어난다. -->
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">조회 기간</label>
          <select v-model="filters.period" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
            <option v-for="o in PERIOD_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
          <p v-if="filters.period === 'all'" class="text-[11px] text-amber-600 mt-1">시설의 모든 문서를 읽습니다. 오래된 문서를 찾을 때만 쓰세요.</p>
        </div>

        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">문서 종류</label>
          <select v-model="filters.docType" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
            <option value="">전체</option>
            <option :value="DOC_TYPE.INBOUND">수신 공문</option>
            <option :value="DOC_TYPE.INTERNAL">내부문서</option>
            <option :value="DOC_TYPE.OUTBOUND">외부발송</option>
          </select>
        </div>

        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">상태</label>
          <select v-model="filters.status" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
            <option value="">전체 상태</option>
            <!-- 두 문서 종류의 상태 체계가 다르다(수신 '완료' ≠ 내부 '완결'). 섞어 놓으면
                 내부문서를 고르고 '완료'를 골라 늘 0건이 나오는 조합이 생긴다 → 묶어서 구분한다. -->
            <optgroup label="수신 공문">
              <option value="접수대기">접수대기</option>
              <option value="배정완료">배정완료</option>
              <option value="처리중">처리중</option>
              <option value="검토중">검토중</option>
              <option value="완료">완료</option>
            </optgroup>
            <optgroup label="내부문서">
              <option :value="INTERNAL_STATUS.DRAFTING">{{ INTERNAL_STATUS.DRAFTING }}</option>
              <option :value="INTERNAL_STATUS.IN_REVIEW">{{ INTERNAL_STATUS.IN_REVIEW }}</option>
              <option :value="INTERNAL_STATUS.COMPLETED">{{ INTERNAL_STATUS.COMPLETED }}</option>
              <option :value="INTERNAL_STATUS.CANCELLED">{{ INTERNAL_STATUS.CANCELLED }}</option>
            </optgroup>
          </select>
        </div>

        <template v-if="filters.period === 'custom'">
          <div class="md:col-span-2 md:col-start-3">
            <label class="text-[13px] font-bold text-slate-600 block mb-1.5">시작일</label>
            <input v-model="filters.dateFrom" type="date" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
          </div>
          <div class="md:col-span-2">
            <label class="text-[13px] font-bold text-slate-600 block mb-1.5">종료일</label>
            <input v-model="filters.dateTo" type="date" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
          </div>
        </template>

        <div :class="filters.period === 'custom' ? 'md:col-start-6 md:row-start-1' : ''">
           <label class="text-[13px] font-bold text-slate-600 block mb-1.5">&nbsp;</label>
           <button type="submit" class="w-full bg-indigo-600 text-white rounded-xl py-2.5 text-[14px] font-bold hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-600/20" :disabled="loading">
             {{ loading ? '검색 중...' : '조회하기' }}
           </button>
        </div>
      </form>
    </div>

    <!-- 검색 결과 -->
    <div class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100">
      <div v-if="loading" class="p-12 text-center text-slate-400 text-[14px]">데이터를 불러오는 중입니다...</div>
      <div v-else-if="!hasSearched" class="p-12 text-center"><p class="text-[14px] font-bold text-slate-600">조회 조건을 확인하고 조회를 실행해 주세요.</p><p class="text-[13px] text-slate-400 mt-2">검색어·기간 등을 정한 뒤 위의 [조회하기]를 누르면 결과가 표시됩니다.</p></div>
      <div v-else-if="results.length === 0" class="p-12 text-center text-slate-500 font-bold text-[14px]">일치하는 문서가 없습니다.</div>
      
      <template v-else>
        <!-- 모바일 카드뷰 -->
        <div class="md:hidden divide-y divide-slate-50">
          <div v-for="d in results" :key="d.id" @click="openDocDetail(d)" class="px-5 py-4 active:bg-slate-50 cursor-pointer">
            <div class="flex items-center justify-between mb-2">
              <span class="flex items-center gap-1.5">
                <span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ isApprovalDoc(d) ? (d.draftNo || '-') : d.receiptNo }}</span>
                <span v-if="d.inboundNo" class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">{{ d.inboundNo }}</span>
                <span v-if="hasInternalResult" class="px-2 py-0.5 text-[11px] font-bold rounded-md" :class="isApprovalDoc(d) ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'">{{ isInternal(d) ? '내부' : isOutbound(d) ? '발송' : '수신' }}</span>
              </span>
              <span class="px-2 py-0.5 text-[11px] font-bold rounded-md" :class="{
                'bg-slate-100 text-slate-600': d.status === '접수대기' || d.status === INTERNAL_STATUS.DRAFTING || d.status === INTERNAL_STATUS.CANCELLED,
                'bg-amber-100 text-amber-700': d.status === '배정완료',
                'bg-indigo-100 text-indigo-700': d.status === '처리중' || d.status === '검토중' || d.status === INTERNAL_STATUS.IN_REVIEW,
                'bg-emerald-100 text-emerald-700': d.status === '완료' || d.status === INTERNAL_STATUS.COMPLETED
              }">{{ d.status }}</span>
            </div>
            <p class="text-[14px] font-bold text-slate-800 mb-1 leading-snug">{{ d.title }}</p>
            <div class="text-[12px] text-slate-500 mb-1">
              <template v-if="isApprovalDoc(d)">기안자: {{ d.drafterName || '-' }}</template>
              <template v-else>{{ d.senderOrg || '-' }}<span v-if="d.senderDocNo" class="font-mono text-slate-400 ml-1 text-[11px]"> · {{ d.senderDocNo }}</span></template>
            </div>
            <div class="flex flex-wrap items-center gap-x-2 text-[12px] text-slate-500 mb-2">
              <span>{{ isApprovalDoc(d) ? (DOC_FORM_LABEL[d.docForm] || '-') : (d.categoryName || '-') }}</span>
              <template v-if="!isApprovalDoc(d)">
                <span class="text-slate-300">·</span>
                <span>담당: <span class="font-semibold text-slate-700">{{ d.assigneeName || '미배정' }}</span></span>
                <span v-if="d.assigneeName" class="text-slate-300">·</span>
                <span v-if="d.assigneeName" class="text-[11px]" :class="d.assigneeReadAt ? 'text-emerald-500' : 'text-slate-400'">{{ d.assigneeReadAt ? '읽음' : '미확인' }}</span>
              </template>
            </div>
            <div v-if="d.reviewSteps && d.reviewSteps.length > 0" class="flex flex-wrap gap-1.5 mt-1">
              <span v-for="(step, idx) in d.reviewSteps" :key="idx"
                    class="px-1.5 py-0.5 text-[10px] rounded-md border font-medium"
                    :class="isAutoSkipped(step) ? 'bg-amber-50 text-amber-700 border-amber-200' : (step.isApproved ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : (isStepRead(d, step) ? 'bg-indigo-50 text-indigo-600 border-indigo-100' : 'bg-slate-50 text-slate-400 border-slate-200'))">
                {{ stepTitle(step) }}{{ step.name ? '(' + step.name.replace(/ *\(자동생략\)/, '') + ')' : '' }}{{ isAutoSkipped(step) ? ' 검토생략' : (step.isApproved ? '✓' : '') }}
              </span>
            </div>
          </div>
        </div>

        <!-- 데스크톱 테이블 -->
        <div class="overflow-x-auto">
        <table class="hidden md:table w-full text-left whitespace-nowrap">
          <thead>
            <tr class="text-[12px] text-slate-400 border-b border-slate-100 uppercase tracking-wider bg-slate-50/50">
              <th class="px-7 py-4 font-semibold min-w-[120px]">접수번호<span v-if="hasInternalResult" class="block text-[10px] font-normal text-slate-400 normal-case tracking-normal">내부문서: 기안번호</span></th>
              <th class="px-7 py-4 font-semibold">분류<span v-if="hasInternalResult" class="block text-[10px] font-normal text-slate-400 normal-case tracking-normal">내부문서: 서식</span></th>
              <th class="px-7 py-4 font-semibold min-w-[130px]">발신기관<span class="block text-[10px] font-normal text-slate-400 normal-case tracking-normal">발신문서번호</span><span v-if="hasInternalResult" class="block text-[10px] font-normal text-slate-400 normal-case tracking-normal">내부문서: 기안자</span></th>
              <th class="px-7 py-4 font-semibold min-w-[200px] w-full">제목 및 개요</th>
              <th class="px-7 py-4 font-semibold whitespace-nowrap">담당자</th>
              <th class="px-7 py-4 font-semibold whitespace-nowrap">검토 상태</th>
              <th class="px-7 py-4 font-semibold whitespace-nowrap">상태</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-50">
            <tr v-for="d in results" :key="d.id" @click="openDocDetail(d)" class="hover:bg-slate-50/80 transition-colors cursor-pointer group">
              <td class="px-7 py-4">
                <div class="text-[10px] font-mono font-bold text-indigo-600">{{ isApprovalDoc(d) ? (d.draftNo || '-') : d.receiptNo }}</div>
                <div v-if="d.inboundNo" class="text-[10px] font-bold text-emerald-700">{{ d.inboundNo }}</div>
                <div class="text-[10px] text-slate-400 mt-0.5">{{ isApprovalDoc(d) ? formatDate(d.submittedAt || d.createdAt) : formatDate(d.receiptDate) }}</div>
                <span v-if="hasInternalResult" class="inline-block mt-1 px-2 py-0.5 text-[11px] font-bold rounded-md" :class="isApprovalDoc(d) ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'">{{ isInternal(d) ? '내부' : isOutbound(d) ? '발송' : '수신' }}</span>
              </td>
              <td class="px-7 py-4 text-[13px] text-slate-500">{{ isApprovalDoc(d) ? (DOC_FORM_LABEL[d.docForm] || '-') : (d.categoryName || '-') }}</td>
              <td class="px-7 py-4 whitespace-normal">
                <p class="text-[13px] text-slate-600 line-clamp-1">{{ isApprovalDoc(d) ? (d.drafterName || '-') : (d.senderOrg || '-') }}</p>
                <p v-if="d.senderDocNo" class="text-[10px] font-mono text-slate-500 mt-0.5">{{ d.senderDocNo }}</p>
                <p v-if="d.senderDocDate" class="text-[10px] text-slate-400">{{ formatDateStr(d.senderDocDate) }}</p>
              </td>
              <td class="px-7 py-4 whitespace-normal">
                <p class="text-[14px] font-bold text-slate-800 line-clamp-1 group-hover:text-indigo-600 transition-colors">{{ d.title }}</p>
                <p class="text-[12px] text-slate-500 mt-0.5 line-clamp-1">{{ d.note || '특이사항 없음' }}</p>
              </td>
              <td class="px-7 py-4">
                <div class="flex items-center gap-2">
                  <span class="text-[13px] text-slate-700 font-semibold">{{ isApprovalDoc(d) ? '-' : (d.assigneeName || '미배정') }}</span>
                  <span v-if="!isApprovalDoc(d) && d.assigneeName" class="text-[10px] px-1.5 py-0.5 rounded-md border font-medium" :class="d.assigneeReadAt ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-400 border-slate-200'">
                    {{ d.assigneeReadAt ? '읽음' : '미확인' }}
                  </span>
                </div>
              </td>
              <td class="px-7 py-4">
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
              <td class="px-7 py-4">
                <span class="px-2.5 py-1 text-[11px] font-bold rounded-lg" :class="{
                  'bg-slate-100 text-slate-600': d.status === '접수대기' || d.status === INTERNAL_STATUS.DRAFTING || d.status === INTERNAL_STATUS.CANCELLED,
                  'bg-amber-100 text-amber-700': d.status === '배정완료',
                  'bg-indigo-100 text-indigo-700': d.status === '처리중' || d.status === '검토중' || d.status === INTERNAL_STATUS.IN_REVIEW,
                  'bg-emerald-100 text-emerald-700': d.status === '완료' || d.status === INTERNAL_STATUS.COMPLETED
                }">{{ d.status }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        </div>
      </template>
    </div>

    <!-- 문서 상세 모달 -->
    <DocDetailModal :show="showModal" :docData="selectedDoc" @close="showModal = false" @updated="doSearch" @deleted="showModal = false; doSearch()" />

    <!-- 커스텀 다이얼로그 -->
    <div v-if="dialog.show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div class="p-6">
          <div class="flex items-center gap-3 mb-4">
            <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                 :class="dialog.type === 'error' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'">
              <svg v-if="dialog.type === 'error'" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
              <svg v-else class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </div>
            <h3 class="text-lg font-bold text-slate-900">{{ dialog.title }}</h3>
          </div>
          <p class="text-sm text-slate-600 mb-6 leading-relaxed whitespace-pre-line">{{ dialog.message }}</p>
          <div class="flex justify-end">
            <button @click="dialog.onConfirm" class="px-4 py-2 text-white text-sm font-semibold rounded-xl transition shadow-sm"
                    :class="dialog.type === 'error' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'">확인</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { db } from '../firebase/config'
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore'
import DocDetailModal from '../components/DocDetailModal.vue'
import { useAuthStore } from '../store/auth'
import { isAutoSkipped, stepTitle, isStepRead } from '../utils/docUtils'
import { DOC_TYPE, DOC_FORM_LABEL, INTERNAL_STATUS, isInternal, isOutbound, isApprovalDoc, isPortalPending } from '../utils/docTypes'

const route = useRoute()
const authStore = useAuthStore()

const loading = ref(false)
const hasSearched = ref(false)
const results = ref([])

// ── 커스텀 다이얼로그 ──
const dialog = ref({ show: false, title: '', message: '', type: 'info', isConfirm: false, onConfirm: () => {}, onCancel: () => {} })
const showAlert = (title, message, type = 'info') => new Promise((resolve) => {
  dialog.value = { show: true, title, message, type, isConfirm: false,
    onConfirm: () => { dialog.value.show = false; resolve() },
    onCancel: () => { dialog.value.show = false; resolve() }
  }
})

// R092 — 조회 기간. 등록일(createdAt) 기준. 발송대장과 같은 선택지.
const PERIOD_OPTIONS = [
  { value: '1m', label: '최근 1개월', months: 1 },
  { value: '3m', label: '최근 3개월', months: 3 },
  { value: '6m', label: '최근 6개월', months: 6 },
  { value: '1y', label: '최근 1년', months: 12 },
  { value: 'all', label: '전체 기간', months: 0 },
  { value: 'custom', label: '직접 지정', months: 0 }
]
const periodRange = () => {
  const p = filters.value.period
  if (p === 'custom') {
    return {
      from: filters.value.dateFrom ? new Date(`${filters.value.dateFrom}T00:00:00`) : null,
      to: filters.value.dateTo ? new Date(`${filters.value.dateTo}T23:59:59.999`) : null
    }
  }
  const opt = PERIOD_OPTIONS.find(o => o.value === p)
  if (!opt || !opt.months) return { from: null, to: null }
  const from = new Date()
  from.setMonth(from.getMonth() - opt.months)
  from.setHours(0, 0, 0, 0)
  return { from, to: null }
}

const filters = ref({
  keyword: '',
  status: '',
  period: '3m',
  dateFrom: '',
  dateTo: '',
  // 기본값은 '전체'다. 수신으로 두었더니 "내부문서는 검색이 안 된다"로 읽혔다 —
  // 통합 업무 포털에서 기본 검색이 한 종류만 훑는 것은 기대와 어긋난다.
  // 결과에 내부문서가 섞이면 표에 '내부/수신' 배지가 붙어 구분된다(hasInternalResult).
  docType: ''
})

// 내부문서가 실제로 결과에 섞였을 때만 표 머리글에 내부문서 기준 값을 덧붙인다
const hasInternalResult = computed(() => results.value.some(isApprovalDoc))

// 모달 관련 상태
const showModal = ref(false)
const selectedDoc = ref({})

const openDocDetail = (doc) => {
  selectedDoc.value = doc
  showModal.value = true
}


const doSearch = async () => {
  loading.value = true
  hasSearched.value = true
  try {
    const userRole = authStore.profile?.role
    const userEmail = authStore.user.email
    // R086 — 시설 전체 조회 자격. 보안 규칙의 documents read 분기(canReceive() || isReviewer())와 같은 기준으로,
    // 대장 화면들(Register·OutboundRegister·InternalRegister)·문서 상세 [수정] 버튼과도 같은 식을 쓴다.
    // ⚠️ 역할 이름만 보면 안 된다: 담당자(user)에게 '+접수' 권한을 따로 준 사람은 접수는 하지만
    //    자기 담당이 아닌 문서를 검색에서 못 찾아 수정 경로가 아예 끊긴다.
    const canFacilityWide = ['admin', 'superadmin', 'receiver', 'reviewer'].includes(userRole) ||
      authStore.profile?.canReceive === true
    const isBasicUser = !canFacilityWide

    const { from, to } = periodRange()
    if (filters.value.period === 'custom' && !from && !to) {
      await showAlert('기간 확인', '직접 지정은 시작일이나 종료일 중 하나 이상을 골라 주세요.')
      return
    }
    let snap;
    if (isBasicUser) {
      // 일반 담당자는 자신에게 배정된 문서만 가져와서 로컬에서 정렬 및 필터링 (권한 및 색인 오류 방지)
      const q = query(collection(db, 'documents'), where('assigneeEmail', '==', userEmail), where('facilityId', '==', authStore.activeFacilityId))
      snap = await getDocs(q)
    } else if (!from && !to) {
      // R092 — 전체 기간: 정렬 없이 시설 문서를 모두 읽는다. orderBy('createdAt') 를 걸면 등록일이 없는
      // 옛 문서가 조회에서 통째로 빠진다(Firestore 는 정렬 필드가 없는 문서를 돌려주지 않는다) — 정렬은 화면에서 한다.
      snap = await getDocs(query(collection(db, 'documents'), where('facilityId', '==', authStore.activeFacilityId)))
    } else {
      // R092 — 고른 기간 안의 문서를 **모두** 읽는다 (전에는 기간 없이 최근 100건 — 그 밖의 문서는 검색되지 않았다).
      // 색인: facilityId + createdAt(desc) — 이미 있는 복합 색인이다.
      const cons = [where('facilityId', '==', authStore.activeFacilityId)]
      if (from) cons.push(where('createdAt', '>=', from))
      if (to) cons.push(where('createdAt', '<=', to))
      snap = await getDocs(query(collection(db, 'documents'), ...cons, orderBy('createdAt', 'desc')))
    }

    let fetched = snap.docs.map(d => ({ 
      id: d.id, 
      ...d.data(),
      receiptDate: d.data().receiptDate?.toDate?.() || d.data().receiptDate,
      createdAt: d.data().createdAt?.toDate?.() || d.data().createdAt
    }))

    // ER-024 — 문서번호는 정확히 아는 값이므로 **조회 기간 밖이어도** 등호 조회 세 번으로 정확히 집어 온다
    // 있는 번호를 못 찾는 일은 없어야 한다.
    const kwRaw = (filters.value.keyword || '').trim()
    if (kwRaw) {
      const seen = new Set(fetched.map(d => d.id))
      // R093 — 재부여 전의 외부접수 번호(inboundNoPrev)로 찾아도 그 문서가 나온다
      for (const field of ['receiptNo', 'draftNo', 'inboundNo', 'inboundNoPrev']) {
        try {
          const qn = query(collection(db, 'documents'),
            where('facilityId', '==', authStore.activeFacilityId),
            where(field, '==', kwRaw))
          const ns = await getDocs(qn)
          ns.docs.forEach(d => {
            if (seen.has(d.id)) return
            seen.add(d.id)
            fetched.push({
              id: d.id, ...d.data(),
              receiptDate: d.data().receiptDate?.toDate?.() || d.data().receiptDate,
              createdAt: d.data().createdAt?.toDate?.() || d.data().createdAt
            })
          })
        } catch (err) { /* 번호 보강 실패는 검색 전체를 막지 않는다 */ }
      }
    }

    // 일반 담당자의 배정 기반 쿼리는 내부문서를 구조적으로 잡을 수 없다 (내부문서에는 assigneeEmail이 없다).
    // 내부문서를 볼 필요가 있을 때만 "자기가 기안한" 내부문서를 추가로 가져온다.
    // 기본값(수신 공문)에서는 실행되지 않으므로 기존 검색 동작에 영향이 없고,
    // 등호 필터만 쓰므로 새 복합 색인도 필요하지 않다. 실패해도 검색 전체를 중단시키지 않는다.
    if (isBasicUser && filters.value.docType !== DOC_TYPE.INBOUND) {
      try {
        const qi = query(collection(db, 'documents'),
          where('facilityId', '==', authStore.activeFacilityId),
          where('docType', 'in', [DOC_TYPE.INTERNAL, DOC_TYPE.OUTBOUND]),
          where('drafterEmail', '==', userEmail))
        const isnap = await getDocs(qi)
        const seen = new Set(fetched.map(d => d.id))
        isnap.docs.forEach(d => {
          if (seen.has(d.id)) return
          fetched.push({
            id: d.id,
            ...d.data(),
            createdAt: d.data().createdAt?.toDate?.() || d.data().createdAt
          })
        })
      } catch (err) {
        console.error(err)
      }
    }

    // 문서 종류 필터링 (클라이언트). 수신은 'inbound'만 남기는 대신 internal을 배제한다 —
    // docType 필드가 없는 레거시 수신 공문이 통째로 사라지는 것을 막기 위함.
    if (filters.value.docType === DOC_TYPE.INTERNAL) {
      fetched = fetched.filter(d => isInternal(d))
    } else if (filters.value.docType === DOC_TYPE.OUTBOUND) {
      fetched = fetched.filter(d => isOutbound(d))
    } else if (filters.value.docType === DOC_TYPE.INBOUND) {
      fetched = fetched.filter(d => !isApprovalDoc(d))   // 레거시(docType 없음) 수신은 남긴다
    }

    // 남이 아직 상신하지 않은 내부문서 초안은 감춘다. 규칙상 관리자·결재자는 읽을 수 있지만
    // 상신 전 초안은 아직 "문서"가 아니다 — 대장(InternalRegister)도 '작성중'을 제외한다.
    // 자기 것은 남긴다: 회수·반려로 작성중이 된 자기 문서를 검색으로도 찾을 수 있어야 한다.
    fetched = fetched.filter(d => !(isApprovalDoc(d) &&
      d.status === INTERNAL_STATUS.DRAFTING &&
      d.drafterEmail !== userEmail))

    // 취소 문서는 상태로 '취소'를 직접 고를 때만 보여준다 (대장의 '취소 포함' 토글과 같은 취지).
    // 평소 결과에 섞이면 안 쓰기로 한 문서가 유효한 문서처럼 읽힌다.
    if (filters.value.status !== INTERNAL_STATUS.CANCELLED) {
      fetched = fetched.filter(d => d.status !== INTERNAL_STATUS.CANCELLED)
    }

    // 배치 ⑥ — 접수 전(포털도착) 문서는 접수번호가 없어 검색 결과에 섞이면 안 된다 (접수 화면에서만)
    fetched = fetched.filter(d => !isPortalPending(d))

    // 로컬 상태 필터링 (복합 색인 오류 방지)
    if (filters.value.status) {
      fetched = fetched.filter(d => d.status === filters.value.status)
    }

    // 로컬 키워드 필터링 (Firestore는 Full-text Search 미지원)
    const kw = filters.value.keyword.trim().toLowerCase()
    if (kw) {
      fetched = fetched.filter(d => 
        (d.title || '').toLowerCase().includes(kw) ||
        (d.senderOrg || '').toLowerCase().includes(kw) ||
        (d.receiptNo || '').toLowerCase().includes(kw) ||
        (d.senderDocNo || '').toLowerCase().includes(kw) ||
        (d.draftNo || '').toLowerCase().includes(kw) ||    // 내부문서 번호 (수신 공문에는 없는 필드 → 기존 결과 불변)
        (d.drafterName || '').toLowerCase().includes(kw)   // 내부문서 기안자 (수신 공문에는 없는 필드 → 기존 결과 불변)
      )
    }

    // R092 — 담당자 조회는 기간 조건 없이 가져오므로 여기서 기간을 맞춘다.
    // 문서번호 보강으로 들어온 문서는 기간과 무관하게 남긴다 (번호는 정확히 아는 값이다).
    if (isBasicUser && (from || to)) {
      const byNo = new Set(kwRaw ? fetched.filter(d => [d.receiptNo, d.draftNo, d.inboundNo].includes(kwRaw)).map(d => d.id) : [])
      fetched = fetched.filter(d => {
        if (byNo.has(d.id)) return true
        const t = d.createdAt ? new Date(d.createdAt).getTime() : 0
        return (!from || t >= from.getTime()) && (!to || t <= to.getTime())
      })
    }

    // 일반 사용자·전체 기간은 쿼리 시 정렬을 생략했으므로 메모리상에서 정렬
    if (isBasicUser || (!from && !to)) {
      fetched.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    }

    results.value = fetched
  } catch (err) {
    console.error(err)
    await showAlert('검색 오류', '검색 중 오류가 발생했습니다.\n권한 또는 네트워크를 확인하세요.', 'error')
  } finally {
    loading.value = false
  }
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

onMounted(() => {
  if (route.query.q) {
    filters.value.keyword = route.query.q
    doSearch()
  }
})
</script>
