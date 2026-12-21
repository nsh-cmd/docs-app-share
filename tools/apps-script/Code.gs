/**
 * 공문서 관리 시스템 — Google Drive 첨부파일 업로드 & Slack 알림
 * ==============================================================
 * 이 파일이 원본입니다. 앱의 설정 화면·설치 마법사의 「코드 복사」가
 * 이 파일을 그대로 보여줍니다 (?raw 임포트) — 여기만 고치면 세 곳이 함께 바뀝니다.
 * 설치·수정(URL 유지) 절차는 같은 폴더의 README.md 참조.
 *
 * ⚙️ 스크립트 속성(프로젝트 설정 > 스크립트 속성)에서 아래 값을 설정하세요:
 *   - DRIVE_FOLDER_ID    : 첨부파일 저장 폴더 ID  (필수)
 *   - SLACK_WEBHOOK_URL  : Slack 알림 URL          (선택)
 *   - ORG_NAME           : 기관명, Slack 메시지용  (선택)
 *
 * 앱과의 약속 (바꾸면 앱도 같이 바꿔야 합니다):
 *   upload:       { action:'upload', receiptNo, fileName, fileBase64, mimeType, category? }
 *                 → { success:true, fileId, fileUrl, fileName, folderId, shared }
 *   copyFile:     { action:'copyFile', fileId, receiptNo, category?, fileName? }
 *                 → { success:true, fileId, fileUrl, fileName, folderId, shared }
 *                 ※ shared:false = 파일은 저장됐지만 「링크로 보기」 공유는 못 걸었다
 *                    (실행 계정에 외부 공유 권한이 없는 조직). 업로드 자체는 성공이다.
 *                 (v2.1 포털 직통 — 다른 시설이 링크 공유한 파일을 내 드라이브로 복사해 보관.
 *                  구글 서버 안에서 복사하므로 다운로드/재업로드가 없습니다.)
 *   downloadFile: { action:'downloadFile', fileId }
 *                 → { success:true, fileBase64, fileName, mimeType }
 *                 (v2.1.6 포털 중계 R063 — 내 드라이브의 첨부를 꺼내 Storage 임시 보관소에
 *                  올리기 위한 것. 링크 공유 없이 시설 간 첨부를 전달한다.)
 *   deleteFile:   { action:'deleteFile', fileId }     → { success:true, message }
 *   deleteFolder: { action:'deleteFolder', folderId } → { success:true, message }
 *   notify:       { action:'notify', text }           → { success:true }
 *   오류 공통:                                          → { success:false, message }
 *
 * 폴더 구조: [DRIVE_FOLDER_ID 폴더] / (category — 보낼 때만) / [문서번호] / 파일들
 *   - 수신 공문(현재 앱): category 없이 보냄 → 기존과 동일하게 문서번호 폴더 바로 생성
 *   - 내부·외부문서(v2.1~): category('내부문서' 등)를 보내면 그 층 밑으로 분리됨
 */

function getConfig(key) {
  return PropertiesService.getScriptProperties().getProperty(key) || '';
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action || 'upload';

    let result;
    switch (action) {
      case 'upload':       result = handleFileUpload(data);      break;
      case 'copyFile':     result = handleCopyFile(data);        break;
      case 'downloadFile': result = handleDownloadFile(data);    break;
      case 'deleteFile':   result = handleDeleteFile(data);      break;
      case 'deleteFolder': result = handleDeleteFolder(data);    break;
      case 'notify':       result = sendSlackNotification(data); break;
      default: result = { success: false, message: '알 수 없는 action: ' + action };
    }

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── 파일 업로드 ──────────────────────────────────────────────────────
function handleFileUpload(data) {
  const folderId = getConfig('DRIVE_FOLDER_ID');
  if (!folderId) return { success: false, message: 'DRIVE_FOLDER_ID 설정 안됨' };

  const folder = DriveApp.getFolderById(folderId);
  const fileName = data.fileName || '첨부파일_' + new Date().getTime();
  const blob = Utilities.newBlob(
    Utilities.base64Decode(data.fileBase64),
    data.mimeType || 'application/octet-stream',
    fileName
  );

  // (category — 있을 때만) / 문서번호 순으로 내려가며 폴더를 재사용·생성
  let targetFolder = folder;
  if (data.category) {
    targetFolder = getOrCreateFolder(targetFolder, String(data.category));
  }
  if (data.receiptNo) {
    targetFolder = getOrCreateFolder(targetFolder, String(data.receiptNo));
  }

  const file = targetFolder.createFile(blob);

  return {
    success: true,
    fileId:   file.getId(),
    fileUrl:  file.getUrl(),
    fileName: file.getName(),
    folderId: targetFolder.getId(),
    shared:   trySetLinkSharing(file)
  };
}

// ── 링크 공유 (실패해도 업로드는 성공이다) ────────────────────────────
// 직원들이 문서 상세의 링크로 파일을 열 수 있게 「링크가 있는 모든 사용자 보기」로 연다.
//
// ⚠️ 실패를 삼키는 이유(2026-08-21 실측): 조직 정책상 **외부 링크 공유 권한이 없는 계정**으로
// 스크립트가 실행되면 이 호출만 "액세스가 거부됨"으로 실패한다. 예전엔 이 실패가 업로드 전체를
// 실패로 만들어서 — **파일은 이미 저장됐는데 앱은 실패로 처리** — 드라이브에 앱이 모르는 미아
// 파일이 남았다. 저장이 본질이고 링크 공유는 편의이므로 분리한다.
// shared:false 면 앱이 "링크로 열기"만 안 되는 상태로 알려 준다(파일은 폴더 권한으로 접근).
function trySetLinkSharing(file) {
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return true;
  } catch (err) {
    return false;
  }
}

