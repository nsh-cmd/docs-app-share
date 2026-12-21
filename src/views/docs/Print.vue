<template>
  <div class="print-root p-4 md:p-8 pb-20 max-w-[calc(210mm+4rem)] mx-auto print:p-0 print:pb-0 print:max-w-none">
    <!-- 화면 전용 상단 바 (인쇄 시 숨김) -->
    <header class="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
      <div>
        <button @click="goBack" class="text-[13px] font-semibold text-slate-500 hover:text-slate-800 transition mb-1">← 돌아가기</button>
        <h1 class="text-2xl font-bold text-gray-900">🖨 문서 인쇄</h1>
        <p class="text-sm text-gray-500 mt-1">완결된 내부문서를 공문서 양식으로 출력합니다.</p>
      </div>
      <div class="flex items-center gap-4 shrink-0">
        <!-- 결재 이력(2면)은 **고를 때만** 인쇄한다. 공문 한 장만 필요한 경우가 대부분이다.
             끄더라도 앱의 문서 상세에는 이력이 그대로 남는다 — 인쇄물에서만 빠진다. -->
        <label v-if="printable" class="flex items-center gap-2 text-[13px] text-slate-600 cursor-pointer select-none">
          <input type="checkbox" v-model="withHistory" class="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500">
          결재 이력 함께 인쇄 <span class="text-slate-400">(2면)</span>
        </label>
        <!-- 외부발송: 발송 확정 (R059 — 미리보기에서 직인·수신처를 눈으로 확인한 뒤에만 누른다)
             배치 ⑤ (R006) — 방식(오프라인/이메일)을 골라 기록한다. 패널은 아래에 열린다. -->
        <button v-if="canSend" @click="toggleSendPanel" :disabled="sending"
          class="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-xl text-[13px] font-bold hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-sm shrink-0">
          📮 {{ sending ? '발송 처리 중…' : '발송 확정' }}
        </button>
        <span v-if="isOutboundDoc && docData.status === '발송완료'"
          class="text-[13px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 px-3 py-2 rounded-xl shrink-0">
          ✅ 발송완료
        </span>
        <button v-if="printable" @click="handlePrint"
          class="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all shadow-sm shrink-0">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"></path></svg>
          인쇄 / PDF
        </button>
        <!-- R079 — 공문 PDF를 드라이브 첨부 폴더에 보관 (외부발송은 발송 확정 시 자동, 이 버튼은 내부문서·재시도용) -->
        <button v-if="printable" @click="archivePdf(false)" :disabled="archiving"
          class="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 transition-all shadow-sm shrink-0">
          🗂 {{ archiving ? 'PDF 보관 중…' : '드라이브에 PDF 보관' }}
        </button>
        <!-- R090 — 외부발송 결재본(결재 원본). 발송본(직인)에는 결재 서명이 없어 결재 사실을 증명할 파일이 따로 필요하다 -->
        <button v-if="printable && isOutboundDoc" @click="archiveApprovalCopy(false)" :disabled="archiving"
          class="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 transition-all shadow-sm shrink-0">
          ✍️ {{ archiving ? '보관 중…' : '결재본 보관' }}
        </button>
      </div>
    </header>

    <!-- 발송 확정 패널 (배치 ⑤ — R006 발송 방식 기록). 이메일은 담당자가 직접 발송하고 앱은 기록만 한다. -->
    <div v-if="showSendPanel && canSend" class="mb-4 bg-white rounded-2xl border border-indigo-100 p-5 shadow-sm print:hidden">
      <p class="text-sm font-bold text-slate-800 mb-3">어떤 방식으로 발송하나요? <span class="text-xs font-normal text-slate-400">(발송대장에 기록됩니다)</span></p>
      <!-- R083 — 방식 6종(단일 원천 SEND_METHODS). 기본 미선택 — 대장 기록이 목적이라 잘못 기록되느니 고르게 한다 -->
      <div class="grid grid-cols-2 md:grid-cols-3 gap-2 mb-3">
        <label v-for="m in SEND_METHODS" :key="m.value"
          class="flex items-center gap-2 cursor-pointer select-none border rounded-xl px-3 py-2.5 transition"
          :class="sendMethodChoice === m.value ? 'border-indigo-400 bg-indigo-50/60' : 'border-slate-200 hover:bg-slate-50'">
          <input type="radio" v-model="sendMethodChoice" :value="m.value" class="w-4 h-4 text-indigo-600 focus:ring-indigo-500">
          <span class="text-[13px] font-semibold text-slate-700">{{ m.label }}</span>
          <span v-if="m.value === 'portal'" class="text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-100 rounded px-1">BETA</span>
        </label>
      </div>
      <p v-if="sendMethodChoice === 'portal'" class="text-[11px] text-slate-400 mb-3">통합포털 — 이 시스템을 쓰는 다른 시설의 문서 접수함으로 바로 전달됩니다.</p>
      <p v-if="sendMethodChoice === 'email'" class="text-[11px] text-slate-400 mb-3">이메일 — 담당자가 직접 이메일로 발송하고, 여기엔 기록만 남깁니다.</p>
      <div v-if="sendMethodChoice === 'email'" class="mb-4">
        <label class="text-xs font-semibold text-slate-600 block mb-1">받는 곳 이메일 주소 <span class="text-red-500">*</span></label>
        <input v-model.trim="sendEmailTo" type="email" placeholder="예: office@agency.go.kr"
          class="w-full md:w-96 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition">
        <p class="text-[11px] text-slate-400 mt-1">발송대장에 기록됩니다 — 어디로 보냈는지 나중에 찾는 근거예요.</p>
      </div>
      <div v-if="sendMethodChoice === 'portal'" class="mb-4">
        <label class="text-xs font-semibold text-slate-600 block mb-1">받는 시설 <span class="text-red-500">*</span></label>
        <select v-model="portalTargetId"
          class="w-full md:w-96 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition">
          <option value="" disabled>시설을 선택하세요</option>
          <option v-for="f in portalFacilities" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>
        <p class="text-[11px] text-slate-400 mt-1">상대 시설의 [문서 접수] 화면에 도착하고, 그쪽 접수 담당자가 접수하면 첨부도 그쪽 드라이브로 복사됩니다.</p>
      </div>
      <p class="text-[12px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 mb-4">
        발송 처리하면 문서는 더 이상 바뀌지 않습니다(발송완료). 미리보기에서 직인·수신처를 확인하셨나요?
      </p>
      <div class="flex items-center gap-2">
        <button @click="confirmSend" :disabled="sending"
          class="bg-indigo-600 text-white px-5 py-2 rounded-xl text-[13px] font-bold hover:bg-indigo-700 disabled:opacity-50 transition shadow-sm">
          {{ sending ? '발송 처리 중…' : '발송 처리' }}
        </button>
        <button @click="showSendPanel = false" :disabled="sending"
          class="bg-white border border-slate-200 px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-50 transition">취소</button>
      </div>
    </div>

    <p v-if="sendError" class="mb-4 text-[13px] text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5 print:hidden">{{ sendError }}</p>
    <p v-if="archiveMsg" class="mb-4 text-[13px] rounded-xl px-4 py-2.5 print:hidden"
      :class="archiveMsg.startsWith('✅') ? 'text-emerald-700 bg-emerald-50 border border-emerald-100' : 'text-amber-700 bg-amber-50 border border-amber-100'">{{ archiveMsg }}</p>

    <!-- 3상태: 불러오는 중 · 열 수 없음 · 완결 아님 (인쇄 시에도 문서 내용은 나오지 않는다) -->
    <div v-if="loading" class="bg-white rounded-3xl border border-slate-100 p-12 text-center text-slate-400 text-[14px] print:hidden">
      문서를 불러오는 중입니다...
    </div>
    <div v-else-if="loadError" class="bg-white rounded-3xl border border-slate-100 p-12 text-center print:hidden">
      <p class="text-slate-600 font-bold text-[14px]">{{ loadError }}</p>
    </div>
    <div v-else-if="!printable" class="bg-white rounded-3xl border border-slate-100 p-12 text-center print:hidden">
      <p class="text-slate-600 font-bold text-[14px]">완결된 문서만 인쇄할 수 있어요.</p>
      <p class="text-slate-400 text-[13px] mt-2">현재 상태: {{ docData.status || '알 수 없음' }}</p>
    </div>

    <!-- ───────── 1면: 공문서 표준 양식 (R033) ─────────
         행정안전부 서식을 따른다: 기관명 / 수신 / (경유) / 제목 / 본문 / 붙임 / 결재란 / 시행 / 기관정보.
         결재란은 **하단 한 줄 가로 나열**이다 (상단 오른쪽 결재 박스가 아니다 — 실제 공문 양식 기준).
         전결은 따로 표기하지 않는다. 결재선이 짧은 것으로 드러난다 (R029).
         2026-10-28 — 양식은 OfficialDocSheet 가 그리고 A4 쪽 상자로 나눈다. 화면 미리보기·인쇄·드라이브 PDF 가 같은 쪽 상자다.
         (전에는 인쇄가 시트를 늘리기만 해 2쪽 공문의 결재란·기관정보가 2쪽 한가운데에 붙었고, PDF 는 297mm 마다 기계적으로 잘랐다) -->
    <OfficialDocSheet v-else ref="sheetRef" :s="sheetModel" />

    <!-- ───────── 2면: 결재 이력 (감사용) ─────────
         표준 양식의 결재란에는 승인 일시·코멘트·자동생략이 들어가지 않는다.
         그러나 감사에서는 그것이 근거다(R023) → 공문 본체를 더럽히지 않고 다음 장에 붙인다. -->
    <div v-if="printable && (withHistory || approvalCopy)" ref="historyEl" class="doc-history bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 p-7 mt-6 print:shadow-none print:border-0 print:rounded-none print:p-0 print:mt-0">
      <h3 class="text-sm font-bold text-slate-800 mb-2">결재 이력 <span class="font-normal text-slate-400">(감사용)</span></h3>
      <p class="text-[11px] text-slate-500 mb-2">{{ docData.draftNo || '-' }} · {{ docData.title || '' }} · 출력일 {{ today }}</p>
      <table v-if="reviewSteps.length > 0" class="w-full text-left">
        <thead>
          <tr class="bg-slate-50">
            <th class="text-[12px] font-semibold text-slate-600 px-3 py-2 border border-slate-200 text-center w-[8%]">순번</th>
            <th class="text-[12px] font-semibold text-slate-600 px-3 py-2 border border-slate-200 w-[14%]">직위</th>
            <th class="text-[12px] font-semibold text-slate-600 px-3 py-2 border border-slate-200 w-[24%]">결재자</th>
            <th class="text-[12px] font-semibold text-slate-600 px-3 py-2 border border-slate-200 w-[12%]">결과</th>
            <th class="text-[12px] font-semibold text-slate-600 px-3 py-2 border border-slate-200 w-[20%]">승인 일시</th>
            <th class="text-[12px] font-semibold text-slate-600 px-3 py-2 border border-slate-200 w-[22%]">코멘트</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(step, idx) in reviewSteps" :key="idx">
            <td class="text-[13px] text-slate-700 px-3 py-2 border border-slate-200 text-center">{{ step.level ?? idx + 1 }}</td>
            <td class="text-[13px] text-slate-700 px-3 py-2 border border-slate-200">{{ stepTitle(step) }}</td>
            <td class="text-[13px] text-slate-800 px-3 py-2 border border-slate-200 break-words">
              {{ stepName(step) }}
              <span v-if="step.delegatedByName" class="block text-[12px] text-slate-600">{{ step.delegatedByName }} 대결</span>
            </td>
            <td class="text-[13px] text-slate-700 px-3 py-2 border border-slate-200">{{ stepResult(step) }}</td>
            <td class="text-[13px] text-slate-700 px-3 py-2 border border-slate-200">
              {{ isAutoSkipped(step) ? '-' : formatDateTime(step.approvedAt) }}
              <!-- ER-025 — 지난 날짜로 입력한 결재는 인쇄물에서도 숨기지 않는다 -->
              <span v-if="step.backdated" class="block text-[11px] text-slate-600">소급 입력 {{ formatDateTime(step.backdatedAt) }}<template v-if="step.backdatedReason"> · {{ step.backdatedReason }}</template></span>
            </td>
            <td class="text-[13px] text-slate-700 px-3 py-2 border border-slate-200 whitespace-pre-wrap break-words">{{ step.comment || '-' }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-[13px] text-slate-600 border border-slate-200 rounded-lg px-4 py-3 print:rounded-none">결재 이력이 없습니다.</p>
      <p class="text-[11px] text-slate-500 mt-2">
        기안 {{ docData.drafterName || '-' }} · 상신 {{ formatDateTime(docData.submittedAt) }} · 완결 {{ formatDateTime(docData.completedAt) }} · 결재선 {{ docData.reviewFlowName || '-' }}
      </p>
      <p v-if="isOutboundDoc && docData.sentAt" class="text-[11px] text-slate-500 mt-1">
        발송 {{ formatDateTime(docData.sentAt) }} · {{ sendMethodText }}
      </p>
      <p v-if="approvalCopy" class="text-[11px] text-slate-500 mt-1">
        이 결재본은 전자결재 기록(결재선)에서 자동으로 만든 것입니다 · 생성 {{ formatDateTime(approvalCopyMadeAt) }}
      </p>
    </div>

  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { db } from '../../firebase/config'
import { doc, getDoc, collection, query, where, getDocs, updateDoc, setDoc, arrayUnion } from 'firebase/firestore'
import { uploadViaFunction } from '../../utils/driveUpload'
import { useSettingsStore } from '../../store/settings'
import { useAuthStore } from '../../store/auth'
import { INTERNAL_STATUS, isOutbound, SEND_METHODS } from '../../utils/docTypes'
import { sanitizeHtml } from '../../utils/sanitizeHtml'
import { isAutoSkipped, toMillis, stepTitle } from '../../utils/docUtils'
import { settingsDocRef } from '../../utils/facility'
import { buildSheetModel, buildApprovalLine, stepDisplayName } from '../../utils/sheetModel'
import OfficialDocSheet from '../../components/OfficialDocSheet.vue'

const route = useRoute()
const router = useRouter()
const settingsStore = useSettingsStore()
const authStore = useAuthStore()

const loading = ref(true)
const loadError = ref('')
const docData = ref({})
const content = ref(null)
const contentMissing = ref(false)
// 결재 이력(2면)은 기본으로 인쇄하지 않는다 — 필요할 때만 켠다 (감사·소명용).
const withHistory = ref(false)

// 완결 문서만 인쇄한다 (수신 공문은 '완료'라 이 관문을 통과하지 못한다). 최종 관문은 보안 규칙.
// 외부발송(outbound)은 발송 뒤에도 재인쇄가 필요하므로 '발송완료'도 허용한다 (v2.1).
const printable = computed(() =>
  docData.value.status === INTERNAL_STATUS.COMPLETED ||
  (isOutbound(docData.value) && [INTERNAL_STATUS.SENT, '반송'].includes(docData.value.status)))   // R090 — 반송도 발송됐던 문서다

// ── 외부발송 (v2.1 배치 ①) — 발송 전 미리보기(R059)가 곧 이 화면이다 ──
const isOutboundDoc = computed(() => isOutbound(docData.value))
// 발송 처리 권한: 기안자 본인 또는 관리자 (규칙과 동일 기준 — 화면은 편의, 규칙이 최종 관문)
const canSend = computed(() =>
  isOutboundDoc.value &&
  docData.value.status === INTERNAL_STATUS.COMPLETED &&
  (docData.value.drafterEmail === authStore.user?.email ||
   ['admin', 'superadmin'].includes(authStore.profile?.role)))
const sending = ref(false)
const sendError = ref('')
// 배치 ⑤ (R006) — 발송 방식 선택 패널. 이메일이면 받는 주소가 기록돼야 대장이 성립한다 (규칙도 강제).
const showSendPanel = ref(false)
// R083 — 기본 미선택: 대장 기록이 목적이라, 기본값이 있으면 실제와 다른 방식이 조용히 기록된다
const sendMethodChoice = ref('')
const sendEmailTo = ref('')
// 배치 ⑥ — 포털 직통. 받는 시설 목록은 시설 마스터에서 (공개 읽기), 제휴기관·내 시설 제외.
const portalTargetId = ref('')
const portalFacilities = ref([])
const loadPortalFacilities = async () => {
  try {
    const snap = await getDocs(collection(db, 'facilities'))
    portalFacilities.value = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(f => f.id !== authStore.activeFacilityId && f.kind !== 'partner' && f.active !== false)
  } catch (e) { /* 목록을 못 불러오면 셀렉트가 비어 포털 발송이 자연히 막힌다 */ }
}
// 포털 생성은 성공했는데 발송 표시가 실패한 경우의 재시도가 상대 시설에 문서를 두 번 만들지 않게
// 만들어진 문서 ID를 보관한다 (pendingNumbering과 같은 기법 — F-5 계열).
const pendingPortalDeliveredId = ref('')
const toggleSendPanel = () => {
  showSendPanel.value = !showSendPanel.value
  // 기안 때 정한 발송 방법(plannedSendMethod)을 미리 골라 둔다 — 여기서 바꿀 수 있고, 기록되는 것은 이 패널의 선택값이다
  if (showSendPanel.value && !sendMethodChoice.value && docData.value.plannedSendMethod) {
    sendMethodChoice.value = docData.value.plannedSendMethod
  }
  if (showSendPanel.value && portalFacilities.value.length === 0) loadPortalFacilities()
}
const confirmSend = async () => {
  if (sending.value) return   // 연타 방어 (ER-006 과 같은 동기 가드)
  sendError.value = ''
  if (!sendMethodChoice.value) {
    sendError.value = '발송 방법을 선택해 주세요. (발송대장에 기록됩니다)'
    return
  }
  if (sendMethodChoice.value === 'email' && !sendEmailTo.value.includes('@')) {
    sendError.value = '이메일 발송은 받는 곳 이메일 주소를 기록해야 해요.'
    return
  }
  if (sendMethodChoice.value === 'portal' && !portalTargetId.value) {
    sendError.value = '포털 직통은 받는 시설을 선택해야 해요.'
    return
  }
  sending.value = true
  try {
    const updates = {
      status: INTERNAL_STATUS.SENT,
      sendMethod: sendMethodChoice.value,
      ...(sendMethodChoice.value === 'email' ? { sentEmailTo: sendEmailTo.value } : {}),
      sentAt: new Date(),
      sentBy: authStore.user?.email || ''
    }
    // 배치 ⑥ — 포털 직통: ① 상대 시설에 '포털도착' 문서를 먼저 만들고(원본이 아직 완결일 때 —
    // 규칙의 문이 원본 상태를 대조한다) ② 내 문서를 발송완료로 표시한다. 순서를 바꾸면 ①이 거부된다.
    if (sendMethodChoice.value === 'portal') {
      const target = portalFacilities.value.find(f => f.id === portalTargetId.value)
      if (!pendingPortalDeliveredId.value) {
        const portalRef = doc(collection(db, 'documents'))
        await setDoc(portalRef, {
          facilityId: portalTargetId.value,
          docType: 'inbound',
          status: '포털도착',
          receiptNo: '',                                    // 접수번호는 받는 시설이 접수할 때 발급
          portalSenderFacilityId: authStore.activeFacilityId,
          portalSenderEmail: authStore.user?.email || '',
          portalSourceDocId: route.params.id,
          senderOrg: settingsStore.orgName || '',
          senderDocNo: docData.value.draftNo || '',         // 발신 문서번호 = 내 기안번호
          title: docData.value.title || '',
          // 본문은 서브컬렉션이 아니라 부모에 싣는다 — 받는 쪽은 내 시설의 content를 읽을 수 없다 (격리)
          portalBody: bodyHtml.value,
          portalBodyFormat: content.value?.bodyFormat || '',
          // 공문 형태 렌더 스냅샷 (R068) — 받는 쪽은 발신 시설 설정(직함·직인)을 읽을 수 없어 함께 싣는다
          senderHeadTitle: org.value.orgHeadTitle || '',
          senderStampImage: org.value.stampImage || '',
          senderIssueDate: content.value?.effectiveDate || '',
          senderRecipients: docData.value.recipients || [],
          // 첨부는 링크 참조로 도착 — 사본은 받는 쪽이 접수할 때 자기 드라이브로 복사 
          attachments: docData.value.attachments || [],
          attachmentCount: (docData.value.attachments || []).length,
          arrivedAt: new Date(),
          createdAt: new Date()
        })
        pendingPortalDeliveredId.value = portalRef.id
      }
      updates.portalReceiverFacilityId = portalTargetId.value
      updates.portalReceiverFacilityName = target?.name || ''
      updates.portalDeliveredDocId = pendingPortalDeliveredId.value
    }
    await updateDoc(doc(db, 'documents', route.params.id), updates)
    pendingPortalDeliveredId.value = ''
    docData.value = { ...docData.value, ...updates }
    showSendPanel.value = false

    // R073 — 수신처를 시설 공용 주소록에 적립 (실패는 조용히 — 발송이 우선, 다음 발송 때 재적립됨)
    const addrNames = (docData.value.recipients || []).concat(docData.value.refs || [])
      .map(s => String(s).trim()).filter(Boolean)
    if (addrNames.length) {
      setDoc(settingsDocRef(authStore.activeFacilityId, 'addressBook'),
        { items: arrayUnion(...addrNames) }, { merge: true }).catch(() => {})
    }

    // R079 — 공문 PDF는 완결 시점에 이미 자동 보관됐다 (결재 모달의 숨은 프레임).
    // 발송 확정에서 또 저장하면 같은 이름의 파일이 이중으로 쌓인다 — 여기서는 하지 않는다.
  } catch (e) {
    console.error('발송 처리 실패:', e)
    sendError.value = '발송 처리하지 못했어요. 권한이나 네트워크를 확인해 주세요.'
  } finally {
    sending.value = false
  }
}
// ── R079 — 공문 PDF 드라이브 보존 ──
// 화면의 공문 시트를 그대로 이미지로 떠서 A4 PDF로 만들어, 첨부와 같은 드라이브 폴더에 올린다.
// (외부발송 = 발송 확정 시 자동 / 내부문서 = [드라이브에 PDF 보관] 버튼 — 완결 순간 자동화는 렌더가 없어 후속)
const sheetRef = ref(null)   // OfficialDocSheet — 쪽 상자 캡처(capturePages)를 연다
const archiving = ref(false)
const archiveMsg = ref('')
// 웹폰트(Pretendard) 로드 전에 캡처하면 대체 글꼴로 그려진다 —
// 글자 폭이 넓어져 결재란이 말줄임(...)되고, 한글/숫자의 기준선 높이가 어긋난다 (사무-8 실물 PDF에서 확인).
// 숨은 프레임 자동 보관(?auto=pdf)은 페이지 진입 0.8초 뒤라 이 경합이 실제로 난다.
// ① @font-face 등록 전에 fonts.ready가 "이미 완료"로 즉시 풀리는 경합까지 방어 — 폰트가 실제로 준비될 때까지 최대 3초 폴링
// ② rAF는 창이 화면에 없으면(백그라운드 탭·숨은 창) 영영 안 와서 setTimeout을 쓴다
const waitFonts = async () => {
  try {
    for (let i = 0; i < 30 && !document.fonts.check('14px Pretendard'); i++) await new Promise(r => setTimeout(r, 100))
    await document.fonts.ready
  } catch (_) { /* 미지원 브라우저는 그냥 진행 */ }
  await new Promise(r => setTimeout(r, 150))
}

// ── 결재 이력(2면) 캡처 — 종이 한 장(A4)에 맞춰 요소를 늘렸다가 캡처한다 ──
// 공문 1면은 이제 쪽 상자 단위로 뜬다(OfficialDocSheet.capturePages — 2026-10-28). 이 함수는 결재 이력에만 쓴다:
// 이력은 보통 한 장이고 표 한 개라, 늘린 뒤 297mm 마다 자르는 옛 방식으로 둔다 (넘칠 때 행이 잘릴 수 있다 — 쪽나눔 노트 참조).
// 요소 폭을 210mm 로 보면 한 쪽 높이는 폭×297/210. 좌우·위아래 여백도 인쇄(@page 15mm 12mm)와 같게 맞춘다.
const captureA4 = async (el) => {
  const { captureElementCanvas, a4PageHeightPx } = await import('../../utils/docCapture')
  const prevStyle = el.getAttribute('style') || ''
  el.classList.add('pdf-capture')
  el.style.minHeight = '0px'
  el.style.padding = `${el.offsetWidth * 15 / 210}px ${el.offsetWidth * 12 / 210}px`
  await nextTick()
  // 여백을 넣은 **뒤의** 폭이 곧 210mm 다 (border-box 라 보통 그대로지만, 아니어도 여기서 맞는다)
  const pageHpx = a4PageHeightPx(el.offsetWidth)
  const pages = Math.max(1, Math.ceil((el.scrollHeight - 2) / pageHpx))
  el.style.minHeight = `${pages * pageHpx}px`
  await nextTick()
  try {
    return { canvas: await captureElementCanvas(el, { scale: 2 }), pages }
  } finally {
    el.classList.remove('pdf-capture')
    if (prevStyle) el.setAttribute('style', prevStyle); else el.removeAttribute('style')
  }
}
// 공문 쪽 상자 그림(쪽마다 한 장)을 PDF 에 붙인다 — 자르지 않는다. first=false 면 새 쪽에서 시작한다.
const addSheetPages = (pdf, canvases, first) => {
  canvases.forEach((canvas, i) => {
    if (i > 0 || !first) pdf.addPage()
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297)
  })
}
// 캡처한 긴 그림(결재 이력)을 A4 쪽으로 잘라 PDF 에 붙인다. first=false 면 새 쪽에서 시작한다.
const addPages = (pdf, { canvas, pages }, first) => {
  const pageW = 210, pageH = 297
  const imgH = canvas.height * pageW / canvas.width
  const imgData = canvas.toDataURL('image/jpeg', 0.92)
  for (let page = 0; page < pages; page++) {
    if (page > 0 || !first) pdf.addPage()
    pdf.addImage(imgData, 'JPEG', 0, -(page * pageH), pageW, imgH)
  }
}
const docNoOf = () => docData.value.draftNo || docData.value.receiptNo || route.params.id

