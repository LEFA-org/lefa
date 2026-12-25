// 시네마틱 쇼케이스(cinematic-reveal)의 Build 장면 카메라 따라가기 — 숫자는 모두 TBD(눈으로 맞출 임시값). 로직에 박지 않고 여기에만 둔다.
// 조립되는 부품(그룹)이 가려지지 않는 방위에서 보이게 구도를 정한다 (media-scene/showcase-follow). 부품 움직임(시간 · 거리 · 순서)은 건드리지 않는다.
// 의존성이 없는 파일 (media-scene 값 import 금지 — 타입만)
import { SHOWCASE_PACE_CONFIG } from './media-showcase-pace-config';
export const SHOWCASE_FOLLOW_CONFIG = {
  /** 구도가 안전영역을 채우는 비율 (조립되는 부품 상자 기준) */
  fill: 0.74,
  /** 구도가 자리를 잡는 때: 그 구도의 첫 부품이 놓이기 이 시간(초) 전 (날아오는 중) */
  leadSeconds: 0.4,
  /** 방위 후보 간격 (도) · 가리는지 볼 때 쓰는 놓인 부품 상자 수의 위쪽 끝 (큰 모델이 느려지지 않게) */
  yawStepDeg: 10, sampleBoxes: 1500,
  /** 구도 선택의 감점: 가려지는 정도(1 = 보려는 부품이 모두 가려짐) · 앞 구도에서 도는 각(도당) · 방위 일정표에서 벗어난 각(도당) — 가려지지 않는 것이 먼저, 천천히 도는 일정은 뒤 */
  occlusionWeight: 3, yawJumpPenalty: 0.01, yawTargetPenalty: 0.004,
  /** 구도 사이를 옮겨 가는 시간(초) — 장면 안 구도 간격이 이보다 짧으면 간격 안에서 */
  travelSeconds: SHOWCASE_PACE_CONFIG.follow.travelSeconds,
  /** 같은 서브모델 묶음 안의 서브구역 사이를 옮겨 가는 시간(초) — 서브모델 사이(travelSeconds)보다 짧다 (방위 · 높이 한도는 옮기는 시간에 비례해 줄어 작게 옮긴다) */
  travelSecondsIntra: SHOWCASE_PACE_CONFIG.follow.travelSecondsIntra,
  /**
   * 한 번 옮길 때 바꿀 수 있는 방위 · 높이 (도) — 6프레임(30 fps)마다 방위 30° · 고도 8°를 넘지 않게 (E2E 151의 한도): 부드러운 곡선의 가장 빠른 순간이 평균의 1.5배쯤이라
   * 평균을 방위 18° · 높이 4.2°(6프레임 기준) 이하로 둔다 (잰 가장 큰 값: 방위 25° · 높이 6.1°). 한도가 작으면 가려지지 않는 방향까지 못 가 가려짐이 늘어난다 (진저브레드 가려짐: 12° · 3.5° 0.331, 18° · 4.2° 0.276, 한도 없음 0.176). 옮기는 시간이 짧으면 그 시간에 비례해 줄어든다
   */
  maxYawPer6Frames: 18, maxElevPer6Frames: 4.2,
  /** 구도를 유지하는 동안 천천히 도는 빠르기 (도/초, 한 방향 — 예전 orbit처럼 한쪽으로 돈다) · 한 구도에서 돌 수 있는 가장 큰 각 (도) */
  driftDegPerSecond: SHOWCASE_PACE_CONFIG.follow.driftDegPerSecond, driftMaxDeg: 18,
  /** 구도의 방위는 영상 처음 → 끝에서 이 각(영웅 방위 기준, 도)을 천천히 지나간다 — 끝은 Reveal의 시작 방위로 이어진다 */
  yawSweepDeg: [-50, 5] as [number, number],
  /** 날아오는 부품이 구도 밖으로 나가지 않게 상자 위에 더하는 여유: 날아오는 거리(mm)의 이 비율, 모델 대각선의 이 비율까지 */
  flightPad: { share: 0.4, maxDiag: 0.12 },
  /** 프레임 단위 여유: 첫 구도 사이 최소 간격 · 마지막 구도 뒤 남길 프레임 · 마지막 와이드와 앞 구도의 최소 간격 · 구도를 지키는 최소 프레임 · 계획을 세울 수 있는 장면의 최소 길이 */
  minShotGapFrames: 3, tailFrames: 2, wideGapFrames: 4, holdFrames: 2, minSceneFrames: 4,
  /** 구도가 채울 수 있는 비율의 위쪽 끝 · Reveal 장면이 없을 때 마지막 와이드의 높이 (도) */
  fillMax: 0.95, endElevationDeg: 12,
  /** 구도에 더하는 이미 놓인 주변: 구역 상자를 이 비율(구역 상자 대각선 기준)만큼 넓혀 닿는 부품 · 합친 상자의 대각선 상한(모델 대각선 비율) */
  context: { pad: 0.15, maxDiag: 0.75 },
  /** 구역 하이라이트: dim = 나머지가 어두워지는 정도 · strength = 세기 · lead = 첫 부품이 놓이기 이 시간(초) 전부터 · hold = 마지막 부품이 놓인 뒤 · ramp = 오르내리는 시간 · rampMaxShare = 구간이 짧을 때 오르내리는 시간이 구간에서 차지할 수 있는 몫 (모두 TBD — 눈으로 맞출 것) */
  highlight: { dim: 0.12, strength: 0.7, leadSeconds: 0.35, holdSeconds: 0.35, rampSeconds: 0.3, rampMaxShare: 1 / 3 },
  /** 마지막 구도(완성 모델 와이드)가 마지막 부품이 놓이기 이 시간(초) 전에 자리를 잡는다 */
  wideLeadSeconds: 0.5,
  /**
   * 서브 구역 나누기 (media-scene/showcase-zones): 도착 순서에서 이어지는 구간을 구역으로 — 카메라는 구역마다 한 구도, 하이라이트는 지금 조립 중인 구역.
   * method = 쓰는 방법 (signal 서브모델 · 단계 우선 / spatial 공간 군집 / mixed 동적계획 혼합 / hierarchy 서브모델 1차 + 안쪽 재귀) · min..max = 구역 수 (장면이 허락하는 만큼) · minSeconds = 구역 하나가 가질 가장 짧은 시간(처음 → 마지막 부품이 놓이는 때) ·
   * maxShare = 부품 수가 전체의 이 비율을 넘는 구역은 값을 더한다(big) · maxSeconds = 넘으면 값을 더하는 시간 · minParts = 구역 하나의 부품 수 하한 · hardMinPenalty = 최소 시간의 hardMinShare배보다 짧은 구역에 더하는 값 · roomSlack = 시간으로 구역 수를 셀 때 반올림 여유(구역 길이 대비) · kmeansIterations = 공간 군집 반복 수 · splitBoundaryWeight = 큰 구역을 쪼갤 때 서브모델 · 단계 경계를 선호하는 가중 · areaExponent = 부품의 시각적 비중 = 부피^이 값 · bigDiag = 이보다 큰(모델 대각선 비율) 구역은 쪼갠다 · mergeShortFactor = minSeconds의 이 비율보다 짧으면 이웃과 합친다 ·
   * stepStrength = 같은 서브모델 안 단계 경계의 세기(서브모델 경계 = 1) · mixedSubStrength = 이웃 서브모델이 겹쳐 날아와 섞인 곳의 세기 · cleanWindow = 서브모델이 깨끗이 바뀌는지 보는 앞 · 뒤 칸 수 · blocksTarget · blocksMax = 동적계획 입력 블록 수 · spatialPerSqrt = 공간 군집 k = √칸 ÷ 이 값 ·
   * unknownHalfBoxDiag = 부품 상자를 모를 때 위치 ± 모델 대각선의 이 비율 · weights = 구역 값(perZone 구역 하나 · spread 퍼짐² × 비중 · short 너무 짧음 · long 너무 긺 · boundary 서브모델 · 단계 경계가 아닌 곳을 자름 · timeShare 비중에서 시간의 몫)
   */
  zones: {
    method: 'hierarchy' as 'signal' | 'spatial' | 'mixed' | 'hierarchy',
    min: 3, max: 8, maxShare: 0.4, minSeconds: 1.2, maxSeconds: 4.5, minParts: 4, hardMinShare: 0.75, hardMinPenalty: 1000, roomSlack: 0.5, kmeansIterations: 12, splitBoundaryWeight: 2, areaExponent: 2 / 3, bigDiag: 0.8, mergeShortFactor: 1,
    stepStrength: 0.6, mixedSubStrength: 0.35, cleanWindow: 3, blocksTarget: 60, blocksMax: 160, spatialPerSqrt: 2.2, unknownHalfBoxDiag: 0.012,
    /** 계층형: level1Share = 1차 구역(서브모델 묶음)에 쓰는 구역 수의 몫(나머지는 큰 1차 구역을 안쪽에서 쪼개는 데) · maxPerGroup = 1차 구역 하나가 가질 서브구역 수 상한 · minSecondsIntra = 서브구역 하나의 가장 짧은 시간(초 — 같은 묶음 안은 전환이 짧고 작아 1차 구역보다 짧아도 된다). 모든 구역은 이 시간의 hardMinShare(0.75)배보다 짧아질 수 없다(아주 큰 값을 더한다) */
    hierarchy: { level1Share: 0.7, maxPerGroup: 4, minSecondsIntra: 0.9 },
    weights: { perZone: 0.02, spread: 1, short: 1.5, long: 0.25, boundary: 0.08, big: 1, timeShare: 0.5 },
  },
};
