/**
 * 구글 드라이브 업로드 — 공용 유틸
 *
 * v2.2 (R067): 정본 경로 = **서버(함수) 경유** (`uploadViaFunction`·`copyPortalViaFunction`).
 *   브라우저 → Storage 손수레(callable 10MB 한계 우회) → 함수가 시설 계정 명의(OAuth drive.file)로
 *   드라이브 앱 폴더에 저장. 온보딩 = [설정 > 드라이브 연결] 1클릭. 스크립트 방식은 폐기했다.
 * 구(앱스 스크립트) 함수들은 전환 완료 시 제거 예정 — 새 코드에서 쓰지 말 것.
 */
import { ref as storageRef, uploadBytes } from 'firebase/storage'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { app, auth, storage } from '../firebase/config'
import { oversizeMessage, explainUploadError } from './uploadLimit'
import { logError, ERROR_KIND } from './errorLog'

const fns = () => getFunctions(app, 'asia-northeast3')

/**
 * 파일 1개를 서버(함수) 경유로 시설 드라이브에 올립니다 (R067 정본 경로).
 * 실패는 예외 — 함수의 한국어 메시지(미연결·권한 등)를 그대로 전달합니다.
 * @param {{ facilityId: string, docNo: string, category?: string, file: File }} p
 * @returns {Promise<{fileId: string, fileUrl: string, fileName: string, folderId: string}>}
 */
export const uploadViaFunction = async ({ facilityId, docNo, category, file }) => {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('로그인이 필요합니다.')
  // 저장소 규칙의 크기 한도(30MB)를 넘으면 "권한 없음"으로만 거부된다 — 올리기 전에 이유를 알린다
  const tooBig = oversizeMessage(file)
  if (tooBig) throw new Error(tooBig)
  // 손수레 경로는 자기 uid 밑에만 쓸 수 있다 (storage.rules) — 파일명 충돌은 시각으로 회피
  const path = `upload/${uid}/${Date.now()}_${file.name}`
  // 실패는 화면 안에서만 일어나 서버 기록에 남지 않는다 → 오류 기록(errorLogs)에 원래 코드·메시지 그대로 남긴다 (v2.1.63)
  const fileInfo = { fileName: file.name, fileSize: file.size, docNo }
  try {
    await uploadBytes(storageRef(storage, path), file)
  } catch (e) {
    logError({ kind: ERROR_KIND.UPLOAD, where: '붙임 업로드 · 저장소(upload/)', error: e, ...fileInfo })
    const why = explainUploadError(e, file)
    if (why) throw new Error(why)
    throw e
  }
  const call = httpsCallable(fns(), 'driveupload')
  try {
    const { data } = await call({
      facilityId, storagePath: path, fileName: file.name,
      mimeType: file.type || 'application/octet-stream', docNo, ...(category ? { category } : {})
    })
    return data
  } catch (e) {
    logError({ kind: ERROR_KIND.UPLOAD, where: '붙임 업로드 · 드라이브 저장(driveupload)', error: e, ...fileInfo })
    throw e
  }
}

/**
 * 포털 첨부를 발신 시설 드라이브에서 **내(수신) 시설 드라이브**로 서버가 직접 복사합니다 (R067).
 * 링크 공유가 필요 없어 어느 도메인·워크스페이스든 동작. 레거시(스크립트로 올린) 파일은 불가 —
 * 호출 전에 걸러서 링크 참조로 남기세요.
 * @param {{ senderFacilityId: string, receiverFacilityId: string, sourceFileId: string, fileName?: string, docNo: string }} p
 */
export const copyPortalViaFunction = async (p) => {
  const call = httpsCallable(fns(), 'driveportalcopy')
  try {
    const { data } = await call(p)
    return data
  } catch (e) {
    logError({ kind: ERROR_KIND.CALLABLE, where: '포털 첨부 복사(driveportalcopy)', error: e, fileName: p?.fileName, docNo: p?.docNo })
    throw e
  }
}

/**
 * 함수 경로로 올린 첨부를 휴지통으로 보냅니다 (30일 복구 가능).
 * 레거시(스크립트) 파일은 앱 권한 밖 — 호출 전에 걸러서 "드라이브에서 직접" 안내하세요.
 * @param {{ facilityId: string, fileId: string }} p
 */
export const deleteViaFunction = async (p) => {
  const call = httpsCallable(fns(), 'drivedelete')
  try {
    await call(p)
  } catch (e) {
    logError({ kind: ERROR_KIND.CALLABLE, where: '붙임 삭제(drivedelete)', error: e })
    throw e
  }
}

/* ── 이하 구(앱스 스크립트) 경로 — 전환 완료 시 제거 예정 ─────────────────── */

/** 파일을 base64 본문(data: 접두 제외)으로 변환합니다. */
export const fileToBase64 = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

/**
 * 파일 1개를 드라이브에 올립니다. 폴더 경로 = (category/)문서번호/ — 스크립트가 만든다.
 * 실패는 예외로 던집니다 (HTTP 200 + success:false 도 실패다 — F-4 교훈, 응답을 믿지 말고 확인).
 *
 * @param {string} appsScriptUrl 시설 설정의 웹앱 URL
 * @param {{ docNo: string, category?: string, file: File }} p docNo=드라이브 폴더명(접수번호·기안번호)
 * @returns {Promise<{fileId: string, fileUrl: string, fileName: string, folderId: string}>}
 */
/**
 * 링크 공유된 파일(다른 시설이 보낸 첨부)을 **내 드라이브**로 복사합니다 (v2.1 포털 직통).
 * 구글 서버 안에서 복사 — 다운로드/재업로드 없음. 실패는 예외로 던집니다.
 *
 * @param {string} appsScriptUrl 내 시설의 웹앱 URL (남의 것이 아님 — 격리 원칙)
 * @param {{ fileId: string, docNo: string, category?: string, fileName?: string }} p
 * @returns {Promise<{fileId: string, fileUrl: string, fileName: string, folderId: string}>}
 */
export const copyDriveFile = async (appsScriptUrl, { fileId, docNo, category, fileName }) => {
  const res = await fetch(appsScriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({
      action: 'copyFile',
      fileId,
      receiptNo: docNo,
      ...(category ? { category } : {}),
      ...(fileName ? { fileName } : {})
    })
  })
  const data = await res.json()
  if (!data.success) throw new Error(data.message || '드라이브 파일 복사 실패')
  return data
}

export const uploadToDrive = async (appsScriptUrl, { docNo, category, file }) => {
  const fileBase64 = await fileToBase64(file)
  const res = await fetch(appsScriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({
      action: 'upload',
      receiptNo: docNo,          // 스크립트 인터페이스 이름 (수신·발송 공용 폴더명 자리)
      ...(category ? { category } : {}),
      fileName: file.name,
      fileBase64,
      mimeType: file.type
    })
  })
  const data = await res.json()
  if (!data.success) throw new Error(data.message || '드라이브 업로드 실패')
  return data
}