// ── R079 — 공문 PDF 드라이브 보존 ──
// 화면의 공문 시트를 그대로 이미지로 떠서 A4 PDF로 만들어, 첨부와 같은 드라이브 폴더에 올린다.
// (외부발송 = 발송 확정 시 자동 / 내부문서 = [드라이브에 PDF 보관] 버튼 — 완결 순간 자동화는 렌더가 없어 후속)
// 성공하면 true — 숨은 프레임 일괄 보관이 결과를 알아야 한다 (R090)
const archivePdf = async (auto = false) => {
  if (archiving.value || !sheetRef.value) return false
  archiving.value = true
  if (!auto) archiveMsg.value = ''
  try {
    // 무거운 라이브러리는 지연 로드 — 인쇄 화면 첫 진입을 느리게 하지 않는다.
    const { jsPDF } = await import('jspdf')
    await waitFonts()
    const shots = await sheetRef.value.capturePages()
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    addSheetPages(pdf, shots, true)
    const no = docNoOf()
    const file = new File([pdf.output('blob')], `공문_${no}.pdf`, { type: 'application/pdf' })
    const r = await uploadViaFunction({
      facilityId: authStore.activeFacilityId, docNo: no,
      category: isOutboundDoc.value ? '발송' : '내부', file
    })
    archiveMsg.value = `✅ 공문 PDF를 드라이브에 보관했어요 (${r.fileName || file.name})`
    return true
  } catch (e) {
    console.error('PDF 보관 실패', e)
    archiveMsg.value = auto
      ? '⚠️ 발송은 완료됐지만 공문 PDF 자동 보관에 실패했어요 — 오른쪽 위 [드라이브에 PDF 보관]으로 다시 시도해 주세요.'
      : '⚠️ PDF 보관에 실패했어요. 드라이브 연결(설정)과 네트워크를 확인해 주세요.'
    return false
  } finally { archiving.value = false }
}

