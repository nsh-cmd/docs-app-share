<template>
  <div class="space-y-6">
    <!-- 수신처·참조 (R055) — 공문은 받는 곳이 여러 곳인 것이 기본이다 -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
      <div>
        <label class="text-xs font-semibold text-slate-600 block mb-1">수신 <span class="text-red-500">*</span>
          <span class="font-normal text-slate-400">— 받는 기관, 여러 곳 가능</span></label>
        <div class="flex gap-2">
          <input
            v-model="recipientInput"
            @keydown.enter.prevent="addRecipient"
            list="addr-book"
            class="flex-1 min-w-0 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
            placeholder="예: 광주광역시장 — 입력 후 Enter 또는 추가">
          <!-- R073 — 시설 공용 주소록: 발송 확정된 수신처가 자동 적립되어 자동완성으로 뜬다 -->
          <datalist id="addr-book">
            <option v-for="a in addressBook" :key="a" :value="a"></option>
          </datalist>
          <button type="button" @click="addRecipient"
            class="shrink-0 px-4 min-h-[44px] rounded-xl text-sm font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 transition">추가</button>
        </div>
        <div v-if="recipients.length" class="flex flex-wrap gap-1.5 mt-2">
          <span v-for="(r, i) in recipients" :key="i"
            class="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 text-xs font-semibold px-2.5 py-1.5 rounded-lg">
            {{ r }}
            <button type="button" @click="removeRecipient(i)" class="text-indigo-400 hover:text-red-600 font-bold px-1" title="삭제">✕</button>
          </span>
        </div>
        <p v-if="errors.recipients" class="text-red-500 text-xs mt-1">{{ errors.recipients }}</p>
      </div>
      <div>
        <label class="text-xs font-semibold text-slate-600 block mb-1">참조
          <span class="font-normal text-slate-400">— 함께 받아볼 곳 (선택)</span></label>
        <div class="flex gap-2">
          <input
            v-model="refInput"
            @keydown.enter.prevent="addRef"
            list="addr-book"
            class="flex-1 min-w-0 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
            placeholder="예: ○○구청 복지과">
          <button type="button" @click="addRef"
            class="shrink-0 px-4 min-h-[44px] rounded-xl text-sm font-semibold bg-slate-50 text-slate-600 hover:bg-slate-100 transition">추가</button>
        </div>
        <div v-if="refs.length" class="flex flex-wrap gap-1.5 mt-2">
          <span v-for="(r, i) in refs" :key="i"
            class="inline-flex items-center gap-1 bg-slate-100 text-slate-600 text-xs font-semibold px-2.5 py-1.5 rounded-lg">
            {{ r }}
            <button type="button" @click="removeRef(i)" class="text-slate-400 hover:text-red-600 font-bold px-1" title="삭제">✕</button>
          </span>
        </div>
      </div>
    </div>

    <!-- 제목·시행일 -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
      <div>
        <label class="text-xs font-semibold text-slate-600 block mb-1">문서 제목 <span class="text-red-500">*</span></label>
        <input
          :value="modelValue.title || ''"
          @input="set('title', $event.target.value)"
          @blur="touched.title = true"
          class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
          placeholder="문서 제목을 입력하세요">
        <p v-if="errors.title" class="text-red-500 text-xs mt-1">{{ errors.title }}</p>
      </div>
      <div>
        <label class="text-xs font-semibold text-slate-600 block mb-1">시행일 <span class="text-red-500">*</span></label>
        <input
          type="date"
          :value="modelValue.effectiveDate || ''"
          @input="set('effectiveDate', $event.target.value)"
          @blur="touched.effectiveDate = true"
          class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
        <p v-if="errors.effectiveDate" class="text-red-500 text-xs mt-1">{{ errors.effectiveDate }}</p>
      </div>
    </div>

    <!-- 발송 방법 (작성 단계에서 정한다). 여기 값은 **예정**(plannedSendMethod)이고,
         실제 기록(sendMethod)은 완결 후 발송 확정 패널에서 이 값을 미리 고른 채 다시 확인한다. 목록은 SEND_METHODS 단일 원천. -->
    <div>
      <label class="text-xs font-semibold text-slate-600 block mb-1">발송 방법 <span class="text-red-500">*</span>
        <span class="font-normal text-slate-400">— 발송 확정 때 바꿀 수 있어요</span></label>
      <div class="grid grid-cols-2 md:grid-cols-3 gap-2">
        <label v-for="m in SEND_METHODS" :key="m.value"
          class="flex items-center gap-2 cursor-pointer select-none border rounded-xl px-3 py-2.5 min-h-[44px] transition"
          :class="(modelValue.plannedSendMethod || '') === m.value ? 'border-blue-400 bg-blue-50/60' : 'border-slate-200 hover:bg-slate-50'">
          <input type="radio" :checked="(modelValue.plannedSendMethod || '') === m.value" :value="m.value"
            @change="set('plannedSendMethod', m.value)" class="w-4 h-4 text-blue-600 focus:ring-blue-500">
          <span class="text-[13px] font-semibold text-slate-700">{{ m.label }}</span>
        </label>
      </div>
    </div>

    <div>
      <label class="text-xs font-semibold text-slate-600 block mb-1">본문 <span class="text-red-500">*</span></label>
      <RichEditor :model-value="modelValue.body || ''" @update:model-value="onBody" />
      <p v-if="errors.body" class="text-red-500 text-xs mt-1">{{ errors.body }}</p>
      <p class="text-[11px] text-slate-400 mt-1">완결되면 공문서 양식으로 인쇄되고, 발송 전 미리보기에서 시설 직인이 찍힌 모습을 확인합니다.</p>
    </div>

    <!-- 붙임 파일 (배치 ⑤ — R057): 상신 시 드라이브 `발송/{기안번호}/`로 실제 업로드된다.
         파일 실체(File)는 브라우저 메모리에만 있어 임시저장에 남지 않는다 — 상신 전에 화면을
         떠나면 다시 선택해야 한다 (안내 문구로 명시). 이미 올라간 붙임(회수·반려 후 복원)은 '업로드됨 ✓'으로
         이 목록에 함께 보인다 (ER-013 — 안 보여서 다시 올려 중복이 생겼다). 여기서 삭제하면 문서 기록에서 빠진다. -->
    <AttachmentPicker :model-value="attachments" @update:model-value="v => set('attachments', v)" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import RichEditor from './RichEditor.vue'
