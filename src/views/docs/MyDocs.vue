<template>
  <div class="p-4 md:p-8 pb-20 max-w-6xl mx-auto">
    <header class="mb-6 md:mb-8">
      <h1 class="text-2xl font-bold text-gray-900">내 문서함</h1>
      <p class="text-sm text-gray-500 mt-1">배정받았거나 검토해야 할 문서 목록입니다.</p>
    </header>

    <!-- 탭 (수신 공문 / 내부문서) -->
    <div class="flex gap-2 mb-6">
      <button @click="switchTab('inbound')" class="px-4 py-2 min-h-[44px] md:min-h-0 rounded-xl text-[13px] font-bold transition"
              :class="activeTab === 'inbound' ? 'bg-indigo-100 text-indigo-700' : 'bg-white border border-slate-200 text-slate-500 hover:text-slate-700'">수신 공문</button>
      <button @click="switchTab('internal')" class="px-4 py-2 min-h-[44px] md:min-h-0 rounded-xl text-[13px] font-bold transition inline-flex items-center gap-1.5"
              :class="activeTab === 'internal' ? 'bg-indigo-100 text-indigo-700' : 'bg-white border border-slate-200 text-slate-500 hover:text-slate-700'">내부문서
        <span class="beta-ribbon bg-gradient-to-r from-rose-500 to-orange-400 text-white">BETA</span></button>
      <!-- R072 — 내가 발송(기안)한 외부발송 전용 탭. 발송대장은 시설 전체, 여기는 "내 것"만 -->
      <button @click="switchTab('outbound')" class="px-4 py-2 min-h-[44px] md:min-h-0 rounded-xl text-[13px] font-bold transition inline-flex items-center gap-1.5"
              :class="activeTab === 'outbound' ? 'bg-indigo-100 text-indigo-700' : 'bg-white border border-slate-200 text-slate-500 hover:text-slate-700'">발송
        <span class="beta-ribbon bg-gradient-to-r from-rose-500 to-orange-400 text-white">BETA</span></button>
      <!-- R089 — 결재를 마친 문서를 다시 보는 곳. 결재 권한자에게만 -->
      <button v-if="canReviewRole" @click="switchTab('approved')" class="px-4 py-2 min-h-[44px] md:min-h-0 rounded-xl text-[13px] font-bold transition"
              :class="activeTab === 'approved' ? 'bg-indigo-100 text-indigo-700' : 'bg-white border border-slate-200 text-slate-500 hover:text-slate-700'">내가 결재한 문서</button>
    </div>

    <!-- 구분 칩 — 내 결재 차례 / 새 코멘트 / 내 기안. 내부문서·발송 탭 공용, 카드 배지와 같은 판정 -->
    <div v-if="activeTab === 'internal' || activeTab === 'outbound'" class="flex flex-wrap gap-2 mb-5">
      <button v-for="f in approvalFilters" :key="f.key" @click="approvalFilter = f.key"
        class="px-3 py-1.5 min-h-[36px] rounded-full text-[12px] font-bold border transition inline-flex items-center gap-1.5"
        :class="approvalFilter === f.key ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'">
        {{ f.label }}
        <span class="min-w-[18px] px-1 rounded-full text-[10px] text-center" :class="approvalFilter === f.key ? 'bg-white/20' : 'bg-slate-100 text-slate-500'">{{ filterCounts[f.key] }}</span>
      </button>
    </div>

    <!-- ───────── 수신 공문 탭 (기존) ───────── -->
    <template v-if="activeTab === 'inbound'">
    <!-- 수신 공문 칩 — 전체 / 미완료 / 완료. 미완료를 고르면 단계별(○○ 대기) 칩이 한 줄 더 열린다 -->
    <div class="flex flex-wrap gap-2 mb-3">
      <button v-for="f in [{ key: 'all', label: '전체' }, { key: 'open', label: '⏳ 미완료' }, { key: 'done', label: '✅ 완료' }]" :key="f.key"
        @click="setInboundFilter(f.key)"
        class="px-3 py-1.5 min-h-[36px] rounded-full text-[12px] font-bold border transition inline-flex items-center gap-1.5"
        :class="inboundFilter === f.key ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'">
        {{ f.label }}
        <span class="min-w-[18px] px-1 rounded-full text-[10px] text-center" :class="inboundFilter === f.key ? 'bg-white/20' : 'bg-slate-100 text-slate-500'">{{ inboundCounts[f.key] }}</span>
      </button>
    </div>
    <div v-if="inboundFilter === 'open' && inboundStages.length" class="flex flex-wrap gap-2 mb-5 pl-1">
      <span class="text-[11px] text-slate-400 self-center">단계별:</span>
      <button @click="inboundStage = ''" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition"
        :class="!inboundStage ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'">모든 단계</button>
      <button v-for="s in inboundStages" :key="s.label" @click="inboundStage = s.label"
        class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition"
        :class="inboundStage === s.label ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'">
        {{ s.label }} <span class="opacity-70">{{ s.count }}</span>
      </button>
    </div>
    <div v-else class="mb-2"></div>

    <div v-if="loading" class="text-center py-10 text-slate-400 text-[14px]">데이터를 불러오는 중입니다...</div>
    
    <div v-else-if="visibleInboundDocs.length === 0" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-20 text-center">
      <div class="text-5xl mb-5 text-slate-200">📄</div>
      <p class="text-slate-400 font-bold text-[15px]">{{ inboundFilter === 'all' ? '현재 배정된 문서가 없습니다.' : '이 구분에 해당하는 문서가 없습니다.' }}</p>
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      <div v-for="d in visibleInboundDocs" :key="d.id" @click="openDoc(d)" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-7 flex flex-col justify-between hover:shadow-lg hover:-translate-y-1 hover:border-indigo-200 cursor-pointer transition-all duration-300">
        <div class="space-y-3.5 relative">
          <!-- Unread Indicator -->
          <div v-if="isUnread(d)" class="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full shadow-[0_0_8px_rgba(239,68,68,0.6)] animate-pulse"></div>

          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ d.receiptNo }}</span>
            <span v-if="d.inboundNo" class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">{{ d.inboundNo }}</span>
            <span class="text-[11px] font-bold px-2 py-0.5 rounded-md" :class="getStatusClass(d.status)">{{ d.status }}</span>
            <span v-if="currentStageOf(d)" class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-500">{{ currentStageOf(d) }}</span>
            <span v-if="hasUnreadComment(d, authStore.commentViewer)" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-600 flex items-center gap-1">
              💬 새 코멘트
            </span>
          </div>
          <h3 class="font-bold text-slate-800 text-[16px] leading-snug line-clamp-2">{{ d.title }}</h3>
          <p class="text-[13px] text-slate-500 line-clamp-1">발신: {{ d.senderOrg }}</p>
        </div>
        
        <div class="pt-5 mt-5 border-t border-slate-50 text-[12px] text-slate-400 flex justify-between items-center">
          <span>배정일시: {{ formatDate(d.assignedAt) }}</span>
          <span v-if="!isUnread(d)" class="text-emerald-500 font-bold flex items-center gap-1">
            <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg>
            읽음
          </span>
        </div>
      </div>
    </div>
    
    </template>

    <!-- ───────── 발송 탭 (R072) — 내가 기안·발송한 외부발송 ───────── -->
    <template v-else-if="activeTab === 'outbound'">
      <div v-if="outboundLoading" class="text-center py-10 text-slate-400 text-[14px]">데이터를 불러오는 중입니다...</div>

      <div v-else-if="visibleOutboundDocs.length === 0" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-20 text-center">
        <div class="text-5xl mb-5 text-slate-200">📮</div>
        <p class="text-slate-400 font-bold text-[15px]">{{ approvalFilter === 'all' ? '내가 기안했거나 결재할 외부발송 문서가 없습니다.' : '이 구분에 해당하는 외부발송 문서가 없습니다.' }}</p>
      </div>

      <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div v-for="d in visibleOutboundDocs" :key="d.id" @click="openInternalDoc(d)" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-7 flex flex-col justify-between hover:shadow-lg hover:-translate-y-1 hover:border-indigo-200 cursor-pointer transition-all duration-300">
          <div class="space-y-3.5">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ d.draftNo }}</span>
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-md" :class="getInternalStatusClass(d.status)">{{ d.status }}</span>
              <span v-if="d._myTurn" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-600">✍️ 내 차례</span>
              <span v-if="d._mine" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-50 text-sky-700">📝 내 기안</span>
              <span v-if="hasUnreadComment(d, authStore.commentViewer)" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-600">💬 새 코멘트</span>
            </div>
            <h3 class="font-bold text-slate-800 text-[16px] leading-snug line-clamp-2">{{ d.title }}</h3>
            <p class="text-[13px] text-slate-500 line-clamp-1">수신: {{ (d.recipients || []).join(', ') || '-' }}</p>
          </div>

          <div class="pt-5 mt-5 border-t border-slate-50 text-[12px] text-slate-400">
            <span>{{ d.sentAt ? '발송일: ' + formatDate(d.sentAt?.toDate?.() || d.sentAt) : '상신일: ' + formatDate(d.submittedAt) }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- ───────── 내가 결재한 문서 (R089) ─────────
         누르기 전에는 읽지 않는다 (사용량 절감 원칙). 결재 색인(approverEmails)으로 내 이름이 든 문서만 골라 읽는다. -->
    <template v-else-if="activeTab === 'approved'">
      <div class="bg-white rounded-2xl border border-slate-100 p-4 mb-5 flex flex-wrap items-center gap-2">
        <span class="text-[12px] font-semibold text-slate-500 mr-1">결재한 날</span>
        <button v-for="p in APPROVED_PERIODS" :key="p.key" @click="approvedPeriod = p.key"
          class="px-3 py-1.5 min-h-[36px] rounded-full text-[12px] font-bold border transition"
          :class="approvedPeriod === p.key ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'">{{ p.label }}</button>
        <template v-if="approvedPeriod === 'custom'">
          <input type="date" v-model="approvedFrom" class="border border-slate-200 rounded-lg px-2 py-1.5 text-[13px]">
          <span class="text-slate-400">~</span>
          <input type="date" v-model="approvedTo" class="border border-slate-200 rounded-lg px-2 py-1.5 text-[13px]">
        </template>
        <button @click="loadApproved" :disabled="approvedLoading"
          class="ml-auto px-4 py-2 min-h-[40px] rounded-xl text-[13px] font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">조회</button>
      </div>

      <div v-if="approvedLoading" class="text-center py-10 text-slate-400 text-[14px]">데이터를 불러오는 중입니다...</div>
      <div v-else-if="approvedError" class="bg-white rounded-3xl border border-slate-100 p-12 text-center text-[14px] text-red-600">{{ approvedError }}</div>
      <div v-else-if="!approvedLoaded" class="bg-white rounded-3xl border border-slate-100 p-12 text-center text-[14px] text-slate-400">조회 조건을 확인하고 조회를 실행해 주세요.</div>
      <div v-else-if="approvedDocs.length === 0" class="bg-white rounded-3xl border border-slate-100 p-12 text-center text-[14px] text-slate-400">이 기간에 내가 결재한 문서가 없습니다.</div>
      <div v-else class="bg-white rounded-2xl border border-slate-100 divide-y divide-slate-50">
        <div v-for="d in approvedDocs" :key="d.id" @click="openApprovedDoc(d)"
          class="px-4 py-3 flex items-start gap-3 cursor-pointer hover:bg-slate-50 transition">
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 mt-0.5"
            :class="isApprovalDoc(d) ? (d.docType === DOC_TYPE.OUTBOUND ? 'bg-sky-50 text-sky-700' : 'bg-violet-50 text-violet-700') : 'bg-emerald-50 text-emerald-700'">
            {{ isApprovalDoc(d) ? (d.docType === DOC_TYPE.OUTBOUND ? '발송' : '내부') : '수신' }}</span>
          <div class="min-w-0 flex-1">
            <p class="text-[14px] font-semibold text-slate-800 line-clamp-1">{{ d.title }}</p>
            <p class="text-[12px] text-slate-400">
              {{ d.receiptNo || d.draftNo || '-' }} · 내가 결재 {{ formatDate(d._myApprovedAt) }}<span v-if="d._delegated"> (대결)</span>
            </p>
          </div>
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0" :class="isApprovalDoc(d) ? getInternalStatusClass(d.status) : getStatusClass(d.status)">{{ d.status }}</span>
        </div>
      </div>
      <p v-if="approvedLoaded && !approvedIndexReady" class="text-[12px] text-amber-600 mt-3">결재 색인 정비 전이라 오래된 문서가 빠질 수 있습니다. 관리자가 [설정 → 결재 색인 정비]를 실행하면 모두 나옵니다.</p>
    </template>

    <!-- ───────── 내부문서 탭 ───────── -->
    <template v-else>
      <div v-if="internalLoading" class="text-center py-10 text-slate-400 text-[14px]">데이터를 불러오는 중입니다...</div>

      <div v-else-if="internalError" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-20 text-center">
        <div class="text-5xl mb-5 text-slate-200">⚠️</div>
        <p class="text-slate-400 font-bold text-[15px]">{{ internalError }}</p>
      </div>

      <div v-else-if="visibleInternalDocs.length === 0" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-20 text-center">
        <div class="text-5xl mb-5 text-slate-200">📄</div>
        <p class="text-slate-400 font-bold text-[15px]">{{ approvalFilter === 'all' ? '결재 중이거나 완결된 내부문서가 없습니다.' : '이 구분에 해당하는 내부문서가 없습니다.' }}</p>
      </div>

      <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div v-for="d in visibleInternalDocs" :key="d.id" @click="openInternalDoc(d)" class="bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-7 flex flex-col justify-between hover:shadow-lg hover:-translate-y-1 hover:border-indigo-200 cursor-pointer transition-all duration-300">
          <div class="space-y-3.5">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ d.draftNo }}</span>
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{{ formLabel(d.docForm) }}</span>
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-md" :class="getInternalStatusClass(d.status)">{{ d.status }}</span>
              <span v-if="d._myTurn" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-600">✍️ 내 차례</span>
              <span v-if="d._mine" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-50 text-sky-700">📝 내 기안</span>
              <span v-if="hasUnreadComment(d, authStore.commentViewer)" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-600">💬 새 코멘트</span>
            </div>
            <h3 class="font-bold text-slate-800 text-[16px] leading-snug line-clamp-2">{{ d.title }}</h3>
            <p class="text-[13px] text-slate-500 line-clamp-1">기안자: {{ d.drafterName }}</p>
          </div>

          <div class="pt-5 mt-5 border-t border-slate-50 text-[12px] text-slate-400">
            <span>상신일: {{ formatDate(d.submittedAt) }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- 문서 상세 모달 -->
    <DocDetailModal :show="showModal" :docData="selectedDoc" @close="showModal = false" @updated="reloadActiveTab" @deleted="showModal = false; reloadActiveTab()" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { db } from '../../firebase/config'
import { collection, query, where, getDocs, doc, getDoc, runTransaction } from 'firebase/firestore'
import { useAuthStore } from '../../store/auth'
import DocDetailModal from '../../components/DocDetailModal.vue'
import { hasUnreadComment, isEffectivelyAbsent, toMillis, isMyApprovalTurn, isAutoSkipped, stepTitle, CLOSED_STATUSES, stepTurnStartMs, isStepRead, isStepDelegateRead, myApprovedAtMs, turnEmailsFor } from '../../utils/docUtils'
import { writeAuditLog, AUDIT_ACTION } from '../../utils/auditLog'
import { DOC_TYPE, DOC_FORM_LABEL, INTERNAL_STATUS, isApprovalDoc } from '../../utils/docTypes'

const loading = ref(true)
const docs = ref([])
const authStore = useAuthStore()
const route = useRoute()

// 모달 관련 상태
const showModal = ref(false)
const selectedDoc = ref({})

// ── 탭 (수신 공문 / 내부문서) ──
// 탭별로 데이터를 따로 들고, 처음 열 때 한 번만 읽는다 (Firestore 읽기 비용)
const activeTab = ref('inbound')
const internalLoading = ref(false)
const internalError = ref('')
const internalDocs = ref([])
const internalLoaded = ref(false)

// R072 — 발송 탭: 내가 기안한 외부발송 + 내가 결재할 차례인 외부발송 (ER-012 — 내부문서 탭에서 외부발송을 뺀 대신 여기로)
const outboundLoading = ref(false)
const outboundDocs = ref([])
const outboundLoaded = ref(false)
const loadOutbound = async () => {
  outboundLoading.value = true
  try {
    outboundDocs.value = (await collectApprovalDocs(DOC_TYPE.OUTBOUND))
      .sort((a, b) => (toMillis(b.sentAt) || toMillis(b.submittedAt)) - (toMillis(a.sentAt) || toMillis(a.submittedAt)))
    outboundLoaded.value = true
  } catch (e) {
    console.error('발송 탭 조회 실패', e)
  } finally {
    outboundLoading.value = false
  }
}

const switchTab = (tab) => {
  activeTab.value = tab
  if (tab === 'internal' && !internalLoaded.value) loadInternal()
  if (tab === 'outbound' && !outboundLoaded.value) loadOutbound()
  // 'approved' 는 [조회]를 눌러야 읽는다
}

// 모달에서 문서가 갱신·삭제되면 지금 보고 있는 탭을 다시 읽는다
// (내부문서 탭은 "첫 진입 1회" 가드가 switchTab에만 있어 여기서 직접 호출해도 막히지 않는다)
const reloadActiveTab = () => (
  activeTab.value === 'internal' ? loadInternal() :
  activeTab.value === 'outbound' ? loadOutbound() :
  activeTab.value === 'approved' ? (approvedLoaded.value ? loadApproved() : null) : loadData())

// ── R089 결재 색인 ──
// 문서 겉에 적힌 "지금 차례인 사람"(currentApproverEmail)·"결재한 사람"(approverEmails)으로 필요한 문서만 골라 읽는다.
// 전에는 결재 권한자가 내 문서함을 열 때마다 시설 문서를 **전부** 읽고 화면에서 걸렀다.
// 색인은 관리자가 [설정 → 결재 색인 정비]로 옛 문서까지 채운 뒤에야 믿을 수 있다 — 그 전에는 예전 방식으로 읽는다.
const approvedIndexReady = ref(false)
const checkApprovalIndex = async () => {
  try {
    const f = await getDoc(doc(db, 'facilities', authStore.activeFacilityId))
    approvedIndexReady.value = (f.data()?.approvalIndexVersion || 0) >= 1
  } catch (e) { approvedIndexReady.value = false }
  return approvedIndexReady.value
}
// turnEmailsFor(나 + 나를 대리인으로 둔 부재자, 30개까지)는 utils/docUtils.js 로 옮겼다 — AI 커넥터 대조 시험이 같은 함수를 쓴다

// ── 내가 결재한 문서 탭 ──
const APPROVED_PERIODS = [
  { key: '1m', label: '최근 1개월', months: 1 },
  { key: '3m', label: '3개월', months: 3 },
  { key: '6m', label: '6개월', months: 6 },
  { key: 'custom', label: '직접 지정' }
]
const approvedPeriod = ref('1m')
const approvedFrom = ref('')
const approvedTo = ref('')
const approvedDocs = ref([])
const approvedLoading = ref(false)
const approvedLoaded = ref(false)
const approvedError = ref('')
const loadApproved = async () => {
  const me = authStore.user?.email || ''
  let fromMs, toMs
  if (approvedPeriod.value === 'custom') {
    if (!approvedFrom.value) { approvedError.value = '시작 날짜를 골라 주세요.'; approvedLoaded.value = false; return }
    fromMs = new Date(`${approvedFrom.value}T00:00:00`).getTime()
    toMs = approvedTo.value ? new Date(`${approvedTo.value}T23:59:59`).getTime() : Date.now()
  } else {
    const d = new Date()
    d.setMonth(d.getMonth() - APPROVED_PERIODS.find(p => p.key === approvedPeriod.value).months)
    d.setHours(0, 0, 0, 0)
    fromMs = d.getTime()
    toMs = Date.now()
  }
  approvedLoading.value = true
  approvedError.value = ''
  try {
    await checkApprovalIndex()
    // 문서의 **마지막** 결재가 시작일 이후인 문서만 서버에서 거른다 (내 결재가 그 이후면 마지막 결재도 반드시 그 이후).
    // 그다음 "내가 결재한 날"로 기간을 정확히 맞춘다. 끝 날짜는 화면에서만 자른다 — 서버에서 자르면
    // 내가 기간 안에 결재했는데 뒤 사람이 기간 뒤에 결재한 문서가 빠진다.
    const snap = await getDocs(query(collection(db, 'documents'),
      where('facilityId', '==', authStore.activeFacilityId),
      where('approverEmails', 'array-contains', me),
      where('lastApprovedAt', '>=', new Date(fromMs))))
    approvedDocs.value = snap.docs
      .map(x => {
        const data = { id: x.id, ...x.data() }
        const at = myApprovedAtMs(data, me)
        const delegated = (data.reviewSteps || []).some(st => st.isApproved && st.delegatedBy === me)
        return { ...data, _myApprovedAt: at ? new Date(at) : null, _delegated: delegated,
          receiptDate: data.receiptDate?.toDate?.() || data.receiptDate,
          assignedAt: data.assignedAt?.toDate?.() || data.assignedAt,
          submittedAt: data.submittedAt?.toDate?.() || data.submittedAt }
      })
      .filter(x => x._myApprovedAt && x._myApprovedAt.getTime() >= fromMs && x._myApprovedAt.getTime() <= toMs)
      .sort((a, b) => b._myApprovedAt - a._myApprovedAt)
    approvedLoaded.value = true
  } catch (e) {
    console.error('내가 결재한 문서 조회 실패', e)
    approvedError.value = `불러오지 못했습니다 (${e?.code || e?.message || e}). 잠시 뒤 다시 조회해 주세요.`
    approvedLoaded.value = false
  } finally {
    approvedLoading.value = false
  }
}
const openApprovedDoc = (d) => (isApprovalDoc(d) ? openInternalDoc(d) : openDoc(d))

const loadData = async () => {
  loading.value = true
  try {
    const userEmail = authStore.user.email
    const userRole = authStore.profile?.role
    const isBasicUser = userRole === 'user'
    
    const merged = new Map()

    // Assignee Query: 본인이 담당자로 지정된 문서
    const qAssignee = query(collection(db, 'documents'), where('assigneeEmail', '==', userEmail), where('facilityId', '==', authStore.activeFacilityId))
    const snapAssignee = await getDocs(qAssignee)
    snapAssignee.docs.forEach(d => {
      const data = d.data()
      data.assignedAt = data.assignedAt?.toDate?.() || data.assignedAt
      data.receiptDate = data.receiptDate?.toDate?.() || data.receiptDate
      merged.set(d.id, { id: d.id, ...data })
    })
    
    // 관리자, 검토자, 접수자인 경우 현재 시설 문서를 가져와 검토자/담당자 여부 확인
    if (!isBasicUser) {
      // 부재 검토자의 대리인(대결) 여부 판단용 프로필 맵
      const profileMap = {}
      try {
        const userSnap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', authStore.activeFacilityId)))
        userSnap.docs.forEach(u => {
          const ud = u.data()
          if (ud.email) profileMap[ud.email] = { isAbsent: isEffectivelyAbsent(ud), delegateEmail: ud.delegateEmail || '' }
        })
      } catch (e) {}

      // R089 — 색인이 준비됐으면 "차례인 사람"이 나(또는 내가 대리하는 부재자)인 문서만 읽는다
      const snapAll = (await checkApprovalIndex())
        ? await getDocs(query(collection(db, 'documents'),
            where('facilityId', '==', authStore.activeFacilityId),
            where('currentApproverEmail', 'in', turnEmailsFor(userEmail, profileMap))))
        : await getDocs(query(collection(db, 'documents'), where('facilityId', '==', authStore.activeFacilityId)))
      snapAll.docs.forEach(d => {
        const data = d.data()
        // 내부문서는 이 탭에 섞이지 않는다 — 시설 전체를 훑는 쿼리라 결재선에 든 내부문서까지 걸려 들어오는데,
        // 수신 공문 카드는 발신기관·배정일시를 표시하므로 내부문서가 오면 빈칸으로 보인다 (실기 검증에서 발견).
        if (isApprovalDoc(data)) return   // v2.1: 외부발송도 이 탭에 섞이지 않는다
        const isAssignee = data.assigneeEmail === userEmail

        // ER-020 — 내부·외부 탭과 **같은 판정**을 쓴다 (isMyApprovalTurn).
        // 여기 있던 자체 구현은 "내 앞 단계가 모두 승인됐는가"만 보고 **내가 이미 승인했는지는 보지 않았다**.
        // 그래서 한 번 결재한 문서가 영원히 목록에 남아 "또 결재하라"처럼 보였다.
        // 끝난 문서(완료)도 차례에서 빠진다.
        const isReviewer = isMyApprovalTurn(data, userEmail, profileMap)

        if (isAssignee || isReviewer) {
          data.assignedAt = data.assignedAt?.toDate?.() || data.assignedAt
          data.receiptDate = data.receiptDate?.toDate?.() || data.receiptDate
          merged.set(d.id, { id: d.id, ...data })
        }
      })
    }
    
    docs.value = Array.from(merged.values()).sort((a,b) => (b.assignedAt || 0) - (a.assignedAt || 0))
  } catch(e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

const isUnread = (d) => {
  const email = authStore.user?.email
  if (!email) return false
  if (d.assigneeEmail === email) {
    return !d.assigneeReadAt
  }
  
  if (d.reviewSteps && d.reviewRequestedAt) {
    const myIdx = d.reviewSteps.findIndex(s => s.email === email)
    if (myIdx !== -1) {
      const isMyTurn = d.reviewSteps.slice(0, myIdx).every(s => s.isApproved)
      if (isMyTurn) {
        return !isStepRead(d, d.reviewSteps[myIdx])
      }
    }
  }
  return false
}

const openDoc = async (d) => {
  const email = authStore.user?.email || ''

  // 화면에는 지금 있는 자료로 먼저 띄운다 (체감 속도) — 저장은 아래에서 서버 최신본 위에 한다.
  const docDataForModal = { ...d }
  selectedDoc.value = docDataForModal
  showModal.value = true

  // ER-021 — 읽음 표시도 **트랜잭션**으로 한다.
  // 전에는 목록을 불러온 시점의 결재선 사본을 통째로 저장해, 그 사이에 다른 사람이 한 승인이
  // **문서를 열기만 해도** 지워졌다.
  // 이제 서버의 최신 결재선을 읽어 내 단계의 읽음 표시만 얹는다. 바꿀 것이 없으면 아무것도 쓰지 않는다.
  // ER-026 — 결재 단계의 읽음은 **지금 차례인 단계 하나에만** 찍는다.
  // 전에는 결재선 어디에든 내 이름이 있으면 열자마자 읽음이 찍혔다. v2.1.46 부터 대시보드 최근 문서도
  // 이 함수로 열리게 되면서, 검토 요청 전인 문서를 국장이 누르기만 해도 국장 단계가 '읽음'이 됐다.
  // 부재자 대신 대리인이 열면 그 단계의 읽음(isRead)이 아니라 대리 확인(delegateReadBy)에 따로 남긴다 —
  // 그래야 본인이 돌아왔을 때 읽지 않은 문서가 읽은 것으로 보이지 않는다.
  try {
    const refDoc = doc(db, 'documents', d.id)
    // 대리 여부 판단에 쓸 "지금 차례인 사람"의 부재 정보 (내 차례가 아닐 때만 읽는다)
    const guessTurn = (d.reviewSteps || []).find(s => !s.isApproved)
    let turnOwner = null
    if (guessTurn?.email && guessTurn.email !== email && ['reviewer', 'admin', 'superadmin'].includes(authStore.profile?.role)) {
      try {
        const us = await getDocs(query(collection(db, 'users'),
          where('facilityId', '==', authStore.activeFacilityId), where('email', '==', guessTurn.email)))
        const u = us.docs[0]?.data()
        if (u) turnOwner = { email: u.email, isAbsent: isEffectivelyAbsent(u), delegateEmail: u.delegateEmail || '' }
      } catch (e) {}
    }
    let applied = null
    let readLog = null
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(refDoc)
      if (!snap.exists()) return
      const fresh = snap.data()
      const updates = {}
      if (fresh.assigneeEmail === email && !fresh.assigneeReadAt) {
        updates.assigneeReadAt = new Date()
        if (fresh.status === '배정완료') updates.status = '처리중'
      }
      const steps = (fresh.reviewSteps || []).map(s => ({ ...s }))
      const turn = CLOSED_STATUSES.includes(fresh.status) ? -1 : steps.findIndex(s => !s.isApproved)
      const view = { ...fresh, reviewSteps: steps }
      if (email && turn !== -1 && stepTurnStartMs(view, turn) > 0) {
        const s = steps[turn]
        if (s.email === email && !isStepRead(view, s)) {
          s.isRead = true
          s.readAt = new Date()
          updates.reviewSteps = steps
          readLog = { stepIndex: turn, step: s, delegatedFor: '' }
        } else if (s.email !== email && turnOwner?.email === s.email && turnOwner.isAbsent &&
                   turnOwner.delegateEmail === email && !isStepDelegateRead(view, s)) {
          s.delegateReadBy = email
          s.delegateReadName = authStore.profile?.name || ''
          s.delegateReadAt = new Date()
          updates.reviewSteps = steps
          readLog = { stepIndex: turn, step: s, delegatedFor: s.email }
        }
      }
      if (Object.keys(updates).length === 0) return
      tx.update(refDoc, updates)
      applied = updates
    })
    if (applied) {
      // ER-027 — 열린 화면에 반영할 때는 **반응형 사본(selectedDoc.value)** 을 고쳐야 한다.
      // 원본 객체(docDataForModal)를 고치면 저장은 됐는데 화면이 그대로라, '배정완료→처리중'이 안 보여
      // [검토 요청] 버튼이 새로고침 전까지 나오지 않았다 (v2.1.42 부터).
      // 그 사이 다른 문서를 열었으면 건드리지 않는다.
      if (selectedDoc.value?.id === d.id) Object.assign(selectedDoc.value, applied)
      if (readLog) {
        writeAuditLog({
          docId: d.id, facilityId: d.facilityId, action: AUDIT_ACTION.READ,
          by: email, byName: authStore.profile?.name, result: 'ok',
          stepIndex: readLog.stepIndex, stepTitle: stepTitle(readLog.step), stepEmail: readLog.step.email || '',
          delegatedFor: readLog.delegatedFor,
          message: readLog.delegatedFor ? `부재 중인 ${readLog.step.name || readLog.step.email} 대신 열람` : ''
        })
      }
      await loadData()   // 목록도 최신으로 (내 읽음 표시 반영)
    }
  } catch (e) {
    console.error('읽음 표시 저장 실패:', e)
  }
}

const getStatusClass = (s) => {
  return {
    '접수대기': 'bg-slate-100 text-slate-600',
    '배정완료': 'bg-amber-100 text-amber-700',
    '처리중': 'bg-indigo-100 text-indigo-700',
    '검토중': 'bg-indigo-100 text-indigo-700',
    '완료': 'bg-emerald-100 text-emerald-700'
  }[s] || 'bg-slate-100'
}

// ── 내부문서 (v2.0) ── 결재 차례 판정은 docUtils.isMyApprovalTurn (사이드바 배지와 공용 — 어긋남 방지)

const collectApprovalDocs = async (docType) => {
  const userEmail = authStore.user.email
  const facilityId = authStore.activeFacilityId
  // 보안 규칙의 isReviewer()를 통과하는 역할만 (나) 쿼리를 던질 수 있다 (user·receiver는 permission-denied)
  const canReview = ['reviewer', 'admin', 'superadmin'].includes(authStore.profile?.role)

  const merged = new Map()
  const add = (d) => {
    const data = d.data()
    data.submittedAt = data.submittedAt?.toDate?.() || data.submittedAt
    merged.set(d.id, { id: d.id, ...data })
  }

  // 부재 검토자의 대리인(대결) 여부 판단용 프로필 맵 — 결재 권한자만 읽는다 (규칙)
  const profileMap = {}
  if (canReview) {
    try {
      const userSnap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', facilityId)))
      userSnap.docs.forEach(u => {
        const ud = u.data()
        if (ud.email) profileMap[ud.email] = { isAbsent: isEffectivelyAbsent(ud), delegateEmail: ud.delegateEmail || '' }
      })
    } catch (e) {}
  }

  // (가) 내가 기안한 문서 — 모든 역할 (등호 필터만, orderBy 없음 → 복합 인덱스 불필요)
  const snapMine = await getDocs(query(collection(db, 'documents'),
    where('facilityId', '==', facilityId),
    where('docType', '==', docType),
    where('drafterEmail', '==', userEmail)))
  snapMine.docs.forEach(add)

  // (나) 내가 결재할 문서 — 결재 권한이 있는 역할만
  if (canReview) {
    // R089 — 색인이 준비됐으면 차례인 사람으로 골라 읽는다 (내부·외부발송의 currentApproverEmail 은 보안 규칙이 쓰는 값이라 늘 맞다)
    const snapAll = (await checkApprovalIndex())
      ? await getDocs(query(collection(db, 'documents'),
          where('facilityId', '==', facilityId),
          where('docType', '==', docType),
          where('currentApproverEmail', 'in', turnEmailsFor(userEmail, profileMap))))
      : await getDocs(query(collection(db, 'documents'),
          where('facilityId', '==', facilityId),
          where('docType', '==', docType)))
    snapAll.docs.forEach(d => {
      if (isMyApprovalTurn(d.data(), userEmail, profileMap)) add(d)
    })
  }

  // 초안('작성중')은 기안 화면의 임시저장 목록에서 이어쓴다 — 이 목록에서는 제외
  // '취소'는 되돌릴 수 없어 할 일이 없다 — 내 문서함('할 일' 목록)에서 제외 (T036b)
  return Array.from(merged.values())
    // 순수 초안(번호 없는 작성중)은 제외 — 그건 기안 화면의 임시저장 목록이 담당한다.
    // 다만 회수·반려로 작성중이 된 문서, 상신 중 번호만 예약되고 끊긴 문서(ER-032)처럼 번호가 있는 작성중은 **여기 남긴다**:
    //  ① 눈앞에서 사라지면 잊어버린다 ② 문서 상세의 '취소' 버튼에 도달할 유일한 경로다
    .filter(d => !(d.status === INTERNAL_STATUS.DRAFTING && !d.draftNo) && d.status !== INTERNAL_STATUS.CANCELLED)
    // 구분 칩·카드 배지 재료: 내 기안 / 내 결재 차례(대결 포함). 배지 판정은 사이드바와 같은 함수
    .map(d => ({ ...d, _mine: d.drafterEmail === userEmail, _myTurn: canReview && isMyApprovalTurn(d, userEmail, profileMap) }))
}

// ── 구분 칩 (내부문서·발송 탭 공용) ──
const approvalFilter = ref('all')
// '내 결재 차례'는 결재 권한자(reviewer/admin/superadmin)에게만 — 담당자·접수자에게는 뜰 일이 없는 칩이다
const canReviewRole = computed(() => ['reviewer', 'admin', 'superadmin'].includes(authStore.profile?.role))
const approvalFilters = computed(() => [
  { key: 'all', label: '전체' },
  ...(canReviewRole.value ? [{ key: 'turn', label: '✍️ 내 결재 차례' }] : []),
  { key: 'comment', label: '💬 새 코멘트' },
  { key: 'mine', label: '📝 내 기안' }
])
const matchesFilter = (d, key) =>
  key === 'all' ? true :
  key === 'turn' ? !!d._myTurn :
  key === 'comment' ? hasUnreadComment(d, authStore.commentViewer) :
  key === 'mine' ? !!d._mine : true
const currentApprovalDocs = computed(() => activeTab.value === 'outbound' ? outboundDocs.value : internalDocs.value)
const filterCounts = computed(() => Object.fromEntries(approvalFilters.value.map(f => [f.key, currentApprovalDocs.value.filter(d => matchesFilter(d, f.key)).length])))

// ── 수신 공문 탭 칩 — 완료 / 미완료, 미완료는 "지금 어느 단계에서 기다리는지"로 다시 나눈다 ──
// 단계 이름은 결재선에 저장된 label(stepTitle)이라 시설마다 다르다 → 목록에서 실제로 나온 단계만 칩으로 만든다
const inboundFilter = ref('all')
const inboundStage = ref('')   // 미완료 안에서 고른 단계 (''=전체)
const currentStageOf = (d) => {
  if (d.status === '완료') return ''
  const steps = Array.isArray(d.reviewSteps) ? d.reviewSteps : []
  const next = steps.find(s => !s.isApproved && !isAutoSkipped(s))
  return next ? `${stepTitle(next)} 대기` : (steps.length ? '완료 대기' : '검토 전')
}
const inboundBase = computed(() =>
  inboundFilter.value === 'done' ? docs.value.filter(d => d.status === '완료') :
  inboundFilter.value === 'open' ? docs.value.filter(d => d.status !== '완료') : docs.value)
const inboundStages = computed(() => {
  const m = new Map()
  docs.value.filter(d => d.status !== '완료').forEach(d => { const k = currentStageOf(d); m.set(k, (m.get(k) || 0) + 1) })
  return [...m.entries()].map(([label, count]) => ({ label, count }))
})
const inboundCounts = computed(() => ({
  all: docs.value.length,
  open: docs.value.filter(d => d.status !== '완료').length,
  done: docs.value.filter(d => d.status === '완료').length
}))
const visibleInboundDocs = computed(() =>
  (inboundFilter.value === 'open' && inboundStage.value)
    ? inboundBase.value.filter(d => currentStageOf(d) === inboundStage.value)
    : inboundBase.value)
const setInboundFilter = (key) => { inboundFilter.value = key; inboundStage.value = '' }
const visibleInternalDocs = computed(() => internalDocs.value.filter(d => matchesFilter(d, approvalFilter.value)))
const visibleOutboundDocs = computed(() => outboundDocs.value.filter(d => matchesFilter(d, approvalFilter.value)))

const loadInternal = async () => {
  internalLoading.value = true
  internalError.value = ''
  try {
    internalDocs.value = (await collectApprovalDocs(DOC_TYPE.INTERNAL))
      .sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))
    internalLoaded.value = true
  } catch (e) {
    console.error(e)
    internalError.value = '문서를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  } finally {
    internalLoading.value = false
  }
}

