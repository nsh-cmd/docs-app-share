import { defineStore } from 'pinia'
import { auth, db } from '../firebase/config'
import { signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword } from 'firebase/auth'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'

// 관리자 계정은 Firebase Console에서 직접 생성하고,
// VITE_ADMIN_EMAIL 환경변수에 해당 이메일을 설정하세요.
const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL || ''

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    profile: null,
    isLoading: true,
    // 멀티테넌트: superadmin이 현재 보고 있는 시설 (localStorage 유지)
    selectedFacilityId: (() => {
      try { return localStorage.getItem('selectedFacilityId') || null } catch { return null }
    })()
  }),
  getters: {
    isSuperadmin: (state) => state.profile?.role === 'superadmin',
    // 코멘트 미확인 판정용 "보는 사람" — docUtils.hasUnreadComment(doc, viewer). reads = 내가 읽은 문서별 시각
    commentViewer: (state) => ({ email: state.user?.email || '', reads: state.profile?.commentReads || {} }),
    // 사용자 소속 시설 (superadmin은 소속이 없을 수 있음)
    facilityId: (state) => state.profile?.facilityId || '',
    // 실제 쿼리에 사용할 "현재 시설": superadmin은 선택값, 그 외는 본인 소속
    activeFacilityId: (state) => {
      if (state.profile?.role === 'superadmin') return state.selectedFacilityId || ''
      return state.profile?.facilityId || ''
    }
  },
  actions: {
    // 문서의 코멘트를 봤다고 내 프로필에 기록한다 (users/{uid}.commentReads[docId] = millis — 규칙 화이트리스트).
    // 문서 자체는 결재중이면 기안자·결재자가 못 고치므로 읽음 표시는 사람 쪽에 남긴다.
    async markCommentRead(docId) {
      if (!this.user?.uid || !docId) return
      const now = Date.now()
      try {
        await updateDoc(doc(db, 'users', this.user.uid), { [`commentReads.${docId}`]: now })
        this.profile = { ...(this.profile || {}), commentReads: { ...(this.profile?.commentReads || {}), [docId]: now } }
      } catch (e) { /* 읽음 표시 실패는 조용히 — 다음 열람에서 다시 시도된다 */ }
    },
    setActiveFacility(fid) {
      this.selectedFacilityId = fid
      try { localStorage.setItem('selectedFacilityId', fid || '') } catch {}
    },
    async fetchProfile(uid) {
      const docSnap = await getDoc(doc(db, 'users', uid))
      if (docSnap.exists()) {
        this.profile = docSnap.data()
      } else {
        this.profile = null
      }
    },
    async init() {
      return new Promise((resolve) => {
        onAuthStateChanged(auth, async (user) => {
          this.user = user
          if (user) {
            await this.fetchProfile(user.uid)

            // Firestore 프로필 문서 누락 시 자동 복구 (Firebase Auth 계정은 존재하는 경우)
            if (!this.profile && ADMIN_EMAIL && user.email === ADMIN_EMAIL) {
              const adminProfile = {
                email: user.email,
                name: '최고관리자',
                role: 'admin',
                active: true,
                department: '관리자코드'
              }
              await setDoc(doc(db, 'users', user.uid), adminProfile)
              this.profile = adminProfile
            }
          } else {
            this.profile = null
          }
          this.isLoading = false
          resolve()
        })
      })
    },
    async login(email, password) {
      const res = await signInWithEmailAndPassword(auth, email, password)
      await this.fetchProfile(res.user.uid)

      // 로그인 성공 후 Firestore 프로필 누락 시 자동 복구
      if (!this.profile && ADMIN_EMAIL && email === ADMIN_EMAIL) {
        const adminProfile = {
          email,
          name: '최고관리자',
          role: 'admin',
          active: true,
          department: '관리자코드'
        }
        await setDoc(doc(db, 'users', res.user.uid), adminProfile)
        this.profile = adminProfile
      }
    },
    async register({ email, password, name, department, facilityId }) {
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      await setDoc(doc(db, 'users', cred.user.uid), {
        email,
        name,
        department: department || '',
        facilityId: facilityId || '',
        role: 'pending',
        active: false,
        createdAt: new Date()
      })
      await signOut(auth) // 승인 전까지 자동 로그인 방지
    },
    async logout() {
      await signOut(auth)
      this.profile = null
      this.user = null
      // 시설 컨텍스트 초기화 (다음 로그인 시 재로드되도록)
      const { useFacilitiesStore } = await import('./facilities')
      useFacilitiesStore().isLoaded = false
    }
  }
})
