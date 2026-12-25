// 조립 품질 지표(media-scene/assembly-metrics)의 한도 (2026-12-24 조립 재설계 S0 — 설계서 6.1의 M1~M12). 숫자는 모두 TBD(사람이 눈으로 정한 값이 아니다):
// 주인이 반복해서 말한 증상(뚫고 들어감 · 되다 마는 느낌 · 공중 부품 · 카메라가 모델을 놓침 · 급변 · 떠 있음 · 멈춘 듯함)을 숫자로 바꾼 첫 값이고, 지금 조립의 측정값이 아니라 "이 정도면 사람 눈에 괜찮다"는 목표다.
// 한도를 넘은 템플릿이 있다고 이 값을 느슨하게 하지 않는다 — 넘으면 원인을 고친다. 장면 엔진(media-scene)이 읽으니 의존성이 없는 파일로 둔다.
// 관통의 한도(overlapFrac · partsFrac · volMax)와 화면 밖 여유는 이미 있는 조립 불변식(media-assembly-invariants-config)을 그대로 쓴다 — 같은 기준을 두 곳에 두지 않는다

export const ASM_METRICS_CONFIG = {
  /** 도착 · 비행 판정: offsetMm 이하면 제자리, movingEpsMm 넘게 앞 프레임과 오프셋이 다르면 "움직이는 중", opacityEps 이하의 불투명도는 안 보이는 것으로 본다 */
  state: { settleMm: 0.5, movingEpsMm: 0.01, opacityEps: 0.02 },

  /** M2 제자리 등장: 날아오지 못하고 나타나는 부품(보이는 프레임에서 한 번도 움직이지 않은 채 도착) ÷ 이번 장면에서 조립된 부품 ≤ maxFrac */
  inPlace: { maxFrac: 0.05, maxMoveFrames: 0 },

  /**
   * M3 부품당 보이는 비행: 한 부품이 움직이는 프레임 수와 화면에서 움직인 길이(화면 짧은 변의 비율, 카메라 움직임은 빼고 부품의 움직임만 합한 것).
   * 같은 때(출발 프레임 간격 ≤ burstGapFrames)에 burstMinRun개 이상이 이어 출발하면 "묶음", 그 밖은 "개별".
   * 개별은 minFramesIndividual 프레임 이상 · minTravelFrac 이상 움직여야 하고, 묶음은 minFramesBurst 프레임 이상. 못 미친 부품의 비율 ≤ maxFailFrac
   */
  flight: { minFramesIndividual: 12, minFramesBurst: 6, minTravelFrac: 0.06, burstGapFrames: 3, burstMinRun: 3, maxFailFrac: 0.05 },

  /** M4 받침: 도착한 프레임의 앞 프레임에서 이미 놓여 있던 부품 또는 바닥과 (바깥 상자 기준) toleranceMm 안에 닿아 있어야 한다. 받침 없는 부품 수의 비율 ≤ maxFrac */
  support: { toleranceMm: 0.5, maxFrac: 0 },

  /**
   * M5 누르기 구간: 도착 직전 frames 프레임 동안 움직임의 방향이 끼우는 축(인스턴스 transform의 로컬 Y 열 — LDraw 스터드 방향 추정. 부호는 보지 않는다)과 maxAngleDeg 이내이고
   * 부품 회전은 maxRotDeg 이내여야 한다. 못 미친 부품의 비율 ≤ maxFailFrac. axisColumn = transform 배열에서 축 열의 시작 칸 (4 = 로컬 Y)
   */
  press: { frames: 4, maxAngleDeg: 5, maxRotDeg: 0.5, minTravelMm: 0.5, maxFailFrac: 0.05, axisColumn: 4 },

  /** M6 처음과 끝: 처음 프레임에 보이는 가장 낮은 부품이 모델 바닥에서 떠 있는 길이 ≤ maxStartLiftMm · 마지막 모델 프레임에 제자리가 아닌 부품 수 ≤ maxEndResidual */
  rest: { maxStartLiftMm: 0.5, maxEndResidual: 0 },

  /** M7 색과 불투명도: 반투명(0 < opacity < 1)인 적이 있는 부품 수 ≤ maxFadeParts · 강조 세기(highlight.amount)의 가장 큰 값 ≤ maxHighlight · 프레임 사이 변화 ≤ maxHighlightStep · 다른 부품을 어둡게 하는 정도 ≤ maxDim */
  color: { maxFadeParts: 0, maxHighlight: 0.35, maxHighlightStep: 0.2, maxDim: 0 },

  /** M8 카메라: 프레임 사이 (방위 · 고도) 각속도의 가장 큰 값(도/초) ≤ maxSpeedDegPerS · 각가속도(도/초²) ≤ maxAccelDegPerS2 · 컷은 따로 재서 알려 줄 뿐 한도가 없다 */
  camera: { maxSpeedDegPerS: 120, maxAccelDegPerS2: 1500 },

  /** M9 한 프레임에 새로 보이는 부품 수의 가장 큰 값 ≤ maxNewPerFrame (묶음의 상한 — 장면 끝에서 부품이 한꺼번에 나타나는 깜빡임을 잡는다) */
  newParts: { maxPerFrame: 10 },

  /** M10 화면 안: 날아오는 부품의 상자(모르면 중심)가 화면(0..1, 가장자리 밖으로 margin까지는 봐준다 — 조립 불변식 2번과 같은 값) 안에 있는 표본 비율 ≥ minInFrame · 카메라가 모델 상자 안에 들어간 프레임 수 ≤ maxCameraInside */
  frame: { minInFrame: 0.95, margin: 0.02, maxCameraInside: 0 },

  /**
   * M11 비행 중 구도 전환: windowFrames 프레임 안에 카메라 방위가 yawDeg 넘게 · 대상까지 거리가 distRatio(비율) 넘게 · 보는 점이 모델 대각선의 targetFrac 넘게 바뀌면 "구도 전환"이고,
   * 전환이 이어진 동안 날아오는 부품이 있으면 센다. 컷(장면이 바뀜)도 한 번. 센 횟수 ≤ maxEvents
   */
  recompose: { windowFrames: 15, yawDeg: 25, distRatio: 0.3, targetFrac: 0.25, maxEvents: 0 },

  /**
   * M12 무동작 구간: 첫 움직임부터 마지막 도착 사이에 부품이 하나도 움직이지 않고 카메라도 cameraMinDegPerS(도/초) · cameraMinDistPerS(거리의 비율/초) 미만인 (그보다 빠른 카메라는 회전 · 다가가기 박자로 본다) 가장 긴 구간(초) ≤ maxIdleS.
   * 카메라가 그보다 빠르게 움직이는 구간은 박자라서 무동작이 아니다. 앞의 준비 구간과 끝 정지는 보지 않는다
   */
  idle: { maxIdleS: 0.5, cameraMinDegPerS: 6, cameraMinDistPerS: 0.1 },

  // ── M15~M17 (2026-12-24 구역 설계 5장 — 값은 모두 TBD) ──
  /**
   * M15 동시 활동 지점: windowS 창(stepS씩 옮김)에서 날고 있는 부품의 가운데를 모델 대각선 × radiusFrac 안에서 이어 묶은 덩어리 수.
   * 두 곳 이상인 창의 비율 ≤ maxMultiFrac · 잇따른 배치의 거리가 대각선 × jumpFrac를 넘는 비율 ≤ maxJumpFrac
   */
  spots: { windowS: 1, stepS: 0.5, radiusFrac: 0.12, jumpFrac: 0.25, maxMultiFrac: 0.3, maxJumpFrac: 0.03 },

  /** M16 구역 전환: 두 구역이 함께 나는 프레임 비율 ≤ maxMixedFrac · 구역 밖 배치 비율 ≤ maxOutsideFrac · 잇따른 구역 전환 사이 ≥ minSwitchGapS초 */
  zoneSwitch: { maxMixedFrac: 0.01, maxOutsideFrac: 0.03, minSwitchGapS: 2.5 },

  /** M17 구역별 최소 노출: 구역 차례의 길이 ≥ minS초 · 그동안 구역 상자가 화면 안(frame.margin)인 프레임 비율 ≥ minInFrame */
  zoneExposure: { minS: 2, minInFrame: 0.95 },

  // ── M18 · M19 (2026-12-24 조립 순서 재설계 — 값은 모두 TBD) ──
  /**
   * M18 도착 순간 화면에서 가려진 부품: 도착 프레임의 카메라에서 부품 상자의 표본점 15개(안쪽으로 inset 비율만큼) 가운데 이미 놓인 부품에 막히지 않은 비율 < minVisible이면 "가려진 채 도착".
   * 그런 부품의 비율 ≤ maxFrac (뒤쪽 면에 붙는 부품은 카메라가 돌지 않으면 가려지므로 0이 목표는 아니다)
   */
  hidden: { inset: 0.1, minVisible: 0.1, maxFrac: 0.15, /** 이 프레임 수만큼 보이는 채 멈춰 있으면 내려앉은 것 (옆자리에서 쌓이는 덩어리 부품을 옆자리에서 재려고 — M19도 같이 쓴다) */ stillFrames: 3 },

  /**
   * M19 이미 둘러싸인 공간으로 들어가는 부품: 부품 윗면 가운데(liftMm 위)에서 azimuths개 방위 · 높이각 elevationDeg로 그은 선 가운데 이미 놓인 부품에 막히지 않은 것이 maxOpen개 이하면 "둘러싸인 공간".
   * 그런 부품의 비율 ≤ maxFrac
   */
  enclosed: { azimuths: 8, elevationDeg: 30, liftMm: 0.4, maxOpen: 3, maxFrac: 0.05 },

  /**
   * M21 안쪽부터 (2026-12-25 주인 결정 "밖에서부터 벽이 세워지고 그 안에 채워지면 안 된다"): 완성 모델에서 부품 i를 둘러싼 벽(GUIDED_CONFIG.enclosure — 껍질을 벗겨 i보다 먼저 벗겨지는, i의 선을 막는 부품)보다 늦게 도착한 부품의 비율 ≤ maxFrac.
   * 받침 · 꽂힘 순서 때문에 어쩔 수 없는 부품이 남을 수 있어 0이 아닌 한도를 둬요 (큐브는 0이어야 해요 — 테스트가 따로 지켜요)
   */
  inside: { maxFrac: 0.05 },
  /**
   * M22 꽂히는 자리가 보인다 (2026-12-25 주인 결정 — 촬영 규칙 "놓는 부품은 모두 놓이는 순간 화면에 보여야 해요"): 부품이 내려앉은 프레임의 카메라에서, 그 부품이 들어온 쪽의 면(꽂히는 자리의 겉)이
   * 화면 안(margin)에 있고 · 카메라 쪽을 향하고(들어온 방향과 카메라 방향의 코사인 > backCos — 뒷면이 아니다) · 이미 놓인 부품에 가리지 않은 표본이 minVisible 이상인 부품의 비율 ≥ minFrac.
   * lookBack = 들어온 방향을 재는 앞 프레임 수 (제자리에 나타난 부품은 위에서 온 것으로 본다). minFrac은 사람이 정한 값이 아니다 (TBD)
   */
  seatView: { minVisible: 0.5, backCos: 0.09, margin: 0.02, lookBack: 3, minFrac: 0.9 },
  /**
   * M20 실제 형상 관통 (assembly-metrics/mesh): 부품 메시를 resMm 복셀로 채우고 erode칸 깎은 "속"끼리 겹친 부피(최종 자리의 겹침은 뺀 것)가 minMm3를 넘은 적이 있는 움직이는 부품 수 ≤ maxParts.
   * M1(상자 · 부피 비율)이 못 보는 "얇은 판을 지나가는 스터드 · 최종 자리에서 상자가 겹치는 이웃을 뚫는 길 · 돌면서 지나가는 것"을 잡는다. maxVoxels = 부품 종류 하나의 격자 칸 수 위 끝 (넘으면 그 종류는 재지 않는다)
   */
  mesh: { resMm: 0.4, erode: 1, minMm3: 1, maxParts: 0, maxVoxels: 6_000_000 },

  /** 부품이 하나도 없거나 상자를 모를 때 쓰는 값: 화면 투영의 가까운 면 (mm) */
  nearMm: 1,
} as const;
