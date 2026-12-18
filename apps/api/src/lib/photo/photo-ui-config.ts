// 촬영 화면(S-D)의 화면 쪽 숫자 (PRD v1 PM-03 · PM-12). 모두 TBD — 기기 · 사용 측정 뒤 정한다. 컴포넌트에 박지 않고 여기서만 읽는다.
export const PHOTO_UI_CONFIG = {
  /** 키보드로 구도 움직이기 (뷰어에 포커스가 있을 때): 방향키 한 번의 회전 각(도) · Shift+방향키 이동(보는 점까지 거리의 비율) · +/- 한 번의 거리 배수 */
  keys: { orbitStepDeg: 5, panStepFrac: 0.05, zoomIn: 0.85, zoomOut: 1 / 0.85 },
  /** 초안(localStorage)을 쓰기 전에 기다리는 시간 (ms) */
  draftSaveMs: 400,
  /** 추천 구도 · 브릭 표현 썸네일: 가로 px (세로는 비율로) · 설정을 바꾼 뒤 다시 그리기 전에 기다리는 시간 (ms) */
  thumbs: { width: 220, ratio: 1.6, debounceMs: 500 },
  /** 두 번 탭 = 접사 (터치): 두 탭 사이 시간 (ms) · 움직임 허용 (px) */
  doubleTap: { ms: 320, px: 24 },
  /** 실행 취소 기록 깊이 */
  historyDepth: 30,
  /** 구도를 옮긴 뒤 "지금 구도"로 읽기까지 기다리는 시간 (ms) — 움직임(애니메이션)이 끝나는 데 걸리는 시간 */
  /** 촬영 화면이 열린 직후 이 시간 안의 뷰어 움직임은 진입 연출로 보고 "직접 잡은 구도"로 세지 않는다 (TBD) */
  entryQuietMs: 1200,
  settleMs: 520,
  /** 인쇄 부품으로 보는 LDraw 이름 모양 (3626bp01 · 973p90 · 3068bpb0001 · 2431pr0010 · 98138p0n): 변환기가 인쇄(텍스처)를 못 내보내 단색으로 나온다 */
  printedPartPattern: /\d[a-z]{0,2}p[a-z0-9]{2}/i,
  /** 작품에 사용 (S4) · 촬영한 사진 (S5) — 모두 TBD */
  apply: {
    /** 작품 카드 썸네일 비율 (globals.css `.lf-pcard .lf-thumb` 384:220 cover). 미리보기는 이 값과 같은 CSS로 그린다 — 한쪽만 고치지 않는다 */
    card: { width: 384, height: 220 },
    /** 카드가 사진을 이만큼(%) 넘게 자르면 "크게 잘려요" 안내 (9:16 · 4:5 · 1:1). TBD */
    bigCropPct: 25,
    /** S4의 '갤러리 순서' 줄에 보여 줄 썸네일 수 (나머지는 …). TBD */
    orderThumbs: 6,
  },
} as const;
