/**
 * 공문 시트 → 캔버스 캡처 (드라이브 PDF 보관용)
 *
 * 왜 html2canvas 가 아니라 SVG(foreignObject) 인가 — ER-018
 *   html2canvas 는 글자를 **자기가 직접 캔버스에 그린다**. 한글 사이에 낀 숫자·마침표 구간을
 *   따로 떼어 그리면서 기준선을 잘못 잡아, 숫자가 한 줄 아래로 내려앉고 앞 글자와 겹쳤다
 *   (실제 PDF 로 확인. 글꼴·자간·줄높이를 바꿔도 그대로였다).
 *   foreignObject 는 **브라우저가 평소처럼 그린 결과**를 그대로 이미지로 만든다 — 화면·인쇄와 같은 글자 배치.
 *
 * 왜 toCanvas 가 아니라 toSvg + decode() 인가
 *   html-to-image 의 toCanvas 는 img.onload 를 기다리는데 크롬에서 10초가 걸리거나 아예 안 끝났다.
 *   같은 데이터 URL 을 img.decode() 로 받으면 수십 ms 에 끝난다 (실측: toSvg 8~31ms + decode 0~800ms).
 *   Blob URL 은 더 빠르지만 캔버스를 오염(tainted)시켜 toDataURL 이 막힌다 — 데이터 URL 이어야 한다.
 */
import { toSvg } from 'html-to-image'

// 인쇄 글꼴(Pretendard)을 SVG 안에 심는다. 심지 않으면 SVG 는 별도 문서라 시스템 글꼴로 그려진다.
// 쓰는 굵기만 넣는다 (전체 9종을 자동 수집하면 21MB — 모바일에 무리).
// local() 을 먼저 두어, 글꼴이 설치된 PC 에서는 내려받은 데이터를 해독하지 않고 바로 쓴다.
const FONT_BASE = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/'
const FACES = [
  ['Pretendard-Regular.woff2', 400, 'Pretendard Regular'],
  ['Pretendard-SemiBold.woff2', 600, 'Pretendard SemiBold'],
  ['Pretendard-Bold.woff2', 700, 'Pretendard Bold']
]

let fontCssPromise = null

/** 임베드용 @font-face CSS. 한 번 만들면 재사용한다. 실패하면 빈 문자열(시스템 글꼴로 진행). */
export const pretendardEmbedCss = () => {
  if (!fontCssPromise) {
    fontCssPromise = (async () => {
      const parts = []
      for (const [file, weight, localName] of FACES) {
        const res = await fetch(FONT_BASE + file)
        if (!res.ok) throw new Error(`글꼴 내려받기 실패 ${file} (${res.status})`)
        const blob = await res.blob()
        const dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(r.result)
          r.onerror = reject
          r.readAsDataURL(blob)
        })
        parts.push(`@font-face{font-family:'Pretendard';font-style:normal;font-weight:${weight};font-display:block;src:local('${localName}'),url(${dataUrl}) format('woff2')}`)
      }
      return parts.join('')
    })().catch((e) => {
      console.warn('공문 PDF 글꼴 임베드 실패 — 시스템 글꼴로 그립니다', e)
      return ''
    })
  }
  return fontCssPromise
}

/**
 * 요소를 그대로 캔버스에 뜬다.
 * @param {HTMLElement} el
 * @param {{scale?: number}} opt scale=2 → 인쇄 품질
 * @returns {Promise<HTMLCanvasElement>}
 */
export const captureElementCanvas = async (el, { scale = 2 } = {}) => {
  const w = el.offsetWidth
  const h = el.offsetHeight
  const fontEmbedCSS = await pretendardEmbedCss()
  const svgUrl = await toSvg(el, {
    width: w,
    height: h,
    backgroundColor: '#ffffff',
    ...(fontEmbedCSS ? { fontEmbedCSS } : { skipFonts: true })
  })
  const img = new Image()
  img.src = svgUrl
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  return canvas
}

/** A4 세로 기준 한 쪽의 픽셀 높이 (요소 폭이 210mm 에 해당한다고 볼 때) */
export const a4PageHeightPx = (widthPx) => widthPx * 297 / 210