// ── R090 — 외부발송 결재본(결재 원본) 보관 ──
// 발송본에는 직인만 찍히고 결재 서명이 없다(대외 문서 원칙). 그러면 "최종 결재권자까지 결재했는가"를
// 증명할 파일이 없다 — 점검에서 "결재 원본을 보여 달라"에 답할 수 없다.
// 그래서 같은 공문을 **결재 서명을 넣고 직인은 빼서** 한 번 더 뜨고, 2면에 결재 이력(단계·결재자·대결·일시·소급)을 붙인다.
// 발송본(공문_번호.pdf)과 **같은 폴더**에 결재본_번호.pdf 로 둔다 — 나란히 놓고 비교할 수 있게.
// 보관 사실은 pdfArchives/{docId} 에 남긴다 — 발송이 끝난 문서는 규칙상 문서 자체에 쓸 수 없고, 일괄 보관이 중복을 건너뛸 근거가 된다.
const historyEl = ref(null)
const approvalCopy = ref(false)
const approvalCopyMadeAt = ref(null)
const sendMethodText = computed(() => {
  const m = SEND_METHODS.find(x => x.value === docData.value.sendMethod)
  return m ? m.label : (docData.value.sendMethod || '-')
})
const archiveApprovalCopy = async (auto = false) => {
  if (archiving.value || !sheetRef.value || !isOutboundDoc.value) return false
  archiving.value = true
  if (!auto) archiveMsg.value = ''
  try {
    const { jsPDF } = await import('jspdf')
    approvalCopyMadeAt.value = new Date()
    approvalCopy.value = true
    await nextTick()
    await waitFonts()
    const sheet = await sheetRef.value.capturePages()   // 결재본 전환(서명 넣고 직인 뺌)을 다시 재서 나눈 뒤 뜬다
    if (!historyEl.value) throw new Error('결재 이력을 그리지 못했습니다')
    const hist = await captureA4(historyEl.value)
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    addSheetPages(pdf, sheet, true)
    addPages(pdf, hist, false)
    const no = docNoOf()
    const file = new File([pdf.output('blob')], `결재본_${no}.pdf`, { type: 'application/pdf' })
    const r = await uploadViaFunction({ facilityId: authStore.activeFacilityId, docNo: no, category: '발송', file })
    const me = authStore.user?.email || ''
    await setDoc(doc(db, 'pdfArchives', docData.value.id), {
      docId: docData.value.id, facilityId: docData.value.facilityId || authStore.activeFacilityId,
      approvalCopyAt: new Date(), approvalCopyBy: me, approvalCopyFile: r.fileName || file.name, updatedBy: me
    }, { merge: true })
    archiveMsg.value = `✅ 결재본을 공문과 같은 드라이브 폴더에 보관했어요 (${r.fileName || file.name})`
    return true
  } catch (e) {
    console.error('결재본 보관 실패', e)
    archiveMsg.value = '⚠️ 결재본 보관에 실패했어요 — [결재본 보관]으로 다시 시도해 주세요. 드라이브 연결(설정)과 네트워크도 확인해 주세요.'
    return false
  } finally {
    approvalCopy.value = false
    archiving.value = false
  }
}
// 숨은 프레임으로 열렸을 때 부모 화면(결재 모달·발송대장 일괄 보관)에 결과를 알린다 — 같은 출처끼리만
const notifyParent = (kind, ok) => {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'pdf-archive', docId: route.params.id, kind, ok }, window.location.origin)
    }
  } catch (_) { /* 알림 실패는 무시 — 부모는 시간 초과로 실패 처리한다 */ }
}

