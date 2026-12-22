/**
 * 통합포털 Cloud Functions — G4 관문 시제품 (OAuth 드라이브 연결)
 * ================================================================
 * 목적: 시설 관리자가 [드라이브 연결] 버튼으로 1회 승인하면,
 * 서버가 그 시설 계정 명의로 드라이브에 파일을 올릴 수 있는지 실증한다.
 * 통과 기준: 업로드된 파일의 주인이 승인한 계정인지 확인.
 *
 * 권한 범위는 drive.file — 이 앱이 만든 파일만 접근 (시설 드라이브 전체엔 손 못 댐).
 * 토큰 보관: facilities/{fid}/private/driveAuth (Firestore 규칙에 매치 없음 = 클라이언트 접근 불가.
 *            Admin SDK만 읽는다 — 규칙 우회가 아니라 서버 전용 저장소라는 뜻)
 * 클라이언트 ID: settings/driveOauth.clientId (공개값 — 동의 URL에 그대로 들어감)
 * 클라이언트 시크릿: Secret Manager (DRIVE_OAUTH_CLIENT_SECRET) — 코드·저장소에 남지 않음
 *
 * Blaze 안전장치 (킥오프 결재): region 서울, maxInstances 3, 트리거 없이 HTTPS만.
 */
const { onRequest, onCall, HttpsError } = require('firebase-functions/v2/https')
const { defineSecret } = require('firebase-functions/params')
const { setGlobalOptions } = require('firebase-functions/v2')
const { initializeApp } = require('firebase-admin/app')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')
const { getStorage } = require('firebase-admin/storage')
const { getMessaging } = require('firebase-admin/messaging')
const crypto = require('crypto')

// ⚠️ googleapis 는 최상단에서 require 하지 않는다 — 패키지가 커서 배포 분석(10초)을 넘겨
//    "User code failed to load"로 배포가 실패한다(2026-08-23 실측). 핸들러 안에서 지연 로드한다.
// ⚠️ 이 부품을 쓰는 함수는 반드시 memory: '512MiB' — 기본값 256MiB 로는 읽다가 한도를 넘어 꺼진다
//    (2026-12-22 drivedelete 실측. tools/check-firebase-compat.mjs 가 검사)
const loadGoogle = () => require('googleapis').google

initializeApp()
setGlobalOptions({ region: 'asia-northeast3', maxInstances: 3 })

const CLIENT_SECRET = defineSecret('DRIVE_OAUTH_CLIENT_SECRET')

// 콜백 주소 — OAuth 클라이언트의 승인된 리디렉션 URI에 이 값을 등록해야 한다.
// cloudfunctions.net 이 아니라 앱 도메인을 쓴다: 호스팅 rewrite(/driveauthcallback → 이 함수)로 연결.
// (cloudfunctions.net 은 공유 도메인이라 OAuth "승인된 도메인" 검사에 걸릴 수 있다)
// 앱 주소는 배포한 프로젝트의 기본 주소(프로젝트ID.web.app)다. 자체 도메인을 쓰면 functions/.env 의 APP_ORIGIN 에 적는다.
const APP_ORIGIN = process.env.APP_ORIGIN || `https://${process.env.GCLOUD_PROJECT}.web.app`
const CALLBACK_URL = `${APP_ORIGIN}/driveauthcallback`

const db = () => getFirestore()

const getClientId = async () => {
  const snap = await db().doc('settings/driveOauth').get()
  const id = snap.exists ? (snap.data().clientId || '') : ''
  if (!id) throw new Error('settings/driveOauth.clientId 가 없습니다 — 설정 화면에서 저장하세요.')
  return id
}

const oauthClient = async () => {
  const clientId = await getClientId()
  return new (loadGoogle().auth.OAuth2)(clientId, CLIENT_SECRET.value(), CALLBACK_URL)
}

