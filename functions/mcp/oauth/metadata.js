// OAuth 메타데이터 두 문서 — 보호 자원(RFC 9728)과 인가 서버(RFC 8414) (REQ-MCP-001·002)
// 발급자·자원 주소는 환경 표의 appOrigin 하나에서 만든다. 요청의 Host 헤더로 만들지 않는다(주소 위조 방지).
'use strict'

const PRM_PATH = '/.well-known/oauth-protected-resource'
const AS_PATH = '/.well-known/oauth-authorization-server'

const resourceOf = (env) => `${env.appOrigin}/mcp`
const resourceMetadataUrl = (env) => `${env.appOrigin}${PRM_PATH}/mcp`

const protectedResourceMetadata = (env) => ({
  resource: resourceOf(env),
  authorization_servers: [env.appOrigin],
  bearer_methods_supported: ['header'],
  resource_name: '예시빌리지 공문서 (읽기 전용)'
})

const authorizationServerMetadata = (env) => ({
  issuer: env.appOrigin,
  authorization_endpoint: `${env.appOrigin}/oauth/authorize`,
  token_endpoint: `${env.appOrigin}/oauth/token`,
  registration_endpoint: `${env.appOrigin}/oauth/register`,
  revocation_endpoint: `${env.appOrigin}/oauth/revoke`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  revocation_endpoint_auth_methods_supported: ['none'],
  client_id_metadata_document_supported: true
})

/** 401 응답의 WWW-Authenticate — 토큰이 있었는데 틀렸으면 error="invalid_token" 을 붙인다 (RFC 6750 §3) */
const wwwAuthenticate = (env, { invalidToken = false } = {}) =>
  `Bearer resource_metadata="${resourceMetadataUrl(env)}"` + (invalidToken ? ', error="invalid_token"' : '')

module.exports = { PRM_PATH, AS_PATH, resourceOf, resourceMetadataUrl, protectedResourceMetadata, authorizationServerMetadata, wwwAuthenticate }
