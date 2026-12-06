// Media Lab v2 (템플릿 · 프로젝트 · 장면)는 다 만들 때까지 기본으로 꺼 둔다 — MEDIA_LAB_V2=1로 켠다.
// 꺼져 있으면 지금의 Media Lab(소개 · 샘플 체험 · Studio › Media)이 그대로다
export const mediaV2On = () => process.env.MEDIA_LAB_V2 === '1';
