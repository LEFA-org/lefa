// 조립 시퀀스 "guided"(설명서처럼 — 사람 조립 규칙 한 벌, 2026-12-24 조립 재설계 S1)의 고정값. 숫자는 모두 TBD(사람이 눈으로 정한 값이 아니다) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene)과 스키마 검증이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지).
// 값은 설계서(~/Downloads/LEFA-조립-재설계.md) 3.2의 H1~H7 · H11 · H12와 6.1의 지표 기준(media-assembly-metrics-config)에서 왔다. 지표를 통과시키려고 지표 쪽 값을 느슨하게 하지 않는다 — 이 값을 고친다.

/** AnimationTrack.seat · insert의 범위 (스키마 검증 · 모듈이 같이 읽는다) */
export const GUIDED_RANGES = {
  /** seat.hoverMm: 눌러 끼우기 전에 자리 위에서 멈추는 높이 (mm) */
  hoverMm: { min: 0.5, max: 200 },
  /** seat.alignFrames · pressFrames: 정렬(감속) · 누르기 프레임 수 */
  alignFrames: { min: 0, max: 60 }, pressFrames: { min: 1, max: 60 },
  /** seat.creep: 정렬 구간에서 hover 높이에서 더 내려가는 비율 0..1 (딸깍 전에 살짝 내려앉는 느낌) */
  creep: { min: 0, max: 0.9 },
} as const;

