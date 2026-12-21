import { defineStore } from 'pinia'
import { db } from '../firebase/config'
import { doc, getDoc } from 'firebase/firestore'
import { settingsDocRef } from '../utils/facility'

export const useSettingsStore = defineStore('settings', {
  state: () => ({
    orgName: '',
    facilityType: '',
    orgHeadTitle: '',    // 발신 명의 직함 (R066) — 외부발송 공문 하단 「시설명+직함」. 시설마다 다르다

    // 공문서 하단 기관정보 (R034). 인쇄물 마지막 줄에 그대로 찍힌다 — 실제 공문 서식을 따른다.
    // 값이 없으면 인쇄에서 그 항목만 빠진다(빈 괄호·빈 슬래시가 남지 않도록 인쇄 쪽에서 조립).
    orgZipCode: '',      // 우편번호
    orgAddress: '',      // 주소
    orgPhone: '',        // 전화
    orgFax: '',          // 전송(팩스)
    orgEmail: '',        // 이메일
    orgHomepage: '',     // 홈페이지
    orgDisclosure: '',   // 공개구분 (공개 / 부분공개 / 비공개)
    // 공문서 머리의 로고 (R048). 샘플 공문처럼 법인 로고(작게·왼쪽) + 시설 로고(크게·가운데) 두 장이다.
    // data URL 로 이 문서 안에 들어간다 — 별도 저장소 없이 인쇄 화면이 바로 쓸 수 있다.
    logoImage: '',       // 시설 로고
    stampImage: '',      // 시설 직인 (v2.1 — 외부발송 공문에만 자동 날인)
    corpLogoImage: '',   // 법인 로고
    slackWebhookUrl: '',
    googleChatWebhookUrl: '',   // 구글 챗 채팅방 1곳 (사람 멘션 없음)
    slackTemplate: '',
    slackBotToken: '',
    slackMemberMap: {},   // { 'email@domain.com': 'U012AB3CD' }
    appsScriptUrl: '',   // (구 통로 — R067 전환 완료 시 제거 예정)
    driveConnectedAt: null,   // R067 — [드라이브 연결] 완료 표식 (콜백 함수가 기록. 토큰은 서버 전용)
    driveAuthBrokenAt: null,  // ER-010 — 갱신 토큰이 죽은 시점 (서버가 기록. 배지를 '끊김'으로 바꾼다)
    driveFolderId: '',
    isInitialized: false,
    isLoaded: false,
    // 지금 담겨 있는 설정이 "어느 시설의 것인지". null 이면 아직 아무 시설도 안 실었다는 뜻.
    // 라우터 가드가 "설정을 실어야 하는가"를 이 값으로 판정한다 (main.js 참조).
    loadedFacilityId: null
  }),
  actions: {
    // 전역 settings/orgInfo — 초기설정 완료 여부 판단용 (비로그인도 읽기 가능)
    async loadSettings() {
      try {
        const snap = await getDoc(doc(db, 'settings', 'orgInfo'))
        if (snap.exists()) {
          this.isInitialized = snap.data().isInitialized || false
        }
      } catch (e) {
        console.error('설정(전역) 로드 실패:', e)
      } finally {
        this.isLoaded = true
      }
    },
    // 시설별 설정 로드 (로그인 후, 현재 시설 기준). facilityId 없으면 전역 폴백.
    async loadFacilitySettings(facilityId) {
      try {
        const snap = await getDoc(settingsDocRef(facilityId, 'orgInfo'))
        if (snap.exists()) {
          const data = snap.data()
          this.orgName = data.name || ''
          this.facilityType = data.facilityType || ''
          this.orgHeadTitle = data.orgHeadTitle || ''
          this.orgZipCode = data.orgZipCode || ''
          this.orgAddress = data.orgAddress || ''
          this.orgPhone = data.orgPhone || ''
          this.orgFax = data.orgFax || ''
          this.orgEmail = data.orgEmail || ''
          this.orgHomepage = data.orgHomepage || ''
          this.orgDisclosure = data.orgDisclosure || ''
          this.logoImage = data.logoImage || ''
          this.stampImage = data.stampImage || ''
          this.corpLogoImage = data.corpLogoImage || ''
          this.slackWebhookUrl = data.slackWebhookUrl || ''
          this.googleChatWebhookUrl = data.googleChatWebhookUrl || ''
          this.slackTemplate = data.slackTemplate || '🔔 새로운 문서가 배정되었습니다!\n- 문서제목: {title}\n- 접수번호: {receiptNo}\n- 담당자: {mention}\n- 첨부파일: {attachments}'
          this.slackBotToken = data.slackBotToken || ''
          this.slackMemberMap = data.slackMemberMap || {}
          this.appsScriptUrl = data.appsScriptUrl || ''
          this.driveConnectedAt = data.driveConnectedAt || null
          this.driveAuthBrokenAt = data.driveAuthBrokenAt || null
          this.driveFolderId = data.driveFolderId || ''
          if (typeof data.isInitialized === 'boolean') this.isInitialized = data.isInitialized
        }
        // 읽기가 성공했으면 문서가 없어도 "실었다"로 본다 — 없는 문서를 매 이동마다 다시 읽지 않기 위함.
        // 실패하면 여기까지 오지 않으므로 다음 화면 이동에서 다시 시도한다 (안전한 쪽으로 실패).
        this.loadedFacilityId = facilityId || ''
      } catch (e) {
        console.error('설정(시설) 로드 실패:', e)
      }
    }
  }
})