// ── ⓞ 연동 개시 (R085) — 동의 URL 을 **서버가** 만들어 준다 ─────────────────
// 왜 서버가 만드나: state 에 시설 ID 를 평문으로 실으면, 시설 ID 만 아는 사람이 자기 구글 계정으로
// state=남의시설 을 넣어 동의해 **그 시설의 드라이브 토큰을 자기 것으로 덮어쓸 수 있다**.
// (콜백은 구글이 부르는 공개 주소라 호출자 인증을 할 수 없다 — 그래서 state 자체가 자격증명이어야 한다)
// 그래서 ①관리자임을 여기서 확인하고 ②시설 ID 는 서버만 아는 개시표에 넣고 ③state 에는 난수만 실는다.
const LINK_STATE_TTL_MS = 10 * 60 * 1000   // 10분 — 동의 한 번에 충분하고, 새면 곧 죽는다
exports.drivelinkstart = onCall(async (request) => {
  const fid = String(request.data?.facilityId || '')
  if (!fid) throw new HttpsError('invalid-argument', 'facilityId 누락')
  await assertCaller(request, fid, true)   // 관리자(또는 superadmin)만 연동을 개시할 수 있다

  const idSnap = await db().doc('settings/driveOauth').get()
  const clientId = idSnap.exists ? (idSnap.data().clientId || '') : ''
  if (!clientId) throw new HttpsError('failed-precondition', 'OAuth 클라이언트 ID가 없습니다 — 최고관리자가 설정 화면에서 먼저 저장해야 합니다.')

  // 쓰지 않고 버려진 개시표 청소 — 동의 창을 닫아버리면 표가 남는다. 단일 필드 범위 조회라
  // 색인을 따로 만들 필요가 없다 (facilityId 를 같이 걸면 복합 색인이 필요해진다).
  const stale = await db().collection('driveLinkStates').where('expiresAtMs', '<', Date.now()).limit(20).get()
  await Promise.all(stale.docs.map(d => d.ref.delete()))

  // 48자 hex — 콜백이 형식을 검사해 경로 조작(슬래시 등)을 걸러낸다
  const nonce = crypto.randomBytes(24).toString('hex')
  await db().doc(`driveLinkStates/${nonce}`).set({
    facilityId: fid,
    uid: request.auth.uid,
    email: request.auth.token?.email || '',
    createdAt: FieldValue.serverTimestamp(),
    expiresAtMs: Date.now() + LINK_STATE_TTL_MS
  })

  // drive.file = 이 앱이 만든 파일만. offline+consent 라야 갱신 토큰이 온다.
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: CALLBACK_URL,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/drive.file',
    access_type: 'offline',
    prompt: 'consent',
    state: nonce
  })
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` }
})

// ── ① 동의 콜백 — 구글이 승인 코드를 들고 여기로 돌아온다 ──────────────────
// state = drivelinkstart 가 발급한 일회용 난수. 시설 ID 는 개시표에서만 읽는다 (쿼리를 믿지 않는다).
exports.driveauthcallback = onRequest({ secrets: [CLIENT_SECRET], memory: '512MiB' }, async (req, res) => {
  const fail = (msg) => res.status(400).send(`<meta charset="utf-8"><p>연결 실패: ${msg}</p>`)
  try {
    const code = String(req.query.code || '')
    const stateId = String(req.query.state || '')
    if (!code || !stateId) return fail('code/state 누락')
    // 형식 검사 — 개시표 경로에 슬래시가 섞여 들어가는 것을 먼저 막는다
    if (!/^[0-9a-f]{48}$/.test(stateId)) return fail('연동 요청 형식이 잘못되었습니다. 앱에서 [계정 연결]을 다시 눌러 주세요.')

    const stateRef = db().doc(`driveLinkStates/${stateId}`)
    const stateSnap = await stateRef.get()
    if (!stateSnap.exists) return fail('연동 요청을 찾을 수 없습니다 (이미 사용됨 또는 만료). 앱에서 [계정 연결]을 다시 눌러 주세요.')
    const st = stateSnap.data()
    await stateRef.delete()   // 일회용 — 성공·실패와 무관하게 즉시 소모한다
    const fid = String(st.facilityId || '')
    if (!fid || !st.expiresAtMs || Date.now() > st.expiresAtMs) {
      return fail('연동 요청이 만료되었습니다 (10분). 앱에서 [계정 연결]을 다시 눌러 주세요.')
    }

    const client = await oauthClient()
    const { tokens } = await client.getToken(code)
    if (!tokens.refresh_token) {
      // access_type=offline + prompt=consent 없이 승인하면 refresh_token이 안 온다
      return fail('갱신 토큰이 없습니다. 연결 버튼으로 다시 시도해 주세요 (동의 화면이 다시 떠야 합니다).')
    }

    await db().doc(`facilities/${fid}/private/driveAuth`).set({
      refreshToken: tokens.refresh_token,
      scope: tokens.scope || '',
      connectedAt: FieldValue.serverTimestamp()
    })
    // 연결 여부는 화면이 알아야 한다 — private 는 클라이언트가 못 읽으므로 공개 설정에 표식만 남긴다 (토큰은 안 나감)
    await db().doc(`facilities/${fid}/settings/orgInfo`).set(
      { driveConnectedAt: FieldValue.serverTimestamp(), driveAuthBrokenAt: null }, { merge: true })
    res.send('<meta charset="utf-8"><p>✅ 드라이브 연결 완료. 이 창을 닫고 앱으로 돌아가세요.</p>')
  } catch (e) {
    console.error('driveauthcallback 실패:', e)
    fail(e.message || '알 수 없는 오류')
  }
})

// ── 공통: 시설 토큰으로 Drive 클라이언트 ─────────────────────────────────
const driveFor = async (fid) => {
  const authSnap = await db().doc(`facilities/${fid}/private/driveAuth`).get()
  if (!authSnap.exists) {
    throw new HttpsError('failed-precondition', '이 시설은 드라이브가 연결되지 않았습니다. 관리자에게 [설정 > 드라이브 연결]을 요청해 주세요.')
  }
  const client = await oauthClient()
  client.setCredentials({ refresh_token: authSnap.data().refreshToken })
  // ER-010 — 갱신 토큰이 죽었는지(계정 철회·삭제·비번 변경) 여기서 한 번 확인한다.
  // 확인하지 않으면 업로드만 조용히 실패하고 화면 배지는 계속 "✅ 연결됨"이라 원인을 못 찾는다.
  try {
    await client.getAccessToken()
  } catch (e) {
    const reason = String(e?.response?.data?.error || e?.message || '')
    if (/invalid_grant/.test(reason)) {
      // 확정적으로 죽은 경우만 표식을 바꾼다 (일시적 네트워크 오류로 연결을 지우면 더 혼란스럽다)
      await db().doc(`facilities/${fid}/settings/orgInfo`).set(
        { driveConnectedAt: null, driveAuthBrokenAt: FieldValue.serverTimestamp() },
        { merge: true })
      throw new HttpsError('failed-precondition',
        '드라이브 연결이 끊겼습니다 — 연동한 구글 계정에서 접근이 철회되었거나 계정이 바뀌었습니다. 관리자가 [설정 > 계정 다시 연결]로 다시 연결해 주세요.')
    }
    throw new HttpsError('unavailable', '드라이브 인증 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  }
  return loadGoogle().drive({ version: 'v3', auth: client })
}

// 호출자 검증 — 활성 직원이며 그 시설 소속(superadmin 은 전 시설). 규칙과 같은 근거(users 문서).
const assertCaller = async (request, fid, adminOnly = false) => {
  if (!request.auth) throw new HttpsError('unauthenticated', '로그인이 필요합니다.')
  const snap = await db().doc(`users/${request.auth.uid}`).get()
  const u = snap.exists ? snap.data() : {}
  if (u.active === false) throw new HttpsError('permission-denied', '미승인 계정입니다.')
  const isSuper = u.role === 'superadmin'
  const sameFac = u.facilityId === fid
  if (adminOnly ? !(isSuper || (u.role === 'admin' && sameFac)) : !(isSuper || sameFac)) {
    throw new HttpsError('permission-denied', '이 시설의 작업 권한이 없습니다.')
  }
}

// 앱 폴더 트리 — {통합포털 첨부}/{category}/{docNo}. drive.file 은 앱이 만든 파일을 검색할 수 있어
// 이름으로 찾고 없으면 만든다 (스크립트의 getOrCreateFolder 와 같은 규칙).
const FOLDER_MIME = 'application/vnd.google-apps.folder'
const ROOT_NAME = '통합포털 첨부'
const findOrCreateFolder = async (drive, name, parentId) => {
  const q = `name='${String(name).replace(/'/g, "\\'")}' and mimeType='${FOLDER_MIME}' and trashed=false` +
    (parentId ? ` and '${parentId}' in parents` : '')
  const found = await drive.files.list({ q, fields: 'files(id)', pageSize: 1,
    supportsAllDrives: true, includeItemsFromAllDrives: true })
  if (found.data.files && found.data.files.length) return found.data.files[0].id
  const created = await drive.files.create({
    requestBody: { name: String(name), mimeType: FOLDER_MIME, ...(parentId ? { parents: [parentId] } : {}) },
    fields: 'id', supportsAllDrives: true
  })
  return created.data.id
}
// 링크 공유 (실패해도 저장은 성공 — 구 스크립트 trySetLinkSharing 과 같은 규율).
// 직원들이 문서 상세의 링크로 파일을 열 수 있게 "링크가 있는 모든 사용자 보기"를 건다.
// 조직 정책이 막는 계정(실측)은 false — 폴더 공유(끌어넣기)로 열람한다.
const tryLinkShare = async (drive, fileId) => {
  try {
    await drive.permissions.create({ fileId, requestBody: { type: 'anyone', role: 'reader' }, supportsAllDrives: true })
    return true
  } catch (e) { return false }
}

const ensureTree = async (drive, category, docNo) => {
  let folderId = await findOrCreateFolder(drive, ROOT_NAME, null)
  if (category) folderId = await findOrCreateFolder(drive, category, folderId)
  if (docNo) folderId = await findOrCreateFolder(drive, docNo, folderId)
  return folderId
}

// ── ③ 첨부 업로드 (R067) — 브라우저가 Storage 손수레에 올린 파일을 시설 드라이브로 ──
// 왜 손수레인가: callable 본문은 10MB 한계 — 스캔 PDF(20~30MB)가 못 지나간다.
// 브라우저→Storage(재개 가능 업로드)→함수→드라이브 후 손수레 비움(+수명주기 안전망).
exports.driveupload = onCall({ secrets: [CLIENT_SECRET], memory: '512MiB' }, async (request) => {
  const { facilityId, storagePath, fileName, mimeType, docNo, category } = request.data || {}
  if (!facilityId || !storagePath || !fileName) throw new HttpsError('invalid-argument', '필수 값 누락')
  if (!String(storagePath).startsWith('upload/')) throw new HttpsError('invalid-argument', '잘못된 경로')
  await assertCaller(request, facilityId)

  const drive = await driveFor(facilityId)
  const folderId = await ensureTree(drive, category, docNo)

  const bucket = getStorage().bucket()
  const gcsFile = bucket.file(storagePath)
  const [exists] = await gcsFile.exists()
  if (!exists) throw new HttpsError('not-found', '올린 파일을 찾을 수 없습니다. 다시 시도해 주세요.')

  const created = await drive.files.create({
    requestBody: { name: String(fileName), parents: [folderId] },
    media: { mimeType: mimeType || 'application/octet-stream', body: gcsFile.createReadStream() },
    fields: 'id, name, webViewLink', supportsAllDrives: true
  })
  await gcsFile.delete().catch(() => {})   // 손수레 비우기 — 실패해도 수명주기 규칙이 지운다

  const f = created.data
  const shared = await tryLinkShare(drive, f.id)
  return { fileId: f.id, fileUrl: f.webViewLink || '', fileName: f.name, folderId, shared }
})

