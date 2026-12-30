// 공개 승인의 한도 (계약 §3.3). 모두 TBD — 고를 수 있는 사진 수는 CBT_CONFIG.publicPhotosMax
export const PUBLICATION = {
  featured: 6, // TBD 랜딩에 보일 승인작 수
  galleryWorks: 60, // TBD 승인 전시관의 작품 수
  submits: [30, 3_600_000] as const, // TBD 한 사람의 제출 횟수 [번, 창 ms]
  reason: 500, // TBD 반려 · 노출 중단 사유 길이
};
