// 사진 편집 (PRD v3.1 R03 — 자르기 · 밝기 · 경고)의 고정값. 웹도 이 파일을 읽는다 (DB · node 모듈 금지). TBD = 사람이 정하지 않은 임시값
export const PHOTO_EDIT_CONFIG = {
  /** 밝기: 0..1 색에 더하거나(+) 어둡게 덮는(−) 양의 한도. TBD */
  brightness: { min: -0.4, max: 0.4 },
  /** 자른 상자의 가장 작은 한 변 (원본에 대한 비율). TBD */
  minCrop: 0.2,
  /** 원본 화소 하나를 출력에서 이 배율보다 크게 늘리면 "흐려져요" 경고. TBD */
  maxUpscale: 1.5,
  /** 자른 곳(고른 영역)이 화면 밖으로 이 비율보다 많이 나가면 "잘려요" 경고. TBD */
  cutTolerance: 0.1,
} as const;
