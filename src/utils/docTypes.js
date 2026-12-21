/**
 * 문서 유형: 수신(inbound) / 내부(internal) / 발신(outbound)
 */
export const DOC_TYPE = {
  INBOUND: 'inbound',
  INTERNAL: 'internal',
  OUTBOUND: 'outbound'
}

/**
 * 서식 4종. 이 목록 외의 서식은 없습니다.
 * draft·proposal·report = 내부문서(v2.0) / official = 외부발송 공문(v2.1 — docType 'outbound'와 짝)
 */
export const DOC_FORM = {
  DRAFT: 'draft',
  PROPOSAL: 'proposal',
  REPORT: 'report',
  OFFICIAL: 'official'
}

/**
 * 서식 화면 표시명
 */
export const DOC_FORM_LABEL = {
  draft: '기안문',
  proposal: '품의서',
  report: '보고',
  official: '외부발송'
}

/**
 * 서식별 본문 작성 방식: form(앱 내 양식) / gdoc(구글 문서)
 */
export const DOC_FORM_BODY = {
  draft: 'form',
  proposal: 'form',
  report: 'gdoc',
  official: 'form'
}

/**
 * 내부문서 상태. 반려되면 별도 상태 없이 '작성중'으로 되돌립니다.
 * '취소'는 번호(draftNo)를 받은 문서를 지우지 않고 안 쓰기로 표시하는 종료 상태입니다.
 * 지우면 결번이 생기므로 남깁니다 — 되돌릴 수 없습니다.
 */
export const INTERNAL_STATUS = {
  DRAFTING: '작성중',
  IN_REVIEW: '결재중',
  COMPLETED: '완결',
  CANCELLED: '취소',
  // 외부발송(outbound) 전용 상태 (v2.1). 완결 → 발송완료가 기본 종료.
  // 배치 ④ — 발송 후 사후관리: 발송완료 → 반송(상대가 되돌림) → 재발송(발송완료) 또는 취소.
  SENT: '발송완료',
  RETURNED: '반송'
}

/**
 * 내부문서 여부를 판단합니다.
 */
export const isInternal = (doc) => doc?.docType === DOC_TYPE.INTERNAL

/**
 * 외부발송 문서 여부를 판단합니다. (v2.1)
 */
export const isOutbound = (doc) => doc?.docType === DOC_TYPE.OUTBOUND

/**
 * 결재 흐름(기안→상신→결재)을 타는 문서인지 판단합니다 — 내부문서와 외부발송 공용.
 * 결재 화면·규칙이 이 판정 하나를 쓴다: 여러 곳에서 제각각 계산하면 접수대장 F-1 같은 누락이 재발한다.
 */
export const isApprovalDoc = (doc) => isInternal(doc) || isOutbound(doc)

/**
 * 포털 직통으로 도착했지만 아직 접수되지 않은 문서인지 판단합니다 (v2.1 배치 ⑥).
 * 접수번호가 없으므로 접수대장·대시보드·검색에 섞이면 안 된다 — 접수 화면에서만 다룬다.
 * 이 판정도 한 곳: 화면마다 제각각 걸면 F-1(대장 오염)과 같은 계열이 재발한다.
 */
export const isPortalPending = (doc) => doc?.status === '포털도착'

/**
 * R087 — 알림·푸시 문구에 쓰는 문서 종류 한 마디. 제목을 넣지 않는 대신
 * "무슨 문서인지"를 이 라벨로 알린다 (기안문·품의서·보고·외부발송·수신 공문).
 */
export const docKindLabel = (d) =>
  isApprovalDoc(d) ? (DOC_FORM_LABEL[d?.docForm] || (isOutbound(d) ? '외부발송' : '내부문서'))
                   : '수신 공문'

/**
 * 해당 서식이 PDF 사본(스냅샷) 보관을 필요로 하는지 판단합니다.
 */
export const requiresSnapshot = (docForm) => docForm === DOC_FORM.REPORT

// R083 — 외부발송 방법. 대장 기록의 어휘라 여기가 단일 원천이다
// (발송 패널·재발송·발송대장이 전부 이 목록을 쓴다 — 흩어 놓으면 라벨이 갈린다).
// 'offline'은 세분화 이전 문서의 저장값 — 새로 선택할 수는 없고 표시만 남긴다.
export const SEND_METHODS = [
  { value: 'hand',   label: '인편' },
  { value: 'portal', label: '통합포털' },
  { value: 'email',  label: '이메일' },
  { value: 'doc24',  label: '문서24' },
  { value: 'fax',    label: '팩스' },
  { value: 'mail',   label: '우편' }
]
export const sendMethodLabel = (m) =>
  SEND_METHODS.find(s => s.value === m)?.label || (m === 'offline' ? '오프라인' : '-')
