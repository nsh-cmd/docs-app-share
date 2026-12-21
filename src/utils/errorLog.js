/**
 * 화면 오류 기록 (v2.1.63)
 *
 * 왜 만드나: 붙임 업로드가 "storage/retry-limit-exceeded" 로 실패했는데
 * 실패가 **브라우저 안에서** 일어나 서버(함수) 기록에는 아무것도 남지 않았다. 누가·언제·어떤 파일·어떤 연결 상태에서
 * 실패했는지 알 길이 없었다. 그래서 화면 쪽 오류를 Firestore `errorLogs` 에 남기고 관리자가 [관리 > 오류 기록]에서 본다.
 *
 * 저장 모양: 최상위 `errorLogs/{자동 ID}` + `facilityId` 칸 (pdfArchives·numberGaps 와 같은 멀티테넌트 방식).
 *   createdAt = 서버 시각, expireAt = 지금 + 90일 — 관리자가 콘솔에서 켠 TTL 정책이 지운다. 고치기·지우기 길은 없다(firestore.rules).
 *
 * 규율 — **기록이 업무를 막으면 안 된다.**
 *   · logError 는 절대 예외를 던지지 않고, 기다릴 것(Promise)도 돌려주지 않는다. 자기 실패는 콘솔에만 남긴다.
 *   · 로그인 안 됨·승인 대기·시설 모름이면 조용히 건너뛴다 (규칙이 어차피 거부한다).
 *   · 폭주 방지 — 같은 오류는 1분에 한 번, 한 페이지(새로고침 전)에서 최대 20건. 오류가 되풀이되는 화면이 Firestore 를 채우지 못한다.
 *
 * 칸 목록·길이 한도는 firestore.rules errorLogs 블록과 같아야 한다 — tools/check-error-log.mjs(npm test)가 어긋나면 실패한다.
 */
import { collection, addDoc, serverTimestamp, Timestamp, query, where, orderBy, limit, getDocs } from 'firebase/firestore'
import { db, auth } from '../firebase/config'

/** 오류 종류 — 관리 화면의 종류 거르기 기준 */
export const ERROR_KIND = { UPLOAD: 'upload', CALLABLE: 'callable', VUE: 'vue', UNHANDLED: 'unhandled' }
export const ERROR_KIND_LABEL = { upload: '붙임 업로드', callable: '서버 호출', vue: '화면 오류', unhandled: '처리 안 된 오류' }

/** 저장 칸 — 규칙의 keys().hasOnly 목록과 같다 */
export const ERROR_LOG_FIELDS = [
  'createdAt', 'expireAt', 'facilityId', 'uid', 'email', 'kind', 'where', 'route', 'code', 'message',
  'fileName', 'fileSize', 'docNo', 'appVersion', 'online', 'userAgent'
]
/** 글자 수 한도 — 규칙의 elStr(d.칸, 한도) 와 같다 */
export const ERROR_LOG_LIMITS = { where: 100, route: 200, code: 100, message: 500, fileName: 200, docNo: 100, userAgent: 300, appVersion: 20 }
export const ERROR_LOG_TTL_DAYS = 90
export const ERROR_LOG_MAX_PER_SESSION = 20
const SAME_ERROR_WINDOW_MS = 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const cut = (v, n) => String(v ?? '').slice(0, n)

/**
 * 기록 한 줄의 저장 모양 (순수 함수 — 검사·규칙 검사가 그대로 쓴다).
 * @param {{ kind: string, where: string, error?: any, code?: string, message?: string,
 *           fileName?: string, fileSize?: number, docNo?: string }} input
 * @param {{ facilityId: string, uid: string, email: string, route?: string, appVersion?: string, online?: any, userAgent?: string }} ctx
 * @param {number} nowMs 만료일 계산 기준 (Date.now())
 * @param {any} createdAt 서버 시각 표시 (serverTimestamp())
 */
