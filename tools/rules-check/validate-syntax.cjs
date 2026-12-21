// Firestore 보안 규칙 문법 검증기 (에뮬레이터 REST API 사용)
// 사용법: node validate-rules.cjs <rules파일경로> [프로젝트ID] [에뮬레이터호스트:포트]
// 종료코드 0 = 컴파일 성공, 1 = 컴파일 오류, 2 = 검사 자체 실패(도구 문제)

const fs = require('fs')
const http = require('http')

const rulesPath = process.argv[2]
const projectId = process.argv[3] || 'demo-rulecheck'
const hostPort = process.argv[4] || '127.0.0.1:8080'
const [host, port] = hostPort.split(':')

if (!rulesPath || !fs.existsSync(rulesPath)) {
  console.error('CHECK_FAILED: rules file not found:', rulesPath)
  process.exit(2)
}

const content = fs.readFileSync(rulesPath, 'utf8')
const body = JSON.stringify({
  rules: { files: [{ name: 'firestore.rules', content }] }
})

const req = http.request(
  {
    host,
    port: Number(port),
    path: `/emulator/v1/projects/${projectId}:securityRules`,
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
  },
  (res) => {
    let data = ''
    res.on('data', (c) => (data += c))
    res.on('end', () => {
      if (res.statusCode === 200) {
        console.log('RULES_OK: 컴파일 성공')
        process.exit(0)
      }
      console.error(`RULES_INVALID (HTTP ${res.statusCode})`)
      try {
        const parsed = JSON.parse(data)
        const issues = parsed?.error?.details?.[0]?.issues || parsed?.issues || []
        if (issues.length) {
          for (const i of issues) {
            const l = i.sourcePosition || {}
            console.error(`  [${i.severity || 'ERROR'}] line ${l.line ?? '?'}:${l.column ?? '?'} — ${i.description}`)
          }
        } else {
          console.error(JSON.stringify(parsed, null, 2))
        }
      } catch {
        console.error(data)
      }
      process.exit(1)
    })
  }
)

req.on('error', (e) => {
  console.error('CHECK_FAILED: 에뮬레이터에 연결할 수 없습니다 —', e.message)
  process.exit(2)
})

req.write(body)
req.end()