const reviewSteps = computed(() => docData.value.reviewSteps || [])

// 공문서 결재란에는 **실제로 결재한 사람**만 세운다.
// 자동생략 단계는 사람이 본 것이 아니므로 결재란에서 빠진다(감사 기록은 2면에 그대로 남는다).
const printedSteps = computed(() => reviewSteps.value.filter(s => !isAutoSkipped(s)))

// 붙임은 서식마다 저장 위치가 달라 한 곳으로 모은다
// R069 — 붙임의 정본은 부모 문서다 (상신 업로드가 부모 attachments에 기록: Draft.vue "부모가 단일 원천").
// 기존 content 쪽은 옛 문서 하위호환으로만 남긴다. (content만 읽던 버그로 붙임·'끝.' 줄이 안 그려졌다)
const attachments = computed(() =>
  (docData.value?.attachments?.length ? docData.value.attachments : (content.value?.attachments || [])))

// ── 인쇄 서식의 기관 식별(로고·발신명의·직인·하단 기관정보)은 **문서의 시설** 것을 쓴다 ──
// settingsStore(보는 사람의 시설)로 그리면 superadmin이 다른 시설 문서를 열었을 때
// 그 문서가 **내 시설 명의의 공문**으로 렌더된다 (다른 시설의 공문이 우리 시설 명의로 출력되는 경우).
// 문서 시설이 내 활성 시설과 같으면 settingsStore 그대로(추가 읽기 0), 다르면 그 시설 orgInfo를 1회 읽는다.
const docOrg = ref(null)
const org = computed(() => docOrg.value || settingsStore)
const loadDocOrg = async () => {
  const fid = docData.value.facilityId || ''
  if (!fid || fid === authStore.activeFacilityId) return
  const empty = {
    orgName: '', orgHeadTitle: '', logoImage: '', corpLogoImage: '', stampImage: '',
    orgZipCode: '', orgAddress: '', orgPhone: '', orgFax: '', orgEmail: '', orgHomepage: '', orgDisclosure: ''
  }
  try {
    const snap = await getDoc(settingsDocRef(fid, 'orgInfo'))
    const d = snap.exists() ? snap.data() : {}
    docOrg.value = {
      ...empty,
      orgName: d.name || '', orgHeadTitle: d.orgHeadTitle || '',
      logoImage: d.logoImage || '', corpLogoImage: d.corpLogoImage || '', stampImage: d.stampImage || '',
      orgZipCode: d.orgZipCode || '', orgAddress: d.orgAddress || '', orgPhone: d.orgPhone || '',
      orgFax: d.orgFax || '', orgEmail: d.orgEmail || '', orgHomepage: d.orgHomepage || '',
      orgDisclosure: d.orgDisclosure || ''
    }
  } catch (e) {
    // 그 시설 설정을 읽을 권한이 없으면 식별 정보 없이 그린다 — 남의 명의로 찍는 것보다 빈 것이 낫다
    docOrg.value = empty
  }
}

