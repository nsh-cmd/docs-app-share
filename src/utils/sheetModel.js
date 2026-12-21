/**
 * 공문 1면 표시값(sheetModel) 조립 — OfficialDocSheet 가 그리는 값 한 묶음 (node 검사: tools/check-sheet-model.mjs)
 *
 * 왜 하나로 모았나
 *   상신 확인 모달의 미리보기에는 공개여부(기관정보 줄 끝의 「/ 공개」)가 없었다. 미리보기는 결재 카드가,
 *   인쇄는 Print.vue 가 각자 표시값을 조립해서, 한쪽에만 있는 항목이 생겼다(ER-011 과 같은 꼴).
 *   → 인쇄·드라이브 PDF(Print) · 상신 미리보기(Draft) · 편집기 쪽 보기(RichEditor)가 이 함수 하나로 조립한다.
 *   표시 규칙(수신 '내부결재' · '끝.' 위치 · 서명 유무 · 결재란 크기 · 공개구분)은 Print.vue 가 쓰던 그대로다.
 *
 * 데이터를 읽지 않는다 — 부르는 쪽이 문서·설정·서명을 읽어 넘긴다.
 */
import { appendEndMarkHtml, isAutoSkipped, stepTitle } from './docUtils'
import { buildOrgFooter, orgFooterParts } from './facility'
import { disclosureLabel } from './disclosure'

// 결재란 한 줄 고정 (R048). A4 세로·좌우 여백 12mm → 본문 폭 186mm ≈ 703px 를 인원수로 나눈 것이 한 칸이다.
//   4인: 175px — '사무국장 이국장'(8자·12px ≈ 96px) + 서명 68px = 164px 로 들어간다. 2·3인은 칸이 넓어 글자·서명을 키운다.
export const SIZE_BY_COUNT = {
  2: { name: '13px', note: '11px', sig: '34px', sigW: '130px' },
  3: { name: '13px', note: '11px', sig: '30px', sigW: '100px' },
  4: { name: '12px', note: '10px', sig: '26px', sigW: '68px' }
}
export const SIZE_CROWDED = { name: '11px', note: '9px', sig: '22px', sigW: '52px' }
export const lineSizeFor = (n) => SIZE_BY_COUNT[n] || (n <= 2 ? SIZE_BY_COUNT[2] : SIZE_CROWDED)

// 발신명의 + 직인 (외부발송 꼬리 맨 위 — DocSheetFooter 가 이 값으로 그린다).
//   v2.1.62 사용자 피드백(상신 미리보기): 명의·직인을 키우고 회색 띠(결재란) 위로 **본문 두 줄만큼** 띄운다.
//   글자 21→25px(굵게·자간 0.45em 그대로), 직인 58→70px(같은 비율 ×1.2). 직인은 마지막 글자(직함 끝 「장」) 위에 겹친다 —
//   stampRightPx = 직인 반 폭 − (자간 + 글자 반 폭) → 직인 가운데 = 마지막 글자 가운데. 글자 폭은 Pretendard 한글 실측 0.865em
//   (25px 에서 21.6px — dev-fixtures/print.html 에서 Range 로 잰 값. 1em 으로 셈하면 직인이 1.7px 왼쪽으로 치우친다).
//   명의는 꼬리 묶음 안에 있어 쪽나눔 때 결재란·기관정보와 함께 움직이고, 꼬리 높이 측정(인쇄·PDF·편집기 안내선)에 그대로 들어간다.
//   topPx(20) 는 직인이 글줄 위로 삐져나오는 (70 − 25×1.5)/2 ≈ 16px 보다 커서 본문 마지막 줄을 덮지 않는다.
export const SENDER_BLOCK = (() => {
  const fontPx = 25, stampPx = 70, trackingEm = 0.45, glyphEm = 0.865
  return {
    fontPx, stampPx, trackingEm, glyphEm, lineHeight: 1.5,
    topPx: 20,
    gapPx: 2 * 14 * 1.9,                                   // 본문 두 줄 (14px × 줄높이 1.9 × 2 = 53.2px)
    stampRightPx: stampPx / 2 - (trackingEm * fontPx + glyphEm * fontPx / 2)   // ≈ 12.9px — 글자 상자 오른쪽 밖으로
  }
})()

// '(자동생략)' 마커는 결과 칸에서 따로 밝히므로 이름에서는 떼어 낸다
export const stepDisplayName = (step) => (step?.name || '미지정').replace(/ *\(자동생략\)/, '')

/**
 * 결재란 — 담당자(기안자)부터. 자동생략 단계는 사람이 본 것이 아니라 빠지고(감사 기록은 2면에 남는다),
 * 기안자가 결재선에도 있으면 앞의 것만 남긴다. withSign=false(외부발송 발송본)면 서명 이미지를 넣지 않는다.
 */
export const buildApprovalLine = ({ drafterName = '', drafterEmail = '', steps = [], withSign = false, signatureOf = () => '' } = {}) => {
  const line = [{
    title: '담당자',
    name: drafterName || drafterEmail || '-',
    signature: withSign ? (signatureOf(drafterEmail) || '') : '',
    delegatedByName: ''
  }]
  ;(steps || []).filter(s => !isAutoSkipped(s)).forEach(s => {
    if (s.email && s.email === drafterEmail) return
    line.push({
      title: stepTitle(s),
      name: stepDisplayName(s),
      signature: withSign ? (signatureOf(s.email) || '') : '',
      delegatedByName: s.delegatedByName || ''
    })
  })
  return line
}