// ── ④ 포털 첨부 시설 간 복사 (R067) — 발신 토큰으로 읽고 수신 토큰으로 쓴다 ──────
// 링크 공유가 전혀 필요 없다 — 어느 도메인·워크스페이스든 동작 (레거시 파일은 발신 앱권한 밖이라 불가).
exports.driveportalcopy = onCall({ secrets: [CLIENT_SECRET], memory: '512MiB' }, async (request) => {
  const { senderFacilityId, receiverFacilityId, sourceFileId, fileName, docNo } = request.data || {}
  if (!senderFacilityId || !receiverFacilityId || !sourceFileId) throw new HttpsError('invalid-argument', '필수 값 누락')
  await assertCaller(request, receiverFacilityId)   // 접수하는 쪽 직원만 — 발신 쪽 검증은 문서 규칙이 이미 함

  const senderDrive = await driveFor(senderFacilityId)
  const receiverDrive = await driveFor(receiverFacilityId)

  const meta = await senderDrive.files.get({ fileId: sourceFileId, fields: 'name, mimeType', supportsAllDrives: true })
  const content = await senderDrive.files.get(
    { fileId: sourceFileId, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' })

  const folderId = await ensureTree(receiverDrive, '수신', docNo)
  const created = await receiverDrive.files.create({
    requestBody: { name: String(fileName || meta.data.name), parents: [folderId] },
    media: { mimeType: meta.data.mimeType || 'application/octet-stream', body: content.data },
    fields: 'id, name, webViewLink', supportsAllDrives: true
  })
  const f = created.data
  const shared = await tryLinkShare(receiverDrive, f.id)
  return { fileId: f.id, fileUrl: f.webViewLink || '', fileName: f.name, folderId, shared }
})

// ── ⑤ 첨부 삭제 (R067) — 휴지통 이동 (30일 복구 가능 — 스크립트 deleteFile 과 같은 규율) ──
// 함수 경로로 올린(앱이 만든) 파일만 지울 수 있다. 레거시 파일은 드라이브에서 직접.
exports.drivedelete = onCall({ secrets: [CLIENT_SECRET], memory: '512MiB' }, async (request) => {
  const { facilityId, fileId } = request.data || {}
  if (!facilityId || !fileId) throw new HttpsError('invalid-argument', '필수 값 누락')
  await assertCaller(request, facilityId)
  const drive = await driveFor(facilityId)
  await drive.files.update({ fileId, requestBody: { trashed: true }, supportsAllDrives: true })
  return { ok: true }
})

// ── ② 업로드 시험 (G4 판정) — 연결된 계정 명의로 파일 1개 생성, 주인 반환 ──────
exports.driveuploadtest = onCall({ secrets: [CLIENT_SECRET], memory: '512MiB' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', '로그인이 필요합니다.')
  const fid = String(request.data?.facilityId || '')
  if (!fid) throw new HttpsError('invalid-argument', 'facilityId 누락')

  // 호출자 검증 — 관리자(또는 superadmin)만. 시설 판정은 users 문서 기준 (규칙과 같은 근거)
  const userSnap = await db().doc(`users/${request.auth.uid}`).get()
  const user = userSnap.exists ? userSnap.data() : {}
  const isSuper = user.role === 'superadmin'
  if (!isSuper && !(user.role === 'admin' && user.facilityId === fid)) {
    throw new HttpsError('permission-denied', '그 시설의 관리자만 시험할 수 있습니다.')
  }

  // 실제 첨부와 **같은 경로**로 시험한다 — 통합포털 첨부/시험/ 폴더 (다르면 시험이 거짓말을 한다)
  const drive = await driveFor(fid)
  const folderId = await ensureTree(drive, '시험', null)

  const now = new Date().toISOString()
  const created = await drive.files.create({
    requestBody: { name: `[시험] 함수 업로드 ${now}.txt`, parents: [folderId] },
    media: { mimeType: 'text/plain', body: `업로드 시험 — 함수가 시설 계정 명의로 올린 파일입니다. ${now}` },
    fields: 'id, name, webViewLink, owners(emailAddress,displayName), driveId',
    supportsAllDrives: true
  })

  const f = created.data
  return {
    fileId: f.id,
    fileName: f.name,
    fileUrl: f.webViewLink || '',
    // 공유 드라이브 파일은 owners 가 없다(소유 = 드라이브). driveId 가 있으면 그게 더 좋은 상태다.
    owner: f.driveId ? '(공유 드라이브 소유 — 기관 것)' : ((f.owners && f.owners[0] && f.owners[0].emailAddress) || '(알 수 없음)'),
    inFolder: true
  }
})

// ── ⑥ FCM 푸시 발송 (R064) ─────────────────────────────────────────────
// 대상은 **같은 시설** 사용자의 이메일 목록. 각자의 알림 설정(끔·야간·주말·유형)을
// 서버가 존중해 걸러내고, 무효 토큰(앱 삭제·폰 교체)은 발견 즉시 문서에서 제거한다(기준 10).
// 제목·본문에 개인정보(어르신 이름 등)를 넣지 않는 것은 호출하는 화면의 책임이다(기준 9 — 제목 일반화).
// 반환 {sent, off, noToken, failed} 는 호출측이 문서에 기록해 기안자가 확인한다(기준 16).
const KST_OFFSET_MS = 9 * 60 * 60 * 1000
exports.notifypush = onCall(async (request) => {
  const { facilityId, toEmails, title, body, link, kind, docId } = request.data || {}
  const fid = String(facilityId || '')
  if (!fid || !Array.isArray(toEmails) || toEmails.length === 0 || !title) {
    throw new HttpsError('invalid-argument', 'facilityId·toEmails·title 이 필요합니다.')
  }
  await assertCaller(request, fid)

  // 'in' 쿼리 한도(30) — 결재·배정 알림 대상은 1~3명이라 실무상 충분하다
  const emails = [...new Set(toEmails.map(String))].slice(0, 30)
  const snap = await db().collection('users')
    .where('facilityId', '==', fid).where('email', 'in', emails).get()

  const now = new Date(Date.now() + KST_OFFSET_MS)   // 함수는 UTC — 야간·주말 판정은 한국 시각으로
  const hourKST = now.getUTCHours()
  const dayKST = now.getUTCDay()                      // 0=일, 6=토
  const isNight = hourKST >= 21 || hourKST < 8
  const isWeekend = dayKST === 0 || dayKST === 6

  // R071 — 알림함 기록: 푸시가 꺼짐·야간·주말·기기 미등록으로 안 나가도 알림함에는 남는다
  // ("지나간 알림을 확인할 공간"이 목적 — 푸시 도달 여부와 무관). 15일 정리는 클라이언트가 한다.
  const inboxBatch = db().batch()
  for (const docSnap of snap.docs) {
    inboxBatch.set(docSnap.ref.collection('notifications').doc(), {
      at: new Date().toISOString(), kind: String(kind || ''), title: String(title),
      body: String(body || ''), link: String(link || ''), docId: String(docId || ''), read: false
    })
  }
  await inboxBatch.commit().catch(e => console.error('알림함 기록 실패(푸시는 계속):', e.message))

  let sent = 0, off = 0, noToken = 0, failed = 0
  const jobs = []
  for (const docSnap of snap.docs) {
    const u = docSnap.data()
    const prefs = u.notifyPrefs || {}
    if (prefs.enabled === false) { off++; continue }
    if (kind && prefs.kinds && prefs.kinds[kind] === false) { off++; continue }
    if (prefs.quietNight && isNight) { off++; continue }
    if (prefs.quietWeekend && isWeekend) { off++; continue }
    const tokens = Array.isArray(u.fcmTokens) ? u.fcmTokens : []
    if (tokens.length === 0) { noToken++; continue }
    jobs.push({ ref: docSnap.ref, tokens })
  }

  for (const job of jobs) {
    const res = await getMessaging().sendEach(job.tokens.map(t => ({
      token: t,
      notification: { title: String(title), body: String(body || '') },
      webpush: {
        // Urgency high — 안드로이드는 일반 우선순위 웹푸시를 절전(Doze) 중 보류한다.
        // 결재 알림은 즉시성이 목적이라 높음으로 보낸다 (T11 실기: 갤럭시 미도착 대응)
        headers: { Urgency: 'high', TTL: '86400' },
        fcmOptions: { link: String(link || `${APP_ORIGIN}/docs`) },
        notification: { icon: '/favicon.ico' }
      }
    })))
    const dead = []
    res.responses.forEach((r, i) => {
      if (r.success) return
      const code = r.error?.code || ''
      // 실패 원인은 로그에 남긴다 — "실패 N명"만 보이면 아무도 고칠 수 없다 (F-4 교훈)
      console.error(`notifypush 실패: ${code} — ${r.error?.message || ''}`)
      // 등록 해제된 토큰(폰 교체·브라우저 데이터 삭제)은 조용히 정리 — 다음 발송부터 대상에서 빠진다
      if (code.includes('registration-token-not-registered') || code.includes('invalid-argument')) dead.push(job.tokens[i])
    })
    if (dead.length) {
      await job.ref.update({ fcmTokens: FieldValue.arrayRemove(...dead) }).catch(() => {})
    }
    if (res.successCount > 0) sent++
    else if (dead.length === job.tokens.length) noToken++
    else failed++
  }
  const result = { sent, off, noToken, failed, targets: emails.length }

  // 발송 결과를 문서에 남긴다(기준 16) — 기안자가 상세에서 "알림이 갔는지"를 확인한다.
  // 클라이언트 규칙은 결재 전이 외 update를 막으므로 서버(Admin)가 기록한다. 남의 시설 문서 위조 방지로 시설 대조.
  if (docId) {
    try {
      const ref = db().doc(`documents/${String(docId)}`)
      const snap = await ref.get()
      if (snap.exists && snap.data().facilityId === fid) {
        await ref.update({
          notifyLog: FieldValue.arrayUnion({
            at: new Date().toISOString(), kind: String(kind || ''), title: String(title), ...result
          })
        })
      }
    } catch (e) { console.error('notifyLog 기록 실패(발송은 완료):', e.message) }
  }
  return result
})

// ── ⑦ 기안자 자가 완결 (ER-020) ─────────────────────
// 기관장처럼 **그 결재선의 마지막 결재권자**가 직접 기안하면 위로 결재할 사람이 남지 않는다.
// 보안 규칙 R065①(기안자는 자기 문서를 결재할 수 없다)이 이 정상 업무까지 막아 문서가 멈췄다.
//
// 규칙을 푸는 대신(A안 — 결재선을 위조하면 하위 결재를 건너뛸 수 있다) 서버가 **시설 결재선 설정을
// 직접 읽어** 확인한다. 클라이언트가 보낸 값은 하나도 믿지 않는다:
//   ① 호출자가 그 시설의 활성 결재권자인가        ② 그 문서의 기안자 본인인가
//   ③ 문서가 결재중이고 남은 단계가 없는가        ④ 설정 결재선의 **마지막** 단계가 호출자인가
//   ⑤ 문서의 결재선이 설정 결재선과 **같은 사람들**인가 (결재선 위조 차단 — 이 검사가 핵심이다)
// 다섯을 모두 통과할 때만 완결로 넘긴다. 누가 이 길로 완결했는지는 selfCompletedBy 로 남는다.
const APPROVAL_TYPES = ['internal', 'outbound']
const emailKey = (v) => String(v || '').trim().toLowerCase()

exports.docselfcomplete = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', '로그인이 필요합니다.')
  const facilityId = String(request.data?.facilityId || '')
  const docId = String(request.data?.docId || '')
  if (!facilityId || !docId) throw new HttpsError('invalid-argument', '필수 값 누락')

  const me = emailKey(request.auth.token.email)
  if (!me) throw new HttpsError('permission-denied', '이메일이 없는 계정입니다.')

  // ① 호출자 — 활성 계정 · 같은 시설 · 결재 권한 역할
  const userSnap = await db().doc(`users/${request.auth.uid}`).get()
  const u = userSnap.exists ? userSnap.data() : {}
  if (u.active === false) throw new HttpsError('permission-denied', '미승인 계정입니다.')
  const isSuper = u.role === 'superadmin'
  if (!isSuper && u.facilityId !== facilityId) throw new HttpsError('permission-denied', '이 시설의 작업 권한이 없습니다.')
  if (!['reviewer', 'admin', 'superadmin'].includes(u.role)) {
    throw new HttpsError('permission-denied', '결재 권한이 있는 계정만 자가 완결할 수 있습니다.')
  }

  // ④⑤ 시설 결재선 설정 — 트랜잭션 밖에서 읽는다 (설정은 이 쓰기와 경합하지 않는다)
  const flowSnap = await db().doc(`facilities/${facilityId}/settings/reviewFlow`).get()
  const flows = flowSnap.exists && Array.isArray(flowSnap.data().flows) ? flowSnap.data().flows : []
  if (flows.length === 0) throw new HttpsError('failed-precondition', '시설 결재선 설정을 찾을 수 없습니다.')

  const ref = db().doc(`documents/${docId}`)
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) throw new HttpsError('not-found', '문서를 찾을 수 없습니다.')
    const d = snap.data()

    if (d.facilityId !== facilityId) throw new HttpsError('permission-denied', '다른 시설의 문서입니다.')
    if (!APPROVAL_TYPES.includes(d.docType)) throw new HttpsError('failed-precondition', '결재 문서가 아닙니다.')
    // ② 기안자 본인만
    if (emailKey(d.drafterEmail) !== me) throw new HttpsError('permission-denied', '기안자 본인만 요청할 수 있습니다.')
    // ③ 결재중 · 남은 단계 없음
    if (d.status !== '결재중') throw new HttpsError('failed-precondition', `결재중 문서만 완결할 수 있습니다. (현재 상태: ${d.status || '-'})`)
    const steps = Array.isArray(d.reviewSteps) ? d.reviewSteps : []
    if (steps.length === 0) throw new HttpsError('failed-precondition', '결재선이 없는 문서입니다.')
    if (steps.some(s => !s.isApproved)) throw new HttpsError('failed-precondition', '아직 결재할 단계가 남아 있습니다 — 자가 완결 대상이 아닙니다.')

    // ④ 설정 결재선의 마지막 단계가 호출자인가
    const wanted = String(d.reviewFlowName || '')
    const flow = flows.find(f => f && f.name === wanted) || flows.find(f => f && f.isDefault) || null
    if (!flow) throw new HttpsError('failed-precondition', `결재선 「${wanted || '기본'}」을 시설 설정에서 찾을 수 없습니다.`)
    const cfgEmails = (flow.steps || []).map(s => emailKey(s && s.email)).filter(Boolean)
    if (cfgEmails.length === 0) throw new HttpsError('failed-precondition', '결재선에 결재자가 없습니다.')
    if (cfgEmails[cfgEmails.length - 1] !== me) {
      throw new HttpsError('permission-denied', '이 결재선의 마지막 결재권자만 자가 완결할 수 있습니다.')
    }
    // ⑤ 문서 결재선이 설정 결재선과 같은 사람들인가 (위조 차단)
    const docEmails = steps.map(s => emailKey(s && s.email)).filter(Boolean)
    if (docEmails.join('|') !== cfgEmails.join('|')) {
      throw new HttpsError('permission-denied', '문서의 결재선이 시설 설정과 다릅니다. 결재선을 다시 고른 뒤 상신해 주세요.')
    }

    const now = FieldValue.serverTimestamp()
    tx.update(ref, {
      status: '완결',
      completedAt: now,
      currentApproverEmail: '',
      selfCompletedBy: me,      // 감사 흔적 — 이 길로 완결된 문서임을 남긴다
      selfCompletedAt: now,
      updatedAt: now
    })
  })

  return { ok: true }
})

