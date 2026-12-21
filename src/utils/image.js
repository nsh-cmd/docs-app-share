/**
 * 업로드 이미지 축소 (서명·로고 공용).
 *
 * 원본을 그대로 Firestore 에 넣으면 문서 한도(1MB)를 넘겨 **저장이 통째로 실패**한다.
 * 서명(가로 400px)과 로고(가로 600px)가 각자 축소 코드를 갖고 있으면
 * 한쪽만 고쳐졌을 때 다른 쪽이 조용히 어긋난다 → 한 함수로 둔다.
 *
 * PNG 로 내보내는 이유: 투명 배경(서명·로고)을 살리기 위함이다 (JPEG 는 흰색으로 채워진다).
 */
export const shrinkToPng = (file, maxWidth) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'))
  reader.onload = () => {
    const img = new Image()
    img.onerror = () => reject(new Error('이미지 형식을 알아볼 수 없습니다.'))
    img.onload = () => {
      const scale = Math.min(1, maxWidth / img.width)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/png'))
    }
    img.src = reader.result
  }
  reader.readAsDataURL(file)
})
