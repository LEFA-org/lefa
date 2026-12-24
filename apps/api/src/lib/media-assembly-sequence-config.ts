// 조립 시퀀스 모듈(media-scene/assembly-sequence — 레지스트리 · Exploded · Reverse)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값, 눈으로 맞출 것) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만).

/** 공통 설정(SequenceSettings)의 범위 · 기본: 화면(슬라이더)과 검증이 같이 읽는다. 설정마다 모듈이 쓰는지는 레지스트리의 supports가 정한다 */
export const ASEQ_RANGES = {
  /** 조립 속도 배율: 2면 같은 동작이 절반의 시간에 끝나고 남는 시간은 완성 모델을 보여 준다 (1 = 그대로) */
  speed: { min: 0.25, max: 4, default: 1 },
  /** 부품 사이 시간차 0..1: 0 = 한 묶음 안에서 모두 동시에, 1에 가까울수록 차례로 하나씩 */
  stagger: { min: 0, max: 0.95 },
  /** 이동 거리: Sequential = 모델 대각선의 비율(distanceFit) · Exploded = 분해 간격 배수(1 = 기본 간격) */
  distance: { min: 0.05, max: 3 },
  /** 회전 강도: 부품이 날아오며 도는 각도 (도, 0 = 돌지 않음) */
  rotation: { min: 0, max: 180 },
  /** 동시에 조립되는 부품 수 상한 (maxMovingParts) */
  concurrency: { min: 1, max: 2000 },
  /** 맞춤 방향의 각도 (도): 방위각 · 높이각 */
  angle: { min: 0, max: 359, default: 0 },
  elevation: { min: -90, max: 90, default: 45 },
  /** Layer: 층 수 (없으면 자동) */
  layers: { min: 1, max: 60 },
  /** 결합 효과 0..1: 0 = 부드러운 감속, 1 = 마지막에 짧고 정밀하게 붙는다 (오버슈트 없이 감속 곡선만 바뀐다) */
  snap: { min: 0, max: 1, default: 0.5 },
} as const;

/** snap 0..1 → 감속 곡선 (오버슈트 곡선은 쓰지 않는다): 구간 [0, a) = ease-out · [a, b) = quint-out · [b, 1] = expo-out */
export const ASEQ_SNAP_CURVES = { easeOutBelow: 0.25, quintBelow: 0.75 } as const;

/** AnimationTrack.float (Floating의 부유 · 기울임) · AnimationTrack.lump (Submodel의 덩어리 이동) 값의 범위 — 스키마 검증과 모듈이 같이 읽는다 (TBD) */
export const ASEQ_FLOAT_RANGES = { ampMm: { min: 0, max: 20 }, hz: { min: 0, max: 2 }, tiltDeg: { min: 0, max: 45 } } as const;
export const ASEQ_LUMP_RANGES = {
  from: { min: 0.05, max: 0.95 }, offsetMm: 100000,
  /** 부품 시간표를 따로 두는 덩어리(lump.build — 덩어리 붙이기): from · build는 트랙 안에서 0과 1 사이, 누르기 몫 press, 거쳐 가는 점 via의 수 */
  built: { min: 0.0001, max: 0.9999 }, press: { min: 0.05, max: 0.95 }, viaMax: 3,
} as const;