export const GUIDED_CONFIG = {
  /**
   * 눌러 끼우기 (AnimationTrack.seat — 운반 → 정렬 → 눌러 끼우기 → 쉼, 오버슈트 없음). 개별 부품(individual) · 묶음 부품(burst)마다 값이 다르다.
   * hoverMm = 정렬하는 높이 (스터드 높이 1.7mm를 넘어서 · 부품 거리의 절반 이하) · alignSeconds = 정렬 · pressSeconds = 누르기 (누를 때 회전 0 — 운반 구간 안에서만 돈다) · creep = 정렬 중 더 내려앉는 비율
   * spinDeg = 운반 중 부품이 도는 각도 (끼울 자세로 돌려서 맞춘다 — 묶음 부품은 돌지 않는다)
   */
  seat: {
    individual: { hoverMm: 6, alignSeconds: 0.1, pressSeconds: 0.17, creep: 0.2, spinDeg: 18 },
    burst: { hoverMm: 4, alignSeconds: 0, pressSeconds: 0.13, creep: 0, spinDeg: 0 },
    /** 좁은 자리: 먼저 놓인 부품이 맞은편 두 쪽에서 이 거리(mm) 안에 서 있으면 그 부품은 돌리지 않는다 */
    tightMm: 6,
  },
  /**
   * 박자 (초). 개별 부품 하나 = 비행 flightSeconds(운반 + 정렬 + 누르기) · 다음 개별 부품이 놓이기까지 pitchSeconds · 중요한 부품 뒤 restSeconds의 쉼.
   * 묶음 = 부품마다 비행 flightSeconds · 이웃 부품이 놓이는 간격 pitchSeconds (묶음 안에서는 3프레임 이하 — 지표 M3의 "묶음" 기준과 같다) · 묶음 하나의 부품 수 상한 maxParts · 가장 작은 묶음 minParts (그보다 적으면 개별로).
   * 시간이 모자라면 비행을 줄이지 않고 간격만 줄여 묶음을 키운다: 간격은 minPitchFrames까지 (그보다 짧으면 한 프레임에 여러 부품이 놓인다 — 한 프레임에 놓이는 부품 수 maxPerFrame 이하)
   * stretch = 시간이 남을 때 박자를 늘리는 위쪽 끝 (그 이상 남는 시간은 끝의 멈춤으로) · tailSeconds = 마지막 부품이 놓인 뒤 완성 모델을 보이는 시간
   */
  beat: {
    // 2026-12-25 주인: "기본 속도를 살짝만 빠르게" — 개별 부품이 놓이는 간격(pitch)을 12.5% 줄였다 (0.4 → 0.35, TBD · 전체 길이는 큐브 기준 5% 안팎 줄어든다). 15%(0.34)·rest·묶음 간격까지 줄이면 큐브에서 앞서 놓은 부품을 스치는 쌍(M20)이 3개로 늘어 여기서 멈췄다. 비행 시간(flight)은 그대로 — 슬라이더 1×가 새 기본
    individual: { flightSeconds: 0.6, pitchSeconds: 0.35, restSeconds: 0.13 },
    burst: { flightSeconds: 0.27, pitchSeconds: 0.08, maxParts: 40, minParts: 3, comfortPitchFrames: 2.4, minPitchFrames: 0.1, maxPerFrame: 8 },
    stretch: 1.5, tailSeconds: 1.2,
    /**
     * 흐름 (2026-12-26 주인: "한 덩어리 안에선 쭈욱 조립" — 값은 모두 TBD): 켜면 덩어리(구역) 안에서 부품이 같은 간격 · 같은 비행 · 같은 움직임으로 끊김 없이 온다 (개별 · 묶음 박자, 쉼, 면 사이 틈 없음 — 놓는 순서는 그대로). 덩어리 사이에만 zoneGapSeconds를 쉰다.
     * 자연 길이 = 예전 박자의 자연 길이 × paceScale (주인: "기본 속도를 빠르게" — 0.5 = 예전 2×), 부품이 서로 뚫지 않는 길이보다는 짧지 않게. zoneMinSeconds보다 짧은 덩어리는 그 안의 간격만 늘려요.
     * minFlightSeconds를 0.3보다 키우면 공중에 뜬 부품이 늘어 서로 뚫어요 (gingerbread: 0.3 → 1개 · 0.36 → 12개)
     * 비행 = 간격의 inAir배 (한 번에 떠 있는 부품 수)를 [minFlightSeconds, maxFlightSeconds] 안으로
     */
    flow: { enabled: true as boolean, paceScale: 0.5, zoneGapSeconds: 0.2, zonePaceShare: 0.25, inAir: 2, minFlightSeconds: 0.3, maxFlightSeconds: 0.5 },
    /** 조립 구역이 둘 이상일 때: 구역마다 첫 부품이 날기 시작해서 마지막 부품이 놓일 때까지의 가장 짧은 시간 (모자라면 구역 안 간격을 늘린다 — 길이가 도저히 안 되면 지키지 않는다). 지표 M17은 2초라 여유를 둔 값 (TBD) */
    zoneMinSeconds: 2.2,
  },
  /**
   * 자동 길이의 위쪽 (TBD — 설계서 7.4): [부품 수 상한, 초]. 첫 번째로 들어맞는 줄의 시간 안에 들어가게 개별 부품 수를 정한다. 길이를 줄여 맞추는 중(compact)이거나 Full Build면 쓰지 않는다
   */
  /**
   * 면 (2026-12-25 주인 결정 — "한 판에 붙을 때 같이 붙는 게 아니라, 포커싱되며 면씩 보이게"): 판 하나에 같은 쪽으로 minOn개 이상 꽂힌 끝 부품(타일처럼 그 판에만 꽂힌 것)들이 면 하나.
   * 면은 옆에서 덩어리로 만들어 붙이지 않고 제자리에서: 판 먼저, 위의 것은 하나씩 (개별 부품 후보의 맨 앞 · 대칭 쌍으로 묶지 않는다). 면이 바뀔 때마다 turnSeconds(면에서 면으로 갈 때는 두 면의 방향이 벌어진 만큼 길게, maxTurnSeconds까지) 동안 부품이 날지 않는다 (카메라가 그 면 앞으로 돈다 — 돌 것이 없는 틈은 지표 M12의 무동작 한도 0.5초보다 짧게).
   * maxExtraSeconds = 면의 부품을 하나씩 놓느라 자연 길이의 위쪽(natural)에 더 줄 수 있는 시간 — 그보다 많으면 뒤쪽 면의 부품은 묶음으로
   */
  face: { enabled: true as boolean, minOn: 4, turnSeconds: 0.45, maxTurnSeconds: 3.1, minPitchScale: 0.5, maxExtraSeconds: 240 /* 면을 하나씩 놓느라 더 쓰는 시간의 위쪽 (TBD 2026-12-25: 30 → 240 — 주인 결정 "길이 때문에 규칙을 덜어내지 않는다". 1461부품 · 23면이 114초를 쓴다. 넘는 모델만 타일 간격을 줄이고 큰 면부터 놓는다) */ },
  natural: { maxSecondsByParts: [[30, 15], [300, 30], [1500, 45], [Infinity, 60]] as readonly (readonly [number, number])[] },
  /**
   * 개별로 보여 주는 부품: 점수 = 처음 나오는 종류 · 큰 부품(넓이 상위 bigQuantile) · 서브모델의 마지막 부품 · 조립 단위(단계 · 서브모델)의 마지막. 점수가 0 이하인 부품은 개별로 뽑지 않는다
   * (부품이 allIndividualMax개 이하이거나 Full Build면 점수와 상관없이 모두 후보), 개별 부품 수 상한 individualMax · 시간이 모자라도 남기는 개별 부품 수 minIndividual.
   */
  feature: { importance: { firstKind: 1, size: 0.8, submodelEnd: 0.9, unitEnd: 0.5 }, bigQuantile: 0.85, allIndividualMax: 40, individualMax: 160, minIndividual: 8 },
  /** 대칭 쌍 (같은 부품 · 같은 색 · 모델 가운데 면에서 거울 위치)은 같은 순간에 놓인다: 앞으로 찾아볼 부품 수 · 거울 위치의 허용 오차(mm) */
  pair: { lookahead: 10, toleranceMm: 1.2 },
  /**
   * 부품이 오는 거리 (AnimationTrack.reach — 부품 상자 대각선의 배수): 개별 부품은 멀리서, 묶음 부품은 가까이서 (APPROACH_CONFIG.reach가 위쪽 한도). distanceFit = 트랙 거리의 위쪽 (모델 대각선의 비율)
   */
  reach: { individual: 3.2, burst: 2, distanceFit: 0.3 },
  /** 받침: 놓이는 부품은 이미 놓인 부품이나 바닥과 이 틈(mm) 안에서 닿아야 한다 (지표 M4의 허용 오차 0.5mm보다 조금 작게 — 지표가 닿았다고 보는 쌍만 쓴다) */
  support: { toleranceMm: 0.4 },
  /**
   * 보이는 조립 (2026-12-24 조립 순서 재설계 — 값은 모두 TBD): 겉이 먼저 서고 안이 나중에 채워지지 않게 하는 규칙의 숫자.
   * 부품마다 윗면 가운데(liftMm 위)에서 azimuths개 방위로 elevationDeg 높이각의 선을 그어요. 이미 놓인 부품(상자를 shrinkMm 줄인 것)에 막히지 않은 선의 수가 "열린 방위"예요.
   * 아직 안 놓인 부품의 열린 방위를 minOpen 아래로 떨어뜨리는 부품은 놓지 않고(구덩이를 만들지 않아요), 그런 부품밖에 없을 때만 놓아요. cellMm = 선을 찾는 격자 칸
   */
  visible: { azimuths: 8, elevationDeg: 30, minOpen: 6, liftMm: 0.4, shrinkMm: 0.5, cellMm: 32 },
  /**
   * 안쪽부터 (2026-12-25 주인 결정 — 값은 모두 TBD): 완성 모델에서 부품 상자 가운데에서 방위 azimuths개 × 높이각 elevationsDeg + 곧게 위로 그은 선 가운데 다른 부품(상자를 shrinkMm 줄인 것)에 막히는 비율 = 가림 비율.
   * 받침 · 꽂힘 순서 · 구덩이 금지를 지키는 후보 가운데 가림 비율의 띠(0..1을 bands개로 나눈 것)가 높은 부품 · 블록을 먼저 놓아요 (설명서 차례 · 구역보다 앞서요). cellMm = 선을 찾는 격자 칸
   */
  inside: { azimuths: 8, elevationsDeg: [0, 30, 60] as readonly number[], bands: 5, shrinkMm: 0.5, cellMm: 32, detachMargin: 0.15 },
  /**
   * 둘러싸임 · 안쪽부터의 규칙 (2026-12-25 주인 결정 "밖에서부터 벽이 세워지고 그 안에 채워지면 안 된다" — 값은 모두 TBD).
   * 완성 모델에서 부품 상자 가운데에서 수평 azimuths방위(앞 · 뒤 · 좌 · 우와 네 모서리 쪽)로 선을 그어, 그 선이 안 막히는 방위가 하나라도 있으면 겉이에요. 겉을 한 겹씩 벗겨 부품마다 몇 겹 안쪽인지(depth)를 내요.
   * 부품 i의 선을 막는 부품 가운데 i보다 겉인 것이 벽 · 판 · 패널이에요: 순서는 i를 벽보다 먼저 놓고(받침 · 꽂힘 순서가 막을 때만 어겨요), 지표 M21이 어긴 부품을 세요.
   * shrinkMm = 상자를 줄이는 양(0에 가깝게 — 벽돌 이음매로 선이 빠지지 않게) · jitterMm = 선의 시작점을 비끼는 양(shrinkMm보다 커야 해요) · sampleMm · maxSamples = 방위마다 옆으로 나란히 긋는 선의 간격 · 최대 수(방위의 선 절반 이상이 트이면 그 방위가 열린 것)
   * nearest = 선마다 가까운 벽 몇 개를 규칙에 넣을지 (1이면 바로 앞 벽만 — 순서 제약이 적어 Gingerbread는 덜 흔들리지만 큐브 가운데 기둥 · 판을 놓는 차례가 느슨해요; 3이면 큐브와 Gingerbread 둘 다 관통 · 카메라가 좋아져요). cellMm = 선을 찾는 격자 칸
   */
  enclosure: { azimuths: 8, shrinkMm: 0.05, cellMm: 32, sampleMm: 8, maxSamples: 6, jitterMm: [0.317, 0.211] as readonly [number, number], nearest: 3 },
  /** 구역 순서(조립 구역이 둘 이상일 때): 같은 층에서 가장 가까운 부품보다 이만큼(mm, 두 스터드)까지 먼 후보 가운데서는, 다른 부품의 끼우는 길을 닫지 않는 것을 먼저 놓는다 (TBD) */
  zoneOrder: {
    detourMm: 16,
    /** 칸의 반지름 (모델 바닥 대각선의 비율, TBD 2026-12-25): 방금 쌓던 자리에서 이 안에 놓을 부품이 남아 있으면 그것부터 — 한 층 전체를 돌지 않는다 (0이면 끈다) */
    cellFrac: 0.12,
    /**
     * 단계와 서브 조립이 둘 다 있는 모델에서만 (TBD): true면 본체의 단계 블록을 구역당 하나로 합치고, 서브 조립 블록을 먼저 고르고, 부품 사이 거리에서 높이 차를 heightWeight배로 센다.
     * 두 곳 이상에서 동시에 조립되는 시간은 줄고(Gingerbread M15 창 42% → 30% 언저리), 설명서의 단계 차례는 많이 뒤집힌다. false면 단계 차례를 지킨다
     */
    mergeBodyBlocks: true,
    heightWeight: 2,
  },
  /**
   * 카메라 (S1은 기본 구도만 — 실제 연출은 S3): 구도는 부품이 하나도 날지 않는 "회전 박자"에서만 바뀐다 (지표 M11 · 설계서 H8 · H10).
   * elevationDeg = 책상 앞에 앉은 사람의 높이각 · yawSweepDeg = 구도의 방위가 영웅 방위에서 영상 처음 → 끝으로 지나가는 범위(도) · maxTurnDeg = 구도 사이 방위 변화 위쪽 · turnSeconds = 회전 박자의 길이 범위(0.6 ~ 0.9초 — 방위 변화에 비례) ·
   * holdBeforeSeconds · settleAfterSeconds = 마지막 부품이 놓인 뒤 카메라가 움직이기 시작하기 전 · 카메라가 멈춘 뒤 다음 부품이 날기 시작하기 전의 틈 (지표 M11이 15프레임 창으로 변화를 보니 움직임의 앞뒤에 부품이 날지 않는 틈이 필요하다) ·
   * turnDegPerSecond = 이 속도로 돌 때의 시간 · minHoldSeconds = 구도 하나의 가장 짧은 시간 · maxCompositions = 구도 수 상한 · mergeDiag = 이웃한 부품 묶음을 한 구도로 묶는 상자 대각선의 한도 (모델 대각선의 비율) · fill = 채움 · driftDeg = 구도를 지키는 동안 천천히 도는 각
   */
  camera: { holdBeforeSeconds: 0.13, settleAfterSeconds: 0.2, elevationDeg: 28, yawSweepDeg: [-30, 40] as [number, number], maxTurnDeg: 55, turnSeconds: { min: 0.6, max: 0.9 }, turnDegPerSecond: 70, minHoldSeconds: 3, maxCompositions: 6, mergeDiag: 0.6, fill: 0.72, driftDeg: 6,
    /**
     * 따라가는 카메라 (2026-12-25 주인 결정 — "구역 하나 = 구도 하나"를 대신한다. assembly-sequence/guided-follow): 부품이 조립될 때마다 그 자리를 크게, 가려지지 않게 본다.
     *  - minSeconds = 구도 하나가 맡는 가장 짧은 시간 (이보다 촘촘한 박자는 한 구도로 묶는다) · travelShare = 구도 사이 시간 가운데 옮겨 가는 몫 (나머지는 머문다) · arriveShare = 그 구도의 첫 부품이 비행의 이만큼을 지났을 때 카메라가 와 있다 (끼우는 순간을 본다)
     *  - contextFrac · contextMm = 놓이는 부품 상자 둘레에 더하는 여유 (모델 대각선의 비율, [아래, 위] mm로 자른다) · fill = 화면 채움
     *  - yawStepDeg · elevationsDeg = 후보 (첫 높이가 기본) · degPerSecond · tiltDegPerSecond = 옮겨 가는 동안의 평균 방위 · 높이 속도 (지표 M8의 한도 120도/초보다 한참 아래) · maxTurnDeg = 한 번에 도는 각의 위쪽
     *  - driftDegPerSecond · driftMaxDeg = 머무는 동안 다음 방위 쪽으로 흐르는 속도 · 각
     *  - weights = 값: occlusion × 가린 비율 + outward × (그 자리의 바깥쪽 방위에서 벗어난 반 바퀴 비율 — 옆면에 붙는 부품은 그 면 쪽에서 본다) + target × 영웅 방위 일정에서 벗어난 비율 + turn × 도는 각 + raise × 기본 높이에서 벗어난 각 + tilt × 높이 변화
     *  - maxShots = 구도 수의 위쪽 (TBD 2026-12-25: 60 → 240. 저장 스키마는 구도 256개까지 — Spread가 앞에 붙이는 한 장과 여유를 뺀 값. 넘으면 창을 더 길게 묶는다) · gentle = 큰 변화는 더 오래 걸려 옮긴다 (windowFrames 안에 방위 yawDeg · 보는 점 targetFrac × 대각선 · 거리 distRatio보다 덜 바뀌게, margin 배의 여유 — 지표 M11과 같은 기준. 거리는 실제 곡선으로 따져 distRatio ÷ zoomMargin 안에 들게 하고, 창 사이 시간이 모자라면 작은 쪽 상자를 넓혀 확대 폭을 줄인다)
     *  - endTurnSeconds = 마지막 부품 뒤 완성 모델 전체로 물러나는 가장 짧은 시간 · endHoldSeconds = 물러난 뒤 모델 전체를 보여 주는 시간 (가까운 구도에서 끝나 완성 모델이 잘려 보이지 않게 — 꼬리 전체가 tailMaxSeconds를 넘지 않는 만큼)
     *  - outwardAt = 모델 가운데에서 이만큼(가로 반지름의 비율) 떨어진 자리부터 바깥쪽 방위를 온전히 따른다 · samples = 가림을 재는 점 · 상자의 표본 수
     */
    follow: {
      enabled: true as boolean, minSeconds: 1.8, travelShare: 0.85, arriveShare: 0.6, contextFrac: 0.18, contextMm: [16, 50] as readonly [number, number], fill: 0.8,
      /** 짓고 있는 덩어리(구역)가 화면에 다 들어오게 (2026-12-25 주인: "살짝 더 뒤로 옮겨서 조립하는 느낌" — TBD): 창의 부품 상자에 지금까지 쌓은 같은 구역의 상자를 합친다. 합친 상자의 대각선이 모델의 maxFrac배를 넘으면 창의 상자만 쓴다 */
      zoneContext: { enabled: true as boolean, maxFrac: 0.75 },
      /** 카메라 거리를 한결같게 (TBD 2026-12-25): 구도 크기를 작은 순으로 늘어놓아 이 자리(0..1)의 크기에 모든 구도를 맞춘다. 더 큰 구도는 steadyShrinkMin배까지만 좁힌다 */
      steadyShare: 0.85, steadyShrinkMin: 0.85,
      yawStepDeg: 15, elevationsDeg: [34, 48, 22] as readonly number[], degPerSecond: 24, tiltDegPerSecond: 11, maxTurnDeg: 70, driftDegPerSecond: 3, driftMaxDeg: 5,
      weights: { occlusion: 3, facing: 1.5, outward: 0.9, target: 0.2, turn: 0.25, raise: 0.1, tilt: 0.15 }, facingCos: 0.1, maxLagSeconds: 1.5, outwardAt: 0.5, samples: { points: 10, boxes: 260 },
      /** 면(GUIDED_CONFIG.face)을 놓는 동안: 그 면의 정면에서 yawOffsetDeg만 비껴 선 채로 머문다 (옆면 sideElevationDeg · 윗면 topElevationDeg). 면이 바뀌는 틈(face.turnSeconds)에 degPerSecond · tiltDegPerSecond 안에서 돈다 (한 번에 maxTurnDeg까지) */
      face: { yawOffsetDeg: 20, sideElevationDeg: 16, topElevationDeg: 50, degPerSecond: 62, tiltDegPerSecond: 32, maxTurnDeg: 180, driftDegPerSecond: 22 },
      maxShots: 240, gentle: { windowFrames: 15, yawDeg: 25, targetFrac: 0.25, distRatio: 0.3, margin: 1.6, zoomMargin: 1.15 }, endTurnSeconds: 1.2, endHoldSeconds: 1, tailMaxSeconds: 2.3,
    },
    /** 구역 구도(조립 구역이 둘 이상): 구도 하나 = 구역 하나. sidePad · topPad = 구역 상자에 날아오는 부품 몫으로 옆·아래 · 위에 더하는 여유(모델 대각선의 비율) · fill = 화면 채움 · holdBeforeSeconds = 구역 구도에서 카메라가 움직이기 전의 틈 (구도가 가까워 같은 회전에도 화면 변화가 커서 조금 길다) · endHoldSeconds = 마지막 부품이 놓인 뒤 완성 모델로 물러나기 전의 틈 (좁은 구도 → 전체라 변화가 가장 커서 다른 회전보다 길다) · contextPad = 이미 놓인 이웃을 구역 상자에 더하는 폭(구역 상자 대각선의 비율). 구역이 바뀌는 회전은 같은 물체면 turnSeconds.min, 다른 물체면 turnSeconds.max (TBD) */
    zone: {
      sidePad: 0.02, topPad: 0.08, contextPad: 0.1, fill: 0.9, holdBeforeSeconds: 0.2, endHoldSeconds: 0.45,
      /** 다른 물체로 넘어가는 회전과 끝 공개가 가장 크게 돌 수 있는 각 · 가장 긴 시간 · 도는 속도. 크게 도는 만큼 카메라 속도 한도(M8)에 가까워지지 않게 turnDegPerSecond보다 느려요 */
      farTurn: { maxDeg: 120, maxSeconds: 2, degPerSecond: 60 },
      /**
       * 구역마다의 방위 · 높이는 한꺼번에 고른다(앞 구역을 보면서 다음 구역이 보이는 쪽으로 미리 돈다). 후보 = 방위 yawStepDeg 간격 × elevationsDeg(첫 값이 기본).
       * 값 = occlusion × (앞 구역 부품에 가린 구역 부품의 비율) + target × (영웅 방위 일정에서 벗어난 반 바퀴 비율) + turn × (앞 구도에서 도는 반 바퀴 비율) + raise(기본 높이가 아니면) + still(방위를 안 돌리면) + front × (다른 물체의 완성 부품이 구역 앞에서 덮는 화면 비율). parts · boxes = 가림을 재는 부품 · 가리는 상자의 표본 수 · grid = 앞 덮개를 재는 화면 칸 수(한 변) · fovDeg = 그때 가정하는 세로 시야각
       */
      view: { yawStepDeg: 15, elevationsDeg: [28, 46, 62] as number[], occlusion: 4, target: 1, turn: 0.3, raise: 0.2, still: 0.05, front: 4, parts: 32, boxes: 700, grid: 24, fovDeg: 32 },
    } },
  /**
   * 덩어리 붙이기 (설계 H9 · 3.6, 주인 결정 2026-12-24 — 값은 모두 TBD): 큰 서브 조립을 옆자리(바닥)에서 부품 단위로 만든 뒤 통째로 옮겨 눌러 끼운다 (AnimationTrack.lump).
   * enabled = 켜고 끄는 값 (끄면 계획이 이 기능이 없던 때와 같다). 대상 = 부품 minParts개 이상 · 모델의 maxShare 이하인 서브 조립 배치 가운데 이미 놓인 부품에 붙고, 부품의 axisShare 이상이 같은 스터드 축이고,
   * 옮겨 오는 길이 막히지 않는 것. 그 밖(막힌 것 · 따로 선 소품)은 제자리에서 조립한다. 똑같은 복사본은 하나라도 막히면 모두 제자리.
   * holdSeconds = 마지막 부품이 놓인 뒤 들기 전 · carrySeconds = 옮기기 · pressSeconds = 눌러 끼우기 · settleSeconds = 붙인 뒤 다음 부품이 날기 전 ·
   * minTimeScale = 길이를 줄여 맞출 때 옮기는 시간을 줄일 수 있는 아래 끝 · pressMm = 누르기를 시작하는 높이 후보 · riseMm = 모델 위로 넘어갈 때 더 올리는 높이 후보(뒤에 모델 꼭대기 위를 넘는 길도 본다) ·
   * gapMm = 옆자리와 모델 바깥 상자의 틈 · yawDeg = 옆자리 방향 후보(그 구역을 보는 방위에서, 앞의 것부터 — 정면은 모델을 가려서 뒤로) · sampleMm = 길 검사의 간격
   */
  lump: {
    // 2026-12-25 주인 결정 (촬영 규칙 — 놓는 부품은 모두 놓이는 순간 그 자리에서 보여야 한다): 옆에서 만들어 덩어리째 붙이지 않는다. 기본은 끔 — SequenceInput.sideBuild를 직접 켠 쪽만 쓴다
    enabled: false as boolean,
    minParts: 12, maxShare: 0.25, axisShare: 0.8,
    holdSeconds: 0.2, carrySeconds: 0.9, pressSeconds: 0.3, settleSeconds: 0.2, minTimeScale: 0.5,
    pressMm: [12, 8, 24] as readonly number[], riseMm: [0, 40, 90] as readonly number[], gapMm: 24,
    yawDeg: [60, -60, 90, -90, 30, -30, 120, -120, 150, -150, 180, 0] as readonly number[], sampleMm: 1.5,
  },
  /** 계획 시간의 예산 (M14): 부품 5000개 모델의 계획이 이 시간(ms) 안에 끝난다 — 테스트가 읽는다 (TBD, 이 컴퓨터 기준) */
  budget: { planMs: 4000 },
} as const;
