<template>
  <div class="p-4 md:p-8 pb-20 max-w-4xl mx-auto">
    <header class="mb-6 md:mb-8 flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">시설 관리</h1>
        <p class="text-sm text-gray-500 mt-1">중앙관리자 전용 — 시설을 추가·관리합니다.</p>
      </div>
      <button @click="openAdd" class="bg-indigo-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition shadow-sm">+ 시설 추가</button>
    </header>

    <div v-if="loading" class="text-center py-10 text-gray-400">불러오는 중...</div>

    <div v-else class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      <table class="w-full text-left">
        <thead>
          <tr class="bg-gray-50 text-xs text-gray-500 border-b border-gray-100 uppercase tracking-wider">
            <th class="px-6 py-4 font-medium">시설명</th>
            <th class="px-6 py-4 font-medium">유형</th>
            <th class="px-6 py-4 font-medium">시설 ID</th>
            <th class="px-6 py-4 font-medium">상태</th>
            <th class="px-6 py-4 font-medium">관리</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-50">
          <tr v-for="f in facilities" :key="f.id" class="hover:bg-indigo-50/30 transition">
            <td class="px-6 py-4 text-sm font-semibold text-gray-800">
              {{ f.name }}
              <span v-if="f.id === authStore.activeFacilityId" class="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 border border-indigo-200">현재</span>
              <span v-if="(f.kind || 'internal') === 'partner'" class="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300">제휴기관</span>
            </td>
            <td class="px-6 py-4 text-sm text-gray-500">{{ f.type || '-' }}</td>
            <td class="px-6 py-4 text-xs font-mono text-gray-400">{{ f.id }}</td>
            <td class="px-6 py-4">
              <span class="px-2.5 py-1 text-xs font-medium rounded-lg" :class="f.active !== false ? 'text-green-700 bg-green-50' : 'text-gray-500 bg-gray-100'">
                {{ f.active !== false ? '활성' : '비활성' }}
              </span>
            </td>
            <td class="px-6 py-4">
              <div class="flex items-center gap-3">
                <button @click="switchTo(f.id)" class="text-xs font-semibold text-indigo-500 hover:text-indigo-700 transition underline underline-offset-2">이 시설 보기</button>
                <button @click="openEdit(f)" class="text-xs font-semibold text-slate-500 hover:text-slate-900 transition underline underline-offset-2">수정</button>
                <button @click="toggleActive(f)" class="text-xs font-semibold text-gray-500 hover:text-gray-900 transition underline underline-offset-2">
                  {{ f.active !== false ? '비활성화' : '활성화' }}
                </button>
              </div>
            </td>
          </tr>
          <tr v-if="facilities.length === 0"><td colspan="5" class="px-6 py-10 text-center text-gray-400 text-sm">등록된 시설이 없습니다.</td></tr>
        </tbody>
      </table>
    </div>

    <!-- 추가·수정 모달 -->
    <div v-if="showForm" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <h3 class="font-bold text-gray-800">{{ editingId ? '시설 수정' : '새 시설 추가' }}</h3>
          <button @click="closeForm" class="text-gray-400 hover:text-gray-600 transition">✕</button>
        </div>
        <form @submit.prevent="submitFacility" class="p-6 space-y-4">
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">시설명 *</label>
            <input v-model="form.name" required class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="예: 이음센터">
          </div>
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">시설 ID * <span class="font-normal text-gray-400">(영문·숫자, 변경 불가)</span></label>
            <input v-model="form.id" required :disabled="!!editingId" pattern="[a-z0-9_-]+" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-50 disabled:text-gray-400" placeholder="예: yesi">
            <p class="text-[11px] text-gray-400 mt-1">문서 접수번호 접두어로 사용됩니다 (예: yesi_20260701-001).</p>
          </div>
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">시설 유형</label>
            <select v-model="form.type" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
              <option value="">선택하세요</option>
              <option value="장애인거주시설">장애인거주시설</option>
              <option value="노인요양시설">노인요양시설</option>
              <option value="아동복지시설">아동복지시설</option>
              <option value="사회복지관">사회복지관</option>
              <option value="기타">기타</option>
            </select>
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-600 block mb-1">시설 구분</label>
            <div class="flex gap-2">
              <label class="flex-1 flex items-center gap-2 border rounded-xl px-3 py-2 text-sm cursor-pointer transition"
                     :class="form.kind === 'internal' ? 'border-indigo-400 bg-indigo-50/40' : 'border-slate-200'">
                <input type="radio" value="internal" v-model="form.kind" class="accent-indigo-600">
                <span class="text-slate-700">우리 법인 시설</span>
              </label>
              <label class="flex-1 flex items-center gap-2 border rounded-xl px-3 py-2 text-sm cursor-pointer transition"
                     :class="form.kind === 'partner' ? 'border-indigo-400 bg-indigo-50/40' : 'border-slate-200'">
                <input type="radio" value="partner" v-model="form.kind" class="accent-indigo-600">
                <span class="text-slate-700">제휴기관</span>
              </label>
            </div>
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-600 block mb-1">구글 Workspace 도메인</label>
            <input v-model="form.allowedDomains" class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="예: example.org">
            <p class="text-[11px] text-slate-400 mt-1">쉼표로 구분. 예: example.org — 지금은 저장만 하고 로그인에는 쓰이지 않습니다.</p>
          </div>
          <p v-if="errorMsg" class="text-xs text-red-500">{{ errorMsg }}</p>
          <div class="pt-2 flex gap-3">
            <button type="button" @click="closeForm" class="flex-1 border border-gray-200 text-gray-600 rounded-xl py-2.5 text-sm font-semibold hover:bg-gray-50 transition">취소</button>
            <button type="submit" :disabled="submitting" class="flex-1 bg-indigo-600 text-white rounded-xl py-2.5 text-sm font-semibold hover:bg-indigo-700 transition shadow-sm disabled:opacity-50">
              {{ submitting ? (editingId ? '저장 중...' : '생성 중...') : (editingId ? '저장' : '시설 생성') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- 커스텀 다이얼로그 -->
    <div v-if="dialog.show" class="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div class="p-6">
          <div class="flex items-center gap-3 mb-4">
            <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-blue-100 text-blue-600">
              <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </div>
            <h3 class="text-lg font-bold text-slate-900">{{ dialog.title }}</h3>
          </div>
          <p class="text-sm text-slate-600 mb-6 leading-relaxed whitespace-pre-line">{{ dialog.message }}</p>
          <div class="flex justify-end gap-2">
            <button @click="dialog.onCancel" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition">취소</button>
            <button @click="dialog.onConfirm" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition shadow-sm">확인</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useAuthStore } from '../store/auth'
import { useFacilitiesStore } from '../store/facilities'

const authStore = useAuthStore()
const facilitiesStore = useFacilitiesStore()

const loading = ref(true)
const showForm = ref(false)
const editingId = ref(null)
const submitting = ref(false)
const errorMsg = ref('')
const form = ref({ id: '', name: '', type: '', kind: 'internal', allowedDomains: '' })

// ── 커스텀 다이얼로그 ──
const dialog = ref({ show: false, title: '', message: '', onConfirm: () => {}, onCancel: () => {} })
const showConfirm = (title, message) => new Promise((resolve) => {
  dialog.value = { show: true, title, message,
    onConfirm: () => { dialog.value.show = false; resolve(true) },
    onCancel: () => { dialog.value.show = false; resolve(false) }
  }
})

const facilities = computed(() => facilitiesStore.list)

onMounted(async () => {
  await facilitiesStore.loadFacilities()
  loading.value = false
})

// '@example.org, EXAMPLE.ORG ,' → ['example.org']
const parseDomains = (raw) => [...new Set(
  (raw || '').split(',').map(s => s.trim().replace(/^@+/, '').toLowerCase()).filter(Boolean)
)]

const openAdd = () => {
  editingId.value = null
  errorMsg.value = ''
  form.value = { id: '', name: '', type: '', kind: 'internal', allowedDomains: '' }
  showForm.value = true
}

const openEdit = (f) => {
  editingId.value = f.id
  errorMsg.value = ''
  form.value = {
    id: f.id,
    name: f.name || '',
    type: f.type || '',
    kind: f.kind || 'internal',
    allowedDomains: (f.allowedDomains || []).join(', ')
  }
  showForm.value = true
}

const closeForm = () => {
  showForm.value = false
  editingId.value = null
}

const submitFacility = async () => {
  errorMsg.value = ''
  if (form.value.kind === 'partner') {
    const confirmed = await showConfirm('제휴기관 지정', '제휴기관으로 지정하면 중앙관리자 화면에서 이 시설의 문서가 보이지 않습니다. 계속할까요?')
    if (!confirmed) return
  }
  submitting.value = true
  try {
    const payload = {
      name: form.value.name.trim(),
      type: form.value.type,
      kind: form.value.kind,
      allowedDomains: parseDomains(form.value.allowedDomains)
    }
    if (editingId.value) {
      await facilitiesStore.updateFacility(editingId.value, payload)
    } else {
      const id = form.value.id.trim().toLowerCase()
      if (!/^[a-z0-9_-]+$/.test(id)) throw new Error('시설 ID는 영문 소문자·숫자·_·-만 가능합니다.')
      if (facilitiesStore.byId(id)) throw new Error('이미 존재하는 시설 ID입니다.')
      await facilitiesStore.createFacility(id, payload)
    }
    closeForm()
  } catch (e) {
    errorMsg.value = e.message
  } finally {
    submitting.value = false
  }
}

const toggleActive = async (f) => {
  await facilitiesStore.updateFacility(f.id, { active: f.active === false })
}

const switchTo = (fid) => {
  authStore.setActiveFacility(fid)
  window.location.reload()
}
</script>
