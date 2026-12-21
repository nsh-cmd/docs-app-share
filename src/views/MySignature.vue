<template>
  <div class="p-4 md:p-8 pb-20 max-w-2xl mx-auto">
    <header class="mb-6">
      <h1 class="text-2xl font-bold text-slate-900">내 서명</h1>
      <p class="text-sm text-slate-500 mt-1">결재한 문서를 인쇄할 때 결재란에 찍히는 이미지입니다.</p>
    </header>

    <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 md:p-6 space-y-5">

      <!-- 현재 등록 상태 -->
      <div>
        <p class="text-xs font-semibold text-slate-600 mb-2">현재 등록된 서명</p>
        <div class="border border-slate-200 rounded-xl bg-slate-50/60 p-4 flex items-center justify-center min-h-[120px]">
          <img v-if="currentImage" :src="currentImage" alt="등록된 서명" class="max-h-24 object-contain">
          <p v-else class="text-sm text-slate-400">아직 등록하지 않았습니다.</p>
        </div>
        <p v-if="updatedAt" class="text-[11px] text-slate-400 mt-1.5">마지막 등록: {{ formatWhen(updatedAt) }}</p>
      </div>

      <!-- 새 이미지 선택 -->
      <div class="border-t border-slate-100 pt-5">
        <p class="text-xs font-semibold text-slate-600 mb-2">{{ currentImage ? '다시 등록하기' : '서명 등록하기' }}</p>
        <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" @change="onPick"
          class="block w-full text-sm text-slate-600 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100">

        <!-- 고를 때 알아야 할 것 — 나중에 결재란에서 확인하면 늦다 -->
        <ul class="text-[11px] text-slate-500 mt-2.5 space-y-1 leading-relaxed list-disc list-inside">
          <li><strong>흰 종이에 서명해 사진을 찍거나 스캔</strong>한 이미지를 올리세요.</li>
          <li>배경은 <strong>흰색 그대로</strong> 찍힙니다. 투명 배경(PNG)이면 더 깔끔합니다.</li>
          <li>가로 400px로 자동 축소됩니다. 원본이 커도 괜찮습니다.</li>
        </ul>

        <!-- 미리보기: 저장 전에 실제로 어떻게 보일지 -->
        <div v-if="pendingImage" class="mt-4">
          <p class="text-xs font-semibold text-slate-600 mb-2">이렇게 저장됩니다</p>
          <div class="border border-indigo-200 rounded-xl bg-white p-4 flex items-center justify-center min-h-[120px]">
            <img :src="pendingImage" alt="새 서명 미리보기" class="max-h-24 object-contain">
          </div>
          <p class="text-[11px] text-slate-400 mt-1.5">약 {{ pendingSizeKb }}KB</p>
        </div>

        <p v-if="error" class="text-xs text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3 mt-3 leading-relaxed">{{ error }}</p>
        <p v-if="notice" class="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3 mt-3">{{ notice }}</p>
      </div>

      <div class="flex flex-wrap gap-2 border-t border-slate-100 pt-5">
        <button @click="save" :disabled="!pendingImage || saving"
          class="bg-indigo-600 text-white px-5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold hover:bg-indigo-700 transition shadow-sm disabled:opacity-50">
          {{ saving ? '저장 중...' : '저장' }}
        </button>
        <button v-if="currentImage" @click="removeSignature" :disabled="saving"
          class="bg-white border border-red-200 text-red-600 px-5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold hover:bg-red-50 transition disabled:opacity-50">
          등록 취소
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { db } from '../firebase/config'
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore'
import { useAuthStore } from '../store/auth'
import { shrinkToPng } from '../utils/image'
import { useDialog } from '../composables/useDialog'

const authStore = useAuthStore()
const { showConfirm } = useDialog()

const currentImage = ref('')
const updatedAt = ref(null)
const pendingImage = ref('')
const pendingSizeKb = ref(0)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const fileInput = ref(null)

// 규칙과 같은 한도. 화면에서만 줄이면 우회할 수 있어 규칙에도 같은 값이 있다 (firestore.rules signatures).
const MAX_CHARS = 300000
const MAX_WIDTH = 400

const myRef = () => doc(db, 'signatures', authStore.user.uid)

const load = async () => {
  try {
    const snap = await getDoc(myRef())
    if (snap.exists()) {
      currentImage.value = snap.data().image || ''
      updatedAt.value = snap.data().updatedAt || null
    }
  } catch (e) {
    error.value = '등록된 서명을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  }
}

const onPick = async (e) => {
  error.value = ''
  notice.value = ''
  pendingImage.value = ''
  const file = e.target.files?.[0]
  if (!file) return
  try {
    const dataUrl = await shrinkToPng(file, MAX_WIDTH)
    if (dataUrl.length >= MAX_CHARS) {
      error.value = '이미지가 너무 큽니다. 서명 부분만 잘라서 다시 올려 주세요.'
      return
    }
    pendingImage.value = dataUrl
    pendingSizeKb.value = Math.round(dataUrl.length / 1024)
  } catch (err) {
    error.value = err?.message || '이미지를 처리하지 못했습니다.'
  }
}

const save = async () => {
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await setDoc(myRef(), {
      facilityId: authStore.profile?.facilityId || '',
      name: authStore.profile?.name || '',
      image: pendingImage.value,
      updatedAt: new Date()
    })
    currentImage.value = pendingImage.value
    updatedAt.value = new Date()
    pendingImage.value = ''
    if (fileInput.value) fileInput.value.value = ''
    notice.value = '서명을 등록했습니다.'
  } catch (e) {
    // 저장 실패를 조용히 넘기면 "등록한 줄 알았는데 결재란이 비어 있는" 상황이 된다 (M46 과 같은 문제)
    error.value = '저장하지 못했습니다. 권한이 없거나 네트워크에 문제가 있을 수 있어요.'
  } finally {
    saving.value = false
  }
}

const removeSignature = async () => {
  if (!await showConfirm('서명 지우기', '등록한 서명을 지웁니다.\n\n앞으로 인쇄하는 문서의 결재란에 서명이 찍히지 않습니다.\n이미 인쇄한 문서에는 영향이 없습니다.')) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await deleteDoc(myRef())
    currentImage.value = ''
    updatedAt.value = null
    notice.value = '서명을 지웠습니다.'
  } catch (e) {
    error.value = '지우지 못했습니다. 잠시 후 다시 시도해 주세요.'
  } finally {
    saving.value = false
  }
}

const formatWhen = (v) => {
  const d = v?.toDate ? v.toDate() : new Date(v)
  return isNaN(d.getTime()) ? '-' : d.toLocaleString('ko-KR')
}

onMounted(load)
</script>
