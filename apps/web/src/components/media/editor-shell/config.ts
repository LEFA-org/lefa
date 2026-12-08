// Media Lab v2 편집기 껍데기의 숫자 (D5 ED00). 크기는 Figma ED00 Spec 그대로, 나머지는 TBD (주인이 정하면 바꾼다)
export const SHELL_CONFIG = {
  /** 이 폭 이하이면 휴대폰 배치 (D5 EDM — 미리보기 위, 아래 탭 줄) */
  phoneMaxWidth: 639,
  /** 장면 줄 그림: 폭(px) · 스냅샷이 바뀐 뒤 다시 그리기까지 기다리는 시간(ms) — TBD */
  sceneThumb: { width: 160, delayMs: 1200 },
} as const;
