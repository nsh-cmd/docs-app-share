<template>
  <div class="p-4 md:p-8 pb-20 max-w-4xl mx-auto">
    <header class="mb-6 md:mb-8">
      <h1 class="text-2xl font-bold text-gray-900">새 공문 접수</h1>
      <p class="text-sm text-gray-500 mt-1">외부에서 발송된 형태의 공문을 수신하고 분배 대기열로 등록합니다.</p>
    </header>

    <!-- 배치 ⑥ — 포털 직통으로 도착한 문서. 접수해야 접수번호가 생기고 첨부가 우리 드라이브로 복사된다. -->
    <div v-if="portalArrivals.length > 0" class="mb-6 bg-indigo-50/60 rounded-2xl border border-indigo-100 p-5">
      <h2 class="text-sm font-bold text-indigo-900 mb-1">📬 포털로 도착한 문서 {{ portalArrivals.length }}건</h2>
      <p class="text-[12px] text-indigo-400 mb-4">다른 시설이 포털 직통으로 보낸 공문입니다. 접수하면 접수번호가 부여되고 첨부가 우리 드라이브(수신)로 복사됩니다.</p>
      <div class="space-y-3">
        <div v-for="item in portalArrivals" :key="item.id" class="bg-white rounded-xl border border-indigo-100 p-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-800 break-words">{{ item.title }}</p>
              <p class="text-[12px] text-slate-500 mt-0.5">
                {{ item.senderOrg || '발신 미상' }} · {{ item.senderDocNo || '-' }} · 도착 {{ formatArrived(item.arrivedAt) }}
                <span v-if="(item.attachments || []).length"> · 📎 {{ item.attachments.length }}개</span>
              </p>
            </div>
            <button type="button" @click="item._open = !item._open"
              class="shrink-0 text-[12px] font-semibold px-3 py-1.5 rounded-lg border transition"
              :class="item._open ? 'bg-white border-slate-200 text-slate-500' : 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'">
              {{ item._open ? '접기' : '접수하기' }}
            </button>
          </div>
          <div v-if="item._open" class="mt-3 pt-3 border-t border-slate-100">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              <!-- 보존기간 (v2.1.62) — 수신 기본값이 미리 채워진다. 접수 뒤에는 관리자만 바꾼다 -->
              <div>
                <label class="text-[11px] font-semibold text-slate-500 block mb-1">보존기간 <span class="text-red-500">*</span></label>
                <RetentionSelect v-model="item._retention" :default-code="inboundRetentionDefault" compact :show-help="false" />
              </div>
              <div>
                <label class="text-[11px] font-semibold text-slate-500 block mb-1">담당자 배정 (선택)</label>
                <select v-model="item._assignee" class="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm">
                  <option value="">미배정 (접수대기)</option>
                  <option v-for="u in users" :key="u.email" :value="u">{{ u.name }}</option>
                </select>
              </div>
              <div class="flex items-end">
                <button type="button" @click="acceptPortalDoc(item)" :disabled="acceptingId === item.id"
                  class="w-full bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm font-bold hover:bg-indigo-700 disabled:opacity-50 transition">
                  {{ acceptingId === item.id ? '접수 중…' : '접수 확정' }}
                </button>
              </div>
            </div>
            <p v-if="item._error" class="mt-2 text-[12px] text-red-600">{{ item._error }}</p>
          </div>
        </div>
      </div>
    </div>

    <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 md:p-8">
      <form @submit.prevent="submitDoc" class="space-y-6">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">발신 기관명 <span class="text-red-500">*</span></label>
            <input v-model="form.senderOrg" required class="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="예: 예시시청">
          </div>
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">발신 문서번호 <span class="text-gray-400 font-normal text-[10px]">(시행부서 - 번호)</span></label>
            <div class="flex items-center gap-2">
              <input v-model="form.senderDept" class="flex-1 border border-gray-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="노인장애인과">
              <span class="text-gray-400 font-bold text-lg shrink-0">-</span>
              <input v-model="form.senderDocNum" class="w-28 border border-gray-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="1234">
            </div>
          </div>
        </div>

        <div>
          <label class="text-xs font-semibold text-gray-600 block mb-1">문서 제목 <span class="text-red-500">*</span></label>
          <input v-model="form.title" required class="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="공문 제목을 정확히 입력하세요">
        </div>

        <div class="grid grid-cols-1 md:grid-cols-4 gap-6">
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">담당자 배정 <span class="text-gray-400 font-normal text-[10px]">(선택)</span></label>
            <select v-model="form.assignee" class="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
              <option value="">미배정 (접수대기)</option>
              <option v-for="u in users" :key="u.email" :value="u">{{ u.name }} ({{ u.email }})</option>
            </select>
          </div>
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">시행일자 <span class="text-gray-400 font-normal text-[10px]">(선택)</span></label>
            <input v-model="form.senderDocDate" type="date" class="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
          </div>
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">원문 접수 일시 <span class="text-red-500">*</span></label>
            <input v-model="form.receiptDate" type="datetime-local" required class="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
          </div>
          <!-- 보존기간 (v2.1.62) — 시설의 수신 기본값이 미리 채워진다. 접수 뒤에는 관리자만 바꿀 수 있다 -->
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">보존기간 <span class="text-red-500">*</span></label>
            <RetentionSelect v-model="form.retentionCode" :default-code="inboundRetentionDefault" :show-help="false" />
          </div>
        </div>
        <p v-if="selectedRetentionCriteria" class="-mt-3 text-xs text-gray-500 leading-relaxed bg-gray-50 rounded-xl px-3 py-2">
          보존기간 {{ retentionLabel(form.retentionCode) }} — {{ selectedRetentionCriteria }} (접수한 다음 해 1월 1일부터 셉니다)
        </p>

        <div>
          <label class="text-xs font-semibold text-gray-600 block mb-1">특이사항 (비고)</label>
          <textarea v-model="form.note" rows="3" class="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="추가 메모를 입력하세요..."></textarea>
        </div>

        <!-- 첨부파일 영역 -->
        <div>
          <label class="text-xs font-semibold text-gray-600 block mb-2">📎 첨부파일</label>
          
          <!-- 드래그 앤 드롭 영역 -->
          <div
            @click="$refs.fileInput.click()"
            @dragover.prevent="isDragOver = true"
            @dragleave.prevent="isDragOver = false"
            @drop.prevent="handleDrop"
            class="border-2 border-dashed rounded-xl px-6 py-8 text-center cursor-pointer transition-all"
            :class="isDragOver ? 'border-blue-400 bg-blue-50' : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'"
          >
            <div class="flex flex-col items-center gap-2">
              <svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"></path>
              </svg>
              <p class="text-sm text-gray-500">파일을 드래그하거나 <span class="text-blue-600 font-semibold">클릭하여 선택</span></p>
              <p class="text-[11px] text-gray-400">PDF, 이미지, 문서 등 ({{ UPLOAD_LIMIT_LABEL }})</p>
            </div>
          </div>
          <input ref="fileInput" type="file" multiple class="hidden" @change="handleFileSelect">

          <!-- 첨부된 파일 목록 -->
          <div v-if="attachedFiles.length > 0" class="mt-3 space-y-2">
            <!-- R091 — 이 순서가 곧 붙임 순서다. 여러 개를 한꺼번에 넣으면 윈도우가 이름순으로 넘기므로 ▲▼로 맞춘다 -->
            <p v-if="attachedFiles.length > 1" class="text-[11px] text-gray-400">이 순서대로 첨부됩니다. ▲▼로 순서를 바꿀 수 있어요.</p>
            <div v-for="(file, idx) in attachedFiles" :key="idx" class="flex items-center justify-between bg-gray-50 rounded-lg pl-1.5 pr-4 py-1.5 border border-gray-100">
              <div class="flex items-center gap-2 min-w-0">
                <OrderButtons v-if="attachedFiles.length > 1" :index="idx" :total="attachedFiles.length" @move="d => attachedFiles = moveItem(attachedFiles, idx, d)" />
                <span class="text-[12px] font-bold text-gray-400 w-5 text-center shrink-0">{{ idx + 1 }}</span>
                <span class="text-lg shrink-0">{{ getFileIcon(file.name) }}</span>
                <div class="min-w-0">
                  <p class="text-sm font-medium text-gray-800 truncate">{{ file.name }}</p>
                  <p class="text-[11px] text-gray-400">{{ formatFileSize(file.size) }}</p>
                </div>
              </div>
              <button type="button" @click="removeFile(idx)" class="text-red-400 hover:text-red-600 text-xs font-semibold shrink-0 ml-3 transition">삭제</button>
            </div>
            <p class="text-[11px] text-gray-400 text-right">총 {{ attachedFiles.length }}개 · {{ formatFileSize(totalFileSize) }}</p>
          </div>
        </div>

        <div class="bg-blue-50 rounded-xl p-4 border border-blue-100">
          <p class="text-xs text-blue-700 leading-relaxed font-medium">📋 접수가 완료되면 시스템에 의해 자동으로 접수번호가 부여됩니다. 담당자를 지정하면 즉시 [배정완료] 처리되며, 지정하지 않으면 [접수대기] 상태로 등록됩니다.</p>
        </div>

        <!-- 업로드 진행 상태 -->
        <div v-if="uploadProgress" class="bg-orange-50 rounded-xl p-4 border border-orange-200">
          <div class="flex items-center gap-3">
            <svg class="w-5 h-5 text-orange-500 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
            </svg>
            <div class="flex-1">
              <p class="text-xs text-orange-800 font-semibold">{{ uploadProgress }}</p>
              <div class="w-full bg-orange-200 rounded-full h-1.5 mt-1.5">
                <div class="bg-orange-500 h-1.5 rounded-full transition-all" :style="{ width: uploadPercent + '%' }"></div>
              </div>
            </div>
          </div>
        </div>

        <button type="submit" class="w-full bg-blue-600 text-white rounded-xl py-3.5 font-bold hover:bg-blue-700 transition shadow-md focus:bg-blue-800" :disabled="loading">
          {{ loading ? '등록 중...' : '문서 접수하기' }}
        </button>
      </form>
    </div>

    <!-- 커스텀 다이얼로그 -->
    <div v-if="dialog.show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div class="p-6">
          <div class="flex items-center gap-3 mb-4">
            <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                 :class="dialog.type === 'error' ? 'bg-red-100 text-red-600' : (dialog.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-blue-100 text-blue-600')">
              <svg v-if="dialog.type === 'error'" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
              <svg v-else-if="dialog.type === 'success'" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              <svg v-else class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </div>
            <h3 class="text-lg font-bold text-slate-900">{{ dialog.title }}</h3>
          </div>
          <p class="text-sm text-slate-600 mb-6 leading-relaxed whitespace-pre-line">{{ dialog.message }}</p>
          <div class="flex justify-end gap-2">
            <button v-if="dialog.isConfirm" @click="dialog.onCancel" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition">취소</button>
            <button @click="dialog.onConfirm" class="px-4 py-2 text-white text-sm font-semibold rounded-xl transition shadow-sm"
                    :class="dialog.type === 'error' ? 'bg-red-600 hover:bg-red-700' : (dialog.type === 'success' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700')">확인</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { db } from '../../firebase/config'
