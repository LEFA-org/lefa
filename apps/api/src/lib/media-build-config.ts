// Satisfying Build (템플릿 개편 S10, slug satisfying-build-v2)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 로직에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/build)도 읽으니 의존성이 없는 파일로 둔다

/** Variant (direction.motion.variant에 저장되는 이름, 화면은 t()): Rain = 위에서 떨어짐 · Layer = 아래에서 위로 층별 · Magnetic = 사방에서 끌려옴 · Wave = 한쪽에서 반대쪽으로 파도 */
export const BUILD_VARIANTS = ['rain', 'layer', 'magnetic', 'wave'] as const;
export type BuildVariant = (typeof BUILD_VARIANTS)[number];
export const BUILD_DEFAULT_VARIANT: BuildVariant = 'rain';
/** 기본 Feel (코드명 — 화면은 Smooth · Dynamic · Aggressive). 사람이 고르기 전의 템플릿 기본 */
export const BUILD_DEFAULT_FEEL = 'balanced' as const;

/** 점검 · 갤러리가 같이 읽는 템플릿 이름 (등록부와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const BUILD_SLUG = 'satisfying-build-v2' as const;

export const BUILD_CONFIG = {
  /** 총 길이 (초) · Burst 장면(완성 모델이 터졌다 사라진다 — 장면 최소 길이 1초) · Complete 장면 (완성 모델이 시작 구도로 돌아오는 구간, 엔딩 카드 자리 — 엔딩 카드 목표 길이 2.5초). 나머지가 Build 장면이고, 총 길이가 다르면 Build 안의 구간을 비율로 줄이고 늘린다 */
  seconds: { total: 12, burst: 1, complete: 2.5 },
  /**
   * Burst 장면: 부품이 나가는 시각(초 — 이 뒤로는 돌아오는 부품을 가려 빈 무대가 된다) · 거리 (모델 상자 대각선의 비율 — 카메라가 이만큼 물러나 맞춘다, 작을수록 모델이 크다) · 곡선.
   * 조립 트랙은 시작 전의 부품을 가리므로 완성 모델이 보이는 Hook은 조립 트랙이 없는 장면이어야 한다 (그래서 Burst가 따로 있다)
   */
  hook: { hideAtS: 0.5, distanceFit: 0.14, curve: 'expo-out' as const, spinDeg: 0 },
  /**
   * Build 장면(8.5초 기준 — 총 12초 · Burst 1 · Complete 2.5)의 구간 경계 (초): Start(0 ~ accelerate: 첫 브릭이 천천히) → Accelerate(accelerate ~ slow: 점점 빠르게) →
   * Slow Down(slow ~ final 직전의 정적: 마지막 주요 부품이 하나씩) → Final Click(final: 마지막 브릭 — 장면의 마지막 프레임). 장면 길이가 이와 다르면 비율로
   */
  phase: { accelerate: 1.3, slow: 6.0, final: 8.5 },
  /**
   * Start: 천천히 결합하는 첫 브릭 수(최대) · 도착 시각(초, 10초 기준 — 첫 도착부터) · 날아오는 시간(초). 첫 브릭은 Build 장면이 시작하는 프레임에 날기 시작해(arriveS[0] = flightS) 0.6초쯤 뒤 도착한다 — Burst 뒤 빈 무대를 줄인다 (이전: 0.2초 뒤 날기 시작 · 0.95초 도착)
   */
  start: { parts: 2, arriveS: [0.6, 0.95], flightS: 0.6, curve: 'quint-out' as const },
  /**
   * Accelerate: 부품이 도착하는 속도 곡선 F(τ) = (1 − base) τ^power + base τ (τ = 구간 안 시각 0..1, F = 누적 부품 비율). power > 1이면 점점 빨라진다.
   * batches = 묶음(트랙) 수 (Rain · Magnetic은 이 수로 같은 부품 수씩 나눈다, Layer · Wave는 natural 묶음). 묶음 하나의 비행 시간(flightMinS)이 이보다 짧아지면 묶음 창을 넓혀 겹친다 (너무 빨리 날아 보이지 않게)
   */
  accelerate: { power: 1.7, base: 0.12, batches: 10, flightMinS: 0.38 },
  /** Slow Down: 하나씩 붙는 마지막 주요 부품 수(최대) · 도착 간격이 점점 길어지는 비율(gap_{j+1} = gap_j × growth) · 날아오는 시간(초) · 곡선 */
  slow: { parts: 8, growth: 1.25, flightS: 0.7, curve: 'quint-out' as const },
  /**
   * 부품 크기(모델 정보의 부품 무게 weight_g — 부피에 비례) 반영 (TBD): Slow Down(과 Final Click)에는 순서의 끝 tailShare(비율) 안에서 가장 큰 부품을 골라 마지막에 놓는다 —
   * 작은 부품만 남으면 화면이 거의 멈춰 보였다. 큰 부품은 날아오는 시간이 길고(느리게) 작은 부품은 짧다: flightScale = 가장 작은 부품 · 가장 큰 부품일 때의 배율.
   * 부품 무게를 모르는 모델은 예전 그대로 (순서의 마지막 부품들)
   */
  size: { tailShare: 0.15, flightScale: { min: 0.8, max: 2.2 } },
  /** Final Click: 마지막 브릭이 날아오는 시간(초) · 직전의 정적(초 — 이 동안 아무 부품도 날지 않는다, 0.2~0.3) · 곡선 */
  final: { flightS: 0.75, quietS: 0.26, curve: 'quint-out' as const },
  /**
   * Variant별 부품이 오는 거리 (모델 상자 대각선의 비율) · 방향 · 호의 휜 정도(bulge, Feel이 호를 정하면 Feel이 이긴다).
   * Rain · Layer = 위, Magnetic = 모델 가운데에서 그 부품 쪽으로 멀어진 바깥(안쪽부터 쌓는다), Wave = 파도가 오는 반대쪽(오른쪽)에서
   */
  variant: {
    rain: { distanceFit: 0.9, direction: 'above' as const, bulge: 0 },
    layer: { distanceFit: 0.7, direction: 'above' as const, bulge: 0 },
    magnetic: { distanceFit: 0.8, direction: 'outward' as const, bulge: 0.2 },
    wave: { distanceFit: 0.8, direction: 'right' as const, bulge: 0.16 },
  },
  /** 순서의 흔들림: 부품 순서 키(높이 · 가운데에서의 거리 · 가로 위치)에 더하는 무작위 폭 (키 범위에 대한 비율, 0 = 정확한 순서) */
  jitter: { rain: 0.1, layer: 0, magnetic: 0.18, wave: 0 },
  /** Layer(층) · Wave(가로 띠) 수. 비어 있는 것은 건너뛴다 */
  bands: { layer: 10, wave: 10 },
  /** 카메라: 시야각 · 고도(모델 가로 : 세로 비율에 따라 — 키 큰 모델은 낮게) · Build 장면에서 도는 각 (도) — Complete가 같은 만큼 되돌아 처음 방위로 돌아온다 · completeFill = Complete 장면에서 키 큰 모델이 안전영역을 채우는 비율 (윗부분이 위쪽 가장자리에 붙지 않게 기본 0.9보다 작게 — 키 큰 모델에만, 잰 값: Voltron 위 여백 0.09 → 0.14) */
  camera: { fov: 35, elevationDeg: { tall: 12, normal: 18, wide: 24 }, tallBelow: 0.9, wideAbove: 1.7, turnDeg: 26, completeFill: 0.66 },
  /**
   * 큰 모델의 프레임 시간 보호: 동시에 나는 부품 수 상한은 Feel(motionFeel)이 정하고, 이 값이 있으면 그것을 크기 등급별로 더 누른다 (비율). 부품 id를 트랙에 적는 수의 한도 —
   * 넘으면 구간 리듬 없이 모델 전체를 한 조립 트랙으로 (스냅샷 크기 한도 — EDITOR_CONFIG.maxSnapshotBytes)
   */
  capScale: { small: 1, medium: 1, large: 0.85 },
  maxTargetIds: 9000,
} as const;
