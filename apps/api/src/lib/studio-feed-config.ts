// 작품 편집기 "Log & posts" 탭 (work-feed): 한 번에 읽는 줄 수. TBD — 사람이 정하지 않은 임시값 (예: 50).
// 이 탭은 새 데이터를 저장하지 않는다 (사진 · 게시물 · 제작 기록을 모아 읽기만 한다).
export const WORK_FEED = {
  /** 한 번에 읽는 줄 수 (더 보기를 누를 때마다 이만큼). TBD */
  pageSize: 50,
  /** 이어 읽기 위치(offset)의 상한 — 이상한 주소 값을 막는다. TBD */
  maxOffset: 100_000,
} as const;
