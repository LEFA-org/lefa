// 조립 구역 나누기(media-scene/assembly-sequence/zones.ts)의 숫자. 전부 임시값(TBD)이에요 — 비교 영상을 보고 주인이 조여요.
export const ASSEMBLY_ZONES_CONFIG = {
  /** 부품이 이보다 적은 모델은 구역 하나 (TBD) */
  minParts: 60,
  /** 구역 수는 1이거나 minZones ~ maxZones (maxZones는 주인 결정, TBD) */
  minZones: 3,
  maxZones: 10,
  /** 닿음 성분이 이 부품 수 이상이면 하나의 물체 (TBD) */
  minObjectParts: 12,
  /** 이보다 작은 물체는 차례가 이웃한 작은 물체와 한 구역 (TBD) */
  minZoneParts: 40,
  /** 구역 목표 크기 = max(targetMinParts, 부품 수 ÷ targetDivisor) (TBD) */
  targetMinParts: 60,
  targetDivisor: 8,
  /** 서브 조립 배치가 목표 크기의 이 배를 넘으면 본체로 보고 단계(높이 띠)로 나눠요 (TBD) */
  bodyTargetFactor: 1.5,
  /** 부품 · 색 구성이 같은 배치가 둘 이상이고 부품이 이 수 이상이면 똑같은 덩어리: 크기와 관계없이 배치 하나가 블록 하나 (TBD) */
  copyMinParts: 3,
  /** 물체가 전체의 splitShare 또는 목표 크기의 splitTargetFactor배를 넘으면 장으로 잘라요 (TBD) */
  splitShare: 0.3,
  splitTargetFactor: 1.6,
  /** 물체 하나의 장 수 상한 (TBD) */
  maxChapters: 6,
  /** 장 하나의 최소 크기 = 고르게 나눈 몫의 이 비율 (TBD) */
  minChapterShare: 0.35,
  /** 장 자르기 값에서 크기가 고르지 않은 것의 벌점 (TBD) */
  evenWeight: 0.6,
  /** 단계가 없을 때 본체를 나누는 높이 띠 — 브릭 한 장 (TBD) */
  bandMm: 9.6,
  /** 띠 경계에 놓인 부품이 좌표의 소수 오차로 아래 띠에 들어가지 않게 두는 여유 (TBD) */
  bandToleranceMm: 0.5,
} as const;
