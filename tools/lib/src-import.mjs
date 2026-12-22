// 화면 코드(src/utils/*.js)를 node 에서 그대로 불러오기 위한 최소 로더 (R094 검사들이 공용).
//
// 왜 필요한가: src/ 는 Vite 가 번들하는 코드라 ① 상대 경로에 확장자를 생략하고('./kstDate')
//   ② firebase/config 가 import.meta.env(빌드 환경변수)를 읽는다. node 는 둘 다 처리하지 못한다.
//   그래서 검사가 화면 함수를 "복사"해서 시험하면, 복사본만 맞고 실제 코드는 틀리는 일이 생긴다.
// 하는 일: 이 파일을 **먼저** import 하면 그 뒤의 동적 import 에서
//   · src/ 안의 확장자 없는 상대 경로에 '.js' 를 붙여 찾고
//   · firebase/config 는 빈 db 하나만 내보내는 대역으로 바꾼다 (검사는 db 를 직접 넘기거나 쓰지 않는다).
// 쓰는 법: import './lib/src-import.mjs' 다음에 `await import('../src/utils/docUtils.js')`
import { register } from 'node:module'

const hooks = `
export async function resolve(specifier, context, next) {
  if (/\\/firebase\\/config(\\.js)?$/.test(specifier)) {
    return { url: 'data:text/javascript,export const app = {}; export const db = {}; export const auth = {}; export const storage = {}', shortCircuit: true }
  }
  const fromSrc = (context.parentURL || '').includes('/src/')
  if (fromSrc && specifier.startsWith('.') && !/\\.(m?js|json|vue)$/.test(specifier)) {
    return next(specifier + '.js', context)
  }
  return next(specifier, context)
}
`
register('data:text/javascript,' + encodeURIComponent(hooks))
