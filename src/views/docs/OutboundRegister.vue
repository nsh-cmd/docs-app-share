<template>
  <div class="p-4 md:p-8 pb-20 max-w-7xl mx-auto print:p-0 print:pb-0 print:max-w-none">
    <header class="mb-8 print:hidden">
      <h1 class="text-2xl font-bold text-gray-900">📮 발송대장</h1>
      <p class="text-sm text-gray-500 mt-1">외부기관으로 보낸 공문을 기간·수신처·상태로 조회하고 대장을 출력합니다.</p>
      <p v-if="!canReadFacilityWide" class="mt-2 text-xs text-indigo-600 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-1.5 inline-block">
        📌 내가 기안한 발송 문서만 표시됩니다.
      </p>
    </header>

    <!-- R090 — 이미 발송된 문서의 결재본 일괄 보관 (관리자). 결재본이 없는 문서만 골라, 문서마다 발송본과 같은 폴더에 올린다 -->
    <div v-if="isAdminRole" class="bg-white rounded-2xl border border-slate-100 px-5 py-4 mb-6 print:hidden">
      <div class="flex flex-wrap items-center gap-3">
        <p class="text-[13px] font-bold text-slate-700">✍️ 결재본 일괄 보관</p>
        <p class="text-[12px] text-slate-500 flex-1 min-w-[200px]">결재본(결재 서명 + 결재 이력)이 아직 없는 외부발송 문서를 찾아 드라이브의 각 문서 폴더에 보관합니다. 문서 한 건에 10~20초 걸리니 끝날 때까지 이 화면을 닫지 마세요.</p>
        <button @click="runBulkApprovalCopies" :disabled="bulk.running"
          class="px-4 py-2 rounded-xl text-[13px] font-bold bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-50">
          {{ bulk.running ? `보관 중… ${bulk.done}/${bulk.total}` : '결재본 없는 문서 찾아 보관' }}</button>
      </div>
      <p v-if="bulk.msg" class="mt-2 text-[12px] whitespace-pre-line" :class="bulk.failed.length ? 'text-amber-700' : 'text-emerald-700'">{{ bulk.msg }}</p>
    </div>

    <!-- 검색 필터 (인쇄 시 숨김) -->
    <div class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-7 mb-8 print:hidden">
      <form @submit.prevent="doSearch" class="grid grid-cols-1 md:grid-cols-4 gap-5">
        <!-- 기본은 최근 것만. 옛 문서가 필요하면 기간을 늘리거나 직접 지정한다. -->
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">조회 기간</label>
          <select v-model="filters.period" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
            <option v-for="o in PERIOD_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div v-if="filters.period === 'custom'">
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">발송 시작일</label>
          <input v-model="filters.dateFrom" type="date" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
        </div>
        <div v-if="filters.period === 'custom'">
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">발송 종료일</label>
          <input v-model="filters.dateTo" type="date" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
        </div>
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">수신처 / 제목</label>
          <input v-model="filters.keyword" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm" placeholder="검색어 입력">
        </div>
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">상태</label>
          <select v-model="filters.status" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm">
            <option value="">전체</option>
            <option v-for="s in STATUS_OPTIONS" :key="s" :value="s">{{ s }}</option>
          </select>
        </div>
        <div class="md:col-span-4 flex gap-2">
          <button type="submit" :disabled="loading" class="bg-indigo-600 text-white rounded-xl px-6 py-2.5 text-[14px] font-bold hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-600/20 disabled:opacity-50">{{ loading ? '조회 중...' : '조회하기' }}</button>
          <button type="button" @click="resetFilters" class="px-4 bg-slate-100 text-slate-600 rounded-xl py-2.5 text-[14px] font-semibold hover:bg-slate-200 transition-all">초기화</button>
        </div>
      </form>
    </div>

    <!-- 조회 전 안내 — 들어왔다고 자동으로 읽지 않는다 (읽기 사용량 절감) -->
    <div v-if="!hasSearched" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-12 text-center print:hidden">
      <p class="text-[14px] font-bold text-slate-600">조회 조건을 확인하고 조회를 실행해 주세요.</p>
      <p class="text-[13px] text-slate-400 mt-2">기간·상태 등을 정한 뒤 위의 [조회하기]를 누르면 결과가 표시됩니다.</p>
    </div>

    <div v-if="hasSearched" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 print:shadow-none print:border-0 print:rounded-none">
      <div class="hidden print:block text-center print:mb-1">
        <h2 class="text-[22px] font-bold tracking-widest print:tracking-[0.25em]">발 송 대 장</h2>
        <p class="text-[9px] text-gray-500 print:text-[5.5px]">{{ settingsStore.orgName || '공문서 관리 시스템' }} · 출력일: {{ today }}</p>
      </div>

      <div class="px-7 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between print:hidden">
        <p class="text-[13px] font-semibold text-slate-600">조회 결과 <span class="text-indigo-600 font-bold">{{ results.length }}</span>건</p>
        <button @click="handlePrint" class="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all shadow-sm">🖨 인쇄 / PDF</button>
      </div>

      <div v-if="loading" class="p-12 text-center text-slate-400 text-[14px]">데이터를 불러오는 중입니다...</div>
      <div v-else-if="error" class="p-12 text-center text-red-500 font-semibold text-[14px]">{{ error }}</div>
      <div v-else-if="results.length === 0" class="p-12 text-center text-slate-500 font-bold text-[14px]">조건에 맞는 발송 문서가 없습니다.</div>

      <template v-else>
        <!-- 모바일 카드 -->
        <div class="md:hidden print:hidden divide-y divide-slate-50">
          <div v-for="(d, idx) in results" :key="d.id" @click="openDoc(d)" class="px-5 py-4 cursor-pointer">
            <div class="flex items-center justify-between mb-2">
              <span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ d.draftNo || '-' }}</span>
              <span class="px-2 py-0.5 text-[11px] font-bold rounded-md" :class="statusClass(d.status)">{{ d.status }}</span>
            </div>
            <p class="text-[14px] font-bold text-slate-800 mb-1 leading-snug">{{ d.title }}</p>
            <div class="flex flex-wrap gap-x-2 text-[12px] text-slate-500">
              <span>수신: {{ (d.recipients || []).join(', ') || '-' }}</span>
              <span class="text-slate-300">·</span>
              <span>{{ methodLabel(d.sendMethod) }}<template v-if="d.sentEmailTo"> ({{ d.sentEmailTo }})</template><template v-if="d.portalReceiverFacilityName"> ({{ d.portalReceiverFacilityName }})</template></span>
              <span class="text-slate-300">·</span>
              <span>{{ formatDate(d.sentAt) }}</span>
              <span class="text-slate-300">·</span>
              <span :class="retentionClass(d)">보존 {{ retentionCellText(d) }}</span>
            </div>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <span v-for="(c, i) in reviewChips(d)" :key="i" class="px-1.5 py-0.5 text-[10px] rounded-md border font-medium" :class="c.cls">{{ c.text }}<template v-if="c.date"> {{ c.date.slice(5) }}</template></span>
            </div>
          </div>
        </div>

        <!-- 데스크톱·인쇄 표 -->
        <div class="hidden md:block overflow-x-auto print:block">
          <table class="w-full text-left text-[13px] print:text-[9px]">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 bg-slate-50/50 print:bg-transparent">
                <th class="px-4 py-3 font-semibold text-center w-[50px]">번호</th>
                <th class="px-4 py-3 font-semibold min-w-[110px]">발송번호</th>
                <th class="px-4 py-3 font-semibold min-w-[160px]">수신처</th>
                <th class="px-4 py-3 font-semibold min-w-[200px] w-full">제목</th>
                <th class="px-4 py-3 font-semibold min-w-[180px]">결재 현황</th>
                <th class="px-4 py-3 font-semibold min-w-[100px]">최종 결재일</th>
                <th class="px-4 py-3 font-semibold min-w-[80px]">발송방식</th>
                <th class="px-4 py-3 font-semibold min-w-[110px]">발송일</th>
                <th class="px-4 py-3 font-semibold min-w-[80px]">상태</th>
                <!-- 보존기간 (v2.1.62) — 「3년 (2029)」 = 2029년 말 만료. 완결(접수) 다음 해부터 셈. 코드 없는 옛 문서는 「미지정」 -->
                <th class="px-4 py-3 font-semibold min-w-[90px]">보존기간</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(d, idx) in results" :key="d.id" @click="openDoc(d)" class="border-b border-slate-50 hover:bg-slate-50/60 cursor-pointer print:hover:bg-transparent">
                <td class="px-4 py-3 text-center text-slate-400">{{ idx + 1 }}</td>
                <td class="px-4 py-3 font-mono font-semibold text-indigo-600">{{ d.draftNo || '-' }}</td>
                <td class="px-4 py-3 text-slate-600">{{ (d.recipients || []).join(', ') || '-' }}</td>
                <td class="px-4 py-3 text-slate-800 font-medium"><div class="print:line-clamp-2">{{ d.title }}</div>
                  <div v-if="d.status === '취소' && d.cancelReason" class="text-[11px] font-normal text-slate-400 mt-0.5">취소: {{ d.cancelReason }}</div>
                  <div v-else-if="d.status === '반송' && d.returnReason" class="text-[11px] font-normal text-amber-600 mt-0.5">반송: {{ d.returnReason }}</div>
                </td>
                <!-- R090 결재 현황 — 발송본에는 결재 서명이 없으므로 "최종 결재권자까지 결재됐는가"를 대장에서 보인다.
                     내부문서대장과 같은 함수(utils/approvalChips). 대결·결재생략·소급 입력도 그대로 드러난다. -->
                <td class="px-4 py-3 whitespace-normal">
                  <div class="print:hidden flex items-start gap-2 flex-wrap">
                    <template v-if="reviewChips(d).length > 0">
                      <div v-for="(c, i) in reviewChips(d)" :key="i" class="flex flex-col items-center gap-0.5">
                        <span class="px-1.5 py-0.5 text-[10px] rounded-md border font-medium whitespace-nowrap" :class="c.cls">{{ c.text }}</span>
                        <span v-if="c.skipped" class="text-[9px] font-medium text-amber-600">생략</span>
                        <span v-else-if="c.date" class="text-[9px] font-medium" :class="c.backdated ? 'text-amber-600' : 'text-emerald-500'">{{ c.date }}</span>
                        <span v-else-if="c.waiting" class="text-[9px] font-medium text-amber-600">대기</span>
                        <span v-else class="text-[9px] text-slate-300">-</span>
                      </div>
                    </template>
                    <span v-else class="text-[11px] text-slate-400">-</span>
                  </div>
                  <div class="hidden print:block text-center leading-snug">
                    <template v-if="reviewChips(d).length > 0">
                      <div v-for="(c, i) in reviewChips(d)" :key="i">{{ c.printText }}</div>
                    </template>
                    <template v-else>-</template>
                  </div>
                </td>
                <!-- 최종 결재일 — 발송일과 나란히 두어 "결재가 발송보다 먼저였다"를 눈으로 확인한다 -->
                <td class="px-4 py-3 text-slate-500">
                  {{ finalApprovedMs(d) ? formatDate(new Date(finalApprovedMs(d))) : '-' }}
                  <div v-if="sentBeforeApproval(d)" class="text-[11px] font-bold text-red-600">⚠ 발송이 결재보다 앞섬</div>
                </td>
                <td class="px-4 py-3 text-slate-500">
                  {{ methodLabel(d.sendMethod) }}
                  <!-- 배치 ⑤ (R006) — 이메일 발송은 받는 주소가 대장의 핵심 기록이다 -->
                  <div v-if="d.sentEmailTo" class="text-[11px] text-slate-400 break-all">{{ d.sentEmailTo }}</div>
                  <!-- 배치 ⑥ — 포털 직통은 받는 시설이 그 기록이다 -->
                  <div v-if="d.portalReceiverFacilityName" class="text-[11px] text-slate-400 break-all">→ {{ d.portalReceiverFacilityName }}</div>
                </td>
                <td class="px-4 py-3 text-slate-500">{{ formatDate(d.sentAt) }}</td>
                <td class="px-4 py-3"><span class="px-2 py-0.5 text-[11px] font-bold rounded-md print:bg-transparent" :class="statusClass(d.status)">{{ d.status }}</span></td>
                <td class="px-4 py-3 whitespace-nowrap" :class="retentionClass(d)">{{ retentionCellText(d) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <!-- 결번 칸 (ER-032 후속) — 시설 전체를 읽는 사람만. 자기 기안분만 보는 사람에게는 남의 문서가 결번처럼 보인다 -->
    <NumberGapPanel v-if="hasSearched && canReadFacilityWide" series="outbound" :facility-id="authStore.activeFacilityId"
      :default-year="gapYear" :load-key="gapLoadKey" :org-name="settingsStore.orgName" />

    <DocDetailModal :show="showModal" :docData="selectedDoc" @close="showModal = false" @updated="doSearch" @deleted="showModal = false; doSearch()" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { db } from '../../firebase/config'
import { collection, query, where, getDocs } from 'firebase/firestore'
import { useAuthStore } from '../../store/auth'
import { useSettingsStore } from '../../store/settings'
import { DOC_TYPE, INTERNAL_STATUS, sendMethodLabel } from '../../utils/docTypes'
import DocDetailModal from '../../components/DocDetailModal.vue'
import { reviewChips, finalApprovedMs } from '../../utils/approvalChips'
import { toMillis } from '../../utils/docUtils'
import NumberGapPanel from '../../components/NumberGapPanel.vue'
import { defaultGapYear } from '../../utils/numberGaps'
import { retentionCellText, docRetention } from '../../utils/retention'
const retentionClass = (d) => ({ unassigned: 'text-amber-600', expired: 'text-red-600 font-semibold', expiringThisYear: 'text-red-500' }[docRetention(d).state] || 'text-slate-600')

const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const STATUS_OPTIONS = [INTERNAL_STATUS.IN_REVIEW, INTERNAL_STATUS.COMPLETED, INTERNAL_STATUS.SENT, INTERNAL_STATUS.RETURNED, INTERNAL_STATUS.CANCELLED]

const loading = ref(false)
const hasSearched = ref(false)
const error = ref('')
const results = ref([])
const showModal = ref(false)
const selectedDoc = ref({})
// 조회 기간 — 기본은 최근 3개월. '전체'와 '직접 지정'도 고를 수 있다.
const PERIOD_OPTIONS = [
  { value: '1m', label: '최근 1개월', months: 1 },
  { value: '3m', label: '최근 3개월', months: 3 },
  { value: '6m', label: '최근 6개월', months: 6 },
  { value: '1y', label: '최근 1년', months: 12 },
  { value: 'all', label: '전체 기간', months: 0 },
  { value: 'custom', label: '직접 지정', months: 0 }
]
const DEFAULT_FILTERS = () => ({ period: '3m', dateFrom: '', dateTo: '', keyword: '', status: '' })
const filters = ref(DEFAULT_FILTERS())
// 결번 칸 — [조회하기]마다 다시 읽고, 연도는 '직접 지정' 기간의 끝(없으면 시작) 해, 나머지는 올해
const gapLoadKey = ref(0)
const gapYear = computed(() => (filters.value.period === 'custom' ? defaultGapYear(filters.value) : new Date().getFullYear()))

// 고른 기간을 실제 시작·끝 날짜로 바꾼다. '직접 지정'이면 입력한 날짜를 그대로 쓴다.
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

// 시설 전체 조회 자격 — documents read 규칙(canReceive||isReviewer)과 같은 기준 (F-6 과 동일 정신)
const canReadFacilityWide = computed(() =>
  ['admin', 'superadmin', 'receiver', 'reviewer'].includes(authStore.profile?.role) || authStore.profile?.canReceive === true)

const today = new Date().toLocaleDateString('ko-KR')
// R083 — 방식 라벨은 docTypes의 단일 원천에서 (인편·통합포털·이메일·문서24·팩스·우편 + 옛 '오프라인')
const methodLabel = sendMethodLabel
const statusClass = (s) => ({
  [INTERNAL_STATUS.IN_REVIEW]: 'bg-indigo-100 text-indigo-700',
  [INTERNAL_STATUS.COMPLETED]: 'bg-emerald-100 text-emerald-700',
  [INTERNAL_STATUS.SENT]: 'bg-sky-100 text-sky-700',
  [INTERNAL_STATUS.RETURNED]: 'bg-amber-100 text-amber-700',
  [INTERNAL_STATUS.CANCELLED]: 'bg-slate-100 text-slate-500'
}[s] || 'bg-slate-100 text-slate-500')

const formatDate = (v) => {
  if (!v) return '-'
  const d = v?.toDate?.() || new Date(v)
  if (isNaN(d)) return '-'
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

const resetFilters = () => { filters.value = DEFAULT_FILTERS() }

// 발송일이 최종 결재일보다 이른 날이면 표시한다 — 규칙상 완결 전 발송은 막혀 있으나, 소급 입력(ER-025)으로
// 결재일을 뒤로 적은 경우 등을 점검자보다 먼저 발견하기 위해 날짜(일) 단위로 비교한다.
const sentBeforeApproval = (d) => {
  const f = finalApprovedMs(d), sent = toMillis(d.sentAt)
  if (!f || !sent) return false
  const day = (ms) => { const x = new Date(ms); return x.getFullYear() * 10000 + (x.getMonth() + 1) * 100 + x.getDate() }
  return day(sent) < day(f)
}

// ── R090 결재본 일괄 보관 (이미 발송이 끝난 것도) ──
// 결재본은 화면을 그려서 떠야 한다(서버에는 그리는 장치가 없다). 그래서 문서마다 인쇄 화면을 숨은 프레임으로 열어
// ?auto=approval 로 결재본을 만들게 하고, 끝났다는 신호(postMessage)를 받으면 다음 문서로 넘어간다. 한 번에 하나씩.
// 이미 보관한 문서(pdfArchives 표시)는 건너뛴다 — 여러 번 눌러도 중복되지 않는다.
const isAdminRole = computed(() => ['admin', 'superadmin'].includes(authStore.profile?.role))
const bulk = ref({ running: false, done: 0, total: 0, failed: [], msg: '' })
const archiveInFrame = (docId) => new Promise((resolve) => {
  const f = document.createElement('iframe')
  f.src = `/docs/print/${docId}?auto=approval`
  f.setAttribute('aria-hidden', 'true')
  f.style.cssText = 'position:fixed;left:-12000px;top:0;width:1100px;height:1600px;border:0'
  let settled = false
  const finish = (ok) => {
    if (settled) return
    settled = true
    window.removeEventListener('message', onMsg)
    clearTimeout(timer)
    f.remove()
    resolve(ok)
  }
  const onMsg = (e) => {
    if (e.origin !== window.location.origin) return
    if (e.data?.type === 'pdf-archive' && e.data.docId === docId) finish(!!e.data.ok)
  }
  const timer = setTimeout(() => finish(false), 120000)
  window.addEventListener('message', onMsg)
  document.body.appendChild(f)
})
const runBulkApprovalCopies = async () => {
  if (bulk.value.running) return
  const facilityId = authStore.activeFacilityId
  bulk.value = { running: true, done: 0, total: 0, failed: [], msg: '결재본이 없는 문서를 찾는 중…' }
  try {
    const [docsSnap, marksSnap] = await Promise.all([
      getDocs(query(collection(db, 'documents'), where('facilityId', '==', facilityId), where('docType', '==', DOC_TYPE.OUTBOUND))),
      getDocs(query(collection(db, 'pdfArchives'), where('facilityId', '==', facilityId)))
    ])
    const done = new Set(marksSnap.docs.filter(m => m.data().approvalCopyAt).map(m => m.id))
    const targets = docsSnap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(d => [INTERNAL_STATUS.COMPLETED, INTERNAL_STATUS.SENT, INTERNAL_STATUS.RETURNED].includes(d.status) && !done.has(d.id))
      .sort((a, b) => toMillis(a.submittedAt) - toMillis(b.submittedAt))
    if (targets.length === 0) {
      bulk.value = { running: false, done: 0, total: 0, failed: [], msg: '✅ 모든 외부발송 문서에 결재본이 보관되어 있습니다.' }
      return
    }
    bulk.value.total = targets.length
    bulk.value.msg = `${targets.length}건을 보관합니다…`
    for (const t of targets) {
      const ok = await archiveInFrame(t.id)
      if (!ok) bulk.value.failed.push(t.draftNo || t.id)
      bulk.value.done++
    }
    const okCount = bulk.value.total - bulk.value.failed.length
    bulk.value.msg = bulk.value.failed.length
      ? `${okCount}건 보관, ${bulk.value.failed.length}건 실패 — 다시 누르면 실패한 문서만 다시 시도합니다.\n실패: ${bulk.value.failed.join(', ')}`
      : `✅ ${okCount}건의 결재본을 각 문서 폴더에 보관했습니다.`
  } catch (e) {
    console.error('결재본 일괄 보관 실패', e)
    bulk.value.msg = `⚠️ 목록을 불러오지 못했습니다 (${e?.code || e?.message || e}).`
  } finally {
    bulk.value.running = false
  }
}
const openDoc = (d) => { selectedDoc.value = d; showModal.value = true }
const handlePrint = () => window.print()

const doSearch = async () => {
  loading.value = true; hasSearched.value = true; error.value = ''; gapLoadKey.value++
  try {
    const facilityId = authStore.activeFacilityId
    const base = [where('facilityId', '==', facilityId), where('docType', '==', DOC_TYPE.OUTBOUND)]
    const q = canReadFacilityWide.value
      ? query(collection(db, 'documents'), ...base)
      : query(collection(db, 'documents'), ...base, where('drafterEmail', '==', authStore.user.email))
    const snap = await getDocs(q)
    let fetched = snap.docs.map(d => ({ id: d.id, ...d.data(), sentAt: d.data().sentAt?.toDate?.() || d.data().sentAt, submittedAt: d.data().submittedAt?.toDate?.() || d.data().submittedAt }))
    // 작성중(미완성) 초안은 공식 대장에서 제외
    fetched = fetched.filter(d => d.status !== INTERNAL_STATUS.DRAFTING)
    // 기간 — 발송일 기준. 아직 발송 전(완결·결재중)인 문서는 발송일이 없으므로 상신일로 본다.
    const { from, to } = periodRange()
    const when = (d) => new Date(d.sentAt || d.submittedAt || 0)
    if (from) fetched = fetched.filter(d => when(d) >= from)
    if (to) fetched = fetched.filter(d => when(d) <= to)
    if (filters.value.status) fetched = fetched.filter(d => d.status === filters.value.status)
    const kw = filters.value.keyword.trim().toLowerCase()
    if (kw) fetched = fetched.filter(d => (d.title || '').toLowerCase().includes(kw) || (d.recipients || []).join(',').toLowerCase().includes(kw))
    // 정렬: 발송일(없으면 상신일) 최신순
    results.value = fetched.sort((a, b) => (new Date(b.sentAt || b.submittedAt || 0)) - (new Date(a.sentAt || a.submittedAt || 0)))
  } catch (e) {
    console.error(e); results.value = []; error.value = '발송 문서를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  } finally { loading.value = false }
}

// 진입 시 자동 조회는 하지 않는다 (읽기 사용량 절감).
</script>