import { collection, doc, getDoc, updateDoc, query, where, getDocs } from 'firebase/firestore'
import { useAuthStore } from '../../store/auth'
import { useSettingsStore } from '../../store/settings'
import { applyAutoSkip, generateReceiptNo, extractReviewerEmails } from '../../utils/docUtils'
import { createInboundReceipt, acceptPortalInbound } from '../../utils/receiptReserve'
import { localDateTimeStr } from '../../utils/kstDate'
import { copyPortalViaFunction, uploadViaFunction } from '../../utils/driveUpload'
import { splitBySize, UPLOAD_LIMIT_LABEL } from '../../utils/uploadLimit'
import OrderButtons from '../../components/OrderButtons.vue'
import { moveItem } from '../../utils/listOrder'
import { settingsDocRef } from '../../utils/facility'
import RetentionSelect from '../../components/RetentionSelect.vue'
import { isRetentionCode, retentionLabel, retentionCriteria } from '../../utils/retention'
import { getAppLink } from '../../utils/slack'
import { sendNotify, sendPush, mention, pushBody, docLink } from '../../utils/notify'

const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const router = useRouter()

const loading = ref(false)
const reviewSteps = ref([])
const users = ref([])

// ── 커스텀 다이얼로그 ──
const dialog = ref({ show: false, title: '', message: '', type: 'info', isConfirm: false, onConfirm: () => {}, onCancel: () => {} })
const showAlert = (title, message, type = 'info') => new Promise((resolve) => {
  dialog.value = { show: true, title, message, type, isConfirm: false,
    onConfirm: () => { dialog.value.show = false; resolve() },
    onCancel: () => { dialog.value.show = false; resolve() }
  }
})
const showConfirm = (title, message) => new Promise((resolve) => {
  dialog.value = { show: true, title, message, type: 'info', isConfirm: true,
    onConfirm: () => { dialog.value.show = false; resolve(true) },
    onCancel: () => { dialog.value.show = false; resolve(false) }
  }
})