export const ASEQ_CONFIG = {
  /**
   * Exploded 배치 (부품을 제자리에서 정돈된 분해 위치로): 부품의 중심을 층(아래 면 높이)마다 위로, 모델 가운데에서 바깥으로 민다. 중심만 옮기고 크기는 그대로라 원래 겹치지 않던 부품은 분해 상태에서도 겹치지 않는다 (축마다 단조 증가).
   *  - layerSnapMm: 아래 면 높이를 이 간격으로 반올림해 같은 층으로 센다 (레고 플레이트 = 3.2mm의 반)
   *  - liftPitch: 층 사이를 띄우는 간격 = 층 사이 높이(pitch) × 이 값 · minGapFrac: 층 사이 최소 간격 = 부품 높이 중앙값 × 이 값 (플레이트 층도 눈에 보이게)
   *  - mode별 (lift = 위로 띄우는 배수, spread = 가운데에서 바깥으로 벌리는 비율): layered(기본) 둘 다 · radial 바깥으로 · vertical 위로만
   *  - maxDiagFrac: 가장 멀리 나간 부품의 이동 거리 위쪽 한도 (모델 대각선의 비율 — 넘으면 모든 간격을 같은 비율로 줄인다). 2026-12-22 1.1 → 0.5: 넓게 흩어져 모델 상자 밖으로 튀던 분해를 정돈된 가까운 분해로 (0.3은 층 사이 최소 간격보다 좁아져 Floating의 떠 있는 부품끼리 겹쳤다)
   *  - baseLiftFrac: 맨 아래 층도 부품 높이 중앙값 × 이 값만큼은 떠 있다 (모든 부품이 마지막에 위에서 수직으로 내려앉을 길이를 가진다)
   *  - 결합 경로: 부품은 분해 자리에서 비스듬히 와서 마지막 구간은 수직으로 내려앉는다 (레고는 위에서 끼운다). 수직 구간의 길이 = max(떠 있는 높이 × verticalFinal, 부품 높이 중앙값 × clearFrac) (떠 있는 높이를 넘지 않는다), 수직 구간은 떠 있는 높이의 maxLateralU2(0.85)를 넘지 않는다 (옆으로 오는 구간이 늘 있다)
   *  - acceptOverlapMm: 모든 길이 막혔을 때 가장 덜 겹치는 길의 겹침 길이(mm)가 이 값 이하면 그 길로 날아오고(스치는 정도), 넘으면 제자리에서 나타난다 (일반 조립의 APPROACH_CONFIG.inplace.blockedMm보다 엄격 — 분해 자리에서 보이던 부품이 튀는 것보다 스치는 쪽이 낫지만 많이 스치면 안 된다)
   */
  explode: {
    layerSnapMm: 1.6, liftPitch: 0.9, minGapFrac: 0.5, maxDiagFrac: 0.5, baseLiftFrac: 3,
    modes: { layered: { lift: 1, spread: 0.35 }, radial: { lift: 0.35, spread: 0.9 }, vertical: { lift: 1.3, spread: 0 } },
    /** 분해 거리 배수(distance)의 기본 · 중앙값을 못 구하는(상자를 모르는) 모델의 가정 부품 높이 (mm) */
    distanceDefault: 1, unknownHeightMm: 9.6, verticalFinal: 0.45, clearFrac: 1.5, maxLateralU2: 0.85, acceptOverlapMm: 1,
  },
  /**
   * Exploded 시간 배치: 처음 holdSeconds 동안 분해 상태를 보여 주고 → 묶음(단계 · 서브모델 · 공간 순서의 이웃 부품)마다 차례로 모이고 → 끝에 완성 모델을 tailSeconds 보여 준다.
   * groups: 묶음 수의 위쪽 끝 · 묶음 하나의 가장 짧은 시간 · 묶음 시간이 겹치는 비율(다음 묶음이 앞 묶음이 끝나기 전에 시작) · 묶음 안 부품 시간차(stagger)의 기본
   */
  timing: { holdSeconds: 0.9, tailSeconds: 1.0, groupMax: 10, groupMinSeconds: 0.9, groupOverlap: 0.3, partStagger: 0.55, weightPower: 0.55, spatialGroups: 6 },
  /** 비행: 기본 곡선(오버슈트 없음, 결합 직전 길게 감속) · 동시에 나는 부품 수 기본 상한 */
  flight: { curve: 'quint-out' as const, maxMovingParts: 120 },
  /** 카메라: 분해 상태 전체를 채우는 비율 · 완성 공개로 옮겨 가는 시간(초) · 분해 구도에서 천천히 도는 각(도) · 구도 방위가 영웅 방위에서 벗어난 각 */
  camera: { explodedFill: 0.78, travelSeconds: 1.1, driftDeg: 16, yawOffsetDeg: 28, elevationDeg: 24, pad: 0.04 },
  /** 하이라이트(settings.spotlight) 값: CAS와 같은 모양 — dim = 나머지가 어두워지는 정도 · strength = 세기별 · lead / hold = 비행 앞 · 도착 뒤(초) */
  spotlight: { dim: 0.3, strength: { soft: 0.55, normal: 0.8, strong: 1 }, leadSeconds: 0.1, holdSeconds: 0.25 },
  /**
   * Floating (공중에 정돈된 채 느리게 떠 있다가 부드럽게 모여 결합): 배치는 Exploded와 같은 정돈된 분해 자리(겹치지 않는 층 · 바깥)를 쓰고 거기에 아주 작은 결정적 부유와 기울임을 더한다.
   *  - ampFrac: 부유 폭(위 아래) = 부품 높이 중앙값 × 이 값 (층 사이 틈보다 훨씬 작게 — 분해 상태에서 겹치지 않게) · hz: 부유 빈도(초당 오르내림 수, 느리게) · phase는 부품 id에서 정해진다
   *  - tiltDeg: 기본 기울임(도, 부품마다 −tilt…+tilt 사이의 id에서 정해지는 각 — 약하게) · swingMm: 큰 부품이 돌며 귀퉁이가 움직이는 폭의 위 끝 (부품 크기로 각을 줄인다)
   *  - distance: 분해 간격 배수의 기본 · timing · camera: Exploded보다 느리고 겹치는 시간표 (묶음이 서로 겹치며 차례로 모인다)
   */
  float: {
    ampFrac: 0.12, hz: 0.33, tiltDeg: 8, swingMm: 1.2, distance: 1,
    timing: { holdSeconds: 1.6, tailSeconds: 1.2, groupMinSeconds: 1.2, groupOverlap: 0.4, partStagger: 0.72 },
    camera: { explodedFill: 0.74, driftDeg: 22, yawOffsetDeg: 38, elevationDeg: 20 },
  },
  /**
   * Submodel (서브모델마다 따로 조립한 뒤 완성된 덩어리끼리 결합): 가장 큰 서브모델(몸체)은 제자리에서 조립하고, 나머지 덩어리는 모델 밖(막히지 않는 쪽)에서 조립한 뒤 한 덩어리로 날아와 붙는다.
   *  - minParts: 따로 조립하는 서브모델의 가장 작은 부품 수 (그보다 작은 서브모델의 부품은 몸체와 같이 조립한다) · maxLumps: 덩어리 수 상한 (넘치면 작은 것부터 몸체로)
   *  - stage: 조립하는 자리 = 제자리에서 막히지 않는 방향으로 모델 상자 밖까지 (marginFrac × 대각선의 여유 · minFrac ~ maxFrac × 대각선의 거리 범위) · 덩어리 둘의 조립 자리가 겹치지 않게 늘리는 간격 gapFrac
   *  - timing: 몸체가 차지하는 시간 비율 · 덩어리 하나가 날아와 붙는 시간 비율(그 덩어리 조립 시간 대비) · 덩어리가 서로 겹치는 비율 · 마지막 완성 머묾(초)
   *  - 덩어리로 나를 수 있는지는 부품 하나라도 막히면(겹침이 explode.acceptOverlapMm 넘게) 안 되는 것으로 본다 · 부품 상자를 모르거나 검사 예산이 떨어져도 안 되는 것으로 본다 (보수적 — 몸체와 같이 부품별로 조립)
   */
  submodel: {
    minParts: 3, maxLumps: 6,
    stage: { marginFrac: 0.05, minFrac: 0.2, maxFrac: 0.6, gapFrac: 0.05 },
    timing: { baseShare: 0.4, travelShare: 0.3, overlap: 0.25, tailSeconds: 1.2, lumpMinSeconds: 2.2, partStagger: 0.6 },
    camera: { fill: 0.7, travelSeconds: 1.1, driftDeg: 14, elevationDeg: 22, yawStepDeg: 48, pad: 0.06 },
  },
  /**
   * 띠(band) 모듈 공통 (Directional · Layer · Wave): 모델을 부품 묶음(띠)으로 나누고 띠마다 트랙 하나를 차례로 겹쳐 시작한다. 숫자는 모두 TBD (눈으로 맞출 것).
   *  - tailSeconds: 마지막 부품이 놓인 뒤 완성 모델을 보이는 시간 · groupMinSeconds: 띠 하나의 가장 짧은 시간 · overlap: 다음 띠가 앞 띠가 끝나기 전에 시작하는 비율
   *  - marginFrac: 시작 자리가 모델 바깥으로 더 나가는 거리 (모델 대각선의 비율 · settings.distance가 정한다) · maxFit: 이동 거리의 위쪽 한도 (대각선의 비율 — 트랙 distanceFit)
  
   *  - flightBoxFrac: 구도 상자에 더하는 날아오는 길의 비율 (이동 거리 × 이 값만큼 오는 쪽으로 늘린다)
   *  - mergeDiag: 이웃한 띠를 한 카메라 구도로 묶는 한도 (모델 대각선의 비율) · yawSweepDeg: 구도마다 도는 각 (도) · elevationDeg / pad / fill: 구도의 높이각 · 여유 · 채움
   */
  band: { tailSeconds: 1.0, groupMinSeconds: 0.7, overlap: 0.3, marginFrac: 0.12, maxFit: 2.2, partStagger: 0.45, maxMovingParts: 120, groupMax: 24, unitMax: 12, spatialMax: 12, weightPower: 0.55, mergeDiag: 0.5, minHoldSeconds: 1.1, yawSweepDeg: 24, elevationDeg: 24, pad: 0.06, fill: 0.78, travelSeconds: 1.0, driftDeg: 12, flightBoxFrac: 0.4, curve: 'quint-out' as const, /** 부품마다 이동 거리 = 그 부품 상자 대각선 × reach (AnimationTrack.reach — 넓게 퍼지지 않게, 2026-12-22) */ reach: 2.5 },
  /** Layer: 층 수 자동 = 부품 수 ^ countPower × countScale (자르는 값 min · max) · 층 사이 쉼(초) · 층 안 부품 시간차 · 한 층의 가장 짧은 시간(초) · flightFit = 날아오는 거리 (모델 대각선의 비율, settings.distance가 없을 때) */
  layer: { countPower: 0.5, countScale: 0.6, min: 3, max: 24, pauseSeconds: 0.12, partStagger: 0.3, layerMinSeconds: 0.8, flightFit: 0.2 },
  /** Wave: 고리 수 자동 = 부품 수 ^ countPower × countScale (min · max) · 고리가 겹치는 비율(settings.stagger가 없을 때) · 가장 짧은 고리 시간(초) */
  wave: { countPower: 0.5, countScale: 0.9, min: 4, max: 24, overlap: 0.5, ringMinSeconds: 0.6, partStagger: 0.35, flightFit: 0.2 },
} as const;
