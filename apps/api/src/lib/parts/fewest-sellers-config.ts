// Parts 탭 "판매자 적게 사기" (D34). TBD — 사람이 정하지 않은 임시값. 컴포넌트에 숫자를 박지 않는다.
export const FEWEST = {
  /** "구하기 어려운 N줄만 받기" 단추와 설명을 보이는 가장 적은 줄 수 (0줄이면 숨긴다). TBD */
  minRareLines: 1,
} as const;

/** 서랍의 두 파일 주소. 기존 내보내기 경로를 그대로 쓴다 (what: all = 줄 전체, rare = 구하기 어려운 줄만) */
export const fewestFileHref = (projectId: string, revisionId: string, what: 'all' | 'rare') =>
  `/api/projects/${encodeURIComponent(projectId)}/missing?all=1&format=bricklink&what=${what}${revisionId ? `&rev=${encodeURIComponent(revisionId)}` : ''}`;
/** "구하기 어려운 N줄만 받기"를 보일까 */
export const showRareFile = (rareLines: number) => rareLines >= FEWEST.minRareLines;
