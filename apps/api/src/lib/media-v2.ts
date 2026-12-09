// Media Lab v2 (프로젝트 · 템플릿 · 장면 · 타임라인, D4)는 다 만들 때까지 기본으로 꺼 둔다 — MEDIA_LAB_V2=1로 켠다.
// 꺼져 있으면 지금의 Media Lab(소개 · 샘플 체험 · Studio › Media)이 그대로고, 새 경로와 media-projects 액션은 없다(404)
export const mediaV2On = () => mediaLabOn() && process.env.MEDIA_LAB_V2 === '1';
// Media Lab 통째(소개 · 샘플 체험 · Studio › Media · 액션). 기본 켜짐 — MEDIA_LAB=0이면 모든 Media 경로가 404이고 메뉴 · 링크도 숨는다.
// 이미 내보낸 영상의 짧은 주소(/r/…)와 Ops › Media는 이 스위치와 상관없이 연다
export const mediaLabOn = () => process.env.MEDIA_LAB !== '0';