// 첨부파일 관련
const attachedFiles = ref([])
const isDragOver = ref(false)
const uploadProgress = ref('')
const uploadPercent = ref(0)

const totalFileSize = computed(() => attachedFiles.value.reduce((sum, f) => sum + f.size, 0))

const form = ref({
  senderOrg: '',
  senderDept: '',
  senderDocNum: '',
  senderDocDate: '',
  title: '',
  assignee: '', // 담당자 배정
  // ER-029 — 로컬(한국) 일시. toISOString 은 UTC 라 기본 접수 시각이 9시간 이르게 찍혔다.
  receiptDate: localDateTimeStr(),
  note: '',
  retentionCode: ''   // 보존기간 (v2.1.62) — loadSettings 가 시설 수신 기본값을 채운다
})
// 수신 보존기간 기본값 (facilities/{fid}/settings/retention.inbound)
const inboundRetentionDefault = ref('')
const selectedRetentionCriteria = computed(() => retentionCriteria(form.value.retentionCode))

const loadSettings = async () => {
  const fid = authStore.activeFacilityId
  // 문서 분류(categories)는 내부문서 채번용이라 접수에서는 더 이상 고르지 않는다.
  // 옛 수신 문서의 category·categoryName 은 기록으로 남고 대장 필터에서만 쓰인다.
  const flowSnap = await getDoc(settingsDocRef(fid, 'reviewFlow'))
  if (flowSnap.exists() && flowSnap.data().steps) {
    reviewSteps.value = flowSnap.data().steps.map(s => ({ ...s, readAt: null, isRead: false }))
  }
  // 보존기간 기본값 — 못 읽어도 접수는 막지 않는다 (직접 고르게 된다)
  try {
    const retSnap = await getDoc(settingsDocRef(fid, 'retention'))
    const v = retSnap.exists() ? retSnap.data().inbound : ''
    inboundRetentionDefault.value = isRetentionCode(v) ? v : ''
  } catch (e) { inboundRetentionDefault.value = '' }
  if (!form.value.retentionCode) form.value.retentionCode = inboundRetentionDefault.value
  portalArrivals.value.forEach(p => { if (!p._retention) p._retention = inboundRetentionDefault.value })

  // 같은 시설의 활성 사용자만 (역할 필터는 로컬에서 — 인덱스 최소화)
  const userSnap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', fid)))
  users.value = userSnap.docs.map(d => d.data())
    .filter(u => u.active && ['user', 'reviewer', 'admin'].includes(u.role))
}

