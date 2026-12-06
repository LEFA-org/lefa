// Media Lab v2 (프로젝트 · 템플릿 · 장면 · 타임라인, D4)는 다 만들 때까지 기본으로 꺼 둔다 — MEDIA_LAB_V2=1로 켠다.
// 꺼져 있으면 지금의 Media Lab(소개 · 샘플 체험 · Studio › Media)이 그대로고, 새 경로와 media-projects 액션은 없다(404)
export const mediaV2On = () => process.env.MEDIA_LAB_V2 === '1';
