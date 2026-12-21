<template>
  <div class="p-4 md:p-8 pb-20 max-w-7xl mx-auto print:p-0 print:pb-0 print:max-w-none">
    <header class="mb-8 print:hidden">
      <h1 class="text-2xl font-bold text-gray-900">📑 내부문서대장</h1>
      <p class="text-sm text-gray-500 mt-1">기간, 서식, 상태, 기안자로 조회하고 대장을 출력할 수 있습니다.</p>
      <p v-if="!canReadFacilityWide" class="mt-2 text-xs text-indigo-600 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-1.5 inline-block">
        📌 내가 기안한 문서만 표시됩니다.
      </p>
    </header>

    <!-- 검색 필터 영역 (인쇄 시 숨김) -->
    <div class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-7 mb-8 print:hidden">
      <form @submit.prevent="doSearch" class="space-y-5">
        <div class="grid grid-cols-1 md:grid-cols-4 gap-5">
          <div>
            <label class="text-[13px] font-bold text-slate-600 block mb-1.5">상신 시작일</label>
            <input v-model="filters.dateFrom" type="date" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
          </div>
          <div>
            <label class="text-[13px] font-bold text-slate-600 block mb-1.5">상신 종료일</label>
            <input v-model="filters.dateTo" type="date" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
          </div>
          <div>
            <label class="text-[13px] font-bold text-slate-600 block mb-1.5">서식</label>
            <select v-model="filters.docForm" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
              <option value="">전체 서식</option>
              <option v-for="(label, code) in DOC_FORM_LABEL" :key="code" :value="code">{{ label }}</option>
            </select>
          </div>
          <div>
            <label class="text-[13px] font-bold text-slate-600 block mb-1.5">진행 상태</label>
            <select v-model="filters.status" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
              <option value="">전체</option>
              <option :value="INTERNAL_STATUS.IN_REVIEW">{{ INTERNAL_STATUS.IN_REVIEW }}</option>
              <option :value="INTERNAL_STATUS.COMPLETED">{{ INTERNAL_STATUS.COMPLETED }}</option>
              <option :value="INTERNAL_STATUS.CANCELLED">{{ INTERNAL_STATUS.CANCELLED }}</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-4 gap-5">
          <div>
            <label class="text-[13px] font-bold text-slate-600 block mb-1.5">기안자</label>
            <input v-model="filters.drafter" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm" placeholder="이름 입력">
          </div>
          <!-- T036b — 취소 문서는 평소 숨긴다. 감사·확인이 필요할 때만 켠다 -->
          <div class="flex items-end">
            <label class="flex items-center gap-2 cursor-pointer text-[13px] font-bold text-slate-600 pb-2.5">
              <input v-model="filters.includeCancelled" type="checkbox" class="w-4 h-4 rounded border-slate-300 accent-indigo-600">
              취소 문서 포함
            </label>
          </div>
          <div></div>
          <div class="flex gap-2">
            <button type="submit" class="flex-1 bg-indigo-600 text-white rounded-xl py-2.5 text-[14px] font-bold hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-600/20" :disabled="loading">
              {{ loading ? '조회 중...' : '조회하기' }}
            </button>
            <button type="button" @click="resetFilters" class="px-4 bg-slate-100 text-slate-600 rounded-xl py-2.5 text-[14px] font-semibold hover:bg-slate-200 transition-all">
              초기화
            </button>
          </div>
        </div>
      </form>
    </div>


    <!-- 조회 전 안내 — 화면에 들어왔다고 자동으로 읽지 않는다.
         문서를 통째로 읽어 오는 조회라, 조건을 정한 뒤 눌러야 읽기 사용량이 헛되이 쌓이지 않는다. -->
    <div v-if="!hasSearched" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-12 text-center print:hidden">
      <p class="text-[14px] font-bold text-slate-600">조회 조건을 확인하고 조회를 실행해 주세요.</p>
      <p class="text-[13px] text-slate-400 mt-2">기간·상태 등을 정한 뒤 위의 [조회하기]를 누르면 결과가 표시됩니다.</p>
    </div>

    <!-- 결과 영역 -->
    <div v-if="hasSearched" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 print:shadow-none print:border-0 print:rounded-none">

      <!-- 인쇄 헤더 (화면에서는 숨김) -->
      <div class="hidden print:block text-center print:mb-1">
        <h2 class="text-[22px] font-bold tracking-widest print:text-[22px] print:tracking-[0.25em]">내 부 문 서 대 장</h2>
        <p class="text-[9px] text-gray-500 print:text-[5.5px] print:mt-0">{{ printDateRange }} · {{ settingsStore.orgName || '공문서 관리 시스템' }}<span v-if="!canReadFacilityWide"> · 기안자: {{ authStore.profile?.name }}</span> · 출력일: {{ today }}</p>
      </div>

      <!-- 결과 상단 바 (인쇄 시 숨김) -->
      <div class="px-7 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between print:hidden">
        <p class="text-[13px] font-semibold text-slate-600">
          조회 결과 <span class="text-indigo-600 font-bold">{{ results.length }}</span>건
        </p>
        <button @click="handlePrint" class="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all shadow-sm">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"></path></svg>
          인쇄 / PDF
        </button>
      </div>

      <div v-if="loading" class="p-12 text-center text-slate-400 text-[14px]">데이터를 불러오는 중입니다...</div>
      <div v-else-if="error" class="p-12 text-center text-slate-500 font-bold text-[14px]">{{ error }}</div>
      <div v-else-if="results.length === 0" class="p-12 text-center text-slate-500 font-bold text-[14px]">조건에 맞는 내부문서가 없습니다.</div>

      <template v-else>
        <!-- 모바일 카드뷰 (md 미만 화면, 인쇄 시 숨김) -->
        <div class="md:hidden print:hidden divide-y divide-slate-50">
          <div v-for="(d, idx) in results" :key="d.id" class="px-5 py-4">
            <div class="flex items-center justify-between mb-2">
              <div class="flex items-center gap-2">
                <span class="text-[11px] text-slate-400 font-medium">{{ idx + 1 }}</span>
                <span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ d.draftNo || '-' }}</span>
                <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{{ formLabel(d.docForm) }}</span>
              </div>
              <span class="px-2 py-0.5 text-[11px] font-bold rounded-md" :class="statusClass(d.status)">{{ d.status }}</span>
            </div>
            <p class="text-[14px] font-bold text-slate-800 mb-1.5 leading-snug">{{ d.title }}</p>
            <p v-if="d.status === INTERNAL_STATUS.CANCELLED" class="text-[12px] text-slate-500 mb-1.5 leading-snug">취소 사유: {{ d.cancelReason || '-' }}</p>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-slate-500 mb-1">
              <span>{{ d.drafterName || '-' }}</span>
              <span class="text-slate-300">·</span>
              <span>상신 {{ formatDate(d.submittedAt) }}</span>
              <span class="text-slate-300">·</span>
              <span>완결 {{ formatDate(d.completedAt) }}</span>
              <span class="text-slate-300">·</span>
              <span :class="retentionClass(d)">보존 {{ retentionCellText(d) }}</span>
            </div>
            <div class="flex flex-wrap items-center gap-1">
              <span v-for="(s, i) in reviewChips(d)" :key="i"
                    class="px-1.5 py-0.5 text-[11px] rounded-md border font-medium" :class="s.cls">{{ s.text }}</span>
              <span v-if="lastApprovedAt(d)" class="text-[11px] text-slate-400">· {{ lastApprovedAt(d) }}</span>
              <span v-if="reviewChips(d).length === 0" class="text-[12px] text-slate-400">결재선 없음</span>
            </div>
          </div>
        </div>

        <!-- 데스크톱 테이블 (md 이상) 및 인쇄 -->
        <div class="hidden md:block print:block overflow-x-auto">
          <table class="w-full text-left whitespace-nowrap" id="internal-register-table">
            <thead>
              <tr class="text-[12px] text-slate-400 border-b border-slate-200 uppercase tracking-wider bg-slate-50/50
                         print:text-[8px] print:text-black print:bg-gray-100 print:tracking-normal print:text-center print:uppercase-none">
                <th class="px-4 py-3 font-semibold text-center w-[50px]  print:w-[3%]">번호</th>
                <th class="px-4 py-3 font-semibold min-w-[110px]         print:w-[11%]">기안번호</th>
                <th class="px-4 py-3 font-semibold min-w-[80px]          print:w-[7%]">서식</th>
                <th class="px-4 py-3 font-semibold min-w-[200px] w-full  print:w-[22%]">문서 제목</th>
                <th class="px-4 py-3 font-semibold min-w-[80px]          print:w-[8%]">기안자</th>
                <th class="px-4 py-3 font-semibold min-w-[100px]         print:w-[10%]">상신일</th>
                <th class="px-4 py-3 font-semibold min-w-[70px]          print:w-[8%]">상태</th>
                <th class="px-4 py-3 font-semibold min-w-[100px]         print:w-[10%]">완결일</th>
                <th class="px-4 py-3 font-semibold min-w-[180px]         print:w-[15%]">결재 현황</th>
                <!-- 보존기간 (v2.1.62) — 「3년 (2029)」 = 2029년 말 만료. 완결(접수) 다음 해부터 셈. 코드 없는 옛 문서는 「미지정」 -->
                <th class="px-4 py-3 font-semibold min-w-[90px]          print:w-[6%]">보존기간<br class="hidden print:block"><span class="hidden print:inline text-[7px] font-normal">(만료)</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-50 print:divide-slate-200">
              <tr v-for="(d, idx) in results" :key="d.id" class="hover:bg-slate-50/80 transition-colors print:hover:bg-transparent">
                <!-- 번호 -->
                <td class="px-4 py-3 text-[13px] text-center text-slate-500">{{ idx + 1 }}</td>
                <!-- 기안번호 -->
                <td class="px-4 py-3 print:text-center">
                  <div class="text-[10px] font-mono font-bold text-indigo-600 print:text-black print:font-normal">{{ d.draftNo || '-' }}</div>
                </td>
                <!-- 서식 -->
                <td class="px-4 py-3 text-[13px] text-slate-600">{{ formLabel(d.docForm) }}</td>
                <!-- 문서 제목: td는 그대로, 안에 div로 line-clamp -->
                <td class="px-4 py-3 text-[14px] font-semibold text-slate-800 whitespace-normal print:font-normal">
                  <div class="print:line-clamp-2 print:text-left">{{ d.title }}</div>
                  <!-- T036b — 취소 사유는 제목 열에 보조 표시로 넣는다 (열을 늘리면 인쇄 열 폭이 바뀐다) -->
                  <div v-if="d.status === INTERNAL_STATUS.CANCELLED" class="text-[12px] font-normal text-slate-500 mt-0.5 print:text-left">
                    취소 사유: {{ d.cancelReason || '-' }}
                  </div>
                </td>
                <!-- 기안자 -->
                <td class="px-4 py-3 text-[13px] text-slate-700 font-medium">{{ d.drafterName || '-' }}</td>
                <!-- 상신일 -->
                <td class="px-4 py-3 text-[13px] text-slate-500">{{ formatDate(d.submittedAt) }}</td>
                <!-- 상태 -->
                <td class="px-4 py-3">
                  <span class="px-2 py-0.5 text-[11px] font-bold rounded-md print:px-0 print:font-normal print:bg-transparent print:text-black print:rounded-none"
                        :class="statusClass(d.status)">{{ d.status }}</span>
                </td>
                <!-- 완결일 -->
                <td class="px-4 py-3 text-[13px] text-slate-500">{{ formatDate(d.completedAt) }}</td>
                <!-- 결재 현황: 단계 칩 한 줄 + 마지막 승인일.
                     결재선 세트 이름(reviewFlowName)을 보여주던 자리다 — 설정 항목의 이름이라
                     "지금 누구 차례인가"를 답하지 못했고 대부분의 행이 같은 값이었다.
                     전결은 별도 표기하지 않으므로(R029) 칩 개수로 드러난다(2개=전결·3개=일반). -->
                <td class="px-4 py-3 whitespace-normal">
                  <!-- 화면용: 배지 + 그 아래 날짜 (문서접수대장 '검토 현황'과 같은 형태) -->
                  <div class="print:hidden flex items-start gap-2 flex-wrap">
                    <template v-if="reviewChips(d).length > 0">
                      <div v-for="(c, i) in reviewChips(d)" :key="i" class="flex flex-col items-center gap-0.5">
                        <span class="px-1.5 py-0.5 text-[10px] rounded-md border font-medium whitespace-nowrap" :class="c.cls">{{ c.text }}</span>
                        <span v-if="c.skipped" class="text-[9px] font-medium text-amber-600">생략</span>
                        <span v-else-if="c.date" class="text-[9px] font-medium text-emerald-500">{{ c.date }}</span>
                        <span v-else-if="c.waiting" class="text-[9px] font-medium text-amber-600">대기</span>
                        <span v-else class="text-[9px] text-slate-300">-</span>
                      </div>
                    </template>
                    <span v-else class="text-[11px] text-slate-400">-</span>
                  </div>
                  <!-- 인쇄용: 직급별 컴팩트 행 -->
                  <div class="hidden print:block text-center leading-snug">
                    <template v-if="reviewChips(d).length > 0">
                      <div v-for="(c, i) in reviewChips(d)" :key="i">{{ c.printText }}</div>
                    </template>
                    <template v-else>-</template>
                  </div>
                </td>
                <!-- 보존기간 (만료 연도) -->
                <td class="px-4 py-3 text-[13px]" :class="retentionClass(d)">{{ retentionCellText(d) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <!-- 인쇄 푸터 (화면에서는 숨김) -->
      <div class="hidden print:block text-right print:mt-0.5 print:text-[6px] text-gray-500">
        총 {{ results.length }}건 · {{ settingsStore.orgName || '' }} 내부문서대장
      </div>
    </div>

    <!-- 결번 칸 (ER-032 후속) — 시설 전체를 읽는 사람만. 자기 기안분만 보는 사람에게는 남의 문서가 결번처럼 보인다 -->
    <NumberGapPanel v-if="hasSearched && canReadFacilityWide" series="internal" :facility-id="authStore.activeFacilityId"
      :default-year="defaultGapYear(filters)" :load-key="gapLoadKey" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { db } from '../../firebase/config'
import { collection, query, getDocs, where } from 'firebase/firestore'
import { useSettingsStore } from '../../store/settings'
import { useAuthStore } from '../../store/auth'
import { DOC_TYPE, DOC_FORM_LABEL, INTERNAL_STATUS } from '../../utils/docTypes'
import { isAutoSkipped, toMillis } from '../../utils/docUtils'
import { reviewChips } from '../../utils/approvalChips'
import NumberGapPanel from '../../components/NumberGapPanel.vue'
import { defaultGapYear } from '../../utils/numberGaps'
import { retentionCellText, docRetention } from '../../utils/retention'
// 미지정은 눈에 띄게 · 만료(올해 포함)는 붉게 — 화면 전용 색 (인쇄는 검정)
const retentionClass = (d) => ({ unassigned: 'text-amber-600', expired: 'text-red-600 font-semibold', expiringThisYear: 'text-red-500' }[docRetention(d).state] || 'text-slate-600')

const settingsStore = useSettingsStore()
const authStore = useAuthStore()

// 보안 규칙의 documents read 분기(canReceive() || isReviewer())를 통과하는 역할만
// 시설 전체 내부문서를 조회할 수 있다. 그 외(user)는 자기 기안분만 (아니면 permission-denied).
const canReadFacilityWide = computed(() =>
  ['admin', 'superadmin', 'receiver', 'reviewer'].includes(authStore.profile?.role) ||
  authStore.profile?.canReceive === true
)

const loading = ref(false)
const hasSearched = ref(false)
const error = ref('')
const results = ref([])
// 결번 칸 다시 읽기 신호 — [조회하기]를 누를 때마다 1씩 (결번은 기간과 무관하게 그 해 번호 전체로 계산)
const gapLoadKey = ref(0)

const filters = ref({
  dateFrom: '',
  dateTo: '',
  docForm: '',
  status: '',
  drafter: '',
  includeCancelled: false
})

const today = computed(() => {
  const d = new Date()
  return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`
})

const printDateRange = computed(() => {
  if (filters.value.dateFrom && filters.value.dateTo) return `조회 기간: ${filters.value.dateFrom} ~ ${filters.value.dateTo}`
  if (filters.value.dateFrom) return `조회 기간: ${filters.value.dateFrom} ~`
  if (filters.value.dateTo) return `조회 기간: ~ ${filters.value.dateTo}`
  return '조회 기간: 전체'
})

// 진입 시 자동 조회는 하지 않는다 (읽기 사용량 절감).
// 2026-08-18 에는 빈 화면을 "문서가 없다"로 오해하는 것을 막으려 자동 1회 조회를 넣었으나,
// 그 오해는 「조회 조건을 확인하고 조회를 실행해 주세요」 안내로 막고 읽기는 아낀다.

const resetFilters = () => {
  filters.value = { dateFrom: '', dateTo: '', docForm: '', status: '', drafter: '', includeCancelled: false }
}

const doSearch = async () => {
  loading.value = true
  hasSearched.value = true
  error.value = ''
  gapLoadKey.value++
  try {
    const facilityId = authStore.activeFacilityId
    // 등호 필터만 사용 (orderBy 없음 → 복합 인덱스 불필요). 정렬은 아래에서 클라이언트로 처리.
    const base = [where('facilityId', '==', facilityId), where('docType', '==', DOC_TYPE.INTERNAL)]
    const q = canReadFacilityWide.value
      ? query(collection(db, 'documents'), ...base)
      : query(collection(db, 'documents'), ...base, where('drafterEmail', '==', authStore.user.email))
    const snap = await getDocs(q)

    let fetched = snap.docs.map(d => ({
      id: d.id,
      ...d.data(),
      submittedAt: d.data().submittedAt?.toDate?.() || d.data().submittedAt,
      completedAt: d.data().completedAt?.toDate?.() || d.data().completedAt
    }))

    // 초안('작성중')은 기안번호도 없는 미완성 문서 — 공식 기록인 대장에서 제외
    fetched = fetched.filter(d => d.status !== INTERNAL_STATUS.DRAFTING)

    if (filters.value.dateFrom) {
      const from = new Date(filters.value.dateFrom)
      from.setHours(0, 0, 0, 0)
      fetched = fetched.filter(d => d.submittedAt && new Date(d.submittedAt) >= from)
    }
    if (filters.value.dateTo) {
      const to = new Date(filters.value.dateTo)
      to.setHours(23, 59, 59, 999)
      fetched = fetched.filter(d => d.submittedAt && new Date(d.submittedAt) <= to)
    }

    if (filters.value.docForm) fetched = fetched.filter(d => d.docForm === filters.value.docForm)
    if (filters.value.status) fetched = fetched.filter(d => d.status === filters.value.status)

    // T036b — 취소 문서는 기본으로 숨긴다. 상태 필터로 '취소'를 직접 고른 경우는
    // 사용자가 명시적으로 요청한 것이므로 체크박스와 무관하게 보여준다.
    if (!filters.value.includeCancelled && filters.value.status !== INTERNAL_STATUS.CANCELLED) {
      fetched = fetched.filter(d => d.status !== INTERNAL_STATUS.CANCELLED)
    }

    const drafter = filters.value.drafter.trim().toLowerCase()
    if (drafter) fetched = fetched.filter(d => (d.drafterName || '').toLowerCase().includes(drafter))

    results.value = fetched.sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))
  } catch (err) {
    console.error(err)
    results.value = []
    error.value = '문서를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  } finally {
    loading.value = false
  }
}

const formLabel = (docForm) => DOC_FORM_LABEL[docForm] || '-'

// 색은 내 문서함 내부문서 카드와 동일 (결재중 indigo · 완결 emerald)
const statusClass = (s) => ({
  [INTERNAL_STATUS.IN_REVIEW]: 'bg-indigo-100 text-indigo-700',
  [INTERNAL_STATUS.COMPLETED]: 'bg-emerald-100 text-emerald-700'
}[s] || 'bg-slate-100 text-slate-600')

// ── 결재 현황 (결재선 열) ── 발송대장과 같은 함수를 쓴다 (utils/approvalChips — R090). 소급 입력도 ✓(소급)으로 드러난다.

// 마지막 승인 1건의 날짜만 붙인다. 단계별 날짜는 문서 상세·인쇄물에 있고,
// 대장에 전부 늘어놓으면 같은 날짜가 반복되며 지면을 차지한다(수신 대장에서 실제로 그렇다).
const lastApprovedAt = (d) => {
  const ms = (d.reviewSteps || [])
    .filter(s => s.isApproved && !isAutoSkipped(s))
    .map(s => toMillis(s.approvedAt))
    .filter(Boolean)
  if (!ms.length) return ''
  const dt = new Date(Math.max(...ms))
  return `${String(dt.getMonth() + 1).padStart(2, '0')}.${String(dt.getDate()).padStart(2, '0')}`
}

const handlePrint = () => window.print()

const formatDate = (dateObj) => {
  if (!dateObj) return '-'
  const d = new Date(dateObj)
  return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`
}
</script>

<style scoped>
@media print {
  /* 레이아웃 초기화 */
  :deep(.min-h-screen) {
    min-height: auto !important;
    display: block !important;
    background: white !important;
  }
  :deep(.min-h-screen > aside) { display: none !important; }
  :deep(.min-h-screen > main) {
    height: auto !important;
    overflow: visible !important;
    width: 100% !important;
    padding: 0 !important;
  }

  /* 컨테이너 여백·너비 제거 */
  :deep(.overflow-x-auto) { overflow: visible !important; }
  :deep(.max-w-7xl) { max-width: none !important; padding: 0 !important; margin: 0 !important; }
  :deep(.pb-20) { padding-bottom: 0 !important; }

  /* 테이블 기본 (세로 A4 기준) */
  table {
    border-collapse: collapse;
    width: 100%;
    font-size: 5.5px;
    table-layout: fixed;
  }

  th, td {
    border: 1px solid #aaa !important;
    padding: 1px 2px !important;
    vertical-align: middle;
    text-align: center;
    overflow: hidden;
    white-space: normal;
    overflow-wrap: break-word;
    line-height: 1.25;
  }

  /* 한글 셀(제목·결재선): 단어 단위 줄바꿈 */
  td:nth-child(4),
  td:nth-child(9) {
    word-break: keep-all;
  }

  /* 기안번호: 영숫자 줄바꿈 허용 */
  td:nth-child(2) { word-break: break-all; }

  /* 문서 제목은 좌측 정렬 */
  td:nth-child(4) { text-align: left; }

  th {
    background: #f3f4f6 !important;
    font-weight: 700;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* 상태 배지 크기를 테이블 기본 폰트에 맞춤 */
  td span { font-size: inherit !important; line-height: inherit !important; padding: 0 1px !important; }

  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
}

/* 세로 A4 기본 */
@page {
  size: A4;
  margin: 6mm 5mm;
}

/* 가로 출력 선택 시 */
@media print and (orientation: landscape) {
  table { font-size: 8px !important; }
  th, td {
    padding: 3px 4px !important;
    line-height: 1.3 !important;
  }
  td span { font-size: inherit !important; padding: 0 2px !important; }
}
</style>
