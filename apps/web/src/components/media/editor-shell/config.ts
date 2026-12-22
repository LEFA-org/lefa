// Media Lab v2 편집기 껍데기의 숫자 (D5 ED00). 크기는 Figma ED00 Spec 그대로, 나머지는 TBD (주인이 정하면 바꾼다)
export const SHELL_CONFIG = {
  /** 이 폭 이하이면 휴대폰 배치 (D5 EDM — 미리보기 위, 아래 탭 줄) */
  phoneMaxWidth: 639,
  /** 장면 줄 그림: 폭(px) · 스냅샷이 바뀐 뒤 다시 그리기까지 기다리는 시간(ms) — TBD */
  sceneThumb: { width: 160, delayMs: 1200 },
  /** 템플릿 바꾸기의 되돌리기 토스트가 닫히기까지 (ms, hover · 포커스에서 멈춘다) — TBD */
  switchToastMs: 8000,
  /** 모델 정보를 기다리는 템플릿 바꾸기의 한도 (ms) — 넘으면 기다림을 풀고 알린다 — TBD */
  modelWaitMs: 20000,
} as const;

/** 장면 속성 "Assembly sequence"의 입력 모양 (TBD): 범위가 이 값보다 넓으면 슬라이더 대신 숫자 칸 · 범위가 fineMaxSpan 이하면 fineStep, 넘으면 coarseStep 단위 */
export const SEQ_UI = { sliderMaxSpan: 360, fineMaxSpan: 5, fineStep: 0.05, coarseStep: 1 } as const;
