/**
 * 서버 함수(Cloud Functions) 호출의 단일 창구.
 *
 * firebase 13 부터 화면 쪽 부품이 서버 안내문 끝에 HTTP 번호를 붙인다
 * ("드라이브 연결이 끊겼습니다 … [400]"). 이 앱은 서버의 한국어 안내문을 화면에 그대로 보여 주므로
 * 여기서 떼어 낸다. 새 함수를 부를 때도 httpsCallable 을 직접 쓰지 말고 이것을 쓴다
 * (tools/check-firebase-compat.mjs 가 검사한다).
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import { app } from '../firebase/config'

/** 안내문 끝의 " [숫자 3자리]" 만 뗀다 — 문장 안의 대괄호는 건드리지 않는다. */
export const stripHttpStatus = (message) => String(message ?? '').replace(/ \[\d{3}\]$/, '')

/**
 * 서버 함수를 부르는 함수를 만든다 — 쓰는 법은 httpsCallable 과 같다: `const { data } = await call(p)`.
 * @param {string} name 함수 이름
 * @param {{ timeout?: number }} [options]
 */
export const serverFunction = (name, options) => {
  const call = httpsCallable(getFunctions(app, 'asia-northeast3'), name, options)
  return async (data) => {
    try {
      return await call(data)
    } catch (e) {
      if (e && typeof e.message === 'string') e.message = stripHttpStatus(e.message)
      throw e
    }
  }
}
