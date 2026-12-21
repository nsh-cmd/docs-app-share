<template>
  <!-- 오류 기록 (v2.1.63) — 관리자 전용. 브라우저 안에서 난 오류(붙임 업로드 실패 등)를 본다.
       시설 관리자는 자기 시설, 최고관리자는 우리 법인 시설 중 하나 또는 전체(제휴기관 제외). 기록은 90일 뒤 자동으로 지워진다. -->
  <div class="p-4 md:p-8 pb-20 max-w-7xl mx-auto">
    <header class="mb-6">
      <h1 class="text-2xl font-bold text-gray-900">🧯 오류 기록</h1>
      <p class="text-sm text-gray-500 mt-1">직원 화면에서 난 오류(붙임 업로드 실패, 서버 호출 실패, 화면 오류)를 최신순으로 보여 줍니다. 서버 기록에 남지 않는 실패의 원인을 찾을 때 씁니다.</p>
      <p class="text-xs text-gray-400 mt-1">기록은 {{ ERROR_LOG_TTL_DAYS }}일이 지나면 자동으로 지워집니다 · 한 번에 시설마다 최근 {{ ERROR_LOG_PAGE_MAX }}건까지 불러옵니다.</p>
    </header>

    <!-- 조회 조건 -->
    <div class="bg-white rounded-3xl border border-slate-100 p-6 mb-6">
      <form @submit.prevent="doSearch" class="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
        <div v-if="authStore.isSuperadmin">
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">시설</label>
          <select v-model="filters.facility" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px]">
            <option value="">전체 (우리 법인 시설)</option>
            <option v-for="f in facilitiesStore.viewableList" :key="f.id" :value="f.id">{{ f.name || f.id }}</option>
          </select>
        </div>
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">기간</label>
          <select v-model.number="filters.days" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px]">
            <option :value="7">최근 7일</option>
            <option :value="30">최근 30일</option>
            <option :value="90">최근 90일</option>
          </select>
        </div>
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">종류</label>
          <select v-model="filters.kind" class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px]">
            <option value="">전체</option>
            <option v-for="(label, key) in ERROR_KIND_LABEL" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
        <div>
          <label class="text-[13px] font-bold text-slate-600 block mb-1.5">위치·내용 찾기</label>
          <input v-model.trim="filters.text" type="text" placeholder="예: 업로드, retry, 파일 이름"
            class="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px]" />
        </div>
        <button type="submit" :disabled="loading" class="bg-indigo-600 text-white rounded-xl py-2.5 text-[14px] font-bold hover:bg-indigo-700 disabled:opacity-50">
          {{ loading ? '조회 중...' : '조회하기' }}
        </button>
      </form>
    </div>

    <div v-if="!hasSearched" class="bg-white rounded-3xl border border-slate-100 p-12 text-center">
      <p class="text-[14px] font-bold text-slate-600">조회 조건을 확인하고 조회를 실행해 주세요.</p>
    </div>

    <div v-else class="bg-white rounded-3xl border border-slate-100">
      <div class="px-6 py-4 border-b border-slate-100 bg-slate-50/50">
        <p class="text-[13px] font-semibold text-slate-600">
          최근 {{ searchedDays }}일 — <span class="text-indigo-600 font-bold">{{ shown.length }}</span>건
          <span v-if="shown.length !== rows.length" class="text-slate-400 font-normal">(불러온 {{ rows.length }}건 중)</span>
        </p>
      </div>
      <div v-if="error" class="p-10 text-center text-slate-500 font-bold text-[14px]">{{ error }}</div>
      <div v-else-if="!loading && shown.length === 0" class="p-10 text-center text-slate-500 text-[14px]">조건에 맞는 오류 기록이 없습니다.</div>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-[13px]">
          <thead>
            <tr class="text-[12px] text-slate-400 border-b border-slate-200 bg-slate-50/50 whitespace-nowrap">
              <th class="px-3 py-2.5">시각</th>
              <th v-if="showFacilityCol" class="px-3 py-2.5">시설</th>
              <th class="px-3 py-2.5">종류 · 위치</th>
              <th class="px-3 py-2.5">사용자</th>
              <th class="px-3 py-2.5 w-full">오류</th>
              <th class="px-3 py-2.5">파일 · 문서</th>
              <th class="px-3 py-2.5">연결 · 버전</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-50 align-top">
            <tr v-for="r in shown" :key="r._facility + r.id">
              <td class="px-3 py-2 whitespace-nowrap text-slate-600">{{ formatTime(r.createdAt) }}</td>
              <td v-if="showFacilityCol" class="px-3 py-2 whitespace-nowrap text-slate-600">{{ facilityName(r.facilityId) }}</td>
              <td class="px-3 py-2 min-w-[180px]">
                <span class="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{{ ERROR_KIND_LABEL[r.kind] || r.kind }}</span>
                <div class="text-slate-700 mt-1">{{ r.where }}</div>
                <div v-if="r.route" class="text-[11px] text-slate-400 font-mono break-all">{{ r.route }}</div>
              </td>
              <td class="px-3 py-2 whitespace-nowrap text-slate-600">{{ r.email }}</td>
              <td class="px-3 py-2 min-w-[280px]">
                <div v-if="r.code" class="font-mono text-[12px] text-red-600">{{ r.code }}</div>
                <div class="text-slate-800 whitespace-pre-wrap break-all">{{ r.message }}</div>
                <details v-if="r.userAgent" class="mt-1">
                  <summary class="text-[11px] text-slate-400 cursor-pointer">브라우저 정보</summary>
                  <div class="text-[11px] text-slate-400 break-all">{{ r.userAgent }}</div>
                </details>
              </td>
              <td class="px-3 py-2 min-w-[140px] text-slate-600">
                <div v-if="r.fileName" class="break-all">{{ r.fileName }}<span v-if="r.fileSize != null" class="text-slate-400"> ({{ formatSize(r.fileSize) }})</span></div>
                <div v-if="r.docNo" class="font-mono text-[12px] text-slate-500">{{ r.docNo }}</div>
                <span v-if="!r.fileName && !r.docNo" class="text-slate-300">-</span>
              </td>
              <td class="px-3 py-2 whitespace-nowrap">
                <span :class="r.online ? 'text-emerald-600' : 'text-red-600 font-bold'">{{ r.online ? '온라인' : '오프라인' }}</span>
                <div class="text-[11px] text-slate-400">v{{ r.appVersion || '?' }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { db } from '../firebase/config'
import { useAuthStore } from '../store/auth'
import { useFacilitiesStore } from '../store/facilities'
import { ERROR_KIND_LABEL, ERROR_LOG_TTL_DAYS, ERROR_LOG_PAGE_MAX, fetchErrorLogs } from '../utils/errorLog'

const authStore = useAuthStore()
const facilitiesStore = useFacilitiesStore()

const DAY_MS = 24 * 60 * 60 * 1000
// 최고관리자는 지금 보고 있는 시설로 시작한다 (전체는 고르면 시설마다 따로 조회해 합친다 — 규칙이 시설 조건 없는 조회를 막는다)
const filters = ref({ facility: authStore.isSuperadmin ? (authStore.activeFacilityId || '') : '', days: 7, kind: '', text: '' })
const loading = ref(false)
const hasSearched = ref(false)
const error = ref('')
const rows = ref([])
const searchedDays = ref(7)
const searchedAll = ref(false)

const showFacilityCol = computed(() => authStore.isSuperadmin && searchedAll.value)
const facilityName = (id) => facilitiesStore.list.find(f => f.id === id)?.name || id

// 종류·찾기는 받은 목록에서 거른다 (색인 추가 없이) — 바꾸면 다시 조회하지 않아도 바로 반영된다
const shown = computed(() => {
  const kind = filters.value.kind
  const text = filters.value.text.toLowerCase()
  return rows.value.filter(r =>
    (!kind || r.kind === kind) &&
    (!text || [r.where, r.code, r.message, r.fileName, r.docNo, r.email, r.route].some(v => String(v || '').toLowerCase().includes(text))))
})

const toMs = (v) => v?.toMillis ? v.toMillis() : (v?.seconds != null ? v.seconds * 1000 : NaN)
const pad = (n) => String(n).padStart(2, '0')
const formatTime = (v) => {
  const ms = toMs(v)
  if (!Number.isFinite(ms)) return '-'
  const d = new Date(ms)
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
const formatSize = (b) => b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1)}MB` : `${Math.max(1, Math.round(b / 1024))}KB`

const doSearch = async () => {
  loading.value = true
  hasSearched.value = true
  error.value = ''
  searchedDays.value = filters.value.days
  const sinceMs = Date.now() - filters.value.days * DAY_MS
  const all = authStore.isSuperadmin && !filters.value.facility
  searchedAll.value = all
  const facilityIds = authStore.isSuperadmin
    ? (all ? facilitiesStore.viewableList.map(f => f.id) : [filters.value.facility])
    : [authStore.activeFacilityId]
  try {
    const lists = await Promise.all(facilityIds.filter(Boolean).map(fid => fetchErrorLogs(db, { facilityId: fid, sinceMs })))
    rows.value = lists.flat()
      .map(r => ({ ...r, _facility: r.facilityId }))
      .sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0))
  } catch (e) {
    console.error(e)
    rows.value = []
    // 색인이 아직 만들어지지 않았으면 failed-precondition 이 난다 (배포 순서: 색인 → 규칙 → 화면)
    error.value = e?.code === 'failed-precondition'
      ? '오류 기록 조회 색인이 아직 준비되지 않았습니다. 잠시 뒤 다시 시도해 주세요. (관리자: firestore.indexes.json 배포 확인)'
      : e?.code === 'permission-denied'
        ? '오류 기록을 볼 권한이 없습니다. (관리자: 보안 규칙 배포 확인)'
        : '오류 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  } finally {
    loading.value = false
  }
}
</script>