// ── ⑧ 결재 이력 복구 (ER-021, 2026-09-16) ────────────────────────────────────
// 낡은 화면이 결재선을 통째로 덮어써 **이미 끝난 결재가 지워진** 문서를 되살린다.
// 오늘 날짜로 다시 결재하면 지난 문서에 오늘 도장이 찍혀 대장이 사실과 달라진다 —
// 그래서 **그때의 시각을 근거로 복원**하고, 추정한 것은 추정이라고 문서에 남긴다.
//
// 근거의 우선순위 (높은 것부터):
//   ① 그 단계의 읽음 시각(readAt) — 지워진 것은 승인 표시뿐이라 읽음 기록은 남아 있는 경우가 많다
//   ② 앞·뒤 단계 승인 시각 사이 — 결재는 순서대로 일어나므로 그 사이인 것이 확실하다
//   ③ 문서 완결 시각(completedAt) — 종료된 문서는 그 시점에 전원 승인이 끝나 있었다는 뜻이다
// 복원한 단계에는 restoredAt·restoredBy·restoredBasis 를 남긴다 (감사에서 설명 가능하게).
//
// 안전장치: superadmin 만 · 기본은 미리보기(dry-run) · apply:true 를 줘야 실제로 쓴다.
// 되살리기만 한다 — 승인을 지우거나 상태를 되돌리는 일은 하지 않는다.
const toMs = (v) => {
  if (!v) return 0
  if (typeof v?.toDate === 'function') return v.toDate().getTime()
  const d = new Date(v)
  return isNaN(d.getTime()) ? 0 : d.getTime()
}
const isSkipped = (s) => /\(자동생략\)/.test((s && s.name) || '')