// ── 서명 이미지 (R030) ──
// 서명은 signatures/{uid} 에 있고 결재선에는 이메일만 있다.
// 그래서 같은 시설 사용자 목록을 한 번 읽어 이메일 → uid 를 만든 뒤 결재자 수만큼만 서명을 읽는다.
// (결재자는 보통 2~4명이라 읽기 부담이 작다. 목록을 통째로 읽는 것보다 정확하다)
const signatures = ref({})   // email → data URL

const loadSignatures = async () => {
  // 결재란은 담당자(기안자)부터 시작하므로 기안자 서명도 함께 읽는다 —
  // 결재선 이메일만 모으면 담당자 칸만 서명이 비어 나온다.
  const emails = [...new Set([docData.value.drafterEmail, ...printedSteps.value.map(s => s.email)].filter(Boolean))]
  if (emails.length === 0) return
  try {
    const usersSnap = await getDocs(query(
      collection(db, 'users'),
      where('facilityId', '==', docData.value.facilityId || '')
    ))
    const uidByEmail = {}
    usersSnap.docs.forEach(d => { const e = d.data().email; if (e) uidByEmail[e] = d.id })
    for (const email of emails) {
      const uid = uidByEmail[email]
      if (!uid) continue
      // 한 사람의 서명을 못 읽어도 **나머지는 계속** 읽는다 — try 가 루프 밖에 있으면
      // 첫 실패(예: 권한)가 뒤 사람들의 서명까지 통째로 삼킨다 (감사 지적)
      try {
        const sig = await getDoc(doc(db, 'signatures', uid))
        if (sig.exists() && sig.data().image) signatures.value[email] = sig.data().image
      } catch (e) {
        console.error('서명 로드 실패:', email, e)
      }
    }
  } catch (e) {
    // 사용자 목록 자체를 못 읽은 경우 — 이름만 찍힌다 (결재 사실 자체는 결재란·이력에 남는다)
    console.error('서명 로드 실패:', e)
  }
}

