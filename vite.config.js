import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync } from 'node:fs'

// 새 버전 감지용 — 빌드마다 dist/version.json 에 changelog 의 APP_VERSION 을 쓴다.
// 앱(MainLayout)이 이 파일을 주기적으로 읽어 자기 번들 버전과 비교한다 (Firestore 규칙·서버 없이 동작).
const appVersion = () => {
  const src = readFileSync(new URL('./src/changelog.js', import.meta.url), 'utf-8')
  return /APP_VERSION\s*=\s*'([^']+)'/.exec(src)?.[1] || '0.0.0'
}
const versionJson = () => ({
  name: 'version-json',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: appVersion(), builtAt: new Date().toISOString() }) })
  }
})

// 푸시 알림 서비스 워커 — .env 의 Firebase 값을 넣어 빌드·개발 서버에서 /firebase-messaging-sw.js 로 내보낸다.
// (서비스 워커는 앱 번들 밖 파일이라 import.meta.env 를 못 읽는다)
// 버전은 설치된 firebase 를 그대로 따른다 — 앱과 다르면 브라우저 저장소 번호가 어긋난다.
const firebaseVersion = JSON.parse(readFileSync(new URL('./node_modules/firebase/package.json', import.meta.url), 'utf-8')).version
const messagingSw = (env) => {
  const source = `importScripts('https://www.gstatic.com/firebasejs/${firebaseVersion}/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/${firebaseVersion}/firebase-messaging-compat.js')
firebase.initializeApp(${JSON.stringify({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID
  }, null, 2)})
firebase.messaging()
`
  return {
    name: 'firebase-messaging-sw',
    configureServer(server) {
      server.middlewares.use('/firebase-messaging-sw.js', (req, res) => {
        res.setHeader('Content-Type', 'text/javascript')
        res.end(source)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'firebase-messaging-sw.js', source })
    }
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    versionJson(),
    messagingSw(loadEnv(mode, process.cwd()))
  ],
  build: {
    chunkSizeWarningLimit: 1500
  }
}))