// ── R089 결재 색인 — 앱(src/utils/docUtils.js approvalIndexOf·turnEmailOf)과 **같은 규칙**.
// 결재선(배열)에서 다시 계산할 수 있는 값만 문서 겉에 적어 둔다: 누가 결재했나 · 마지막 결재 시각 · (수신 공문) 지금 차례.
// 이 값 덕에 내 문서함이 시설 문서 전체를 읽지 않고 "내 이름이 있는 문서"만 골라 읽는다.
const CLOSED_ALL = ['완료', '완결', '취소', '발송완료', '반송']
const idxApprovers = (steps) => {
  const done = (steps || []).filter(s => s && s.isApproved && !isSkipped(s))
  const emails = [...new Set(done.map(s => s.delegatedBy || s.email).filter(Boolean))]
  const last = Math.max(0, ...done.map(s => toMs(s.approvedAt)))
  return { approverEmails: emails, lastApprovedAt: last ? new Date(last) : null }
}
const idxTurn = (d) => {
  if (!Array.isArray(d.reviewSteps) || !d.reviewRequestedAt || CLOSED_ALL.includes(d.status) || d.status === '작성중') return ''
  return (d.reviewSteps.find(s => !s.isApproved) || {}).email || ''
}
// 결재선을 고친 쓰기에 함께 얹을 색인 값. 내부·외부발송의 차례(currentApproverEmail)는 보안 규칙이 쓰는 값이라
// 여기서는 수신 공문만 계산한다 (내부·외부는 기존 코드가 따로 맞춘다).
const indexPatchOf = (merged) => {
  const p = idxApprovers(merged.reviewSteps)
  if (!APPROVAL_TYPES.includes(merged.docType)) p.currentApproverEmail = idxTurn(merged)
  return p
}

