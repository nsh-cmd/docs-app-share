/**
 * AI 커넥터(Claude 등 MCP 연결) 관련 서버 호출 (SPEC-MCP-CONNECTOR-001 M6, REQ-MCP-013).
 * 호출 대상은 이 빌드의 Firebase 앱(firebase/config)의 함수다 — 시험용 빌드면 시험용 프로젝트, 운영 빌드면 운영 프로젝트.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import { app } from '../firebase/config'

/**
 * 내 계정의 AI 커넥터 연결을 모두 끊습니다. 서버는 로그인한 본인만 대상으로 하며 인자를 받지 않습니다.
 * @returns {Promise<number>} 끊은 연결 수
 */
export const revokeMyAiConnector = async () => {
  const call = httpsCallable(getFunctions(app, 'asia-northeast3'), 'mcprevokeself')
  const { data } = await call({})
  return Number(data?.revoked) || 0
}