// ── 배치 ⑥ — 포털 직통으로 도착한 문서 (status '포털도착' = 접수 전) ──────────
const portalArrivals = ref([])
const acceptingId = ref('')
const loadPortalArrivals = async () => {
  try {
    const snap = await getDocs(query(
      collection(db, 'documents'),
      where('facilityId', '==', authStore.activeFacilityId),
      where('status', '==', '포털도착')     // 등호 2개 — 복합 인덱스 없이 병합 인덱스로 동작
    ))
    portalArrivals.value = snap.docs.map(d => ({ id: d.id, ...d.data(), _open: false, _assignee: '', _error: '', _retention: inboundRetentionDefault.value }))
  } catch (e) { /* 도착 목록을 못 읽어도 일반 접수는 그대로 가능 */ }
}
const formatArrived = (ts) => {
  const d = ts?.toDate ? ts.toDate() : (ts ? new Date(ts) : null)
  return d ? d.toLocaleDateString('ko-KR') : '-'
}

// 접수 확정: ① 우리 시설 접수번호 발급 ② 첨부를 우리 드라이브(수신/{접수번호}/)로 복사
// ③ 상태 포털도착 → 접수대기/배정완료. 복사 실패 파일은 지우지 않고 링크 참조로 남긴다(F-4 정직성).
const acceptPortalDoc = async (item) => {
  if (acceptingId.value) return
  item._error = ''
  // 보존기간 (v2.1.62) — 접수 뒤에는 관리자만 바꿀 수 있으므로 접수 확정 전에 정한다
  if (!isRetentionCode(item._retention)) {
    item._error = '보존기간을 골라야 접수할 수 있어요. (접수 뒤에는 관리자만 바꿀 수 있어요)'
    return
  }
  acceptingId.value = item.id
  try {
    // ER-029 — 접수번호 날짜는 로컬(한국) 날짜. toISOString(UTC)이면 00~09시 접수가 전날 번호(YYYYMMDD)를 받았다.
    const { receiptNo } = await generateReceiptNo(localDateTimeStr(), authStore.activeFacilityId)
    // 외부접수 연번 — 접수번호(폴더·ID)와 별개로 '외부접수-N'.
    // ER-030(W7): 번호는 아래 접수 확정 트랜잭션에서 문서 갱신과 **함께** 발급한다 — 저장이 실패하면 번호도 소비되지 않는다.

    // 첨부 사본 복사 (R067) — 서버가 발신 시설 명의로 읽고 우리 시설 명의로 쓴다 (링크 공유 불필요).
    // 함수 경로(storageVia:'function')로 올라간 파일만 가능 — 레거시(스크립트) 파일은 발신 앱권한
    // 밖이라 링크 참조로 남기고 그 사실을 알린다 (조용한 누락 금지 — TDD 7).
    let finalAttachments = item.attachments || []
    let driveSubFolderId = null
    let copyFailCount = 0
    let legacyCount = 0
    if (settingsStore.driveConnectedAt && finalAttachments.length > 0) {
      const copied = []
      for (const att of finalAttachments) {
        if (!att.fileId) { copied.push(att); continue }
        if (att.storageVia !== 'function') { legacyCount++; copied.push({ ...att, status: 'linkOnly' }); continue }
        try {
          const r = await copyPortalViaFunction({
            senderFacilityId: item.portalSenderFacilityId,
            receiverFacilityId: authStore.activeFacilityId,
            sourceFileId: att.fileId, fileName: att.name, docNo: receiptNo
          })
          copied.push({ ...att, fileId: r.fileId, fileUrl: r.fileUrl, folderId: r.folderId, status: 'uploaded', copiedFromFileId: att.fileId, storageVia: 'function' })
          driveSubFolderId = r.folderId
        } catch (e) {
          copyFailCount++
          copied.push({ ...att, status: 'linkOnly' })   // 원본 링크 참조 보존 — 조용히 잃지 않는다
        }
      }
      finalAttachments = copied
    }

    const isAssigned = !!item._assignee
    const finalReviewSteps = isAssigned
      ? applyAutoSkip(reviewSteps.value, item._assignee.email, item._assignee.name, item._assignee.department)
      : JSON.parse(JSON.stringify(reviewSteps.value))

    // 접수 확정 = (외부접수 번호 발급) + (문서 갱신) 한 트랜잭션 (ER-030). 다른 직원이 먼저 접수했으면
    // 'already-accepted' 로 멈춘다 — 예전엔 두 사람이 동시에 누르면 뒤 사람이 앞 접수를 덮어쓰고 번호를 두 번 썼다.
    const { inbound, inboundError } = await acceptPortalInbound(db, {
      docRef: doc(db, 'documents', item.id), facilityId: authStore.activeFacilityId,
      buildUpdate: (inbound) => ({
        status: isAssigned ? '배정완료' : '접수대기',
        receiptNo,
        ...(inbound || {}),
        retentionCode: item._retention,   // 보존기간 — 규칙: 포털도착에서 접수 확정하는 쓰기만 접수자가 정할 수 있다
        receiptDate: new Date(),
        receiptUserEmail: authStore.user.email,
        receiptUserName: authStore.profile?.name || '',
        assigneeEmail: isAssigned ? item._assignee.email : null,
        assigneeName: isAssigned ? item._assignee.name : null,
        assignedAt: isAssigned ? new Date() : null,
        assigneeReadAt: null,
        reviewSteps: finalReviewSteps,
        reviewerEmails: extractReviewerEmails(finalReviewSteps),
        attachments: finalAttachments,
        attachmentCount: finalAttachments.length,
        driveCategory: '수신',
        ...(driveSubFolderId ? { driveSubFolderId } : {}),
        updatedAt: new Date()
      })
    })
    portalArrivals.value = portalArrivals.value.filter(p => p.id !== item.id)
    const totalAtt = (item.attachments || []).length
    const copiedCount = totalAtt - copyFailCount - legacyCount
    const copyMsg = totalAtt === 0 ? ''
      : !settingsStore.driveConnectedAt ? '\n첨부는 링크 참조로 유지됩니다 (드라이브 미연결 — 관리자에게 [설정 > 드라이브 연결]을 요청하세요).'
      : [
          copiedCount > 0 ? `\n첨부 ${copiedCount}개를 우리 드라이브(수신)로 복사했습니다.` : '',
          legacyCount > 0 ? `\n${legacyCount}개는 예전 방식으로 올라간 파일이라 복사할 수 없어 원본 링크로 남겼습니다.` : '',
          copyFailCount > 0 ? `\n${copyFailCount}개는 복사에 실패해 원본 링크로 남겼습니다.` : ''
        ].join('')
    // ER-030(W7) — 번호를 못 받았으면 알린다 (예전엔 조용히 번호 없이 접수)
    const inboundMsg = inboundError
      ? `\n\n⚠️ 외부접수 번호를 받지 못해 번호 없이 접수했습니다 (${inboundError.code || inboundError.message}). 관리자에게 알려 주세요 — [설정 > 외부접수 번호 다시 매기기]로 채울 수 있습니다.`
      : ''
    await showAlert('접수 완료', `포털 문서를 접수했습니다. [${receiptNo}]${inbound ? ' · ' + inbound.inboundNo : ''}${copyMsg}${inboundMsg}`, (copyFailCount + legacyCount) > 0 || inboundError ? 'warning' : 'success')
  } catch (e) {
    console.error('포털 접수 실패:', e)
    if (e?.code === 'already-accepted') {
      // 다른 직원이 먼저 접수 — 목록에서 내리고 그 사실을 알린다 (이 사람이 복사한 첨부 사본은 드라이브에 남는다)
      portalArrivals.value = portalArrivals.value.filter(p => p.id !== item.id)
      await showAlert('이미 접수된 문서', e.message, 'warning')
    } else {
      item._error = '접수하지 못했어요. 권한이나 네트워크를 확인해 주세요.'
    }
  } finally {
    acceptingId.value = ''
  }
}

