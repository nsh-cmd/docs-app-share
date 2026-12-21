<template>
  <!-- 결번 칸 (ER-032 후속, 2026-10-26) — 세 대장(내부문서·발송·접수)이 함께 쓴다.
       결번은 대장의 기간·상태 조건과 상관없이 "그 해의 번호를 가진 문서 전부"로 계산한다(numberGaps.fetchGapState).
       대장 목록에서 계산하면 기간 밖·조회 상한(ER-031) 밖 문서가 결번처럼 보인다. -->
  <section class="ng-panel bg-white rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.02)] border border-slate-100 mt-6 p-5 md:p-7
                  print:mt-3 print:p-0 print:shadow-none print:border-0 print:rounded-none">
    <div class="flex flex-wrap items-start justify-between gap-3 print:hidden">
      <div class="min-w-0">
        <h3 class="text-[15px] font-bold text-slate-800">🕳 결번 확인</h3>
        <p class="text-[12px] text-slate-500 mt-0.5">번호는 발급됐는데 그 번호를 가진 문서가 없는 번호예요. 위 조회 조건과 상관없이 고른 해의 번호 전체로 계산합니다.</p>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <select v-model.number="year" @change="load" :disabled="loading" aria-label="결번 확인 연도"
          class="border border-slate-200 rounded-xl px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
          <option v-for="y in yearOptions" :key="y" :value="y">{{ y }}년</option>
        </select>
        <button type="button" @click="load" :disabled="loading"
          class="px-3 py-2 rounded-xl text-[13px] font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-50">
          {{ loading ? '확인 중…' : '다시 확인' }}</button>
      </div>
    </div>

    <!-- 인쇄 머리글 — 대장과 같은 종이에 이어서 찍힌다 -->
    <p class="hidden print:block text-[8px] font-bold mb-0.5">결번 목록 ({{ year }}년) · 결번 {{ total.total }}건 (사유 미기록 {{ total.unrecorded }}건)</p>

    <div v-if="loading" class="py-6 text-center text-[13px] text-slate-400 print:hidden">결번을 확인하는 중입니다...</div>
    <div v-else-if="loadError" class="mt-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-[13px] text-red-700 print:hidden">{{ loadError }}</div>
    <template v-else-if="state">
      <p class="mt-4 text-[13px] font-semibold print:hidden" :class="total.unrecorded ? 'text-amber-700' : 'text-slate-600'">
        결번 {{ total.total }}건 <span class="font-normal">(사유 미기록 {{ total.unrecorded }}건)</span>
      </p>
      <p v-if="deniedKeys.length" class="mt-2 text-[12px] text-amber-700 print:text-[7px]">
        ⚠️ {{ deniedKeys.map(k => k.prefix).join(', ') }} — 이 시설의 번호 카운터를 읽을 권한이 없어 결번을 계산하지 못했어요. 이 시설 소속 계정으로 확인해 주세요.
      </p>

      <div v-for="k in shownKeys" :key="k.seriesKey" class="mt-4 print:mt-1">
        <p v-if="series === 'internal'" class="text-[12px] font-bold text-slate-500 mb-1.5 print:hidden">
          {{ k.prefix }} <span class="font-normal text-slate-400">· 발급 {{ k.counterSeq }}번까지</span></p>
        <ul class="divide-y divide-slate-50 border border-slate-100 rounded-2xl print:hidden">
          <li v-for="r in k.rows" :key="r.label">
            <button type="button" @click="openRow(k, r)"
              class="w-full text-left px-4 py-3 flex flex-wrap items-center gap-x-2 gap-y-1 hover:bg-slate-50/80 transition-colors">
              <span class="text-[12px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{{ r.label }}</span>
              <template v-if="r.kind === 'drafting'">
                <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">작성중</span>
                <span class="text-[12px] text-slate-500">번호를 예약한 초안 · {{ r.doc.drafterName || '-' }} — 결번 아님</span>
              </template>
              <template v-else>
                <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-700">결번<template v-if="r.seqs.length > 1"> {{ r.seqs.length }}건</template></span>
                <span v-if="!r.record" class="text-[12px] font-semibold text-red-600">사유 미기록</span>
                <span v-else class="text-[12px] text-slate-700 min-w-0 break-words">{{ r.record.reason }}
                  <span class="text-slate-400">· {{ r.record.createdByName || r.record.createdBy }}</span></span>
              </template>
            </button>
          </li>
        </ul>
        <p v-for="b in k.beyond" :key="'b' + b.id" class="mt-1 text-[11px] text-red-600 print:hidden">
          ⚠️ {{ k.prefix }}-{{ b.seq }} — 카운터({{ k.counterSeq }})보다 큰 번호를 가진 문서가 있어요. 관리자에게 알려 주세요.</p>
        <p v-for="d in k.duplicates" :key="'d' + d.seq" class="mt-1 text-[11px] text-red-600 print:hidden">
          ⚠️ {{ k.prefix }}-{{ d.seq }} — 같은 번호를 가진 문서가 {{ d.ids.length }}건이에요. 관리자에게 알려 주세요.</p>
      </div>
      <p v-if="!shownKeys.length && !deniedKeys.length" class="mt-3 text-[13px] text-slate-500 print:hidden">{{ year }}년에는 결번이 없어요.</p>

      <!-- 인쇄용 표 — 사유까지 대장에 함께 남긴다 -->
      <table v-if="printRows.length" class="hidden print:table ng-print w-full">
        <thead><tr><th>번호</th><th>구분</th><th>사유</th><th>기록</th></tr></thead>
        <tbody>
          <tr v-for="p in printRows" :key="p.label">
            <td>{{ p.label }}</td><td>{{ p.kind }}</td><td class="ng-reason">{{ p.reason }}</td><td>{{ p.by }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="hidden print:block text-[7px]">{{ year }}년 결번 없음</p>
    </template>

    <!-- 결번 기록·보기 창 (앱 모달 — 브라우저 기본 창 금지) -->
    <div v-if="modal.show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm print:hidden"
         @click.self="closeModal">
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div class="p-6">
          <h3 class="text-lg font-bold text-slate-900">{{ modal.row.label }}<span v-if="modal.row.seqs.length > 1" class="text-[13px] font-semibold text-slate-500"> ({{ modal.row.seqs.length }}건)</span></h3>

          <template v-if="modal.row.kind === 'drafting'">
            <p class="text-sm text-slate-600 mt-3 leading-relaxed">작성중인 초안이 예약한 번호라 결번이 아니에요.
              상신하면 대장에 나타나고, 쓰지 않을 문서라면 지우지 말고 <b>취소</b>로 남겨 주세요.</p>
            <p class="text-[13px] text-slate-500 mt-2">기안자: {{ modal.row.doc.drafterName || '-' }}<template v-if="modal.row.doc.title"> · {{ modal.row.doc.title }}</template></p>
          </template>

          <template v-else-if="!modal.row.record || modal.editing">
            <p class="text-sm text-slate-600 mt-3 leading-relaxed">
              <template v-if="!modal.row.record">왜 이 번호가 비었는지 적어 주세요. 기록은 지울 수 없고, 고치기는 관리자만 할 수 있어요.</template>
              <template v-else>고치면 지금 사유는 이력에 그대로 남아요.</template>
            </p>
            <p v-if="modal.row.seqs.length > 1" class="text-[12px] text-amber-700 mt-2">이 사유가 {{ modal.row.label }}의 {{ modal.row.seqs.length }}개 번호에 똑같이 기록됩니다.</p>
            <textarea v-model="modal.reason" rows="4" :maxlength="GAP_REASON_MAX" placeholder="예: 상신 중 창이 닫혀 번호만 소비됨"
              class="w-full mt-3 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"></textarea>
            <p class="text-[11px] text-slate-400 text-right">{{ modal.reason.trim().length }}/{{ GAP_REASON_MAX }}</p>
          </template>

          <template v-else>
            <p class="text-sm text-slate-800 mt-3 whitespace-pre-line break-words">{{ modal.row.record.reason }}</p>
            <p class="text-[12px] text-slate-500 mt-2">기록: {{ modal.row.record.createdByName || modal.row.record.createdBy }} · {{ fmt(modal.row.record.createdAt) }}</p>
            <p v-if="(modal.row.record.history || []).length" class="text-[12px] text-slate-500">
              마지막 수정: {{ modal.row.record.updatedByName || modal.row.record.updatedBy }} · {{ fmt(modal.row.record.updatedAt) }}</p>
            <p v-if="modal.row.seqs.length > 1" class="text-[12px] text-slate-400 mt-1">{{ modal.row.seqs.length }}개 번호에 같은 사유가 기록돼 있어요.</p>
            <div v-if="(modal.row.record.history || []).length" class="mt-4 border-t border-slate-100 pt-3">
              <p class="text-[12px] font-bold text-slate-600 mb-1.5">이전 사유</p>
              <ul class="space-y-1.5">
                <li v-for="(h, i) in [...modal.row.record.history].reverse()" :key="i" class="text-[12px] text-slate-600">
                  <span class="break-words">{{ h.reason }}</span>
                  <span class="text-slate-400"> — {{ h.byName || h.by }} · {{ fmt(h.at) }}</span>
                </li>
              </ul>
            </div>
          </template>

          <p v-if="modal.error" class="text-[13px] text-red-600 mt-3 whitespace-pre-line">{{ modal.error }}</p>

          <div class="flex justify-end gap-2 mt-5">
            <button type="button" @click="closeModal" :disabled="modal.saving"
              class="px-4 py-2 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl">
              {{ modal.row.kind === 'gap' && (!modal.row.record || modal.editing) ? '취소' : '닫기' }}</button>
            <button v-if="modal.row.kind === 'gap' && !modal.row.record && canRecord" type="button" @click="save" :disabled="modal.saving"
              class="px-4 py-2 min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl disabled:opacity-50">
              {{ modal.saving ? '기록 중…' : '기록' }}</button>
            <button v-if="modal.row.kind === 'gap' && modal.row.record && canEdit && !modal.editing" type="button"
              @click="modal.editing = true; modal.reason = modal.row.record.reason"
              class="px-4 py-2 min-h-[44px] bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold rounded-xl">수정</button>
            <button v-if="modal.editing" type="button" @click="save" :disabled="modal.saving"
              class="px-4 py-2 min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl disabled:opacity-50">
              {{ modal.saving ? '저장 중…' : '저장' }}</button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { getDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuthStore } from '../store/auth'
import { settingsDocRef } from '../utils/facility'
import { writeAuditLog, AUDIT_ACTION } from '../utils/auditLog'
import { fetchGapState, recordGaps, editGaps, gapDocId, gapReasonError, GAP_REASON_MAX } from '../utils/numberGaps'

const props = defineProps({
  series: { type: String, required: true },        // 'internal' | 'outbound' | 'inbound'
  facilityId: { type: String, default: '' },
  defaultYear: { type: Number, default: () => new Date().getFullYear() },
  loadKey: { type: Number, default: 0 },          // 대장이 [조회하기]를 누를 때마다 1씩 — 들어오자마자 읽지 않는다(읽기 사용량)
  orgName: { type: String, default: '' }          // 외부발송 번호 머리
})

const authStore = useAuthStore()
const thisYear = new Date().getFullYear()
const yearOptions = Array.from({ length: 5 }, (_, i) => thisYear - i)
const year = ref(props.defaultYear)
const loading = ref(false)
const loadError = ref('')
const state = ref(null)

const me = computed(() => ({ email: authStore.user?.email || '', name: authStore.profile?.name || '' }))
const role = computed(() => authStore.profile?.role)
// 기록은 그 시설 소속 활성 사용자 누구나(규칙 numberGaps create), 고치기는 관리자(자기 시설)·최고관리자
const canRecord = computed(() => authStore.profile?.facilityId === props.facilityId)
const canEdit = computed(() => role.value === 'superadmin' || (role.value === 'admin' && authStore.profile?.facilityId === props.facilityId))

const shownKeys = computed(() => (state.value?.keys || []).filter(k => !k.counterError && (k.rows.length || k.beyond.length || k.duplicates.length)))
const deniedKeys = computed(() => (state.value?.keys || []).filter(k => k.counterError))
const total = computed(() => (state.value?.keys || []).reduce((t, k) =>
  ({ total: t.total + k.summary.total, unrecorded: t.unrecorded + k.summary.unrecorded }), { total: 0, unrecorded: 0 }))

const fmt = (v) => {
  const d = v?.toDate?.() || (v ? new Date(v) : null)
  if (!d || isNaN(d)) return '-'
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}
const printRows = computed(() => shownKeys.value.flatMap(k => k.rows.map(r => ({
  label: r.label,
  kind: r.kind === 'drafting' ? '작성중' : (r.seqs.length > 1 ? `결번 ${r.seqs.length}건` : '결번'),
  reason: r.kind === 'drafting' ? `번호 예약 초안(${r.doc.drafterName || '-'})` : (r.record?.reason || '사유 미기록'),
  by: r.record ? `${r.record.createdByName || r.record.createdBy} ${fmt(r.record.createdAt)}` : ''
}))))

const loadCategories = async () => {
  if (props.series !== 'internal') return []
  try {
    const snap = await getDoc(settingsDocRef(props.facilityId, 'categories'))
    // 비활성 분류도 넣는다 — 분류를 꺼도 그 해에 발급한 번호(카운터)는 남아 있다
    return snap.exists() ? (snap.data().items || []).map(c => ({ code: c.code, name: c.name })) : []
  } catch (e) {
    console.warn('분류 불러오기 실패(문서에 찍힌 분류로 계산):', e?.code || e)
    return []
  }
}

const load = async () => {
  if (!props.facilityId) return
  loading.value = true
  loadError.value = ''
  try {
    const categories = await loadCategories()
    state.value = await fetchGapState(db, { facilityId: props.facilityId, series: props.series, year: year.value, categories, orgName: props.orgName })
  } catch (e) {
    console.error('결번 확인 실패', e)
    state.value = null
    loadError.value = `결번을 확인하지 못했어요 (${e?.code || e?.message || e}). 잠시 후 [다시 확인]을 눌러 주세요.`
  } finally {
    loading.value = false
  }
}
// immediate — 대장이 첫 조회와 동시에 이 칸을 그리므로, 처음 붙을 때 이미 loadKey 가 1 이다
watch(() => props.loadKey, (n) => { if (n > 0) { year.value = props.defaultYear; load() } }, { immediate: true })

// ── 기록·보기 창 ──
const modal = ref({ show: false, row: null, key: null, reason: '', editing: false, saving: false, error: '' })
const openRow = (k, r) => { modal.value = { show: true, row: r, key: k, reason: '', editing: false, saving: false, error: '' } }
const closeModal = () => { if (!modal.value.saving) modal.value.show = false }

const save = async () => {
  const { row, key, reason, editing } = modal.value
  const bad = gapReasonError(reason)
  if (bad) { modal.value.error = bad; return }
  modal.value.saving = true
  modal.value.error = ''
  const seriesInfo = { facilityId: props.facilityId, series: props.series, seriesKey: key.seriesKey, categoryName: key.categoryName, year: year.value, prefix: key.prefix }
  const ids = editing ? row.records.map(r => r.id) : row.seqs.map(seq => gapDocId({ ...seriesInfo, seq }))
  const action = editing ? AUDIT_ACTION.GAP_EDIT : AUDIT_ACTION.GAP_RECORD
  const audit = (result, errorCode = '') => Promise.all(ids.map(id => writeAuditLog({
    parent: 'numberGaps', docId: id, facilityId: props.facilityId, by: me.value.email, byName: me.value.name,
    action, result, errorCode, message: `${row.label} · ${reason.trim()}`
  })))
  try {
    if (editing) await editGaps(db, { ids, reason, me: me.value, ts: serverTimestamp() })
    else await recordGaps(db, { series: seriesInfo, seqs: row.seqs, reason, me: me.value, ts: serverTimestamp() })
    await audit('ok')
    modal.value.saving = false
    modal.value.show = false
    await load()
  } catch (e) {
    console.error('결번 기록 실패', e)
    const denied = e?.code === 'permission-denied'
    await audit(denied ? 'denied' : 'error', e?.code || '')
    modal.value.saving = false
    modal.value.error = denied
      ? (editing ? '저장하지 못했어요. 고치기는 관리자만 할 수 있어요.' : '기록하지 못했어요. 그사이 다른 사람이 먼저 기록했거나 권한이 없어요.\n목록을 다시 불러왔어요.')
      : `저장하지 못했어요 (${e?.code || e?.message || e}).`
    if (denied && !editing) await load()
  }
}
</script>

<style scoped>
@media print {
  .ng-print { border-collapse: collapse; width: 100%; font-size: 6px; table-layout: fixed; page-break-inside: auto; }
  .ng-print th, .ng-print td { border: 1px solid #aaa; padding: 1px 2px; text-align: center; vertical-align: middle; line-height: 1.25; }
  .ng-print th { background: #f3f4f6; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .ng-print th:nth-child(1) { width: 14%; }
  .ng-print th:nth-child(2) { width: 10%; }
  .ng-print th:nth-child(4) { width: 16%; }
  .ng-print td.ng-reason { text-align: left; word-break: keep-all; overflow-wrap: break-word; }
  .ng-print tr { page-break-inside: avoid; }
}
</style>
