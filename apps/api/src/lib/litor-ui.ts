// Litor 연동 화면(설정의 토큰 · 연결, "Open in Litor", 거절된 Sync 안내, 도움말)은 Litor를 내놓기 전까지 기본으로 숨긴다 — LITOR_UI_ENABLED=1로 다시 켠다.
// 숨기는 것은 화면뿐이다: Litor API(/api/litor/v1) · /connect/litor 로그인 · 토큰은 그대로 동작한다
export const litorUiOn = () => process.env.LITOR_UI_ENABLED === '1';