function getOrCreateFolder(parent, name) {
  const iter = parent.getFoldersByName(name);
  return iter.hasNext() ? iter.next() : parent.createFolder(name);
}

// ── 파일 복사 (v2.1 포털 직통 — 링크 공유된 남의 파일을 내 드라이브로) ────────
// 링크만 믿으면 보낸 쪽이 파일을 지울 때 내 기록이 깨집니다. 접수하는 순간 내 사본을 뜹니다.
function handleCopyFile(data) {
  const folderId = getConfig('DRIVE_FOLDER_ID');
  if (!folderId) return { success: false, message: 'DRIVE_FOLDER_ID 설정 안됨' };
  if (!data.fileId) return { success: false, message: 'fileId 누락' };
  try {
    let target = DriveApp.getFolderById(folderId);
    if (data.category)  target = getOrCreateFolder(target, String(data.category));
    if (data.receiptNo) target = getOrCreateFolder(target, String(data.receiptNo));
    const src = DriveApp.getFileById(data.fileId);   // 링크 공유(보기) 파일이면 접근 가능
    const file = src.makeCopy(data.fileName || src.getName(), target);
    return {
      success: true,
      fileId:   file.getId(),
      fileUrl:  file.getUrl(),
      fileName: file.getName(),
      folderId: target.getId(),
      shared:   trySetLinkSharing(file)   // 공유 실패는 복사 실패가 아니다 (업로드와 같은 규율)
    };
  } catch (err) {
    return { success: false, message: '파일 복사 실패: ' + err.message };
  }
}

// ── 파일 내려받기 (v2.1.6 포털 중계 R063) ────────────────────────────
// 내 드라이브의 첨부를 base64 로 꺼내 준다. 앱이 이것을 Storage 임시 보관소에 올리고,
// 받는 시설이 접수할 때 내려받아 자기 드라이브에 저장한다 — 링크 공유가 필요 없어
// 외부 공유가 막힌 조직·다른 워크스페이스 시설과도 첨부가 오간다.
function handleDownloadFile(data) {
  if (!data.fileId) return { success: false, message: 'fileId 누락' };
  try {
    const file = DriveApp.getFileById(data.fileId);
    const blob = file.getBlob();
    return {
      success: true,
      fileBase64: Utilities.base64Encode(blob.getBytes()),
      fileName: file.getName(),
      mimeType: blob.getContentType() || 'application/octet-stream'
    };
  } catch (err) {
    return { success: false, message: '파일 내려받기 실패: ' + err.message };
  }
}

// ── 파일 삭제 (휴지통 이동 — 30일 안에는 되살릴 수 있다) ────────────
function handleDeleteFile(data) {
  if (!data.fileId) return { success: false, message: 'fileId 누락' };
  try {
    DriveApp.getFileById(data.fileId).setTrashed(true);
    return { success: true, message: '파일을 휴지통으로 이동했습니다.' };
  } catch (err) {
    return { success: false, message: '파일 삭제 실패: ' + err.message };
  }
}

// ── 폴더 삭제 (폴더 내 파일 전체 포함, 휴지통 이동) ────────────────
function handleDeleteFolder(data) {
  if (!data.folderId) return { success: false, message: 'folderId 누락' };
  try {
    DriveApp.getFolderById(data.folderId).setTrashed(true);
    return { success: true, message: '폴더를 휴지통으로 이동했습니다.' };
  } catch (err) {
    return { success: false, message: '폴더 삭제 실패: ' + err.message };
  }
}

// ── Slack 알림 ───────────────────────────────────────────────────────
function sendSlackNotification(data) {
  const slackUrl = getConfig('SLACK_WEBHOOK_URL');
  if (!slackUrl) return { success: false, message: 'SLACK_WEBHOOK_URL 설정 안됨' };
  sendSlack(slackUrl, data.text || ':bell: 새 알림이 있습니다.');
  return { success: true };
}

function sendSlack(webhookUrl, text) {
  UrlFetchApp.fetch(webhookUrl, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ text: text })
  });
}

// ── GET 요청 (연결 테스트 — 웹앱 URL을 브라우저로 열어 확인) ────────
function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok', message: '스크립트 정상 작동 중' }))
    .setMimeType(ContentService.MimeType.JSON);
}
