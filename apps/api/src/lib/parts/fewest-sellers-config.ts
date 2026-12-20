// Parts 탭 "판매자 적게 사기" (D34). TBD — 사람이 정하지 않은 임시값. 컴포넌트에 숫자를 박지 않는다.
export const FEWEST = {
  /** "구하기 어려운 N줄만 받기" 단추와 설명을 보이는 가장 적은 줄 수 (0줄이면 숨긴다). TBD */
  minRareLines: 1,
} as const;

/**
 * 서랍의 파일 주소 (PRD S4). 기존 내보내기 경로를 그대로 쓴다.
 *  need: 내 구매 목록(기본) · all: 작품 전체 · needrare / needcommon: 내 구매 목록을 구하기 어려운 부품 · 나머지로 가른 두 파일 · rare / common: 작품 전체를 가른 예전 경로
 *  checkedOnly: 확인한 항목만 (확인 안 된 줄을 뺀다) · summary: 파일 대신 품목 수 · 총수량 · 제외 내역(JSON) — 다운로드 전 대조
 */
export type FewestFile = 'all' | 'need' | 'needrare' | 'needcommon' | 'rare' | 'common';
export const fewestFileHref = (projectId: string, revisionId: string, what: FewestFile, o: { checkedOnly?: boolean; summary?: boolean } = {}) =>
  `/api/projects/${encodeURIComponent(projectId)}/missing?all=1&format=bricklink&what=${what}${revisionId ? `&rev=${encodeURIComponent(revisionId)}` : ''}${o.checkedOnly ? '&unconfirmed=0' : ''}${o.summary ? '&summary=1' : ''}`;
/** "구하기 어려운 부품 먼저"를 고를 수 있나 (구하기 어려운 줄이 하나라도 있어야) */
export const showRareFile = (rareLines: number) => rareLines >= FEWEST.minRareLines;
/** 서랍에서 고르는 세 가지: 내 구매 목록(기본) · 작품 전체 · 구하기 어려운 부품 먼저(파일 둘) */
export const FEWEST_CHOICES = ['need', 'all', 'rare'] as const;
export type FewestChoice = (typeof FEWEST_CHOICES)[number];
/** 구매 계획(위시리스트 계획)이 원본일 때의 파일 주소: 내 구매 목록 = which=all, 구하기 어려운 부품 · 나머지 = which=rare | rest (확인한 항목만 · 대조 summary는 같은 옵션) */
export const planFileHref = (listId: string, which: 'all' | 'rare' | 'rest', o: { checkedOnly?: boolean; summary?: boolean } = {}) =>
  `/api/wanted/${encodeURIComponent(listId)}/plan.xml?which=${which}${o.checkedOnly ? '&unconfirmed=0' : ''}${o.summary ? '&summary=1' : ''}`;
