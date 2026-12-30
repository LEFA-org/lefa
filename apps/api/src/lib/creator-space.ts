// 창작자 공간(포트폴리오 · 시리즈 · 전시)은 다 만들 때까지 기본으로 꺼 둔다 — CREATOR_SPACE_ENABLED=1로 켠다.
// 꺼져 있으면 새 경로 · 액션은 없고(404) 프로필 화면은 지금 그대로다. 한도는 creator-space-config.ts
export const creatorSpaceOn = () => process.env.CREATOR_SPACE_ENABLED === '1';
// 작품 스토리의 선택형 3D 장면 · 투어 (lib/story-space) — STORY_3D_ENABLED=1로 켠다. 창작자 공간이 꺼져 있으면 의미가 없다.
// 꺼져 있어도 저장된 3D 칸은 지우지 않고, 이미 게시한 캡처 파일은 계속 열린다
export const story3dOn = () => creatorSpaceOn() && process.env.STORY_3D_ENABLED === '1';
