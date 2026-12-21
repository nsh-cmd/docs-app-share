// 개발 전용 — 공문 쪽나눔 견본 화면 진입점 (dev-fixtures/print.html)
// Firebase 를 불러오지 않는다: 앱 main.js(로그인·설정 읽기)를 거치지 않고 견본 컴포넌트만 띄운다.
import { createApp } from 'vue'
import '../src/style.css'
import PrintFixtures from './PrintFixtures.vue'

createApp(PrintFixtures).mount('#app')
