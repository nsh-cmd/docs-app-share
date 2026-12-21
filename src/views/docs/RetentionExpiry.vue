<template>
  <!-- 보존기간 만료 문서 (v2.1.62) — 관리자 전용. **목록만** 보여 준다(지우지 않는다 — 폐기는 별도 결정).
       만료 = 완결(접수) 연도 + 보존 연수 의 12월 31일. 영구·준영구는 나오지 않는다. -->
  <div class="p-4 md:p-8 pb-20 max-w-7xl mx-auto print:p-0 print:pb-0 print:max-w-none">
    <header class="mb-6 print:hidden">
      <h1 class="text-2xl font-bold text-gray-900">🗄 보존기간 만료 문서</h1>
      <p class="text-sm text-gray-500 mt-1">보존기간이 끝났거나 올해 끝나는 문서를 대장별로 찾아 출력합니다. 문서를 지우지는 않습니다 — 폐기 절차는 따로 정합니다.</p>
      <p class="text-xs text-gray-400 mt-1">근거: {{ RETENTION_BASIS }} · 완결(접수)한 다음 해 1월 1일부터 셉니다.</p>
    </header>

    <!-- 조회 조건 -->
    <div class="bg-white rounded-3xl border border-slate-100 p-6 mb-6 print:hidden">
      <form @submit.prevent="doSearch" class="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">기준 연도</label>
          <select v-model.number="filters.year" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px]">
            <option v-for="y in yearOptions" :key="y" :value="y">{{ y }}년</option>
          </select>
        </div>
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">범위</label>
          <select v-model="filters.cumulative" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px]">
            <option :value="true">{{ filters.year }}년 말까지 만료 (지난 것 포함)</option>
            <option :value="false">{{ filters.year }}년에 만료되는 것만</option>
          </select>
        </div>
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">대장</label>
          <select v-model="filters.register" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px]">
            <option value="">전체</option>
            <option v-for="(label, key) in REGISTER_LABEL" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
        <button type="submit" :disabled="loading" class="bg-indigo-600 text-white rounded-xl py-2.5 text-[14px] font-bold hover:bg-indigo-700 disabled:opacity-50">
          {{ loading ? '조회 중...' : '조회하기' }}
        </button>
      </form>
    </div>

    <div v-if="!hasSearched" class="bg-white rounded-3xl border border-slate-100 p-12 text-center print:hidden">
      <p class="text-[14px] font-bold text-slate-600">조회 조건을 확인하고 조회를 실행해 주세요.</p>
    </div>

    <div v-else class="bg-white rounded-3xl border border-slate-100 print:border-0 print:rounded-none">
      <div class="hidden print:block text-center print:mb-1">
        <h2 class="text-[20px] font-bold tracking-[0.2em]">보존기간 만료 문서 목록</h2>
        <p class="text-[8px] text-gray-500">{{ settingsStore.orgName || '' }} · {{ rangeText }} · {{ filters.register ? REGISTER_LABEL[filters.register] : '전체 대장' }} · 출력일: {{ today }}</p>
      </div>
      <div class="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between print:hidden">
        <p class="text-[13px] font-semibold text-slate-600">{{ rangeText }} — <span class="text-indigo-600 font-bold">{{ results.length }}</span>건</p>
        <button @click="printList" class="bg-white border border-slate-200 px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-50">인쇄 / PDF</button>
      </div>
      <div v-if="error" class="p-10 text-center text-slate-500 font-bold text-[14px]">{{ error }}</div>
      <div v-else-if="!loading && results.length === 0" class="p-10 text-center text-slate-500 text-[14px]">조건에 맞는 만료 문서가 없습니다.</div>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-[13px] print:text-[8px]" id="retention-expiry-table">
          <thead>
            <tr class="text-[12px] text-slate-400 border-b border-slate-200 bg-slate-50/50 whitespace-nowrap print:text-[8px] print:text-black">
              <th class="px-3 py-2.5 text-center w-[44px]">번호</th>
              <th class="px-3 py-2.5">대장</th>
              <th class="px-3 py-2.5">문서번호</th>
              <th class="px-3 py-2.5 w-full">제목</th>
              <th class="px-3 py-2.5 whitespace-nowrap">완결·접수일</th>
              <th class="px-3 py-2.5">보존기간</th>
              <th class="px-3 py-2.5 whitespace-nowrap">만료</th>
              <th class="px-3 py-2.5">상태</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-50 print:divide-slate-200">
            <tr v-for="(d, idx) in results" :key="d.id">
              <td class="px-3 py-2 text-center text-slate-400">{{ idx + 1 }}</td>
              <td class="px-3 py-2 whitespace-nowrap text-slate-600">{{ REGISTER_LABEL[d._register] }}</td>
              <td class="px-3 py-2 whitespace-nowrap font-mono text-slate-700">{{ d.draftNo || d.inboundNo || d.receiptNo || '-' }}</td>
              <td class="px-3 py-2 text-slate-800">{{ d.title }}</td>
              <td class="px-3 py-2 whitespace-nowrap text-slate-500">{{ formatDate(retentionBaseDate(d)) }}</td>
              <td class="px-3 py-2 whitespace-nowrap">{{ d._retention.label }}</td>
              <td class="px-3 py-2 whitespace-nowrap font-semibold" :class="d._retention.expiryYear < thisYear ? 'text-red-600' : 'text-amber-600'">{{ d._retention.expiryYear }}. 12. 31.</td>
              <td class="px-3 py-2 whitespace-nowrap text-slate-500">{{ d.status }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="hidden print:block text-right text-[7px] text-gray-500 mt-1">총 {{ results.length }}건 · 목록만 출력 (폐기 아님)</p>
    </div>

    <!-- 보존기간 미지정 문서 — 「분류 기본값으로 일괄 채우기」 (관리자). 코드가 없는 문서만, 문서의 분류·유형 기본값으로.
         미리보기로 건수를 먼저 보여 주고, 앱 확인 창을 거친 뒤 400건(문서 200건 + 감사 기록 200줄)씩 쓴다. 다시 눌러도 채운 문서는 건너뛴다. -->
    <section class="mt-8 bg-white rounded-3xl border border-slate-100 p-6 print:hidden">
      <h2 class="text-[15px] font-bold text-slate-800">보존기간 미지정 문서 채우기</h2>
      <p class="text-[13px] text-slate-500 mt-1 leading-relaxed">
        이 기능 전에 만든 문서는 보존기간이 「미지정」입니다. 문서마다 <b>분류의 기본값</b>(내부문서), <b>외부발송·수신 기본값</b>으로 채웁니다.
        이미 보존기간이 있는 문서·작성 중인 초안·접수 전 포털 문서는 건드리지 않습니다. 기본값은 [설정 &gt; 문서 분류 · 보존기간 기본값]에서 정합니다.
      </p>
      <div class="flex flex-wrap gap-2 mt-4">
        <button type="button" @click="runPreview" :disabled="fillBusy"
          class="px-4 py-2 rounded-xl text-[13px] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          {{ fillBusy && !fillProgress ? '세는 중…' : '미리보기 (몇 건인지 세기)' }}</button>
        <button v-if="preview && preview.targets.length > 0" type="button" @click="runFill" :disabled="fillBusy"
          class="px-4 py-2 rounded-xl text-[13px] font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
          분류 기본값으로 일괄 채우기 ({{ preview.targets.length }}건)</button>
      </div>
      <div v-if="preview" class="mt-4 text-[13px] text-slate-600 bg-slate-50 rounded-xl px-4 py-3 space-y-1">
        <p>시설 문서 {{ preview.total }}건 중 <b class="text-indigo-700">채울 문서 {{ preview.targets.length }}건</b>
          <span v-if="preview.targets.length"> ({{ targetBreakdown }})</span></p>
        <p class="text-slate-500">이미 있음 {{ preview.skipped.alreadySet }}건 · 기본값이 없어 못 채움 {{ preview.skipped.noDefault }}건 · 초안·접수 전 {{ preview.skipped.notRecord }}건</p>
        <p v-if="preview.skipped.noDefault" class="text-amber-700 text-[12px]">기본값이 없는 분류·유형의 문서는 남습니다 — 설정에서 기본값을 정한 뒤 다시 누르거나 문서 상세에서 하나씩 정하세요.</p>
      </div>
      <p v-if="fillProgress" class="mt-3 text-[13px] text-indigo-700 font-semibold">{{ fillProgress }}</p>
    </section>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { db } from '../../firebase/config'
import { useAuthStore } from '../../store/auth'
import { useSettingsStore } from '../../store/settings'
import { useDialog } from '../../composables/useDialog'
import { RETENTION_BASIS, retentionBaseDate, kstYear, retentionLabel } from '../../utils/retention'
import { fetchExpiringDocs, previewBulkFill, applyBulkFill } from '../../utils/retentionData'

const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const { showAlert, showConfirm } = useDialog()

const REGISTER_LABEL = { internal: '내부문서', outbound: '외부발송', inbound: '문서접수' }
const thisYear = kstYear(new Date())
const yearOptions = Array.from({ length: 12 }, (_, i) => thisYear - 5 + i)
const filters = ref({ year: thisYear, cumulative: true, register: '' })
const loading = ref(false)
const hasSearched = ref(false)
const error = ref('')
const results = ref([])
// 조회한 조건(출력 머리글용) — 조회 뒤에 조건을 바꿔도 목록 설명이 따라 바뀌지 않게
const searched = ref({ ...filters.value })
const rangeText = computed(() => searched.value.cumulative ? `${searched.value.year}년 말까지 만료` : `${searched.value.year}년 만료`)
const today = (() => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` })()

const formatDate = (v) => {
  const ms = v?.toDate ? v.toDate().getTime() : (v?.seconds != null ? v.seconds * 1000 : (v ? new Date(v).getTime() : NaN))
  if (!Number.isFinite(ms)) return '-'
  const d = new Date(ms)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

const doSearch = async () => {
  loading.value = true
  hasSearched.value = true
  error.value = ''
  searched.value = { ...filters.value }
  try {
    results.value = await fetchExpiringDocs(db, { facilityId: authStore.activeFacilityId, ...searched.value })
  } catch (e) {
    console.error(e)
    results.value = []
    // 색인이 아직 만들어지지 않았으면 failed-precondition 이 난다 (배포 순서: 색인 → 규칙 → 화면)
    error.value = e?.code === 'failed-precondition'
      ? '보존기간 조회 색인이 아직 준비되지 않았습니다. 잠시 뒤 다시 시도해 주세요. (관리자: firestore.indexes.json 배포 확인)'
      : '문서를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  } finally {
    loading.value = false
  }
}

// 인쇄 — 대장 화면들처럼 A4 세로
const printList = () => window.print()

// ── 일괄 채우기 ──
const preview = ref(null)
const fillBusy = ref(false)
const fillProgress = ref('')
const targetBreakdown = computed(() => {
  if (!preview.value) return ''
  const counts = {}
  preview.value.targets.forEach(t => { counts[t.code] = (counts[t.code] || 0) + 1 })
  return Object.entries(counts).map(([c, n]) => `${retentionLabel(c)} ${n}건`).join(' · ')
})
const runPreview = async () => {
  fillBusy.value = true
  fillProgress.value = ''
  try {
    preview.value = await previewBulkFill(db, authStore.activeFacilityId)
  } catch (e) {
    await showAlert('미리보기 실패', `문서를 세지 못했습니다. (${e?.code || e?.message || e})`, 'error')
  } finally { fillBusy.value = false }
}
const runFill = async () => {
  const n = preview.value?.targets.length || 0
  if (!n) return
  const ok = await showConfirm('분류 기본값으로 일괄 채우기',
    `보존기간이 없는 문서 ${n}건에 분류·유형 기본값(${targetBreakdown.value})을 넣습니다.\n\n문서마다 처리 기록(감사 기록)에 「보존기간일괄채움」이 남습니다. 이미 보존기간이 있는 문서는 건드리지 않습니다.\n계속할까요?`,
    { confirmText: `${n}건 채우기` })
  if (!ok) return
  fillBusy.value = true
  try {
    // 확인하는 사이 바뀌었을 수 있다 — 직전에 다시 읽어 만든 계획으로 쓴다 (이미 채워진 문서는 빠진다)
    const fresh = await previewBulkFill(db, authStore.activeFacilityId)
    fillProgress.value = `채우는 중… 0 / ${fresh.targets.length}`
    const r = await applyBulkFill(db, {
      facilityId: authStore.activeFacilityId, targets: fresh.targets,
      by: authStore.user?.email || '', byName: authStore.profile?.name || '',
      onProgress: (done, total) => { fillProgress.value = `채우는 중… ${done} / ${total}` }
    })
    fillProgress.value = `완료 — ${r.written}건 채움 (일괄 쓰기 ${r.batches}번)`
    preview.value = await previewBulkFill(db, authStore.activeFacilityId)
    await showAlert('일괄 채우기 완료', `${r.written}건에 보존기간을 넣었습니다.`, 'success')
  } catch (e) {
    fillProgress.value = ''
    await showAlert('일괄 채우기 중단', `일부만 채워졌을 수 있습니다. 미리보기를 다시 눌러 남은 건수를 확인한 뒤 다시 실행하세요 — 이미 채운 문서는 건너뜁니다. (${e?.code || e?.message || e})`, 'error')
  } finally { fillBusy.value = false }
}
</script>

<style scoped>
@media print {
  :deep(.min-h-screen) { min-height: auto !important; display: block !important; background: white !important; }
  :deep(.min-h-screen > aside) { display: none !important; }
  :deep(.min-h-screen > main) { height: auto !important; overflow: visible !important; width: 100% !important; padding: 0 !important; }
  :deep(.overflow-x-auto) { overflow: visible !important; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #aaa !important; padding: 2px 3px !important; }
  th { background: #f3f4f6 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
}
@page { size: A4; margin: 8mm 7mm; }
</style>
