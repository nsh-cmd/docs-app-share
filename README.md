# 문서앱(공유용)

사회복지시설에서 공문서를 접수하고, 기안·결재·발송하고, 대장으로 관리하는 웹 앱입니다.
종이로 돌리던 결재를 화면으로 옮긴 것이라 일하는 순서는 그대로입니다.

각 시설이 **자기 Firebase 프로젝트**에 설치해 씁니다. 문서와 계정은 설치한 시설의 프로젝트에만 저장됩니다.

## 주요 기능

| 구분 | 할 수 있는 일 |
|---|---|
| 받은 공문 | 접수번호 부여, 담당자 배정, 문서접수대장 |
| 기안·결재 | 기안문·품의서·보고, 부서별 결재선, 반려·회수, 부재 시 대리 결재 |
| 외부발송 | 공문 서식과 직인, 발송 방식 기록, 발송대장 |
| 기록 관리 | 문서번호, 결번 사유, 보존기간과 만료 문서, 처리 기록, 오류 기록 |
| 인쇄 | A4 공문 양식, 결재란·서명, PDF |
| 여러 시설 | 한 번 설치해 시설을 여러 개 운영, 시설 간 문서 분리 |
| 선택 기능 | 구글 드라이브 붙임 저장, Slack·Google Chat 알림, 푸시 알림, Claude용 읽기 전용 AI 커넥터 |

직원이 쓰는 방법은 [사용설명서](docs/사용설명서.md)에 있습니다.

## 먼저 체험해 보기

Firebase 계정 없이 내 컴퓨터에서만 켜 볼 수 있습니다. **Node.js 22 이상**과 **Java 21 이상**이 필요합니다.

```bash
npm install
npm install -g firebase-tools
```

터미널 두 개에서 하나씩 실행합니다.

```bash
firebase emulators:start --only auth,firestore --project demo-facility-docs
```

```bash
npm run dev:emulator
```

`http://localhost:5173` 을 열면 초기 설정 화면이 나옵니다. 여기서 만든 계정과 문서는 에뮬레이터를 끄면 사라집니다.
붙임 업로드와 푸시 알림은 체험 모드에서 동작하지 않습니다.

## 실제로 설치하기

[설치 안내](docs/설치안내.md)를 순서대로 따라 하세요.

## 필요한 기능만 가져다 쓰기

| 기능 | 볼 곳 |
|---|---|
| 결재 순서·대결 판정 | `src/utils/approval.js` |
| 문서번호·결번 | `src/utils/draftReserve.js`, `src/utils/receiptReserve.js`, `src/utils/numberGaps.js` |
| 보존기간 계산 | `src/utils/retention.js` |
| 공문 양식·쪽 나눔 | `src/components/OfficialDocSheet.vue`, `src/utils/sheetModel.js`, `src/utils/paginate.js` |
| 권한 규칙 | `firestore.rules`, `storage.rules` |
| 드라이브 저장 | `functions/index.js`, `src/utils/driveUpload.js` |
| AI 커넥터 | `functions/mcp/` |

결재나 문서번호 코드를 가져갈 때는 **`firestore.rules` 의 해당 규칙도 함께** 가져가야 합니다. 화면 코드만으로는 권한과 번호 중복을 막지 못합니다.

## 폴더 구조

- `src/` 화면(Vue 3) · `functions/` 서버 함수 · `tools/` 검사 도구 · `dev-fixtures/` 화면 견본 · `docs/` 안내 문서

## 고친 뒤 확인하기

```bash
npm test
npm run check:rules
npm --prefix functions install
npm --prefix functions test
```

`check:rules` 는 내 컴퓨터의 에뮬레이터에서 보안 규칙을 시험합니다. 규칙을 고쳤다면 배포 전에 꼭 돌리세요.

## 알아 두기

- 이 저장소의 시설명·주소·이름은 모두 지어낸 예시입니다.
- 코드 주석의 `R000`, `ER-000`, `SPEC-…` 은 원 개발팀의 내부 기록 번호이며, 해당 문서는 포함되어 있지 않습니다.
- 설치한 시설이 개인정보 보호, 백업, 계정 관리와 이용 요금을 직접 책임집니다.

## 사용 조건

[MIT 라이선스](LICENSE)입니다. 저작권 표시를 남기면 누구나 쓰고, 고치고, 다시 나눌 수 있습니다. 쉬운 설명은 [사용 조건](사용조건.md)에 있습니다.
