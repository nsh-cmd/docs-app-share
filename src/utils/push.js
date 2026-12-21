/**
 * FCM 웹 푸시 — 기기 등록·해제 (R064).
 *
 * 토큰은 users/{uid}.fcmTokens 배열에 쌓인다(기기마다 1개). 이 기기의 토큰은
 * localStorage 에 기억해 "이 기기에서 켜져 있는지"를 판정한다(기준 7 — 꺼짐 표시).
 * 발송은 서버 함수(notifypush)가 하고, 무효 토큰 정리도 서버가 한다(기준 10).
 *
 * firebase/messaging 은 지연 import — 미지원 브라우저(iOS 사파리 비설치 등)에서
 * 앱 자체가 죽지 않게 하고, 첫 화면 번들도 가볍게 유지한다.
 */
import { doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore'
import { app, auth, db } from '../firebase/config'

// 웹 푸시 인증서 공개키 (Firebase 콘솔 > 클라우드 메시징 > 웹 푸시 인증서 — 공개값)
const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY || ''
const LS_KEY = 'fcm_device_token'

const messagingMod = () => import('firebase/messaging')

/** 이 브라우저가 웹 푸시를 지원하는지 (iOS 사파리는 홈 화면 설치 후에만 지원) */
export const pushSupported = async () => {
  try { return (await messagingMod()).isSupported() } catch { return false }
}

/**
 * "이 계정이 이 기기에서" 푸시가 켜져 있는지 — 권한 허용 + 토큰 보유 + **내 계정 문서에 그 토큰이 등록됨**.
 * 마지막 조건이 핵심이다: 같은 기기에서 계정을 바꿔 로그인하면 토큰이 이전 계정 문서에만 있어,
 * 기기 기준으로만 보면 "켜져 있음"인데 실제 발송은 "기기 미등록"이 된다 (관리자→업무용 전환에서 실증).
 * profile = authStore.profile (users 문서 전체 — fcmTokens 포함).
 */
export const pushEnabledHere = (profile) => {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
  const token = localStorage.getItem(LS_KEY)
  if (!token) return false
  return (profile?.fcmTokens || []).includes(token)
}

/**
 * 이 기기에서 푸시 켜기 — 권한 요청 → 토큰 발급 → 내 사용자 문서에 등록.
 * 실패는 한국어 메시지의 예외로 던진다 (화면이 그대로 보여준다).
 */
export const enablePush = async () => {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('로그인이 필요합니다.')
  if (!VAPID_KEY) throw new Error('푸시 알림이 아직 설정되지 않았습니다. 관리자에게 문의해 주세요. (VITE_FIREBASE_VAPID_KEY)')
  const { getMessaging, getToken, isSupported } = await messagingMod()
  if (!(await isSupported())) {
    throw new Error('이 브라우저는 푸시를 지원하지 않습니다. 휴대폰은 크롬(안드로이드) 또는 홈 화면에 추가한 앱(아이폰)에서 켜 주세요.')
  }
  // 서비스 워커를 명시 등록 — FCM 기본 탐색에 맡기면 등록 시점 경합으로 간헐 실패한다
  const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js')
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg })
  if (!token) throw new Error('알림 권한이 거부되어 있습니다. 브라우저 주소창의 자물쇠에서 알림을 허용해 주세요.')
  await updateDoc(doc(db, 'users', uid), { fcmTokens: arrayUnion(token) })
  localStorage.setItem(LS_KEY, token)
  return token
}

/** 이 기기에서 푸시 끄기 — 토큰 삭제 + 내 문서에서 제거 */
export const disablePush = async () => {
  const uid = auth.currentUser?.uid
  const saved = localStorage.getItem(LS_KEY)
  try {
    const { getMessaging, deleteToken } = await messagingMod()
    await deleteToken(getMessaging(app)).catch(() => {})
  } catch { /* 미지원 브라우저 — 문서 정리만 한다 */ }
  if (uid && saved) {
    await updateDoc(doc(db, 'users', uid), { fcmTokens: arrayRemove(saved) }).catch(() => {})
  }
  localStorage.removeItem(LS_KEY)
}
