// Exploded View (템플릿 개편 S3, slug exploded-view)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 로직에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/exploded)도 읽으니 의존성이 없는 파일로 둔다

/** Variant (direction.motion.variant에 저장되는 이름, 화면은 t()). 첫 조각은 이 넷 — Custom(사용자 그룹)은 후속 */
export const EXPLODED_VARIANTS = ['radial', 'vertical', 'horizontal', 'submodel'] as const;
export type ExplodedVariant = (typeof EXPLODED_VARIANTS)[number];
export const EXPLODED_DEFAULT_VARIANT: ExplodedVariant = 'radial';

export const EXPLODED_CONFIG = {
  /** 장면 길이 (초): Complete(처음) · Finish(끝, 엔딩 카드) — 가운데 분해 장면이 나머지. 총 길이가 다르면 비율로 */
  seconds: { total: 10, complete: 2, finish: 2 },
  /**
   * 분해 장면 안의 타이밍: 나가는 트랙(A)과 돌아오는 트랙(B)을 같은 곡선으로 겹쳐 가운데 "머무는 구간"을 길게 한다 (evaluate.ts의 explode 곡선 — 나감 0.3 · 머묾 · 돌아옴 0.3, 순서 지연 최대 0.15).
   * A의 돌아옴과 B의 나감이 같은 속도로 맞교대하므로 부품 위치의 합은 늘 1이다 (정확하려면 트랙 길이 − 1이 20의 배수 — 아래 stepFrames). 이 값들은 곡선의 모양이라 바꾸지 않는다.
   */
  curve: { out: 0.3, back: 0.3, stagger: 0.15, backStart: 0.55 },
  /** 부품이 나가는 거리 (모델 상자 대각선의 비율 — DIRECTION_CONFIG.explodeFit과 같은 값에서 시작). 층 · 구역 분해는 바깥쪽일수록 멀리 (inner..1) */
  distanceFit: 0.35, bandInner: 0.25,
  /** 층(Vertical) · 구역(Horizontal) 수. 비어 있는 층은 건너뛴다 */
  bands: 6,
  /** 층 · 구역이 트랙 대상으로 적는 부품 id의 한도 (스냅샷 크기 한도 — EDITOR_CONFIG.maxSnapshotBytes). 넘으면 Radial로 대신 */
  maxTargetIds: 9000,
  /** 카메라 */
  camera: {
    fov: 35, elevationDeg: 16,
    /** Complete에서 도는 각 (도) · 분해 장면에서 더 도는 각. Finish는 이 둘을 되돌아 처음 방위로 (도는 각 = −(둘의 합)) */
    completeTurnDeg: 16, exploded: { turnDeg: 8 },
    /** 분해된 부품 구름 전체를 안전영역에 맞추는 비율 (넓은 컷) · 카메라 키프레임 간격 (프레임) */
    wideFill: 0.86, keyEvery: 3,
    /** 검사 구간: 부품 사이로 가는 길 찾기 */
    inspect: {
      /** 가장 빈 곳(가장 큰 빈 구)을 찾는 격자 한 변의 칸 수 · 부품 표본 수 (많으면 건너뛰어 센다) */
      grid: 9, sample: 1600,
      /** 길 방향 후보: 넓은 컷 방위에서 ± 이 각 안, 이 간격 (도) · 고도 후보 (도) */
      azRangeDeg: 100, azStepDeg: 10, elevations: [8, 18, 30, 45],
      /** 카메라와 부품 원점 사이의 최소 틈 = 모델 대각선의 이 비율 (mm 하한 · 상한) */
      clearance: { fraction: 0.06, minMm: 24, maxMm: 120 },
      /** 가장 가까이 가는 카메라 거리 = 가장 빈 구의 반지름의 이 배수 */
      depthRadii: 3,
      /** 가장 가까운 자세에서 바라볼 무리: 빈 구 너머 길 방향 원뿔(반각, 도)을 좁은 것부터 보며 전체 부품의 coneShare 이상(적어도 minCone개)이 잡히는 첫 원뿔의 부품을 안전영역의 clusterFill로 채운다. 못 잡으면 빈 구 가운데 */
      cone: [20, 32, 45, 60], minCone: 3, coneShare: 0.08, clusterFill: 0.8,
      /** 다가가는 동안 부품 무게중심이 안전영역에 들어 있어야 하는 안쪽 여백 (영역 크기의 비율 — 넘으면 넓은 컷 쪽으로 되돌린다) */
      massMargin: 0.25,
      /** 가장 빈 구가 틈의 이 배수보다 작으면 파고들지 않는다 */
      minRoomFactor: 1.6,
      /** 파고들지 않을 때 넓은 컷에서 다가가는 거리 비율 (이 값까지 가까워졌다 돌아온다) */
      gentlePush: 0.8,
      /**
       * 시간 배분 (머무는 구간 H · 돌아오는 구간 R에 대한 비율): 길 입구로 돌아섬이 끝나는 때 · 가장 가까운 때 · 물러나기 시작하는 때(H) ·
       * 길을 다 나온 때(돌아오는 구간 R의 비율 — 첫 부품이 돌아오기 시작한 뒤) · 입구 방향에서 넓은 컷으로 돌아서기 시작하는 때와 걸리는 시간(R)
       */
      at: { entrance: 0.3, deepest: 0.55, leave: 0.78, leaveTail: 0.1, exitStart: 0.15, exitEnd: 0.3 },
    },
  },
} as const;
