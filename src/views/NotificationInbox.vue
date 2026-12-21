<template>
  <div class="p-4 md:p-8 pb-20 max-w-3xl">
    <header class="mb-6 flex items-center gap-3">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">🔔 알림함</h1>
        <p class="text-sm text-gray-500 mt-1">최근 15일의 알림이 보관됩니다. 푸시를 꺼 두었어도 여기에는 남습니다.</p>
      </div>
      <button v-if="unreadCount > 0" @click="markAllRead" :disabled="isWorking"
        class="ml-auto shrink-0 text-[13px] font-semibold text-indigo-600 border border-indigo-200 bg-indigo-50 rounded-xl px-3 py-2 hover:bg-indigo-100 transition disabled:opacity-50">
        모두 읽음 ({{ unreadCount }})
      </button>
    </header>

    <div class="bg-white rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-hidden">
      <div v-if="loading" class="py-14 text-center text-slate-400 text-[13px]">불러오는 중...</div>
      <div v-else-if="items.length === 0" class="py-14 text-center text-slate-400 text-[13px]">최근 15일 안에 온 알림이 없습니다.</div>
      <div v-else class="divide-y divide-slate-50">
        <div v-for="n in items" :key="n.id" @click="openNotice(n)"
          class="flex items-start gap-3 px-5 py-4 cursor-pointer transition-colors"
          :class="n.read ? 'opacity-55 hover:bg-slate-50/60' : 'hover:bg-indigo-50/40'">
          <span class="mt-1.5 w-2 h-2 rounded-full shrink-0" :class="n.read ? 'bg-slate-200' : 'bg-indigo-500'"></span>
          <div class="min-w-0 flex-1">
            <p class="text-[14px] font-bold text-slate-800">{{ n.title }}</p>
            <p v-if="n.body" class="text-[13px] text-slate-500 mt-0.5 break-words">{{ n.body }}</p>
          </div>
          <span class="text-[11px] text-slate-400 shrink-0 mt-0.5">{{ formatAt(n.at) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// R071 — 알림함. 서버(notifypush)가 발송 대상자마다 users/{uid}/notifications 에 기록한 것을 읽는다.
// 15일 지난 알림은 열 때 지운다 (보관 15일. 서버 TTL 없이 클라이언트 정리로 충분한 규모).
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { collection, query, orderBy, getDocs, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore'
import { db, auth } from '../firebase/config'

const router = useRouter()
const items = ref([])
const loading = ref(true)
const isWorking = ref(false)

const unreadCount = computed(() => items.value.filter(n => !n.read).length)

const colRef = () => collection(db, 'users', auth.currentUser.uid, 'notifications')

const KEEP_DAYS = 15
const load = async () => {
  loading.value = true
  try {
    const snap = await getDocs(query(colRef(), orderBy('at', 'desc')))
    const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString()
    const keep = []
    const expired = []
    snap.docs.forEach(d => {
      const data = { id: d.id, ...d.data() }
      if ((data.at || '') < cutoff) expired.push(d.ref)
      else keep.push(data)
    })
    items.value = keep
    // 만료분 정리 — 실패해도 화면은 정상 (다음 방문 때 다시 시도)
    if (expired.length) {
      const batch = writeBatch(db)
      expired.slice(0, 400).forEach(r => batch.delete(r))
      batch.commit().catch(() => {})
    }
  } catch (e) {
    console.error('알림함 조회 실패', e)
  } finally {
    loading.value = false
  }
}

const openNotice = async (n) => {
  if (!n.read) {
    n.read = true
    updateDoc(doc(colRef(), n.id), { read: true }).catch(() => {})
  }
  // R087 — 그 문서를 바로 연다 (서버가 알림마다 docId 를 함께 기록해 둔다).
  // docId 가 없는 옛 알림은 예전처럼 본문의 [문서번호]로 검색 화면에 데려간다.
  if (n.docId) return router.push({ name: 'MyDocs', query: { doc: n.docId } })
  const m = (n.body || '').match(/\[([^\]]+)\]/)
  if (m) router.push({ name: 'Search', query: { q: m[1] } })
}

const markAllRead = async () => {
  isWorking.value = true
  try {
    const batch = writeBatch(db)
    items.value.filter(n => !n.read).slice(0, 400).forEach(n => {
      batch.update(doc(colRef(), n.id), { read: true })
      n.read = true
    })
    await batch.commit()
  } catch (e) {
    console.error('모두 읽음 실패', e)
  } finally {
    isWorking.value = false
  }
}

const formatAt = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return sameDay ? `${hh}:${mm}` : `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`
}

onMounted(load)
</script>