exports.repairapprovals = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', '로그인이 필요합니다.')
  const facilityId = String(request.data?.facilityId || '')
  const apply = request.data?.apply === true
  if (!facilityId) throw new HttpsError('invalid-argument', 'facilityId 누락')

  const userSnap = await db().doc(`users/${request.auth.uid}`).get()
  const u = userSnap.exists ? userSnap.data() : {}
  if (u.role !== 'superadmin') throw new HttpsError('permission-denied', '최고관리자만 실행할 수 있습니다.')
  const by = String(request.auth.token.email || '')

  // 복원 되돌리기 (ER-024) — 근거가 틀린 복원을 취소한다.
  // 2026-09-16 에 읽음 기록을 근거로 되살린 8건 중 4건은 **검토요청 기록이 없었다**.
  // 승인이 저장되면 앱이 검토요청 기록도 함께 채우므로(v1.7.0 부터), 그 기록이 없다는 것은
  // **그 승인이 애초에 저장된 적이 없다**는 뜻이다 = 읽음 기록은 담당자가 자기 문서를 연 것이었다.
  // 잘못 만든 기록은 남겨 두는 것보다 지우는 편이 정직하다. 되돌린 사실은 문서에 남긴다.
  if (request.data?.mode === 'revert') {
    const list = Array.isArray(request.data?.fixes) ? request.data.fixes : []
    const out = []
    for (const f of list) {
      const ref = db().doc(`documents/${String(f.docId || '')}`)
      const snap1 = await ref.get()
      if (!snap1.exists) { out.push({ docId: f.docId, skipped: '문서 없음' }); continue }
      const data = snap1.data()
      if (data.facilityId !== facilityId) { out.push({ docId: f.docId, skipped: '다른 시설' }); continue }
      const steps = Array.isArray(data.reviewSteps) ? data.reviewSteps.map(s => ({ ...s })) : []
      const i = Number(f.stepIndex)
      if (!steps[i]) { out.push({ docId: f.docId, skipped: '단계 없음' }); continue }
      if (!steps[i].restoredAt) { out.push({ docId: f.docId, skipped: '복원한 단계가 아님 — 손대지 않음' }); continue }
      const who = steps[i].name || steps[i].email || ''
      const wasAt = steps[i].approvedAt
      delete steps[i].isApproved
      delete steps[i].approvedAt
      delete steps[i].restoredAt
      delete steps[i].restoredBy
      delete steps[i].restoredBasis
      const anyApproved = steps.some(s => s.isApproved && !isSkipped(s))
      const patch = {
        reviewSteps: steps,
        restoreRevertedAt: new Date(),
        restoreRevertedBy: by,
        restoreRevertedReason: String(f.reason || '복원 근거 오류 — 검토요청 기록이 없어 승인이 저장된 적이 없음')
      }
      if ('approvedCount' in data) patch.approvedCount = steps.filter(s => s.isApproved && !isSkipped(s) && !s.isDrafterStep).length
      if ('currentApproverEmail' in data) patch.currentApproverEmail = steps.find(s => !s.isApproved)?.email || ''
      if (!['완료', '완결', '발송완료', '취소'].includes(data.status)) {
        patch.status = anyApproved ? (APPROVAL_TYPES.includes(data.docType) ? '결재중' : '검토중') : '처리중'
      }
      out.push({
        docId: f.docId, no: data.draftNo || data.receiptNo || f.docId,
        title: String(data.title || '').slice(0, 50), step: i + 1, who,
        removedAt: wasAt && wasAt.toDate ? wasAt.toDate().toISOString() : String(wasAt || ''),
        status: patch.status || data.status || ''
      })
      Object.assign(patch, indexPatchOf({ ...data, ...patch }))   // R089
      if (apply) await ref.update(patch)
    }
    return { apply, facilityId, mode: 'revert', count: out.filter(o => !o.skipped).length, docs: out }
  }

  // 수동 복구 — auditapprovals 가 찾아낸 (문서·단계·시각)을 그대로 되살린다.
  // 문서만 봐서는 흔적이 없는 경우(마지막 승인이 통째로 지워져 앞뒤가 맞아 버린 경우)의 유일한 길이다.
  // 차례 정보 채우기 — R065(차례 검증) 배포 전에 상신돼 `currentApproverEmail` 이 없는 결재중 문서는
  // 규칙이 "차례를 알 수 없으면 거부"로 동작해 **누가 눌러도 승인이 저장되지 않는다**.
  // 결재선에서 다음 차례를 계산해 채워 주면 원래대로 결재가 이어진다. 승인 내용은 손대지 않는다.
  if (request.data?.mode === 'backfill') {
    const snapB = await db().collection('documents').where('facilityId', '==', facilityId).get()
    const out = []
    for (const d of snapB.docs) {
      const data = d.data()
      if (!APPROVAL_TYPES.includes(data.docType)) continue
      if (data.status !== '결재중') continue
      const steps = Array.isArray(data.reviewSteps) ? data.reviewSteps : []
      if (steps.length === 0) continue
      const hasTurn = 'currentApproverEmail' in data && String(data.currentApproverEmail || '') !== ''
      const hasCount = 'approvedCount' in data
      if (hasTurn && hasCount) continue
      const next = steps.find(s => !s.isApproved)
      const patch = {}
      if (!hasTurn) patch.currentApproverEmail = next?.email || ''
      if (!hasCount) patch.approvedCount = steps.filter(s => s.isApproved && !isSkipped(s) && !s.isDrafterStep).length
      patch.turnBackfilledAt = new Date()
      patch.turnBackfilledBy = by
      out.push({
        docId: d.id, no: data.draftNo || data.receiptNo || d.id,
        title: String(data.title || '').slice(0, 50),
        currentApproverEmail: patch.currentApproverEmail ?? data.currentApproverEmail,
        approvedCount: patch.approvedCount ?? data.approvedCount
      })
      if (apply) await d.ref.update(patch)
    }
    return { apply, facilityId, mode: 'backfill', count: out.length, docs: out }
  }

  const manual = Array.isArray(request.data?.fixes) ? request.data.fixes : []
  if (manual.length > 0) {
    const out = []
    for (const f of manual) {
      const ref = db().doc(`documents/${String(f.docId || '')}`)
      const snap1 = await ref.get()
      if (!snap1.exists) { out.push({ docId: f.docId, skipped: '문서 없음' }); continue }
      const data = snap1.data()
      if (data.facilityId !== facilityId) { out.push({ docId: f.docId, skipped: '다른 시설' }); continue }
      const steps = Array.isArray(data.reviewSteps) ? data.reviewSteps.map(s => ({ ...s })) : []
      const i = Number(f.stepIndex)
      if (!steps[i]) { out.push({ docId: f.docId, skipped: '단계 없음' }); continue }
      if (steps[i].isApproved) { out.push({ docId: f.docId, skipped: '이미 승인됨' }); continue }
      const at = new Date(f.approvedAt)
      if (isNaN(at.getTime())) { out.push({ docId: f.docId, skipped: '시각 없음' }); continue }
      steps[i].isApproved = true
      steps[i].approvedAt = at
      steps[i].restoredAt = new Date()
      steps[i].restoredBy = by
      steps[i].restoredBasis = String(f.basis || '알림 기록 대조')
      const patch = { reviewSteps: steps, approvalRepairedAt: new Date(), approvalRepairedBy: by }
      if ('approvedCount' in data) patch.approvedCount = steps.filter(s => s.isApproved && !isSkipped(s) && !s.isDrafterStep).length
      if ('currentApproverEmail' in data) patch.currentApproverEmail = steps.find(s => !s.isApproved)?.email || ''
      // 상태도 함께 맞춘다 — 승인을 되살리면 "검토 전(처리중)"이 아니라 "검토중"이어야 앞뒤가 맞는다.
      // 전 단계가 승인되면 종료 상태로 넘긴다(수신=완료 / 내부·외부=완결). 이미 종료된 문서는 건드리지 않는다.
      const allDone = steps.every(s => s.isApproved)
      const isApprovalDoc = APPROVAL_TYPES.includes(data.docType)
      if (!['완료', '완결', '발송완료', '취소'].includes(data.status)) {
        patch.status = allDone ? (isApprovalDoc ? '완결' : '완료') : (isApprovalDoc ? '결재중' : '검토중')
        if (allDone && !data.completedAt) {
          const last = steps.map(s => (s.approvedAt && s.approvedAt.toDate ? s.approvedAt.toDate() : new Date(s.approvedAt || 0)).getTime())
          const maxAt = Math.max(0, ...last.filter(Boolean))
          if (maxAt) patch.completedAt = new Date(maxAt)
        }
      }
      out.push({
        docId: f.docId, no: data.draftNo || data.receiptNo || data.inboundNo || f.docId,
        title: String(data.title || '').slice(0, 50), step: i + 1,
        who: steps[i].name || steps[i].email || '', at: at.toISOString(), basis: steps[i].restoredBasis,
        status: patch.status || data.status || ''
      })
      Object.assign(patch, indexPatchOf({ ...data, ...patch }))   // R089
      if (apply) await ref.update(patch)
    }
    return { apply, facilityId, mode: 'manual', count: out.filter(o => !o.skipped).length, docs: out }
  }

  const snap = await db().collection('documents').where('facilityId', '==', facilityId).get()
  const CLOSED = ['완료', '완결', '발송완료']
  const report = []

  for (const d of snap.docs) {
    const data = d.data()
    const steps = Array.isArray(data.reviewSteps) ? data.reviewSteps.map(s => ({ ...s })) : []
    if (steps.length === 0) continue

    // 되살려야 할 단계 = 미승인인데, 뒤에 승인된 단계가 있거나(순서 역전) 문서가 이미 종료된 경우
    const firstOpen = steps.findIndex(s => !s.isApproved)
    const inverted = firstOpen !== -1 && steps.slice(firstOpen + 1).some(s => s.isApproved)
    const closedGap = CLOSED.includes(data.status) && steps.some(s => !s.isApproved)
    if (!inverted && !closedGap) continue

    const lastApprovedIdx = steps.reduce((acc, s, i) => (s.isApproved ? i : acc), -1)
    const limitIdx = closedGap ? steps.length - 1 : lastApprovedIdx   // 여기까지는 승인돼 있어야 한다
    const fixes = []

    for (let i = 0; i <= limitIdx; i++) {
      if (steps[i].isApproved) continue
      // ① 읽음 시각
      let at = toMs(steps[i].readAt), basis = '읽음 기록(readAt)'
      // ② 앞뒤 승인 시각 사이
      if (!at) {
        let prev = 0
        for (let k = i - 1; k >= 0; k--) { if (steps[k].isApproved && !isSkipped(steps[k])) { prev = toMs(steps[k].approvedAt); break } }
        let next = 0
        for (let k = i + 1; k < steps.length; k++) { if (steps[k].isApproved && !isSkipped(steps[k])) { next = toMs(steps[k].approvedAt); break } }
        if (prev && next && next > prev) { at = Math.round((prev + next) / 2); basis = '앞뒤 단계 승인 시각 사이(추정)' }
        else if (next) { at = next; basis = '다음 단계 승인 시각(추정)' }
        else if (prev) { at = prev; basis = '앞 단계 승인 시각(추정)' }
      }
      // ③ 완결 시각
      if (!at) { at = toMs(data.completedAt) || toMs(data.submittedAt); basis = '문서 완결 시각(추정)' }
      if (!at) continue   // 근거가 하나도 없으면 손대지 않는다 (추측으로 날짜를 만들지 않는다)

      steps[i].isApproved = true
      steps[i].approvedAt = new Date(at)
      steps[i].restoredAt = new Date()
      steps[i].restoredBy = by
      steps[i].restoredBasis = basis
      fixes.push({ step: i + 1, who: steps[i].name || steps[i].email || '', at: new Date(at).toISOString(), basis })
    }
    if (fixes.length === 0) continue

    const approvedCount = steps.filter(s => s.isApproved && !isSkipped(s) && !s.isDrafterStep).length
    const currentApproverEmail = steps.find(s => !s.isApproved)?.email || ''
    const patch = { reviewSteps: steps, approvalRepairedAt: new Date(), approvalRepairedBy: by }
    if ('approvedCount' in data) patch.approvedCount = approvedCount
    if ('currentApproverEmail' in data) patch.currentApproverEmail = currentApproverEmail

    report.push({
      docId: d.id,
      no: data.draftNo || data.receiptNo || data.inboundNo || d.id,
      title: String(data.title || '').slice(0, 50),
      status: data.status || '',
      fixes
    })
    Object.assign(patch, indexPatchOf({ ...data, ...patch }))   // R089
    if (apply) await d.ref.update(patch)
  }

  return { apply, facilityId, count: report.length, docs: report }
})

