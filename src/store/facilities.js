import { defineStore } from 'pinia'
import { db } from '../firebase/config'
import { collection, getDocs, doc, setDoc, updateDoc } from 'firebase/firestore'

export const useFacilitiesStore = defineStore('facilities', {
  state: () => ({
    list: [],       // [{ id, name, type, kind, allowedDomains, active, createdAt }]
    isLoaded: false
  }),
  getters: {
    activeList: (state) => state.list.filter(f => f.active !== false),
    // 중앙관리자가 **문서를 보러 들어갈 수 있는** 시설 (T023 · 완료기준 T9).
    // 제휴기관(kind:'partner')은 우리 법인 시설이 아니라 중앙관리자도 그 문서를 볼 수 없다 —
    // 보안 규칙(sameFacility → isPartnerFacility)이 이미 읽기를 거부한다.
    // 그래서 화면에서도 빼야 한다: 목록에 남겨 두면 골랐을 때 **모든 화면이 권한 오류로 빈다.**
    //
    // ⚠️ activeList 를 대신하는 것이 아니다. 두 목록은 쓰임이 다르다.
    //   - activeList  : 회원가입 시설 선택(Login.vue) — 제휴기관 직원도 자기 시설로 가입해야 한다
    //   - viewableList: 중앙관리자 시설 전환(MainLayout·main.js) — 제휴기관 제외
    //   - list        : 시설 관리(Facilities.vue) — 제휴기관도 관리 대상이므로 전부 보인다
    viewableList: (state) => state.list.filter(f => f.active !== false && (f.kind || 'internal') !== 'partner'),
    byId: (state) => (id) => state.list.find(f => f.id === id)
  },
  actions: {
    async loadFacilities() {
      try {
        const snap = await getDocs(collection(db, 'facilities'))
        this.list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'))
      } catch (e) {
        console.error('시설 목록 로드 실패:', e)
      } finally {
        this.isLoaded = true
      }
    },
    async createFacility(id, data) {
      await setDoc(doc(db, 'facilities', id), {
        name: data.name || id,
        type: data.type || '',
        kind: data.kind || 'internal',
        allowedDomains: data.allowedDomains || [],
        active: true,
        createdAt: new Date()
      })
      await this.loadFacilities()
    },
    async updateFacility(id, updates) {
      await updateDoc(doc(db, 'facilities', id), updates)
      await this.loadFacilities()
    }
  }
})