// --- 파일 처리 ---
const handleFileSelect = (e) => {
  addFiles(Array.from(e.target.files))
  e.target.value = ''
}

const handleDrop = (e) => {
  isDragOver.value = false
  addFiles(Array.from(e.dataTransfer.files))
}

const addFiles = async (files) => {
  // 한도(저장소 규칙 30MB) 이상은 목록에 넣지 않고 이유를 알린다 — 올릴 때 "권한 없음"으로 실패하는 것을 미리 막는다
  const { accepted, rejected } = splitBySize(files)
  if (rejected.length > 0) await showAlert('파일 크기 초과', rejected.join('\n'), 'error')
  for (const file of accepted) {
    if (attachedFiles.value.some(f => f.name === file.name && f.size === file.size)) {
      continue
    }
    attachedFiles.value.push(file)
  }
}

const removeFile = (idx) => {
  attachedFiles.value.splice(idx, 1)
}

const getFileIcon = (name) => {
  const ext = name.split('.').pop().toLowerCase()
  const icons = {
    pdf: '📄', doc: '📝', docx: '📝', hwp: '📝', hwpx: '📝',
    xls: '📊', xlsx: '📊', csv: '📊',
    ppt: '📑', pptx: '📑',
    jpg: '🖼️', jpeg: '🖼️', png: '🖼️', gif: '🖼️', webp: '🖼️',
    zip: '📦', rar: '📦', '7z': '📦',
    txt: '📃'
  }
  return icons[ext] || '📎'
}

