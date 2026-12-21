// 한글(HWP) 클립보드 HTML 견본 — 실기 붙여넣기(2026-10-28)의 **구조만** 본떠 새로 쓴 것이다.
// 실기 클립보드에는 직원 이름이 있어 그대로 싣지 않는다. 구조는 실기와 같다:
//   표 1 · 행 6 · 셀 18 · 세로 병합(rowspan) 셀 2 · 모든 셀에 인라인 테두리+너비 · 가운데 정렬 문단 24 · 12pt 글자 · 글꼴 '함초롬'
// 한글 클립보드의 버릇도 그대로 둔다: 대문자 태그, 단위 없는 너비(px), pt 두께 테두리, valign 속성, HStyle 클래스, StartFragment 주석.
const B = (top = '0.4pt') => `border-left:solid #000000 0.4pt;border-right:solid #000000 0.4pt;border-top:solid #000000 ${top};border-bottom:solid #000000 0.4pt`
const P = (t) => `<P CLASS=HStyle0 STYLE='text-align:center;line-height:160%;'><SPAN STYLE='font-size:12.0pt;font-family:"함초롬바탕";line-height:160%'>${t}</SPAN></P>`
const td = (w, body, { rowspan = 1, colspan = 1, head = false, top } = {}) =>
  `<TD${rowspan > 1 ? ` rowspan="${rowspan}"` : ''}${colspan > 1 ? ` colspan="${colspan}"` : ''} valign="middle" style='width:${w};height:32;${B(top)};${head ? 'background-color:#e5e5e5;' : ''}padding:1.4pt 5.1pt 1.4pt 5.1pt'>${body}</TD>`

// 열 너비 113 / 150 / 150 / 154 = 567px — 한글 기본 본문 폭(150mm)에 꽉 찬 표
export const HANCOM_TABLE_HTML = `<html><body><!--StartFragment-->
<TABLE border="1" cellspacing="0" cellpadding="0" style='border-collapse:collapse;border:none;'>
<TR>${td(113, P('구분'), { head: true, top: '1.1pt' })}${td(300, P('훈련 내용'), { colspan: 2, head: true, top: '1.1pt' })}${td(154, P('담당'), { head: true, top: '1.1pt' })}</TR>
<TR>${td(113, P('1차') + P('(오전)'), { rowspan: 2 })}${td(150, P('대피 경로 안내'))}${td(150, P('비상구 확인') + P('유도등 점검'))}${td(154, P('시설 담당'))}</TR>
<TR>${td(150, P('소화기 사용법'))}${td(150, P('실습 2회'))}${td(154, P('안전 담당') + P('(보조)'))}</TR>
<TR>${td(113, P('2차') + P('(오후)'), { rowspan: 2 })}${td(150, P('인원 점검'))}${td(150, P('층별 확인') + P('결과 보고'))}${td(154, P('총괄 담당'))}</TR>
<TR>${td(150, P('119 신고 요령'))}${td(150, P('역할극') + P('(10분)'))}${td(154, P('총괄 담당'))}</TR>
<TR>${td(567, P('※ 훈련 결과는 다음 달 운영위원회에 보고한다.'), { colspan: 4 })}</TR>
</TABLE>
<!--EndFragment--></body></html>`
