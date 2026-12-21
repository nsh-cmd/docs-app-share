<template>
  <div class="p-4 md:p-8">
    <header class="mb-8 flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">사용자 관리</h1>
        <p class="text-sm text-gray-500 mt-1 hidden md:block">직원을 추가하고 역할을 설정하세요.</p>
      </div>
      <button @click="showAddModal = true" class="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700 transition shadow-sm shadow-blue-500/30">
        + 직원 추가
      </button>
    </header>

    <!-- 승인 대기 섹션 -->
    <div v-if="pendingUsers.length > 0" class="bg-amber-50 border border-amber-200 rounded-2xl overflow-hidden mb-6">
      <div class="px-6 py-4 border-b border-amber-200 flex items-center gap-2">
        <span class="text-amber-700 font-bold text-sm">🔔 승인 대기 ({{ pendingUsers.length }})</span>
        <span class="text-xs text-amber-600">가입 신청한 직원을 역할 지정 후 승인하세요.</span>
      </div>
      <div class="divide-y divide-amber-100">
        <div v-for="u in pendingUsers" :key="u.id" class="px-6 py-4 flex flex-col md:flex-row md:items-center gap-3">
          <div class="flex-1">
            <p class="text-sm font-bold text-gray-800">{{ u.name }}</p>
            <p class="text-xs text-gray-500">{{ u.email }}<span v-if="u.department"> · {{ u.department }}</span></p>
            <p class="text-[11px] text-amber-600 mt-0.5">신청일: {{ u.createdAt?.toDate ? u.createdAt.toDate().toLocaleDateString('ko-KR') : '-' }}</p>
          </div>
          <div class="flex items-center gap-2">
            <select v-model="pendingRoles[u.id]" class="border border-amber-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white">
              <option value="user">담당자</option>
              <option value="receiver">접수자</option>
              <option value="reviewer">검토자</option>
              <option value="admin">관리자</option>
            </select>
            <button @click="approveUser(u)" class="bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-emerald-700 transition whitespace-nowrap">✅ 승인</button>
            <button @click="rejectUser(u)" class="bg-red-100 text-red-700 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-red-200 transition whitespace-nowrap">❌ 거부</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 사용자 리스트 -->
    <div class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      <div v-if="loading" class="p-8 text-center text-gray-400">불러오는 중...</div>

      <template v-else-if="users.length > 0">
        <!-- 모바일 카드뷰 -->
        <div class="md:hidden divide-y divide-gray-50">
          <div v-for="user in users" :key="user.id" class="px-5 py-4">
            <div class="flex items-center justify-between mb-2">
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-full bg-gradient-to-tr from-indigo-100 to-blue-50 text-indigo-600 flex justify-center items-center font-bold text-sm border border-white shadow-sm">
                  {{ user.name ? user.name.charAt(0) : 'U' }}
                </div>
                <div>
                  <p class="text-[14px] font-bold text-slate-800">{{ user.name }}</p>
                  <p class="text-[12px] text-slate-400">{{ user.email }}</p>
                </div>
              </div>
              <span class="px-2 py-0.5 text-[11px] font-medium rounded-lg" :class="user.active ? 'text-green-700 bg-green-50' : 'text-gray-500 bg-gray-100'">
                {{ user.active ? '활성' : '비활성' }}
              </span>
            </div>
            <div class="flex items-center justify-between mt-2">
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 text-[11px] font-semibold rounded-lg" :class="roleClasses[user.role]">{{ roleLabels[user.role] }}</span>
                <span v-if="user.canReceive && user.role !== 'receiver'" class="px-2 py-0.5 text-[11px] font-semibold rounded-lg text-teal-700 bg-teal-50">+접수</span>
                <span v-if="isEffectivelyAbsent(user)" class="px-2 py-0.5 text-[11px] font-semibold rounded-lg text-orange-700 bg-orange-50" :title="`대리: ${user.delegateName || '미지정'}`">부재</span>
                <span v-if="user.department" class="text-[12px] text-slate-500">{{ user.department }}</span>
              </div>
              <div class="flex items-center gap-3">
                <button @click="openEditModal(user)" class="text-[12px] font-semibold text-blue-500 hover:text-blue-700 transition underline underline-offset-2">수정</button>
                <button @click="toggleActive(user)" class="text-[12px] font-semibold text-slate-500 hover:text-slate-900 transition underline underline-offset-2">
                  {{ user.active ? '비활성화' : '활성화' }}
                </button>
                <button @click="deleteUser(user)" class="text-[12px] font-semibold text-red-400 hover:text-red-600 transition underline underline-offset-2">삭제</button>
              </div>
            </div>
          </div>
        </div>

        <!-- 데스크톱 테이블 -->
        <table class="hidden md:table w-full text-left">
          <thead>
            <tr class="bg-gray-50 text-xs text-gray-500 border-b border-gray-100 uppercase tracking-wider">
              <th class="px-6 py-4 font-medium">이름</th>
              <th class="px-6 py-4 font-medium">이메일</th>
              <th class="px-6 py-4 font-medium">직급</th>
              <th class="px-6 py-4 font-medium">역할</th>
              <th class="px-6 py-4 font-medium">상태</th>
              <th class="px-6 py-4 font-medium">관리</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-50">
            <tr v-for="user in users" :key="user.id" class="hover:bg-blue-50/30 transition">
              <td class="px-6 py-4 text-sm font-semibold text-gray-800">{{ user.name }}</td>
              <td class="px-6 py-4 text-sm text-gray-500">{{ user.email }}</td>
              <td class="px-6 py-4 text-sm text-gray-500">{{ user.department || '-' }}</td>
              <td class="px-6 py-4">
                <div class="flex items-center gap-1.5">
                  <span class="px-2.5 py-1 text-xs font-semibold rounded-lg" :class="roleClasses[user.role]">
                    {{ roleLabels[user.role] }}
                  </span>
                  <span v-if="user.canReceive && user.role !== 'receiver'" class="px-2 py-0.5 text-xs font-semibold rounded-lg text-teal-700 bg-teal-50">+접수</span>
                  <span v-if="isEffectivelyAbsent(user)" class="px-2 py-0.5 text-xs font-semibold rounded-lg text-orange-700 bg-orange-50" :title="`대리: ${user.delegateName || '미지정'}`">부재</span>
                </div>
              </td>
              <td class="px-6 py-4">
                <span class="px-2.5 py-1 text-xs font-medium rounded-lg" :class="user.active ? 'text-green-700 bg-green-50' : 'text-gray-500 bg-gray-100'">
                  {{ user.active ? '활성' : '비활성' }}
                </span>
              </td>
              <td class="px-6 py-4">
                <div class="flex items-center gap-3">
                  <button @click="openEditModal(user)" class="text-xs font-semibold text-blue-500 hover:text-blue-700 transition underline underline-offset-2">수정</button>
                  <button @click="toggleActive(user)" class="text-xs font-semibold text-gray-500 hover:text-gray-900 transition underline underline-offset-2">
                    {{ user.active ? '비활성화' : '활성화' }}
                  </button>
                  <button @click="deleteUser(user)" class="text-xs font-semibold text-red-400 hover:text-red-600 transition underline underline-offset-2">삭제</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </template>

      <div v-else class="p-8 text-center text-gray-400">등록된 사용자가 없습니다.</div>
    </div>

    <!-- 커스텀 다이얼로그 -->
    <div v-if="dialog.show" class="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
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

    <!-- 수정 모달 -->
    <div v-if="showEditModal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
        <div class="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <h3 class="font-bold text-gray-800">직원 정보 수정</h3>
          <button @click="showEditModal = false" class="text-gray-400 hover:text-gray-600 transition">✕</button>
        </div>
        <form @submit.prevent="saveEdit" class="p-6 space-y-4">
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">이름 *</label>
            <input v-model="editForm.name" required class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="홍길동">
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">부서</label>
              <select v-model="editForm.department" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">선택하세요</option>
                <!-- 목록에 없는 기존 값(자유 입력 시절)도 보여준다 — 안 그러면 저장할 때 조용히 지워진다 -->
                <option v-if="editForm.department && !departmentNames.includes(editForm.department)" :value="editForm.department">{{ editForm.department }} (목록에 없음)</option>
                <option v-for="d in departmentNames" :key="d" :value="d">{{ d }}</option>
              </select>
              <p v-if="departmentNames.length === 0" class="text-[11px] text-amber-600 mt-1">설정 &gt; 부서 관리에서 부서를 먼저 등록하세요.</p>
            </div>
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">역할 *</label>
              <select v-model="editForm.role" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="user">담당자</option>
                <option value="receiver">접수자</option>
                <option value="reviewer">검토자</option>
                <option value="admin">관리자</option>
              </select>
            </div>
          </div>
          <!-- 역할 '접수자'는 담당자로 배정받을 수 없다 — 화면에 안 적혀 있어 관리자가 겪고 나서야 알던 부분 -->
          <div v-if="editForm.role === 'receiver'" class="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-800 leading-relaxed">
            ⚠️ <b class="font-semibold">'접수자'는 문서를 배정받을 수 없습니다.</b> 접수만 담당합니다.<br>
            이 사람이 <b class="font-semibold">담당 업무도 맡는다면</b> 역할을 <b class="font-semibold">'담당자'(또는 '검토자')</b>로 두고,
            아래 <b class="font-semibold">'접수 권한 추가 부여'</b>를 켜세요.
          </div>
          <!-- 접수 권한 추가 (접수자 역할이 아닌 경우에만 표시) -->
          <div v-if="editForm.role !== 'receiver'" class="items-start gap-3 bg-teal-50 border border-teal-100 rounded-xl px-4 py-3 flex">
            <input type="checkbox" id="canReceive" v-model="editForm.canReceive" class="w-4 h-4 mt-0.5 accent-teal-600 cursor-pointer shrink-0">
            <label for="canReceive" class="text-sm text-teal-800 font-medium cursor-pointer select-none">
              📥 접수 권한 추가 부여
              <span class="block text-xs text-teal-700 font-normal mt-0.5 leading-relaxed">
                이 사람이 <b class="font-semibold">문서를 배정받으면서 접수도</b> 하는 경우 켜세요.
                역할을 '접수자'로 두면 접수는 하지만 <b class="font-semibold">담당자로 배정받을 수 없습니다.</b>
              </span>
            </label>
          </div>
          <!-- 부재 설정 + 대리 결재자 (검토자·관리자만 — 결재 단계에 들어갈 수 있는 역할) -->
          <div v-if="['reviewer', 'admin'].includes(editForm.role)" class="bg-orange-50 border border-orange-100 rounded-xl px-4 py-3 space-y-2.5">
            <div class="flex items-center gap-3">
              <input type="checkbox" id="isAbsent" v-model="editForm.isAbsent" class="w-4 h-4 accent-orange-500 cursor-pointer">
              <label for="isAbsent" class="text-sm text-orange-800 font-medium cursor-pointer select-none">
                🏖️ 부재 중 <span class="text-xs text-orange-600 font-normal">(휴가·출장 등 — 대리 결재자가 대결 가능)</span>
              </label>
            </div>
            <div v-if="editForm.isAbsent" class="space-y-2.5">
              <div>
                <label class="text-xs font-semibold text-orange-700 block mb-1">대리 결재자 *</label>
                <select v-model="editForm.delegateEmail" class="w-full border border-orange-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                  <option value="">-- 대리 결재자를 선택하세요 --</option>
                  <option v-for="u in delegateCandidates" :key="u.email" :value="u.email">{{ u.name }} ({{ u.department || roleLabels[u.role] }})</option>
                </select>
                <p class="text-[11px] text-orange-500 mt-1">검토자·관리자 역할만 지정할 수 있습니다. 대결 시 이력에 대결자가 기록됩니다.</p>
              </div>
              <div>
                <label class="text-xs font-semibold text-orange-700 block mb-1">부재 종료일 <span class="font-normal text-orange-400">(선택 — 비워두면 무기한, 해제 전까지 부재 유지)</span></label>
                <input type="date" v-model="editForm.absentUntil" :min="todayStr" class="w-full border border-orange-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                <p class="text-[11px] text-orange-500 mt-1">종료일이 지나면 별도 조작 없이 자동으로 부재가 해제됩니다.</p>
              </div>
            </div>
          </div>
          <div class="pt-2 flex gap-3">
            <button type="button" @click="showEditModal = false" class="flex-1 border border-gray-200 text-gray-600 rounded-xl py-2.5 text-sm font-semibold hover:bg-gray-50 transition">취소</button>
            <button type="submit" class="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-semibold hover:bg-blue-700 transition shadow-sm" :disabled="editSubmitting">
              {{ editSubmitting ? '저장 중...' : '저장하기' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- 추가 모달 -->
    <div v-if="showAddModal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
        <div class="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <h3 class="font-bold text-gray-800">새 직원 추가</h3>
          <button @click="showAddModal = false" class="text-gray-400 hover:text-gray-600 transition">✕</button>
        </div>
        <form @submit.prevent="addUser" class="p-6 space-y-4">
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">이름 *</label>
            <input v-model="form.name" required class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="홍길동">
          </div>
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">이메일 *</label>
            <input v-model="form.email" type="email" required class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="user@example.org">
          </div>
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">비밀번호 *</label>
            <input v-model="form.password" type="text" required class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="비밀번호 설정">
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">부서</label>
              <select v-model="form.department" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">선택하세요</option>
                <option v-for="d in departmentNames" :key="d" :value="d">{{ d }}</option>
              </select>
              <p v-if="departmentNames.length === 0" class="text-[11px] text-amber-600 mt-1">설정 &gt; 부서 관리에서 부서를 먼저 등록하세요.</p>
            </div>
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">역할 *</label>
              <select v-model="form.role" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="user">담당자</option>
                <option value="receiver">접수자</option>
                <option value="reviewer">검토자</option>
                <option value="admin">관리자</option>
              </select>
            </div>
          </div>
          <p class="text-xs text-amber-600 bg-amber-50 rounded-lg p-3 leading-relaxed border border-amber-200/60">
            ⚠️ 이메일/패스워드로 계정이 즉시 생성됩니다. 직원은 해당 정보로 로그인할 수 있습니다.
          </p>
          <div class="pt-2 flex gap-3">
            <button type="button" @click="showAddModal = false" class="flex-1 border border-gray-200 text-gray-600 rounded-xl py-2.5 text-sm font-semibold hover:bg-gray-50 transition">취소</button>
            <button type="submit" class="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-semibold hover:bg-blue-700 transition shadow-sm" :disabled="submitting">
              {{ submitting ? '저장 중...' : '저장하기' }}
            </button>
          </div>
          <p v-if="errorMsg" class="text-xs text-red-500 text-center">{{ errorMsg }}</p>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { db } from '../firebase/config'
import { collection, getDocs, getDoc, query, where, doc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore'
import { useAuthStore } from '../store/auth'
import { settingsDocRef } from '../utils/facility'
import { isEffectivelyAbsent } from '../utils/docUtils'
import { localDateStr } from '../utils/kstDate'

const authStore = useAuthStore()
const users = ref([])
const loading = ref(true)

// 승인 대기 사용자 (자가 가입 신청 — role === 'pending'만)
const pendingUsers = computed(() =>
  users.value.filter(u => u.role === 'pending')
)
// 승인 대기 사용자별 선택 역할 (userId → role)
const pendingRoles = ref({})
const showAddModal = ref(false)
const submitting = ref(false)

// 수정 모달
const showEditModal = ref(false)
const editSubmitting = ref(false)
const editForm = ref({ id: '', name: '', department: '', role: 'user', canReceive: false, isAbsent: false, delegateEmail: '', absentUntil: '' })

// YYYY-MM-DD (date input min 속성용, 과거 날짜 선택 방지)
// ER-029 — 로컬(한국) 날짜. toISOString 은 UTC 라 00~09시에는 어제가 되어 어제를 종료일로 고를 수 있었다.
const todayStr = localDateStr()

const openEditModal = (user) => {
  editForm.value = {
    id: user.id, name: user.name, department: user.department || '', role: user.role,
    canReceive: user.canReceive || false,
    isAbsent: user.isAbsent || false,
    delegateEmail: user.delegateEmail || '',
    absentUntil: user.absentUntil || ''
  }
  showEditModal.value = true
}

// 대리 결재자 후보: 검토자·관리자·중앙관리자 역할 + 활성 + 본인 제외 (규칙상 문서 접근 가능한 역할만)
const delegateCandidates = computed(() =>
  users.value.filter(u =>
    ['reviewer', 'admin', 'superadmin'].includes(u.role) && u.active && u.id !== editForm.value.id
  )
)

const saveEdit = async () => {
  // 부재 설정 검증: 부재인데 대리인 미지정 또는 자기 자신 지정 차단
  const isDelegatableRole = ['reviewer', 'admin'].includes(editForm.value.role)
  const absent = isDelegatableRole && editForm.value.isAbsent
  if (absent && !editForm.value.delegateEmail) {
    await showAlert('입력 확인', '부재 중으로 설정하려면 대리 결재자를 지정해야 합니다.', 'error')
    return
  }
  const delegateUser = absent ? users.value.find(u => u.email === editForm.value.delegateEmail) : null
  if (absent && delegateUser?.id === editForm.value.id) {
    await showAlert('입력 확인', '자기 자신을 대리 결재자로 지정할 수 없습니다.', 'error')
    return
  }
  if (absent && !delegateUser) {
    await showAlert('입력 확인', '대리 결재자를 찾을 수 없습니다. 다시 선택해주세요.', 'error')
    return
  }

  editSubmitting.value = true
  try {
    const isReceiver = editForm.value.role === 'receiver'
    await updateDoc(doc(db, 'users', editForm.value.id), {
      name: editForm.value.name,
      department: editForm.value.department,
      role: editForm.value.role,
      canReceive: isReceiver ? false : (editForm.value.canReceive || false),
      isAbsent: absent,
      delegateEmail: absent ? delegateUser.email : '',
      delegateName: absent ? delegateUser.name : '',
      absentUntil: absent ? (editForm.value.absentUntil || '') : ''
    })
    showEditModal.value = false
    await loadUsers()
  } catch(e) {
    await showAlert('오류', '수정 중 오류가 발생했습니다.', 'error')
  } finally {
    editSubmitting.value = false
  }
}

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
const errorMsg = ref('')

const form = ref({
  name: '', email: '', password: '', department: '', role: 'user'
})

const roleLabels = { superadmin: '중앙관리자', admin: '관리자', receiver: '접수자', reviewer: '검토자', user: '담당자' }
const roleClasses = {
  superadmin: 'bg-indigo-100 text-indigo-700',
  admin: 'bg-red-100 text-red-700',
  receiver: 'bg-blue-100 text-blue-700',
  reviewer: 'bg-purple-100 text-purple-700',
  user: 'bg-gray-100 text-gray-700'
}

const loadUsers = async () => {
  loading.value = true
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', authStore.activeFacilityId)))
    users.value = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    // 승인 대기 사용자 역할 초기값 설정
    users.value.filter(u => u.role === 'pending' || !u.active).forEach(u => {
      if (!pendingRoles.value[u.id]) pendingRoles.value[u.id] = 'user'
    })
  } catch(e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

const approveUser = async (u) => {
  const role = pendingRoles.value[u.id] || 'user'
  const confirmed = await showConfirm('가입 승인', `${u.name}(${u.email})을 [${roleLabels[role]}] 역할로 승인하시겠습니까?`)
  if (!confirmed) return
  try {
    await updateDoc(doc(db, 'users', u.id), { role, active: true, facilityId: u.facilityId || authStore.activeFacilityId })
    await loadUsers()
    await showAlert('승인 완료', `${u.name} 계정이 승인되었습니다.`, 'success')
  } catch(e) {
    await showAlert('오류', '승인 처리 중 오류가 발생했습니다.', 'error')
  }
}

const rejectUser = async (u) => {
  const confirmed = await showConfirm('가입 거부', `${u.name}(${u.email})의 가입 신청을 거부하시겠습니까?\n\n거부 시 사용자 정보가 삭제됩니다.`)
  if (!confirmed) return
  try {
    await deleteDoc(doc(db, 'users', u.id))
    delete pendingRoles.value[u.id]
    await loadUsers()
  } catch(e) {
    await showAlert('오류', '거부 처리 중 오류가 발생했습니다.', 'error')
  }
}

const addUser = async () => {
  submitting.value = true
  errorMsg.value = ''
  try {
    const apiKey = import.meta.env.VITE_FIREBASE_API_KEY
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: form.value.email, password: form.value.password, returnSecureToken: false })
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error?.message || '계정 생성 실패')

    await setDoc(doc(db, 'users', data.localId), {
      email: form.value.email,
      name: form.value.name,
      department: form.value.department,
      role: form.value.role,
      active: true,
      facilityId: authStore.activeFacilityId,
      createdAt: new Date()
    })

    showAddModal.value = false
    form.value = { name: '', email: '', password: '', department: '', role: 'user' }
    await loadUsers()
  } catch(e) {
    console.error(e)
    errorMsg.value = e.message
  } finally {
    submitting.value = false
  }
}

const deleteUser = async (user) => {
  const confirmed = await showConfirm('계정 삭제', `${user.name}(${user.email}) 계정을 삭제하시겠습니까?\n\n삭제 후 복구할 수 없습니다.`)
  if (!confirmed) return
  try {
    await deleteDoc(doc(db, 'users', user.id))
    await loadUsers()
  } catch(e) {
    await showAlert('오류', '삭제 중 오류가 발생했습니다.', 'error')
  }
}

const toggleActive = async (user) => {
  const confirmed = await showConfirm('계정 상태 변경', `${user.name}의 계정을 ${user.active ? '비활성화' : '활성화'} 하시겠습니까?`)
  if (!confirmed) return
  try {
    const ref = doc(db, 'users', user.id)
    await updateDoc(ref, { active: !user.active })
    user.active = !user.active
  } catch(e) {
    await showAlert('오류', '처리 중 오류가 발생했습니다.', 'error')
  }
}

// ── 부서 목록 (R044) ──
// 자유 입력이던 부서를 시설 설정의 목록에서 고르게 한다.
// 오타로 부서명이 갈리면 부서별 결재선이 조용히 안 붙기 때문이다.
// 비활성 부서는 새로 고를 수 없지만, 이미 그 부서인 직원은 화면에서 그대로 유지된다.
const departmentNames = ref([])
const loadDepartments = async () => {
  try {
    const snap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'departments'))
    if (snap.exists() && Array.isArray(snap.data().items)) {
      departmentNames.value = snap.data().items.filter(d => d.active).map(d => d.name)
    }
  } catch (e) {
    console.error('부서 목록 로드 실패:', e)
  }
}

onMounted(() => {
  loadUsers()
  loadDepartments()
})
</script>