// 결재란은 **담당자(기안자)부터** 시작한다 — 샘플: 담당자 박기안 / 실장 정실장 / 사무국장 이국장 / 원장 최원장.
// 기안자가 결재선에도 있으면(자기 단계를 스스로 결재하는 구조) 두 번 찍히지 않게 앞의 것만 남긴다.
// 외부로 나가는 공문에는 **서명 이미지를 넣지 않는다**.
// 대외 문서의 날인은 발신명의의 직인 하나뿐이고, 결재란은 이름만 적는다.
// 내부문서는 지금처럼 이름 옆에 서명을 찍는다 (결재 사실의 표시). 조립 규칙은 sheetModel.buildApprovalLine (상신 미리보기와 공유).
const approvalLine = computed(() => buildApprovalLine({
  drafterName: docData.value.drafterName || '',
  drafterEmail: docData.value.drafterEmail || '',
  steps: printedSteps.value,
  withSign: !isOutboundDoc.value || approvalCopy.value,   // R090 — 결재본에는 결재 서명이 들어간다
  signatureOf: (email) => signatures.value[email] || ''
}))

// 저장 시 이미 살균했지만 표시 시 한 번 더 살균한다 (방어 심층 — 저장 후 규칙 우회로 주입됐을 경우 대비).
// 포털 직통(portalBody)도 이 값을 싣는다.
const bodyHtml = computed(() => sanitizeHtml(content.value?.body || ''))