// ── ⑪ 외부접수 번호 다시 매기기 (R093) ─────────────────────
// 외부접수 번호(외부접수-N)는 2026-09-02 에 생겼다. 그 전에 접수된 문서에는 번호가 없어서
// "100건을 받았는데 번호는 29번까지"처럼 대장과 번호가 맞지 않았다.
// 그래서 해마다 그해 접수된 수신 공문 **전부**를 접수일시(receiptDate) 순으로 1번부터 다시 매긴다.
// 같은 시각이면 접수번호(YYYYMMDD-NNN) 순. 포털로 도착만 하고 아직 접수하지 않은 문서(접수번호 없음)는 뺀다.
// 이미 번호가 있던 문서의 번호가 바뀌면 **이전 번호·바꾼 시각·바꾼 사람**을 문서에 남긴다 (점검 때 설명 근거).
// 끝나면 그해 카운터를 마지막 번호로 맞춰 다음 접수가 이어서 받는다.
// 안전장치: 시설 관리자·최고관리자 · 기본 미리보기 · 실행 후 중복 번호 재검사.
// 여러 번 실행해도 결과가 같다 — 실행 중 새 접수가 끼어들었으면 다시 실행하면 맞춰진다.
const INBOUND_PREFIX = '외부접수'
const kstYear = (ms) => new Date(ms + 9 * 3600 * 1000).getUTCFullYear()
const planInboundNumbers = (docs) => {
  const byYear = new Map()
  for (const d of docs) {
    const data = d.data()
    if (APPROVAL_TYPES.includes(data.docType)) continue          // 내부·외부발송은 대상 아님
    if (!data.receiptNo) continue                                 // 아직 접수 전(포털도착)
    const at = toMs(data.receiptDate) || toMs(data.createdAt)
    if (!at) continue
    const y = kstYear(at)
    if (!byYear.has(y)) byYear.set(y, [])
    byYear.get(y).push({ ref: d.ref, id: d.id, data, at })
  }
  const plan = []
  const years = []
  for (const [year, list] of [...byYear.entries()].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => (a.at - b.at) || String(a.data.receiptNo).localeCompare(String(b.data.receiptNo)))
    list.forEach((x, i) => {
      const seq = i + 1
      const no = `${INBOUND_PREFIX}-${seq}`
      const cur = String(x.data.inboundNo || '')
      if (cur === no && x.data.inboundSeq === seq && x.data.inboundYear === year) return
      plan.push({ ...x, year, seq, no, prev: cur })
    })
    years.push({ year, total: list.length })
  }
  return { plan, years }
}
exports.renumberinbound = onCall({ timeoutSeconds: 300 }, async (request) => {
  const facilityId = String(request.data?.facilityId || '')
  if (!facilityId) throw new HttpsError('invalid-argument', 'facilityId 누락')
  await assertCaller(request, facilityId, true)
  const apply = request.data?.apply === true
  const by = String(request.auth.token.email || '')

  const snap = await db().collection('documents').where('facilityId', '==', facilityId).get()
  const { plan, years } = planInboundNumbers(snap.docs)

  let verified = null
  if (apply) {
    const now = new Date()
    for (let i = 0; i < plan.length; i += 400) {
      const batch = db().batch()
      plan.slice(i, i + 400).forEach(c => {
        const patch = {
          inboundNo: c.no, inboundSeq: c.seq, inboundYear: c.year,
          inboundRenumberedAt: now, inboundRenumberedBy: by
        }
        if (c.prev && c.prev !== c.no) {
          patch.inboundNoPrev = c.prev   // 화면·검색이 쓰는 "이전 번호" (가장 최근 것)
          patch.inboundNoHistory = FieldValue.arrayUnion({
            from: c.prev, to: c.no, at: now, by, reason: '접수일시 순 전체 재부여'
          })
        }
        batch.update(c.ref, patch)
      })
      await batch.commit()
    }
    for (const y of years) {
      await db().doc(`counters/${facilityId}_INBOUND_${y.year}`).set({ seq: y.total }, { merge: true })
    }
    // 실행 후 재검사 — 같은 해에 같은 번호가 둘 이상이면 실행 중 새 접수가 끼어든 것이다
    const after = await db().collection('documents').where('facilityId', '==', facilityId).get()
    const seen = new Map()
    let dup = 0
    after.docs.forEach(d => {
      const v = d.data()
      if (APPROVAL_TYPES.includes(v.docType) || !v.inboundNo) return
      const k = `${v.inboundYear}|${v.inboundNo}`
      if (seen.has(k)) dup++; else seen.set(k, d.id)
    })
    const rest = planInboundNumbers(after.docs).plan.length
    verified = { duplicates: dup, remaining: rest, ok: dup === 0 && rest === 0 }
  }

  const fmt = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')
  return {
    apply, facilityId, total: years.reduce((a, y) => a + y.total, 0), years,
    count: plan.length,
    changed: plan.filter(c => c.prev).length,
    assigned: plan.filter(c => !c.prev).length,
    verified,
    docs: plan.slice(0, 300).map(c => ({
      receiptNo: c.data.receiptNo, title: String(c.data.title || '').slice(0, 40),
      at: fmt(c.at), from: c.prev || '', to: c.no
    }))
  }
})

