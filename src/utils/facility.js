import { db } from '../firebase/config'
import { doc } from 'firebase/firestore'

/**
 * 설정 문서 ref를 반환한다.
 * facilityId가 있으면 시설별 서브컬렉션(facilities/{fid}/settings/{docId}),
 * 없으면 전역(settings/{docId})으로 폴백한다. (부트스트랩·하위호환)
 */
export const settingsDocRef = (facilityId, docId) =>
  facilityId
    ? doc(db, 'facilities', facilityId, 'settings', docId)
    : doc(db, 'settings', docId)

/**
 * 공문서 하단 기관정보 두 줄을 만든다 (R034).
 *
 * 실제 공문 서식:
 *   우 12345  예시도 예시시 ○○로 123 (○○동)  /  https://example.org
 *   전화 000-000-0000   전송 000-000-0001  /  office@example.org  /  공개
 *
 * **비어 있는 항목은 통째로 빠진다.** 값이 없다고 `우  /  ` 같은 빈 구분자가 남으면
 * 공문서로 내보낼 수 없기 때문이다. 그래서 조각을 모아 마지막에 이어 붙인다.
 *
 * ⚠️ 설정 화면의 미리보기와 실제 인쇄물이 **반드시 같은 함수**를 써야 한다.
 *    표시하는 쪽과 쓰는 쪽이 서로 다른 계산을 하면 결과가 갈린다.
 *
 * @returns {{line1: string, line2: string, isEmpty: boolean}}
 */
// 항목별 표기를 여기서 한 번만 정한다 — 설정 미리보기와 인쇄가 **같은 재료**를 쓴다.
// (예전에는 인쇄가 자체 조립하면서 '우12345'(인쇄) vs '우 12345'(미리보기)로 갈려 있었다.
//  샘플 공문이 '우12345'(붙임)이므로 붙여 쓰는 쪽으로 통일한다)
export const orgFooterParts = (s) => {
  const t = (v) => (v || '').trim()
  return {
    zip: t(s?.orgZipCode) ? `우${t(s.orgZipCode)}` : '',
    address: t(s?.orgAddress),
    homepage: t(s?.orgHomepage),
    // 공문 서식 용어는 '전화번호'·'전송'이다 (샘플 확인)
    contact: [
      t(s?.orgPhone) ? `전화번호 ${t(s.orgPhone)}` : '',
      t(s?.orgFax) ? `전송 ${t(s.orgFax)}` : ''
    ].filter(Boolean).join(' '),
    email: t(s?.orgEmail),
    disclosure: t(s?.orgDisclosure)
  }
}

export const buildOrgFooter = (s) => {
  const p = orgFooterParts(s)
  const line1 = [p.zip ? `${p.zip} ${p.address}`.trim() : p.address, p.homepage].filter(Boolean).join('  /  ')
  const line2 = [p.contact, p.email, p.disclosure].filter(Boolean).join('  /  ')
  return { line1, line2, isEmpty: !line1 && !line2 }
}
