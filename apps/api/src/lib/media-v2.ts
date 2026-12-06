// Media Lab v2 (프로젝트 · 장면 · 타임라인, D4)는 다 만들 때까지 숨긴다 — MEDIA_LAB_V2=1로 켠다.
// 꺼져 있으면 /studio/media는 지금의 작업 목록이고, 새 경로(/studio/media/projects/…)와 media-projects 액션은 없다(404)
export const mediaV2On = () => process.env.MEDIA_LAB_V2 === '1';
