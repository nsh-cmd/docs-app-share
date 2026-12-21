/**
 * 결재 관련 서버 호출 (ER-020 B안).
 * 기안자가 그 결재선의 마지막 결재권자인 경우, 완결은 **서버 함수**만 할 수 있다.
 * 보안 규칙은 기안자의 자가 결재를 계속 막고, 서버가 시설 결재선 설정을 직접 읽어
 * "정말 마지막 결재권자인가"를 확인한 뒤에만 완결로 넘긴다.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import { app } from '../firebase/config'
import { logError, ERROR_KIND } from './errorLog'

const fns = () => getFunctions(app, 'asia-northeast3')

/**
 * 기안자 자가 완결을 서버에 요청합니다.
 * @param {{ facilityId: string, docId: string }} p
 */
export const selfCompleteViaFunction = async (p) => {
  const call = httpsCallable(fns(), 'docselfcomplete')
  try {
    const { data } = await call(p)
    return data
  } catch (e) {
    logError({ kind: ERROR_KIND.CALLABLE, where: '자가 완결(docselfcomplete)', error: e })
    throw e
  }
}
