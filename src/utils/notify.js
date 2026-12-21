/**
 * 알림 발송 단일 창구.
 *
 * 예전에는 슬랙 호출이 화면 7곳에 흩어져 있었고(그중 2곳은 공용 함수를 안 쓰고 fetch 를 직접 호출),
 * 알림 채널을 하나 늘리면 그 7곳을 전부 고쳐야 했다. 여기로 모아 한 곳만 고치면 되게 한다.
 *
 * 채널이 하나도 설정돼 있지 않으면 아무 일도 하지 않는다 — 알림은 없어도 앱은 정상 동작한다.
 */
import { sendSlackMessage } from './slack'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { app } from '../firebase/config'

/**
 * 구글 챗 채팅방으로 메시지 전송 (Incoming Webhook).
 *
 * 슬랙과 달리 구글 챗 엔드포인트는 CORS 헤더를 정상적으로 내려주므로
 * `mode:'no-cors'` 없이 호출할 수 있고 **응답을 읽어 성공·실패를 판별할 수 있다.**
 * (슬랙은 no-cors 라 실패해도 알 수 없다 — 설정 화면의 테스트 버튼이 채널마다 다르게 동작하는 이유)
 *
 * 서식은 슬랙과 호환된다: `*굵게*`, `<URL|표시문구>` 모두 구글 챗에서 그대로 렌더링된다.
 * 다만 **사람 멘션은 다르다.** 구글 챗은 슬랙 사용자 ID(`<@U123>`)를 모르므로
 * 그대로 보내면 의미 없는 문자열이 노출된다 → sendNotify 가 평문 이름으로 바꿔 보낸다.
 *
 * @returns {Promise<{ok: boolean, error?: string}>}
 */
export const sendGoogleChatMessage = async (webhookUrl, text) => {
  if (!webhookUrl || !text) return { ok: false, error: '주소 또는 내용이 비어 있습니다.' }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    })
    if (res.ok) return { ok: true }
    let detail = ''
    try {
      const body = await res.json()
      detail = body?.error?.message || ''
    } catch { /* 본문이 JSON 이 아닐 수 있다 */ }
    return { ok: false, error: `${res.status} ${detail}`.trim() }
  } catch (e) {
    // 대부분 주소 오타이거나 네트워크 차단이다.
    return { ok: false, error: e?.message || '전송에 실패했습니다.' }
  }
}

/**
 * 슬랙 멘션 문자열과 그 평문 대체를 함께 만듭니다.
 * 슬랙에는 실제 멘션(`<@U123>`)을, 구글 챗에는 평문 이름(`@홍길동`)을 보내기 위한 짝입니다.
 */
export const mention = (email, name, memberMap) => {
  const slack = (email && memberMap && memberMap[email]) ? `<@${memberMap[email]}>` : `@${name || email || '담당자'}`
  return { slack, plain: `@${name || email || '담당자'}` }
}

/**
 * 설정된 모든 채널로 같은 알림을 보냅니다.
 *
 * @param settings          settingsStore (slackWebhookUrl / googleChatWebhookUrl)
 * @param text              슬랙 기준으로 작성한 본문
 * @param mentions          mention() 이 만든 { slack, plain } 배열 — 구글 챗 본문에서 치환한다
 *
 * 알림 실패가 업무 흐름을 막아서는 안 되므로 여기서 모두 삼킨다 (기존 동작 승계).
 */
/**
 * FCM 푸시 발송 (R064) — 서버 함수(notifypush)가 대상자의 알림 설정을 존중해 보낸다.
 *
 * ⚠️ title·body 에 개인정보(이용자 이름·문서 제목)를 넣지 않는다 — 잠금화면에 그대로 보인다(기준 9).
 *    문서번호·종류까지만. 내용은 앱을 열어 보는 것.
 * docId 를 주면 발송 결과(sent/off/noToken/failed)가 그 문서의 notifyLog 에 남아
 * 기안자가 상세에서 확인한다(기준 16). 실패는 삼킨다 — 알림이 업무를 막으면 안 된다.
 *
 * @param {{ facilityId: string, toEmails: string[], kind: 'approval'|'inbound',
 *           title: string, body?: string, link?: string, docId?: string }} p
 */
/**
 * R087 — 알림·푸시 본문을 한 형식으로 짠다: `[번호] 종류 · 무슨 일 · 누가`.
 * ⚠️ 넣지 않는 것: **문서 제목·코멘트 본문·이용자 이름**. 푸시는 잠금화면에 그대로 뜨고
 *    공문 제목에는 이용자 이름이 들어갈 수 있다 (제목을 표시하지 않는다).
 *    "무엇에 관한 문서인가"는 알림을 눌러 앱에서 확인한다 (docLink 가 그 문서를 바로 연다).
 */
export const pushBody = (...parts) => parts.flat().filter(Boolean).join(' · ')

/**
 * R087 — 알림·푸시를 누르면 **그 문서가 바로 열리는** 주소. 목록 화면(내 문서함)이
 * `?doc=` 를 받아 문서를 직접 읽어 상세를 띄운다 (탭·기간과 무관하게 열린다).
 * 문서 번호가 없으면 예전처럼 앱 첫 화면으로 보낸다.
 */
export const docLink = (docId) =>
  docId ? `${window.location.origin}/docs/mydocs?doc=${docId}` : `${window.location.origin}/docs`

export const sendPush = async (p) => {
  // 대상이 비면 조용히 접히는 지점 — 침묵 디버깅이 불가능해 경고만 남긴다 (업무는 안 막는다)
  if (!p?.facilityId || !p?.toEmails?.length) {
    console.warn('sendPush 건너뜀 — 대상 없음:', p?.title, p?.toEmails)
    return null
  }
  try {
    const call = httpsCallable(getFunctions(app, 'asia-northeast3'), 'notifypush')
    const { data } = await call(p)
    return data
  } catch (e) {
    console.warn('sendPush 실패(업무는 계속):', p?.title, e?.message)
    return null
  }
}

export const sendNotify = async (settings, text, mentions = []) => {
  if (!text) return
  try {
    if (settings?.slackWebhookUrl) {
      await sendSlackMessage(settings.slackWebhookUrl, text)
    }
    if (settings?.googleChatWebhookUrl) {
      let plainText = text
      for (const m of mentions) {
        if (m?.slack) plainText = plainText.split(m.slack).join(m.plain)
      }
      // 짝을 넘겨주지 않은 멘션이 남아 있으면 구글 챗에서 <@U123> 이 그대로 보인다 → 지운다.
      plainText = plainText.replace(/<@[A-Z0-9]+>/g, '').replace(/ {2,}/g, ' ')
      await sendGoogleChatMessage(settings.googleChatWebhookUrl, plainText)
    }
  } catch { /* 알림 오류는 무시 */ }
}