const formatFileSize = (bytes) => {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

// --- 첨부 업로드 (R067 — 서버 함수 경유, 드라이브 `수신/{접수번호}/`) ---
// 미연결 시설은 업로드를 건너뛰고 메타만 기록한다 (기존 '미연동' 동작 유지 — 접수 자체는 막지 않는다).
const uploadFilesToDrive = async (receiptNo) => {
  if (!settingsStore.driveConnectedAt || attachedFiles.value.length === 0) return []

  const uploadedFiles = []
  const total = attachedFiles.value.length

  for (let i = 0; i < total; i++) {
    const file = attachedFiles.value[i]
    uploadProgress.value = `첨부파일 업로드 중... (${i + 1}/${total}) ${file.name}`
    uploadPercent.value = Math.round((i / total) * 100)

    try {
      const r = await uploadViaFunction({
        facilityId: authStore.activeFacilityId, docNo: receiptNo, category: '수신', file
      })
      uploadedFiles.push({
        name: r.fileName || file.name,
        size: file.size,
        mimeType: file.type,
        uploadedAt: new Date().toISOString(),
        status: 'uploaded',
        fileId: r.fileId,
        fileUrl: r.fileUrl,
        folderId: r.folderId,
        storageVia: 'function'
      })
    } catch (err) {
      uploadedFiles.push({
        name: file.name, size: file.size, mimeType: file.type,
        uploadedAt: new Date().toISOString(), status: 'failed', error: err.message
      })
    }
  }

  uploadPercent.value = 100
  uploadProgress.value = '업로드 완료!'
  return uploadedFiles
}

// ER-030 — 연타 방어 (Draft.vue ER-006 과 같은 방식). 버튼의 :disabled 는 재렌더 전 같은 틱의 두 번째
// 제출을 못 막는다. 첫 호출이 await 전에 동기로 세우므로 이 플래그가 재진입을 막는다(같은 공문 두 번 접수 방지).
let submitting = false

const submitDoc = async () => {
  if (submitting) return
  if (!isRetentionCode(form.value.retentionCode)) {
    await showAlert('보존기간을 골라 주세요', '보존기간을 골라야 접수할 수 있어요.\n접수 뒤에는 관리자만 바꿀 수 있습니다.', 'error')
    return
  }
  submitting = true
  loading.value = true
  uploadProgress.value = ''
  uploadPercent.value = 0
  try {
    // 1. 자동생략 적용
    const isAssigned = !!form.value.assignee
    const finalReviewSteps = isAssigned
      ? applyAutoSkip(reviewSteps.value, form.value.assignee.email, form.value.assignee.name, form.value.assignee.department)
      : JSON.parse(JSON.stringify(reviewSteps.value))

    const senderDocNo = [form.value.senderDept, form.value.senderDocNum].filter(Boolean).join('-')

    // 첨부는 문서를 만든 **뒤에** 올린다. 그 사이 문서에는 'pending'(드라이브 미기록) 표시로 이름·크기만 둔다 —
    // 드라이브 미연결 시설이 원래 남기던 모양이라 대장·검색·상세 화면이 이미 다룬다. 업로드 중 창이 닫혀도
    // 첨부 목록이 사라지지 않고 "드라이브에 없음"으로 정직하게 남는다.
    const pendingFiles = attachedFiles.value.map(f => ({
      name: f.name, size: f.size, mimeType: f.type,
      uploadedAt: new Date().toISOString(), status: 'pending'
    }))

    // 2. 접수번호·외부접수 번호 확보 = 문서 생성 (ER-030, W3·W7)
    //    옛 흐름은 번호를 계산만 하고 첨부를 올린 뒤 setDoc 해서, 같은 순간의 다른 접수가 앞 문서를 덮어썼다.
    //    지금은 트랜잭션이 "그 번호의 문서가 없을 때만" 만들고, 외부접수 카운터도 같은 커밋에서 올린다
    //    (문서가 저장되지 않으면 번호도 소비되지 않는다). 드라이브 폴더 이름(접수번호)은 이 시점에 확정된다.
    const buildDoc = ({ receiptNo, inbound }) => ({
      receiptNo,
      ...(inbound || {}),
      facilityId: authStore.activeFacilityId,
      receiptDate: new Date(form.value.receiptDate),
      receiptUserEmail: authStore.user.email,
      receiptUserName: authStore.profile.name,
      senderOrg: form.value.senderOrg,
      senderDocNo,
      senderDept: form.value.senderDept,
      senderDocNum: form.value.senderDocNum,
      senderDocDate: form.value.senderDocDate || null,
      title: form.value.title,
      note: form.value.note,
      retentionCode: form.value.retentionCode,   // 보존기간 (v2.1.62) — 접수 때 정한다
      status: isAssigned ? '배정완료' : '접수대기',
      assigneeEmail: isAssigned ? form.value.assignee.email : null,
      assigneeName: isAssigned ? form.value.assignee.name : null,
      assignedAt: isAssigned ? new Date() : null,
      assigneeReadAt: null,
      reviewSteps: finalReviewSteps,
      reviewerEmails: extractReviewerEmails(finalReviewSteps),
      attachments: pendingFiles,
      attachmentCount: attachedFiles.value.length,
      driveFileUrl: null,
      driveFolderId: settingsStore.driveFolderId || null,
      driveSubFolderId: null,
      // 배치 ⑤ (R053) — 이 문서의 드라이브 분류. 나중에 파일을 추가(모달 편집)할 때 같은 폴더로
      // 가게 하는 표지다. 이 필드가 없는 옛 문서는 옛 자리(루트/{접수번호})를 계속 쓴다 — 폴더 분열 방지.
      driveCategory: '수신',
      createdAt: new Date()
    })

    const { docId, receiptNo, inbound, inboundError } = await createInboundReceipt(db, {
      facilityId: authStore.activeFacilityId, receiptDate: form.value.receiptDate, buildDoc
    })
    const docData = buildDoc({ receiptNo, inbound })   // 알림 문구용 (저장된 값과 같은 내용)

    // 3. 첨부파일 업로드 → 문서의 첨부 기록 갱신. 실패해도 문서는 이미 접수돼 있으므로 지우지 않고 알린다.
    let uploadedFiles = pendingFiles
    let attachSaveError = null
    if (attachedFiles.value.length > 0 && settingsStore.driveConnectedAt) {
      uploadedFiles = await uploadFilesToDrive(receiptNo)
      try {
        await updateDoc(doc(db, 'documents', docId), {
          attachments: uploadedFiles,
          driveSubFolderId: uploadedFiles.find(f => f.folderId)?.folderId || null
        })
      } catch (e) {
        attachSaveError = e
      }
    }

    // 슬랙 알림
    {
      try {
        const m = isAssigned ? mention(docData.assigneeEmail, docData.assigneeName, settingsStore.slackMemberMap) : null
        const assigneeMention = m ? m.slack : '미배정'
        const replaceAll = (str, token, value) => str.split(token).join(value)
        let text = settingsStore.slackTemplate || '🔔 새로운 문서가 접수되었습니다!\n- 문서제목: {title}\n- 접수번호: {receiptNo}\n- 발신기관: {senderOrg}\n- 첨부파일: {attachments}'
        text = replaceAll(text, '{title}', docData.title || '')
        text = replaceAll(text, '{receiptNo}', docData.receiptNo || '')
        text = replaceAll(text, '{assigneeName}', isAssigned ? docData.assigneeName : '미배정')
        text = replaceAll(text, '{mention}', assigneeMention)
        text = replaceAll(text, '{senderOrg}', docData.senderOrg || '')
        const attachmentText = attachedFiles.value.length > 0
          ? attachedFiles.value.map((f, i) => `  ${i + 1}. ${f.name}`).join('\n')
          : '첨부파일 없음'
        text = replaceAll(text, '{attachments}', attachmentText)
        text += getAppLink()
        await sendNotify(settingsStore, text, m ? [m] : [])
        // R064 — 푸시: 담당자가 지정된 접수만 (미배정은 배정 화면에서 지정할 때 알림이 간다)
        if (isAssigned && docData.assigneeEmail) {
          sendPush({
            facilityId: authStore.activeFacilityId, toEmails: [docData.assigneeEmail], kind: 'inbound',
            title: '📥 문서 배정 — 새 수신 공문',
            body: pushBody(`[${docData.receiptNo}]`, '수신 공문',
              docData.senderOrg ? `${docData.senderOrg} 발신` : '',
              docData.categoryName || '',
              authStore.profile?.name ? `${authStore.profile.name} 접수` : ''),
            link: docLink(docId), docId
          })
        }
      } catch (e) { /* 알림 오류는 무시 */ }
    }

    // ER-030(W7) — 외부접수 번호를 받지 못한 접수는 조용히 넘기지 않는다 (예전엔 .catch(()=>null) 로 삼켰다)
    const inboundMsg = inboundError
      ? `\n\n⚠️ 외부접수 번호를 받지 못해 번호 없이 접수했습니다 (${inboundError.code || inboundError.message}). 관리자에게 알려 주세요 — [설정 > 외부접수 번호 다시 매기기]로 채울 수 있습니다.`
      : ''
    const failedUploads = uploadedFiles.filter(f => f.status === 'failed')
    if (attachSaveError) {
      await showAlert(
        '접수 완료 (첨부 기록 저장 실패)',
        `문서는 정상 접수되었습니다. [${receiptNo}]\n\n⚠️ 첨부파일은 드라이브에 올라갔지만 문서에 연결하지 못했습니다 (${attachSaveError.code || attachSaveError.message}).\n문서 수정 화면에서 해당 파일을 다시 첨부해주세요.${inboundMsg}`,
        'error'
      )
    } else if (failedUploads.length > 0) {
      const failedNames = failedUploads.map(f => `· ${f.name} (${f.error || '알 수 없는 오류'})`).join('\n')
      await showAlert(
        '접수 완료 (첨부파일 일부 업로드 실패)',
        `문서는 정상 접수되었습니다. [${receiptNo}]\n\n⚠️ 아래 첨부파일은 Google Drive 업로드에 실패했습니다:\n${failedNames}\n\n문서 수정 화면에서 해당 파일을 다시 첨부해주세요.${inboundMsg}`,
        'error'
      )
    } else {
      const fileMsg = attachedFiles.value.length > 0
        ? `\n첨부파일 ${attachedFiles.value.length}개 ${settingsStore.driveConnectedAt ? '업로드됨' : '(드라이브 미연결 — 메타만 기록. 관리자에게 [설정 > 드라이브 연결]을 요청하세요)'}`
        : ''
      await showAlert(inboundError ? '접수 완료 (외부접수 번호 없음)' : '접수 완료',
        `정상 접수되었습니다. [${receiptNo}]${inbound ? ' · ' + inbound.inboundNo : ''}${fileMsg}${inboundMsg}`,
        inboundError ? 'warning' : 'success')
    }
    router.push({ name: 'Assign' })
  } catch (err) {
    await showAlert('접수 오류', `접수 중 오류가 발생했습니다.\n${err.message || ''}`, 'error')
  } finally {
    submitting = false
    loading.value = false
    uploadProgress.value = ''
    uploadPercent.value = 0
  }
}

onMounted(() => {
  loadSettings()
  loadPortalArrivals()   // 배치 ⑥ — 포털로 도착한 문서 (접수 대기)
})
</script>
