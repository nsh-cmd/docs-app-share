import DOMPurify from 'dompurify'

// 편집기 본문(HTML)을 저장·표시 전에 살균한다 (R052 — 킥오프 TDD 7).
// 저장된 HTML 을 Print·상세에서 v-html 로 그리므로, 살균하지 않으면 <script>·onerror 등이 실행된다.
// 공문 본문에 필요한 태그만 남기고 (표 포함) 나머지는 제거한다.
const CONFIG = {
  ALLOWED_TAGS: [
    'p', 'br', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'mark',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li',
    'blockquote', 'hr', 'pre', 'code',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'colgroup', 'col',   // colgroup/col — TipTap 표의 열 폭
    'a'
  ],
  // style 은 허용하되(정렬·너비 등 표 서식), 아래 훅에서 위험 속성을 다시 거른다.
  // colwidth·data-indent — TipTap(2026-09-02 전환) 표 열 폭·문단 들여쓰기. style 은 글자 크기·색·정렬·margin-left 를 싣는다.
  ALLOWED_ATTR: ['href', 'title', 'colspan', 'rowspan', 'align', 'style', 'class', 'colwidth', 'data-indent', 'width'],
  ALLOW_DATA_ATTR: false,
  // a 태그는 새 창 + noopener (링크 탈취 방지)
  ADD_ATTR: ['target', 'rel']
}

// javascript: 스킴 링크 차단은 DOMPurify 기본 동작이지만, 외부 링크에 rel 을 강제로 붙인다.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && node.getAttribute('href')) {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

export const sanitizeHtml = (html) => DOMPurify.sanitize(html || '', CONFIG)

// 본문이 HTML(편집기 산출물)인지 옛 plain text 인지 판정한다 (하위호환 — 킥오프 TDD 8).
// 새 문서는 bodyFormat:'html' 을 명시 저장하므로 이 함수는 그 플래그가 없을 때의 방어선일 뿐이다.
export const looksLikeHtml = (s) => typeof s === 'string' && /<(p|div|table|ul|ol|h[1-6]|br|span|strong)[\s>]/i.test(s)

// 편집기 본문이 "사실상 비었는지" 판정한다. TUI 는 빈 편집기에서 '<p><br></p>' 를 돌려주므로
// 태그·공백·&nbsp; 를 걷어낸 텍스트가 없으면 빈 것으로 본다 (본문 필수 검증용).
export const isBlankHtml = (html) => {
  if (!html) return true
  const text = String(html).replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim()
  return text.length === 0
}