// 내부문서에는 assigneeEmail·assigneeReadAt이 없으므로 읽음 처리 쓰기 없이 모달만 연다
const openInternalDoc = (d) => {
  selectedDoc.value = { ...d }
  showModal.value = true
}

const formLabel = (docForm) => DOC_FORM_LABEL[docForm] || '-'

// 색은 수신 공문의 '검토중'(indigo)·'완료'(emerald) 클래스를 그대로 재사용한다
const getInternalStatusClass = (s) => {
  return {
    [INTERNAL_STATUS.DRAFTING]: 'bg-amber-100 text-amber-700',
    [INTERNAL_STATUS.IN_REVIEW]: 'bg-indigo-100 text-indigo-700',
    [INTERNAL_STATUS.COMPLETED]: 'bg-emerald-100 text-emerald-700',
    [INTERNAL_STATUS.SENT]: 'bg-sky-100 text-sky-700'
  }[s] || 'bg-slate-100'
}

const formatDate = (dateObj) => {
  if (!dateObj) return '-'
  const d = new Date(dateObj)
  return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

// R087 — 알림·푸시를 누르면 그 문서가 바로 열린다 (`?doc=<문서ID>`).
// 목록을 훑어 찾지 않고 문서를 직접 읽는다 — 탭·기간·역할과 무관하게 열려야 하기 때문.
// 읽을 권한이 없거나 지워진 문서면 조용히 목록만 보여 준다 (알림이 앱을 막지 않게).
const openFromQuery = async () => {
  const id = route.query.doc
  if (!id) return
  try {
    const snap = await getDoc(doc(db, 'documents', String(id)))
    if (!snap.exists()) return
    const d = snap.data()
    const item = {
      id: snap.id, ...d,
      receiptDate: d.receiptDate?.toDate?.() || d.receiptDate,
      assignedAt: d.assignedAt?.toDate?.() || d.assignedAt
    }
    // ER-019 — **목록에서 여는 것과 같은 절차**를 탄다.
    // 전에는 여기서 모달만 띄웠다. 그러면 담당자가 알림으로 들어왔을 때 읽음 처리
    // (assigneeReadAt·상태 '배정완료'→'처리중', 결재 단계 isRead)가 일어나지 않아
    // 상태가 '처리중'이어야 보이는 [검토 요청] 같은 버튼이 통째로 사라졌다.
    if (isApprovalDoc(item)) openInternalDoc(item)   // 내부·외부발송은 담당자 읽음 개념이 없다
    else await openDoc(item)
  } catch (e) {
    console.error('알림에서 문서 열기 실패', e)
  }
}

onMounted(() => {
  loadData()
  openFromQuery()
})

// 이미 이 화면에 있는 채로 다른 알림을 누르면 화면이 다시 만들어지지 않는다 —
// 주소의 ?doc= 가 바뀌는 것을 보고 그때도 문서를 연다 (ER-019).
watch(() => route.query.doc, (id, prev) => { if (id && id !== prev) openFromQuery() })
</script>

<style scoped>
/* v2.0 신규 기능 표시용 리본 — MainLayout.vue 의 것과 같은 모양 (scoped 라 공유 불가) */
.beta-ribbon {
  flex-shrink: 0;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.08em;
  padding: 2px 8px 2px 6px;
  clip-path: polygon(0 0, 100% 0, calc(100% - 5px) 50%, 100% 100%, 0 100%);
}
</style>