// 공문 1면에 그릴 값 한 묶음 (OfficialDocSheet 는 읽기를 하지 않고 이것만 그린다 — 2026-10-28 쪽나눔).
// 표시 규칙(수신 '내부결재'·'끝.' 위치·결재란 크기·공개구분 등)은 sheetModel.buildSheetModel 하나에 있다 —
// 상신 확인 미리보기(Draft)·편집기 쪽 보기도 같은 함수를 쓴다 (미리보기에서 공개구분이 빠졌던 일 — 2026-10-28).
// 기관 식별(org)은 **문서의 시설** 것이다(위 docOrg). 공개구분은 문서 값이 우선, 옛 문서만 시설 설정값으로 폴백.
const sheetModel = computed(() => {
  const c = content.value || {}
  return buildSheetModel({
    approvalCopy: approvalCopy.value,
    isOutbound: isOutboundDoc.value,
    recipients: docData.value.recipients || [],
    refs: docData.value.refs || [],
    title: docData.value.title || '',
    org: org.value,
    contentMissing: contentMissing.value,
    proposalReason: c.proposalReason || '',
    body: c.body || '',
    bodyFormat: c.bodyFormat || '',
    bodyHtml: bodyHtml.value,
    summary: c.summary || '',
    gdocUrl: c.gdocUrl || '',
    snapshotFileName: c.snapshotFileName || '',
    attachments: attachments.value,
    approvalLine: approvalLine.value,
    draftNo: docData.value.draftNo || '',
    effectiveDate: c.effectiveDate || '',
    disclosure: docData.value.disclosure || '',
    disclosureReason: docData.value.disclosureReason || ''
  })
})

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    const snap = await getDoc(doc(db, 'documents', route.params.id))
    if (!snap.exists()) {
      loadError.value = '문서를 찾을 수 없어요. 주소가 맞는지 확인해 주세요.'
      return
    }
    docData.value = { id: snap.id, ...snap.data() }
    await loadDocOrg()   // 문서 시설이 내 시설과 다르면 그 시설의 서식(명의·로고·직인)을 싣는다
    // 완결이 아니면 본문을 읽지 않는다 (보여줄 화면이 아니므로 불필요한 읽기 = 요금)
    if (!printable.value) return
    const contentSnap = await getDoc(doc(db, 'documents', snap.id, 'content', 'main'))
    if (contentSnap.exists()) content.value = contentSnap.data()
    else contentMissing.value = true
    await loadSignatures()
  } catch (e) {
    loadError.value = '문서를 열 수 없어요. 열람 권한이 없거나 네트워크에 문제가 있을 수 있어요.'
  } finally {
    loading.value = false
  }
}

// '(자동생략)' 마커는 결과 칸에서 따로 밝히므로 이름에서는 떼어 낸다 (단계 자체는 그대로 인쇄한다)
const stepName = stepDisplayName

