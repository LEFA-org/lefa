// 창작자 공간(포트폴리오 · 시리즈 · 전시)은 다 만들 때까지 기본으로 꺼 둔다 — CREATOR_SPACE_ENABLED=1로 켠다.
// 꺼져 있으면 새 경로 · 액션은 없고(404) 프로필 화면은 지금 그대로다. 한도는 creator-space-config.ts
export const creatorSpaceOn = () => process.env.CREATOR_SPACE_ENABLED === '1';