export const buildErrorLog = (input, ctx, nowMs, createdAt) => {
  const err = input?.error
  const kind = Object.values(ERROR_KIND).includes(input?.kind) ? input.kind : ERROR_KIND.UNHANDLED
  const rawMsg = input?.message || (err && typeof err === 'object' ? err.message : err) || ''
  const code = input?.code || (err && typeof err === 'object' ? (err.code || (err.name && err.name !== 'Error' ? err.name : '')) : '') || ''
  const size = Number(input?.fileSize)
  const L = ERROR_LOG_LIMITS
  return {
    createdAt,
    expireAt: Timestamp.fromMillis(nowMs + ERROR_LOG_TTL_DAYS * DAY_MS),
    facilityId: String(ctx.facilityId || ''),
    uid: String(ctx.uid || ''),
    email: String(ctx.email || ''),
    kind,
    where: cut(input?.where, L.where),
    route: cut(ctx.route, L.route),
    code: cut(code, L.code),
    message: cut(String(rawMsg).trim() || '(메시지 없음)', L.message),
    fileName: cut(input?.fileName, L.fileName),
    fileSize: Number.isFinite(size) && size >= 0 ? Math.floor(size) : null,
    docNo: cut(input?.docNo, L.docNo),
    appVersion: cut(ctx.appVersion, L.appVersion),
    online: !!ctx.online,
    userAgent: cut(ctx.userAgent, L.userAgent)
  }
}

/**
 * 폭주 방지 판정기 — 같은 열쇠는 windowMs 안에 한 번, 전체 max 건까지만 "보냄".
 * @returns {(key: string, nowMs: number) => boolean}
 */
export const createLimiter = ({ max = ERROR_LOG_MAX_PER_SESSION, windowMs = SAME_ERROR_WINDOW_MS } = {}) => {
  let sent = 0
  const last = new Map()
  return (key, nowMs) => {
    if (sent >= max) return false
    const prev = last.get(key)
    if (prev != null && nowMs - prev < windowMs) return false
    last.set(key, nowMs)
    sent++
    return true
  }
}

// 맥락(시설·역할·경로·버전) — main.js 가 스토어·라우터를 읽는 함수를 넣어 준다. 유틸이 스토어를 직접 부르지 않게.
let contextFn = () => null
export const setErrorLogContext = (fn) => { contextFn = typeof fn === 'function' ? fn : () => null }

const allow = createLimiter()

// @MX:ANCHOR: [AUTO] 화면 오류 기록의 단일 입구 — driveUpload·approval·main.js(전역 처리기)가 부른다
// @MX:REASON: 여기서 예외가 나거나 기다리게 되면 업로드·상신 같은 본래 업무가 멈춘다. "던지지 않음·반환 없음" 계약을 지킬 것
/**
 * 오류 한 건을 남깁니다 — 보내고 잊는다(fire-and-forget). **절대 예외를 던지지 않습니다.**
 * @param {{ kind: string, where: string, error?: any, code?: string, message?: string,
 *           fileName?: string, fileSize?: number, docNo?: string }} input
 */
export const logError = (input) => {
  try {
    if (!input) return
    const user = auth?.currentUser
    const c = contextFn() || {}
    if (!user?.uid || !c.facilityId || c.role === 'pending' || !c.role) return
    const nowMs = Date.now()
    const rec = buildErrorLog(input, {
      facilityId: c.facilityId, uid: user.uid, email: user.email || '',
      route: c.route || (typeof location !== 'undefined' ? location.pathname : ''),
      appVersion: c.appVersion || '',
      online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : ''
    }, nowMs, serverTimestamp())
    if (!allow(`${rec.kind}|${rec.where}|${rec.code}|${rec.message}`, nowMs)) return
    addDoc(collection(db, 'errorLogs'), rec)
      .catch(e => console.warn('오류 기록 저장 실패(업무는 계속):', e?.code || e?.message || e))
  } catch (e) {
    try { console.warn('오류 기록 건너뜀:', e?.message || e) } catch { /* 콘솔도 없으면 그냥 넘어간다 */ }
  }
}

/** 관리 화면 한 번 조회의 최대 건수 (시설 하나 기준) */
export const ERROR_LOG_PAGE_MAX = 200

/**
 * 시설 하나의 오류 기록을 최신순으로 읽습니다 ([관리 > 오류 기록]).
 * 시설 등호 조건이 반드시 있어야 한다 — 규칙이 시설 조건 없는 조회를 거부한다(최고관리자도).
 * 색인: errorLogs (facilityId ↑, createdAt ↓) — firestore.indexes.json. 종류·위치 거르기는 화면이 받은 뒤에 한다(색인 추가 없이).
 * @param {import('firebase/firestore').Firestore} dbx
 * @param {{ facilityId: string, sinceMs: number, max?: number }} p
 */
export const fetchErrorLogs = async (dbx, { facilityId, sinceMs, max = ERROR_LOG_PAGE_MAX }) => {
  const q = query(collection(dbx, 'errorLogs'),
    where('facilityId', '==', facilityId),
    where('createdAt', '>=', Timestamp.fromMillis(sinceMs)),
    orderBy('createdAt', 'desc'),
    limit(max))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}
