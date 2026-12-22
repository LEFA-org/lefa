// 시세 새로고침 단추의 화면 설정 (TBD). 간격 자체는 서버(ESTIMATE_REFRESH.refreshCooldownSeconds)가 정하고 화면은 문구용 분만 받는다.
export const REFRESH_UI = { /** 남은 분을 다시 세는 주기 */ tickMs: 15_000 } as const;