const stepResult = (step) => {
  if (isAutoSkipped(step)) return '자동생략'
  if (step.isApproved) return step.delegatedBy ? '승인 (대결)' : '승인'
  return '미결재'
}

const today = computed(() => {
  const d = new Date()
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
})

const formatDateTime = (value) => {
  const ms = toMillis(value)
  if (!ms) return '-'
  return new Date(ms).toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const handlePrint = () => window.print()

// 앱 안에서 열리므로 되돌아갈 길이 필요하다.
// 히스토리가 없으면(주소를 직접 열었을 때) 발송대장으로 보낸다.
const goBack = () => {
  if (window.history.length > 1) router.back()
  else router.push({ name: isOutboundDoc.value ? 'OutboundRegister' : 'InternalRegister' })
}

// ── 용지 방향 (세로 A4) ──
// @page 는 스코프가 없다. 지금 번들에는 이름 없는 @page 가 셋이나 있다:
//   style.css `size: landscape` · Register.vue `size: A4` · InternalRegister.vue `size: A4`
// 전부 전역이라 어느 것이 이기는지가 **번들 순서**에 달리고, 실제로 가로로 인쇄됐다.
// 이름 있는 페이지(`page: doc-portrait`)로 피하려 했으나 그것도 듣지 않았다.
// → 이 화면이 열려 있는 동안에만 head **마지막**에 규칙을 꽂아 확실히 이기게 하고, 나갈 때 뗀다.
//   (전역 CSS 를 고치면 대장 화면들의 가로 출력이 함께 바뀌므로 그쪽은 건드리지 않는다)
const PAGE_STYLE_ID = 'print-page-portrait'

const ensurePortraitPage = () => {
  if (document.getElementById(PAGE_STYLE_ID)) return
  const el = document.createElement('style')
  el.id = PAGE_STYLE_ID
  el.textContent = '@page { size: A4 portrait; margin: 15mm 12mm; }'
  document.head.appendChild(el)
}

const removePortraitPage = () => document.getElementById(PAGE_STYLE_ID)?.remove()

onMounted(async () => {
  ensurePortraitPage()
  await load()
  // R079 — 완결 시 자동 보관: 결재 모달이 숨은 프레임으로 이 화면을 ?auto=pdf 로 연다.
  // 렌더가 자리 잡을 시간을 살짝 주고 캡처한다 (로고·직인은 dataURL이라 네트워크 대기 없음).
  if (route.query.auto === 'pdf' && printable.value) {
    // R090 — 외부발송은 발송본(공문)에 이어 결재본도 함께 보관한다 (같은 폴더)
    setTimeout(async () => {
      const ok1 = await archivePdf(true)
      const ok2 = isOutboundDoc.value ? await archiveApprovalCopy(true) : true
      notifyParent('pdf', ok1 && ok2)
    }, 800)
  } else if (route.query.auto === 'approval' && printable.value) {
    // R090 — 발송대장의 [결재본 일괄 보관]이 이미 발송된 문서마다 이 화면을 숨은 프레임으로 연다
    setTimeout(async () => notifyParent('approval', await archiveApprovalCopy(true)), 800)
  } else if (route.query.auto) {
    notifyParent(String(route.query.auto), false)   // 열 수 없는 문서 — 부모가 기다리지 않게 바로 알린다
  }
  // 문서 상세의 [발송 확정]에서 넘어온 경우 — 발송 방식 패널을 바로 펼친다
  if (route.query.send === '1' && canSend.value) toggleSendPanel()
})
onUnmounted(removePortraitPage)
</script>

<style scoped>
/* R090 — 결재본 2면(결재 이력)도 종이처럼: 화면용 카드 테두리·둥근 모서리·그림자를 캡처에서 뺀다 (ER-018 캡처 옷)
   공문 1면은 이제 OfficialDocSheet 의 쪽 상자를 그대로 뜬다 — 1면용 캡처 옷(.doc-sheet.pdf-capture)은 없앴다 (2026-10-28). */
.doc-history.pdf-capture { border: 0; border-radius: 0; box-shadow: none; margin-top: 0; }

@media print {
  /* 앱 셸 숨김 — 인쇄물에는 문서만 남긴다 */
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
  .print-root { max-width: none !important; padding: 0 !important; margin: 0 !important; }
  :deep(.pb-20) { padding-bottom: 0 !important; }

  /* 결재 이력(감사용)은 공문 본체와 섞이지 않게 다음 장으로 넘긴다 (R033·R023) */
  .doc-history { page-break-before: always; break-before: page; }

  /* 공문 1면의 쪽나눔·인쇄 서식은 OfficialDocSheet 가 맡는다 (쪽 상자마다 한 장 — 2026-10-28).
     예전의 시트 flex·min-height 267mm·본문 11px·표 10px 축소는 없앴다: 측정한 화면과 인쇄가 같아야 쪽나눔이 맞는다. */

  /* 결재 이력 표 — 예전 인쇄 서식 그대로 (1면 본문 표와 섞이지 않게 범위를 이력으로 좁혔다) */
  .doc-history table {
    border-collapse: collapse;
    width: 100%;
    table-layout: fixed;
    font-size: 10px;
  }

  .doc-history th, .doc-history td {
    border: 1px solid #aaa !important;
    padding: 3px 5px !important;
    vertical-align: top;
    overflow-wrap: break-word;
    word-break: keep-all;
    line-height: 1.4;
  }

  .doc-history th {
    background: #f3f4f6 !important;
    font-weight: 700;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .doc-history thead { display: table-header-group; }
  .doc-history tr { page-break-inside: avoid; }
}

/* ⚠️ 용지 방향(@page)은 이 파일에 두지 않는다 — script 의 ensurePortraitPage() 참조.
   @page 는 스코프가 없어 style.css(가로)·대장 화면들(A4)의 것과 전역에서 뒤섞이고,
   이름 있는 페이지(page: doc-portrait)는 실제로 가로로 인쇄됐다. */
</style>
