// 조명 키프레임 (템플릿 개편 S5): 장면 안에서 빛의 밝기 · 방위 · 따뜻함이 시간에 따라 변한다 (media-scene/light-keys.ts). 숫자는 모두 TBD = 사람이 정하지 않은 임시값
export const LIGHT_KEY_CONFIG = {
  /** 장면 하나에 둘 수 있는 키 개수 (저장 데이터 크기 상한) */
  maxKeys: 24,
  /** 방위 범위 (도). 한 바퀴를 넘겨 돌 수 있게 넉넉히 (Light Loop = 0 → 360) */
  azimuthDeg: { min: -3600, max: 3600 },
  /** 키에 easing을 안 쓰면 이 곡선 (구간의 앞 키가 정한다 — 카메라 키프레임과 같다) */
  defaultEasing: 'ease-in-out',
  /**
   * 따뜻함 (-1 차가움 .. 1 따뜻함): 방향광 · 하늘 반구광의 색에 곱하는 색. |값|만큼만 섞는다 (0이면 색을 건드리지 않는다 — 예전과 같다)
   */
  warmth: { warm: '#ffb273', cool: '#9ec4ff' },
  /** lightSweep()의 기본: 방위가 도는 각 (도, 시작 → 끝) */
  sweep: { fromDeg: -70, toDeg: 70 },
  /** lightReveal()의 기본: 어두운 쪽 밝기(곱이 아니라 절대값) · 켜지는 데 쓰는 시간 비율 (장면 길이에 대한) · 시작 따뜻함 */
  reveal: { fromIntensity: 0.12, share: 0.6, fromWarmth: -0.35 },
  /**
   * 뷰어: 빛이 움직이는 동안 그림자 지도를 다시 그리는 최소 방위 · 고도 변화 (도, 그림자를 던지는 첫 빛을 이 격자로 맞춘다). 0이면 바뀔 때마다 다시 그린다. 내보내기 · 썸네일 · 공개 뷰어는 따로 만든 뷰어라 이 값을 안 읽고 항상 0 (프레임마다 정확히).
   * 미리보기도 0으로 두었다: 측정(Apple M5 GPU)에서 키가 움직여도 60 fps · 건너뛴 프레임 0 (Sample Car · Gingerbread House · Voltron), 소프트웨어 GL(SwiftShader)에서만 프레임당 약 +10 ms. 느린 기기에서 필요해지면 2~3으로 (TBD)
   */
  shadowStepDeg: { preview: 0 },
} as const;
