import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// localStorage에 저장된 설정이 있으면 우선 사용 (UI 입력 방식 지원)
// 없으면 빌드 타임 환경변수(.env) 사용
const stored = (() => {
  try {
    const raw = localStorage.getItem('firebase_config')
    return raw ? JSON.parse(raw) : null
  } catch { return null }
})()

const firebaseConfig = {
  apiKey:            stored?.apiKey            || import.meta.env.VITE_FIREBASE_API_KEY            || '',
  authDomain:        stored?.authDomain        || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN        || '',
  projectId:         stored?.projectId         || import.meta.env.VITE_FIREBASE_PROJECT_ID         || '',
  storageBucket:     stored?.storageBucket     || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET     || '',
  messagingSenderId: stored?.messagingSenderId || import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId:             stored?.appId             || import.meta.env.VITE_FIREBASE_APP_ID             || '',
}

const app = initializeApp(firebaseConfig)
const auth = getAuth(app)
const db = getFirestore(app)
// 포털 첨부 임시 보관소 (R063) — 올렸다 접수되면 지우는 중계용. 파일의 보관처는 여전히 드라이브다.
const storage = getStorage(app)

// 개발용: `npm run dev:emulator` (--mode emulator) 로 실행할 때만 로컬 에뮬레이터에 연결한다.
// 운영 빌드에는 VITE_USE_EMULATOR 가 없어 이 블록이 실행되지 않는다.
// ⚠️ 이 코드가 없으면 운영 코드를 고칠 때마다 검증용 패치를 임시로 붙였다 떼야 하고,
//    그 과정에서 엉뚱한 프로젝트에 배포할 위험이 있다 (ER-002).
if (import.meta.env.VITE_USE_EMULATOR === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: false })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  console.warn('⚠️ 에뮬레이터 모드 — 실제 데이터가 아닙니다 (Auth 9099 / Firestore 8080)')
}

export { app, auth, db, storage }
