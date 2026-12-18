// Photo Mode (PRD v1 · 3D 사진 촬영)는 다 만들 때까지 기본으로 꺼 둔다 — PHOTO_MODE=1로 켠다. Media Lab(MEDIA_LAB_V2)과는 서로 독립이다.
// 꺼져 있으면 촬영 결과를 다루는 새 경로(액션 photo-results · 로더 photo-results)는 404이고 옛 사진·3D 화면은 그대로다 (브라우저가 보내는 photo_* 분석 이벤트도 받지 않는다)
export const photoModeOn = () => process.env.PHOTO_MODE === '1';