// 시행일은 공문 서식대로 '2026. 9. 1.' (저장값은 YYYY-MM-DD 문자열)
export const formatIssueDate = (raw) => {
  if (!raw) return ''
  const [y, m, d] = String(raw).split('-')
  return y && m && d ? `${y}. ${Number(m)}. ${Number(d)}.` : String(raw)
}

const withEndMark = (text, put) => {
  const t = (text || '').replace(/\s+$/, '')
  return put && t ? `${t}  끝.` : t
}

/**
 * @param {object} o
 * @param {boolean} [o.approvalCopy] R090 결재본(서명 넣고 직인 뺌)
 * @param {boolean} [o.isOutbound]
 * @param {string[]} [o.recipients] 외부발송 수신처   @param {string[]} [o.refs] 참조
 * @param {string} [o.title]
 * @param {object} [o.org] 시설 서식 재료(orgName·orgHeadTitle·logoImage·corpLogoImage·stampImage·기관정보·orgDisclosure)
 * @param {string} [o.body] 저장 본문 원문   @param {string} [o.bodyFormat] 'html' 이면 편집기 본문
 * @param {string} [o.bodyHtml] 살균한 본문 HTML (부르는 쪽이 sanitizeHtml 한다)
 * @param {{name:string}[]} [o.attachments]
 * @param {object[]} [o.approvalLine] buildApprovalLine 결과
 * @param {string} [o.draftNo] @param {string} [o.effectiveDate] YYYY-MM-DD
 * @param {string} [o.disclosure] 문서의 공개구분 — 비면 시설 기본값(org.orgDisclosure) @param {string} [o.disclosureReason]
 * @param {{appendEndMark?: (html:string)=>string}} [deps] '끝.' 붙이기 (브라우저 DOMParser — 검사는 대역)
 */
// @MX:ANCHOR: [AUTO] buildSheetModel — 인쇄·드라이브 PDF·상신 미리보기·편집기 쪽 보기가 같은 공문 표시값을 쓴다
// @MX:REASON: 조립이 둘로 갈리면 한쪽에만 항목이 빠진다(상신 미리보기의 공개구분 누락 — 2026-10-28). 쪽나눔 측정도 이 값을 그린 것을 잰다
export const buildSheetModel = (o = {}, { appendEndMark = appendEndMarkHtml } = {}) => {
  const org = o.org || {}
  const attachments = o.attachments || []
  const hasBodyTail = attachments.length > 0 || !!o.summary || !!o.gdocUrl || !!o.snapshotFileName
  const isHtml = !!o.body && o.bodyFormat === 'html'
  const approvalLine = o.approvalLine || []
  return {
    approvalCopy: !!o.approvalCopy,
    isOutbound: !!o.isOutbound,
    recipientsText: o.isOutbound ? ((o.recipients || []).join(', ') || '-') : '내부결재',
    refsText: o.isOutbound ? (o.refs || []).join(', ') : '',
    title: o.title || '(제목 없음)',
    org: {
      orgName: org.orgName || '', logoImage: org.logoImage || '',
      corpLogoImage: org.corpLogoImage || '', stampImage: org.stampImage || ''
    },
    hasLogo: !!(org.logoImage || org.corpLogoImage),
    // 발신명의 = 시설명 + 직함 (R066 — 「예시빌리지원장」)
    senderTitle: `${org.orgName || ''}${org.orgHeadTitle || ''}`,
    contentMissing: !!o.contentMissing,
    proposalReason: o.proposalReason || '',
    // '끝.' 위치 — 붙임·요약·링크가 뒤에 오면 본문에는 붙이지 않는다 (R069 · 행정업무운영편람)
    bodyHtml: isHtml ? (hasBodyTail ? (o.bodyHtml || '') : appendEndMark(o.bodyHtml || '')) : '',
    bodyText: !isHtml && o.body ? withEndMark(o.body, !hasBodyTail) : '',
    summary: o.summary || '',
    gdocUrl: o.gdocUrl || '',
    snapshotFileName: o.snapshotFileName || '',
    attachments: attachments.map(f => ({ name: f.name })),
    approvalLine,
    lineSize: lineSizeFor(approvalLine.length),
    draftNo: o.draftNo || '-',
    effectiveDateText: formatIssueDate(o.effectiveDate),
    footer: orgFooterParts(org),
    // 공개구분은 문서마다 정한다 — 문서 값이 우선, 옛 문서(공개구분 없던 시절)만 시설 설정값으로
    disclosureText: disclosureLabel(o.disclosure || org.orgDisclosure || '', o.disclosureReason),
    orgFooterEmpty: buildOrgFooter(org).isEmpty
  }
}

// 기안 화면(Draft)이 provide 하는 "지금 작성 중인 문서의 공문 표시값"(본문 제외, computed ref).
// 서식 폼(DraftForm·ProposalForm·OfficialForm)을 거치지 않고 편집기(RichEditor)가 inject 해서
// A4 쪽 보기의 머리·꼬리를 그리고 잰다 — 폼 세 개를 고치지 않고 세 서식이 같은 쪽 보기를 쓴다.
export const DOC_SHEET_KEY = Symbol('docSheet')
