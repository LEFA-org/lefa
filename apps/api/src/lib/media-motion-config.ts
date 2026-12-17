// 모션 엔진(템플릿 개편 S7)의 고정값 · 한도. 숫자는 모두 TBD(사람이 보고 정하지 않은 첫 값) — 로직이나 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene)이 읽으니 의존성이 없는 파일로 둔다. Feel 이름은 media-template-v3-config의 FEEL_SLUGS(calm · balanced · bold)를 따른다

/**
 * 조립 · 분해 트랙의 이징 곡선 이름 (AnimationTrack.curve). 앞의 넷은 옛 Easing과 같은 식이라 curve로 골라도 결과가 같다 (비트 단위).
 * 뒤의 셋은 새 곡선: back-out = 조금 지나쳤다가 돌아와 멈춘다(오버슈트, 지나치는 길이는 아래 overshootMaxMm로 막는다), expo-out = 빠르게 와서 길게 감속,
 * quint-out = expo보다 순한 긴 감속 (결합 직전 감속). 옛 코드 탭은 모르는 enum 값을 거절하므로 Easing에 더하지 않고 선택 필드 curve로만 쓴다
 */
export const MOTION_CURVES = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'back-out', 'expo-out', 'quint-out'] as const;
export type MotionCurve = (typeof MOTION_CURVES)[number];

export const MOTION_CONFIG = {
  /**
   * back-out 곡선의 오버슈트 계수 c1 (표준 easeOutBack은 1.70158 = 지나침 약 10%). 0.7이면 약 1.5%.
   * overshootMaxMm = 부품이 제자리를 지나쳐 가는 길이의 위쪽 한도 (mm) — 지나친 부품이 아래 부품을 뚫고 들어가 보이지 않게 (플레이트 한 장이 3.2mm)
   */
  curve: { backOvershoot: 0.7, overshootMaxMm: 3.2 },
  /**
   * path(곡선 경로): 2차 곡선 하나 — 직선 이동에 옆으로 부푸는 호를 더한다. bulge = 이동 거리에 대한 부푸는 폭의 비율(부호 = 도는 쪽), 0이면 직선
   */
  path: { bulge: { min: -1, max: 1 } },
  /**
   * speedVar(부품별 속도 편차) 0..1: 0이면 모든 부품이 같은 속도(지금), 1이면 가장 큰 부품이 (1 + slowGain)배 오래, 가장 작은 부품이 (1 - fastCut)배 짧게 난다 (크기는 sizeOf 순위 0..1에 선형).
   * jitter = 같은 크기끼리 순서가 같지 않게 seed로 흔드는 폭(비행 시간 배수에 ±jitter/2 × speedVar). 비행 시간은 트랙 끝을 넘지 않게 시작을 앞으로 당긴다
   */
  speedVar: { min: 0, max: 1, slowGain: 0.8, fastCut: 0.5, jitter: 0.3 },
  /** stepHz(스톱모션식 프레임 단위 이동): 초당 이 횟수만 움직임이 바뀐다 (그 사이 프레임은 앞 모습을 붙잡는다). 끝 프레임은 늘 제자리 */
  stepHz: { min: 1, max: 60 },
  /**
   * maxMovingParts(동시에 움직이는 부품 수 상한 — 큰 모델의 프레임 시간 폭증 방지): 부품이 많으면 한 부품이 나는 시간(fall)을 줄여 동시에 나는 수를 이 값 아래로 누른다.
   * 더 줄이지 않는 아래 끝 = minFlightFrames (이보다 짧게 나는 부품은 점으로 튀어 보인다) — 그 아래면 상한을 넘을 수 있다. max는 저장 검증의 위쪽 한도
   */
  maxMovingParts: { min: 1, max: 100000, minFlightFrames: 5 },
  /** 부품 크기 대용 값(sizeOf): 부품 이름의 "n x m"(스터드 가로 · 세로) 넓이. 못 읽는 부품은 이 값 — 서브모델 단위는 부품 합 */
  size: { unknownStuds: 4 },
  /**
   * Feel 3단이 고르는 모션 값 (motionFeel). 이름은 화면 문구의 Smooth · Dynamic · Aggressive에 해당한다 (calm = 부드럽게, bold = 공격적으로).
   * curve · path · speedVar · maxMovingParts는 조립 트랙에, stepHz는 쓰지 않는다 (스톱모션은 Variant가 따로 켠다)
   */
  feel: {
    calm: { curve: 'quint-out', path: null, speedVar: 0.25, maxMovingParts: 200 },
    balanced: { curve: 'expo-out', path: { kind: 'arc', bulge: 0.12 }, speedVar: 0.5, maxMovingParts: 260 },
    bold: { curve: 'back-out', path: { kind: 'arc', bulge: 0.22 }, speedVar: 0.8, maxMovingParts: 320 },
  },
} as const;
