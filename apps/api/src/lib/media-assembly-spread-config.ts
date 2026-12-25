// "퍼져서 모이기"(조립 템플릿의 스타일 exploded — 2026-12-24 재설계: 바닥에 펼쳐 두고 옆에서 조립)의 고정값. 숫자는 모두 TBD(눈으로 맞춘 임시값) — 로직에 박지 않고 여기에만 둔다.
// 의존성 없는 파일 (media-scene 값 import 금지).
export const SPREAD_CONFIG = {
  /**
   * 바닥 배치 (assembly-sequence/table-layout). 부품은 제 방향 그대로 바닥에 놓인다 (돌리지 않는다 — 상자가 그대로라 겹침 계산이 맞다).
   *  - gapMm · gapFrac: 이웃 자리 사이 간격 = max(gapMm, 부품 너비 중앙값 × gapFrac) · bagGap = 묶음(봉지) 사이 간격은 그 배수 · aisleFrac = 모델과 펼친 자리 사이 통로 (모델 대각선의 비율)
   *  - depthRatio: 2.1펼친 자리의 (깊이 ÷ 너비) 목표 — 세로 화면에서 모델 앞에 세로로 길게 · widthMin = 너비는 모델 너비의 이 배수보다 좁지 않다
   *  - stack: 같은 부품 · 같은 색 · 같은 방향은 쌓는다 (먼저 집을 것이 위). 쌓은 높이 ≤ max(minMm, 짧은 변 × sideFrac), 개수 ≤ maxCount
   *  - unknownMm: 상자를 모르는 부품의 한 변 · liftClearMm: 옮길 때 펼친 부품 위로 띄우는 높이
   */
  table: { gapMm: 3, gapFrac: 0.3, bagGap: 3, aisleFrac: 0.1, depthRatio: 2.1, widthMin: 1.1, stack: { minMm: 28.8, sideFrac: 2, maxCount: 8 }, unknownMm: 12, liftClearMm: 6 },
  /**
   * 눌러 끼우기 (2026-12-25): 펼친 자리에서 가져온 부품은 "설명서처럼"과 같은 동작으로 앉는다 — 운반(들어 올림 · 옮김 · 자리 위까지) → 정렬(hoverMm 높이에서 거의 멈춘다) → 누르기 → 쉼.
   * individual = 하나씩 집는 부품 · burst = 한 줌으로 집는 부품 (값의 뜻은 GUIDED_CONFIG.seat와 같다)
   */
  seat: { individual: { hoverMm: 7, alignSeconds: 0.12, pressSeconds: 0.2, creep: 0.2 }, burst: { hoverMm: 5, alignSeconds: 0.03, pressSeconds: 0.14, creep: 0 } },
  /** 옮기는 길의 시간 몫: 들어 올리기 lift · 옆으로 옮기기 carry · 나머지는 내려앉기 (마지막 몇 프레임은 끼우는 쪽으로만 움직인다) */
  path: { lift: 0.2, carry: 0.62 },
  /**
   * 묶음(봉지): 조립 구역을 따라 나누고, 큰 구역은 target개 안팎으로 더 나눈다. target = 부품 수 ÷ count를 [min, max]로 자른 값 · 묶음이 maxBags를 넘으면 더 크게 묶는다. pauseShare = 짧은 장면에서 묶음 사이 쉬는 시간이 차지할 수 있는 몫 (넘으면 묶음을 줄인다).
   * 묶음 하나 = 펼친 자리의 한 구획 = 구도 하나 (먼 구획부터 비워서 화면이 모델 쪽으로 조여 든다)
   */
  bags: { count: 8, min: 24, max: 240, maxBags: 10, pauseShare: 0.35 },
  /**
   * 시간 (초). lead = 펼쳐 둔 모습을 보여 주는 시간 (2026-12-25 주인: 처음에만 2~3초 — 2.5 TBD) · focus = 거기서 첫 조립 자리로 다가가는 시간 · flight = 부품 하나가 옮겨 가는 시간 · beat = 한 번 집는 간격 (부품이 많으면 두 배로 늘리고 한 번에 여럿을 집는다 — handfulAt = 한 번에 집는 수가 이 값을 넘으면)
   * pause = 묶음 사이에 부품이 날지 않는 시간 (이때만 구도를 바꾼다 — 앞 pauseWait 몫은 마지막 부품이 놓이는 것을 보고, pauseTravel 몫 동안 옮겨 가고, 나머지는 자리를 잡는다) · tail = 마지막 부품이 놓인 뒤 완성 구도로 가는 시간
   * 자연 길이: 부품 수 × beat. longSeconds를 넘으면 그 위로는 제곱근으로만 늘어난다 (1461부품 ≈ 2분) · stagger = 여럿을 집을 때 부품 사이 시간차 · stretchMax = 길이를 늘려 맞출 때 간격의 위쪽 배수
   */
  timing: { leadSeconds: 2.5, focusSeconds: 1.8, leadShare: 0.25, flightSeconds: 0.6, beatSeconds: 0.2, handfulAt: 1.5, pauseSeconds: 1.2, pauseWait: 0.3, pauseTravel: 0.5, tailSeconds: 1.3, longSeconds: 60, stagger: 0.3, stretchMax: 3 },
  /** 카메라: 책상 위를 내려다보는 높이각 · 화면 채움 · 구도 하나 안에서 천천히 도는 각. 세로 화면은 펼친 자리를 모델 앞에 두고 그 축에서 sideAngleDeg만 비껴 본다 (펼친 줄이 화면 세로로 선다) · 가로 화면은 모델 옆에 두고 완성 구도의 방위 그대로 */
  camera: {
    elevationDeg: 36, fill: 0.9, driftDeg: 5, sideAngleDeg: 18,
  },
} as const;