// ── ⑩ 결재 색인 정비 (R089) ───────────────────────────────
// 색인을 도입하기 전의 문서에 색인 값을 채우고, 이후에는 **어긋난 곳이 없는지 점검**하는 데 쓴다.
// 결재선(reviewSteps)에 이미 저장된 사실을 옮겨 적을 뿐이다 — 결재·날짜·상태는 하나도 바꾸지 않는다.
// 기본은 미리보기. apply:true 일 때만 쓰고, 다 쓰면 시설에 "색인 준비됨"(approvalIndexVersion) 표시를 남긴다.
// 이 표시가 있어야 내 문서함이 색인으로 조회한다 — 채우기 전에 바꾸면 목록이 비어 보이기 때문이다.
// 권한: 그 시설 관리자 또는 최고관리자.
const sameList = (a, b) => {
  const x = [...(a || [])].sort(), y = [...(b || [])].sort()
  return x.length === y.length && x.every((v, i) => v === y[i])
}
exports.reindexapprovals = onCall({ timeoutSeconds: 300 }, async (request) => {
  const facilityId = String(request.data?.facilityId || '')
  if (!facilityId) throw new HttpsError('invalid-argument', 'facilityId 누락')
  await assertCaller(request, facilityId, true)
  const apply = request.data?.apply === true
  const by = String(request.auth.token.email || '')

  const snap = await db().collection('documents').where('facilityId', '==', facilityId).get()
  const changes = []
  const counts = { approvers: 0, lastAt: 0, turn: 0, internalTurn: 0 }
  for (const d of snap.docs) {
    const data = d.data()
    if (!Array.isArray(data.reviewSteps)) continue
    const want = idxApprovers(data.reviewSteps)
    const patch = {}
    if (!sameList(data.approverEmails, want.approverEmails)) { patch.approverEmails = want.approverEmails; counts.approvers++ }
    if (toMs(data.lastApprovedAt) !== toMs(want.lastApprovedAt)) { patch.lastApprovedAt = want.lastApprovedAt; counts.lastAt++ }
    if (!APPROVAL_TYPES.includes(data.docType)) {
      const t = idxTurn(data)
      if (String(data.currentApproverEmail || '') !== t) { patch.currentApproverEmail = t; counts.turn++ }
    } else if (data.status === '작성중' && String(data.currentApproverEmail || '') !== '') {
      // 회수·반려로 기안자 손에 돌아간 문서 — 차례인 결재자가 없다 (보안 규칙은 결재중 문서에서만 이 값을 본다)
      patch.currentApproverEmail = ''; counts.internalTurn++
    } else if (data.status === '결재중' && !String(data.currentApproverEmail || '')) {
      // R065 이전 상신 문서 — 차례를 몰라 승인이 거부되던 문서 (repairapprovals backfill 과 같은 계산)
      patch.currentApproverEmail = (data.reviewSteps.find(s => !s.isApproved) || {}).email || ''
      counts.internalTurn++
    }
    if (Object.keys(patch).length === 0) continue
    changes.push({ ref: d.ref, patch, no: data.draftNo || data.receiptNo || data.inboundNo || d.id,
      title: String(data.title || '').slice(0, 40), fields: Object.keys(patch) })
  }

  if (apply) {
    for (let i = 0; i < changes.length; i += 400) {
      const batch = db().batch()
      changes.slice(i, i + 400).forEach(c => batch.update(c.ref, { ...c.patch, approvalIndexedAt: new Date() }))
      await batch.commit()
    }
    await db().doc(`facilities/${facilityId}`).set({
      approvalIndexVersion: 1, approvalIndexedAt: new Date(), approvalIndexedBy: by
    }, { merge: true })
  }
  const facSnap = await db().doc(`facilities/${facilityId}`).get()
  return {
    apply, facilityId, total: snap.size, count: changes.length, counts,
    indexReady: !!(facSnap.exists && facSnap.data().approvalIndexVersion >= 1),
    docs: changes.slice(0, 50).map(c => ({ no: c.no, title: c.title, fields: c.fields }))
  }
})

// ── ⑨ 지워진 결재 추적 (ER-021 보강, 2026-09-16) ─────────────────────────────
// 문서만 봐서는 **지워진 결재를 알 수 없는 경우**가 있다. 낡은 화면이 결재선을 덮어쓸 때
// 마지막 승인들이 통째로 사라지면, 남은 결재선은 "아직 아무도 결재 안 함"으로 앞뒤가 맞는다.
// 그래서 문서 밖의 기록과 대조한다 — **알림함**(users/{uid}/notifications, 서버가 남긴다).
//   · "결재/검토 요청 — 내 차례" 알림이 X 에게 갔다 = 그 직전 단계가 그때 승인됐다는 뜻
//   · "결재/검토 완료" 알림이 갔다 = 그 시점에 전 단계가 승인돼 있었다는 뜻
// 지금 문서에 그 승인이 없으면, **그 알림 시각이 곧 원래 승인 시각의 근거**가 된다.
// 알림함은 15일 보관(사용자가 알림함을 열 때 정리)이라 오래된 건은 남아 있을 수도, 없을 수도 있다.
// 읽기만 한다 — 아무것도 고치지 않는다.
exports.auditapprovals = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', '로그인이 필요합니다.')
  const facilityId = String(request.data?.facilityId || '')
  if (!facilityId) throw new HttpsError('invalid-argument', 'facilityId 누락')
  const userSnap0 = await db().doc(`users/${request.auth.uid}`).get()
  if ((userSnap0.exists ? userSnap0.data() : {}).role !== 'superadmin') {
    throw new HttpsError('permission-denied', '최고관리자만 실행할 수 있습니다.')
  }

  const docsSnap = await db().collection('documents').where('facilityId', '==', facilityId).get()
  const docs = new Map()
  docsSnap.forEach(d => docs.set(d.id, d.data()))

  const usersSnap = await db().collection('users').where('facilityId', '==', facilityId).get()
  const evidence = []      // 지워진 것으로 보이는 승인
  let notiCount = 0, oldest = null

  for (const u of usersSnap.docs) {
    const email = String(u.data().email || '')
    if (!email) continue
    const nots = await u.ref.collection('notifications').get()
    for (const n of nots.docs) {
      const nd = n.data()
      notiCount++
      const at = nd.at ? new Date(nd.at) : null
      if (at && (!oldest || at < oldest)) oldest = at
      if (!nd.docId || !at) continue
      const data = docs.get(String(nd.docId))
      if (!data) continue
      const steps = Array.isArray(data.reviewSteps) ? data.reviewSteps : []
      if (steps.length === 0) continue
      const title = String(nd.title || '')
      const isRequest = /요청|차례/.test(title)
      const isDone = /완료/.test(title)
      if (!isRequest && !isDone) continue

      // 이 알림이 "그 시점에 승인돼 있었어야 한다"고 말하는 단계 범위
      let upto = -1
      if (isRequest) {
        const myIdx = steps.findIndex(s => String(s.email || '') === email)
        if (myIdx <= 0) continue
        upto = myIdx - 1                 // 내 앞 단계까지는 승인돼 있었어야 한다
      } else {
        upto = steps.length - 1          // 완료 알림이면 전 단계
      }
      for (let i = 0; i <= upto; i++) {
        const s = steps[i]
        if (s.isApproved) continue
        if (isSkipped(s)) continue
        evidence.push({
          docId: String(nd.docId),
          no: data.draftNo || data.receiptNo || data.inboundNo || String(nd.docId),
          docTitle: String(data.title || '').slice(0, 50),
          status: data.status || '',
          stepIndex: i,
          stepName: s.name || s.email || '',
          stepEmail: s.email || '',
          evidenceAt: at.toISOString(),
          evidenceTitle: title,
          notifiedTo: email
        })
      }
    }
  }

  // 같은 (문서·단계) 가 여러 알림에 걸리면 **가장 이른** 근거 하나만 남긴다
  const best = new Map()
  for (const e of evidence) {
    const k = `${e.docId}#${e.stepIndex}`
    if (!best.has(k) || e.evidenceAt < best.get(k).evidenceAt) best.set(k, e)
  }
  const list = [...best.values()].sort((a, b) => a.evidenceAt.localeCompare(b.evidenceAt))
  return {
    facilityId,
    documents: docsSnap.size,
    users: usersSnap.size,
    notifications: notiCount,
    oldestNotification: oldest ? oldest.toISOString() : null,
    count: list.length,
    items: list
  }
})

// ── AI 커넥터 (SPEC-MCP-CONNECTOR-001) ──
// MCP·OAuth 서버(mcpserver)와 직원 스스로 연결 해제(mcprevokeself).
// 배포 분석 시간을 아끼려고 처리기는 첫 요청 때 지연 로드한다(googleapis 와 같은 이유).
// 호스팅 rewrite(firebase.json): /mcp, /.well-known/oauth-*, /oauth/** → mcpserver (반드시 "**" 앞).
let mcpHttpHandler = null
exports.mcpserver = onRequest((req, res) => {
  if (!mcpHttpHandler) mcpHttpHandler = require('./mcp/http').createMcpHttpHandler()
  return mcpHttpHandler(req, res)
})

exports.mcprevokeself = onCall((request) => require('./mcp/selfRevoke').handleSelfRevoke(request))
