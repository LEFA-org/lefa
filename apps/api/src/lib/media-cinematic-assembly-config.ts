// 조립 시퀀스(assembly-sequence/sequential)와 카메라 구도(camera-shots)가 읽는 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값, 눈으로 맞출 것) — 로직에 박지 않고 여기에만 둔다.
// 이름이 CAS인 것은 Cinematic Assembly 템플릿(2026-12-22에 코드까지 지움)이 처음 쓴 값이라서다 — 템플릿 없이 남은 이름이고, P1(조립 템플릿 통합) 뒤에 이름을 바꾼다.
// 장면 엔진과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만)

/** 하이라이트 세기 (soft · normal · strong): 시퀀스가 읽는다 — 값마다 spotlight.strength가 있다 */
export const CAS_SPOTLIGHT_LEVELS = ['soft', 'normal', 'strong'] as const;
export type CasSpotlightLevel = (typeof CAS_SPOTLIGHT_LEVELS)[number];

export const CAS_CONFIG = {
  fov: 32,
  /**
   * 조립 단위(그룹): 카메라 구도의 단위이고 박자의 단위다. 순서는 늘 이미 정해진 순서(사람 지정 → 실제 Step → 서브모델 → 공간 추정)이고 이웃한 부품끼리만 묶는다.
   * max = 그룹 수 상한 (fullBuild는 쓰지 않는다) · minSeconds = 그룹 하나가 가질 가장 짧은 시간 · spatial = 단계 · 서브모델이 없는 모델을 위쪽에서부터 몇 칸으로 나눌지(위쪽 한도)
   */
  /** 박자의 속도: 처음 천천히 → 끝에서 endSpeed배 빠르게 (그룹 시간 ÷ 배속) */
  pace: { endSpeed: 1.7 },
  groups: { max: 12, minSeconds: 1.4, minParts: 1, spatialMax: 8, weightPower: 0.55 },
  /**
   * 박자: 그룹 안에서 중요한 부품(처음 나오는 종류 · 큰 부품 · 서브모델의 마지막)은 따로 느리고 크게(feature), 나머지 반복되는 작은 부품은 빠르게 한꺼번에(burst).
   * featuresPerGroup = 그룹 하나에서 따로 나오는 부품 수의 위쪽 끝 · featureSeconds = feature 하나가 날아오는 시간 · burstMinSeconds = burst가 가질 가장 짧은 시간 ·
   * importance = 부품 점수의 가중치(처음 나오는 종류 · 큰 부품 · 서브모델의 끝) · minPartsToSplit = 그룹 부품이 이보다 적으면 모두 feature 없이 하나의 흐름
   */
  beats: { featuresPerGroup: 2, featureSeconds: 0.85, burstMinSeconds: 0.5, importance: { firstKind: 1, size: 0.8, submodelEnd: 0.9 }, minPartsToSplit: 4, fullBuildMinPartSeconds: 0.14 },
  /** 부품 비행: 시작 거리(모델 대각선의 비율 — 자리 바로 위에서 짧게) · 곡선(오버슈트 없음) · 호 · 동시에 나는 부품 수 상한 · 부품 크기 배수 거리 */
  flight: { feature: { distanceFit: 0.26, curve: 'expo-out' as const, bulge: 0.1 }, burst: { distanceFit: 0.16, curve: 'quint-out' as const }, maxMovingParts: 90, /** 부품마다 이동 거리 = 그 부품 상자 대각선 × reach (AnimationTrack.reach — 위 distanceFit · APPROACH_CONFIG.reach가 위쪽 끝) */ reach: 2.5 },
  /** 하이라이트: dim = 나머지 부품이 어두워지는 정도 · strength = 레벨별 세기 · lead = 비행 앞(초) · hold = 도착 뒤(초)에 부드럽게 오르내린다 */
  spotlight: { dim: 0.12, strength: { soft: 0.55, normal: 0.8, strong: 1 } as Record<CasSpotlightLevel, number>, leadSeconds: 0.25, holdSeconds: 0.5 },
  /**
   * 카메라 (조립 구간). 구도(shot)는 그룹에서 모은다: 이웃한 그룹의 부품 상자가 합쳐도 모델 대각선의 mergeDiag 이하이고 구도 시간이 minHoldSeconds 이상이 되도록 묶는다 (구도 수 ≪ 부품 수).
   * 중요한 순간(macroMax개)에만 가까운 구도(macro)로 바꾼다. fill = 안전영역을 채우는 비율 · pad = 부품 상자에 더하는 여유 (모델 대각선의 비율) ·
   * drift = 구도를 유지하는 동안 천천히 도는 각(도) · travelSeconds = 구도 사이를 부드럽게 옮겨 가는 시간 · elevationDeg = 구도 종류별 높이 ·
   * yawStepDeg = 방위 후보 간격 · yawJumpPenalty = 앞 구도에서 크게 돌아간 방위에 주는 감점(도당) · insideGapMm = 카메라가 모델 상자 밖에 있어야 하는 틈
   */
  camera: {
    fill: { wide: 0.86, follow: 0.74, macro: 0.5 }, closeFillBoost: 1.15, minBoxFrac: 0.2, mergeDiag: 0.55, minHoldSeconds: 1.6, macroMax: 3, macroSeconds: 1.4,
    pad: 0.06, driftDeg: 22, travelSeconds: 0.9, elevationDeg: { wide: 20, follow: 26, macro: 16, top: 62 }, yawStepDeg: 30, yawJumpPenalty: 0.02, insideGapMm: 40,
    occlusion: { sampleParts: 24, sampleBoxes: 700, weight: 1.4 }, heroYawBias: 0.002, topEvery: 3,
    /** 구도의 방위는 영상 처음 → 끝에서 이 각(영웅 방위 기준, 도)을 천천히 지나간다: 카메라가 모델 둘레를 한 번에 돌지 않고 조금씩 옮겨 간다 · 목표 방위에서 벗어난 만큼의 감점(도당) · 높이가 크게 바뀌는 것의 감점(도당) */
    yawSweepDeg: [-50, 85] as [number, number], yawTargetPenalty: 0.02, elevJumpPenalty: 0.012,
  },
};
