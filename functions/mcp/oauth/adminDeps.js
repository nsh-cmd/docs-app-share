// 운영용 의존성 — Admin SDK 로 서버 전용 컬렉션(Firestore)과 로그인 ID 토큰 검증(Auth)을 다룬다.
// Admin SDK 를 불러오는 곳은 auth/eligibility·auth/userToken 과 oauth/·ops/ 뿐이다(경계 검사 boundary.test.js).
// 직원 문서(공문서·시설)는 여기서 읽지 않는다 — 그건 직원 ID 토큰으로 REST 사용자 자격 읽기(data/firestoreRest.js).
'use strict'
const { adminAccountDeps } = require('../auth/eligibility')
const { createUserTokenProvider } = require('../auth/userToken')
const { createFirestoreReader } = require('../data/firestoreRest')

const adminApp = () => {
  const { getApps, initializeApp } = require('firebase-admin/app')
  return getApps().length ? getApps()[0] : initializeApp()
}

/** 서버 전용 컬렉션만 다루는 곳(「연결 해제」 callable)이 쓰는 Admin Firestore — 환경 표·사용자 자격 읽기가 필요 없다 */
const adminFirestore = () => {
  adminApp()
  return require('firebase-admin/firestore').getFirestore()
}

/** @param {object} env resolveEnvironment 결과 */
const createAdminDeps = (env) => {
  adminApp()
  const { getFirestore } = require('firebase-admin/firestore')
  const { getAuth } = require('firebase-admin/auth')
  return {
    db: getFirestore(),
    verifyIdToken: (token, checkRevoked) => getAuth().verifyIdToken(token, checkRevoked),
    accountDeps: adminAccountDeps(),
    reader: createFirestoreReader({ env }),
    tokenProvider: createUserTokenProvider({ env })
  }
}

module.exports = { createAdminDeps, adminFirestore }