import AttachmentPicker from './AttachmentPicker.vue'
import { isBlankHtml } from '../../utils/sanitizeHtml'
import { getDoc } from 'firebase/firestore'
import { settingsDocRef } from '../../utils/facility'
import { useAuthStore } from '../../store/auth'
import { SEND_METHODS } from '../../utils/docTypes'

const props = defineProps({
  modelValue: { type: Object, default: () => ({}) }
})
const emit = defineEmits(['update:modelValue'])

const touched = ref({})
const recipientInput = ref('')
const refInput = ref('')

// R073 — 수신처 공용 주소록 (발송 확정 때 Print.vue가 적립한 것). 실패해도 입력은 정상.
const authStore = useAuthStore()
const addressBook = ref([])
onMounted(async () => {
  try {
    const snap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'addressBook'))
    if (snap.exists() && Array.isArray(snap.data().items)) {
      addressBook.value = [...snap.data().items].sort((a, b) => String(a).localeCompare(String(b), 'ko'))
    }
  } catch (e) {}
})

// 부모 객체를 직접 바꾸지 않는다 — 항상 사본을 만들어 emit 한다 (DraftForm 과 동일 규약).
const set = (key, value) => emit('update:modelValue', { ...props.modelValue, [key]: value })
const onBody = (html) => { touched.value.body = true; set('body', html) }

const recipients = computed(() => props.modelValue.recipients || [])
const refs = computed(() => props.modelValue.refs || [])
const attachments = computed(() => props.modelValue.attachments || [])

const addRecipient = () => {
  const v = recipientInput.value.trim()
  if (!v) return
  touched.value.recipients = true
  if (!recipients.value.includes(v)) set('recipients', [...recipients.value, v])
  recipientInput.value = ''
}
const removeRecipient = (i) => { touched.value.recipients = true; set('recipients', recipients.value.filter((_, x) => x !== i)) }
const addRef = () => {
  const v = refInput.value.trim()
  if (!v) return
  if (!refs.value.includes(v)) set('refs', [...refs.value, v])
  refInput.value = ''
}
const removeRef = (i) => set('refs', refs.value.filter((_, x) => x !== i))

const errors = computed(() => ({
  title: touched.value.title && !(props.modelValue.title || '').trim() ? '문서 제목을 입력해 주세요.' : '',
  effectiveDate: touched.value.effectiveDate && !props.modelValue.effectiveDate ? '시행일을 선택해 주세요.' : '',
  body: touched.value.body && isBlankHtml(props.modelValue.body) ? '본문을 입력해 주세요.' : '',
  recipients: touched.value.recipients && recipients.value.length === 0 ? '수신처를 1곳 이상 추가해 주세요.' : ''
}))
</script>
