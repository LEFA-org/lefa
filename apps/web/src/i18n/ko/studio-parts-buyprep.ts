// Parts 탭 "BrickLink에서 구매 준비" (PRD v1 S4 · 작업 06): 내 구매 목록 · 작품 전체 · 구하기 어려운 부품 먼저 — 파일 선택과 받기 전 대조
import type { Catalog } from '..';

export const studioPartsBuyprep: Catalog = {
  'Prepare to buy on BrickLink': 'BrickLink에서 구매 준비',
  'Choosing shops and checking shipping happen on BrickLink.': '상점 선택과 배송비 확인은 BrickLink에서 진행해요.',
  'What to put in the file': '파일에 넣을 내용',
  'My purchase list': '내 구매 목록',
  'What you still need after your own parts, with the new or used choices from Studio.': '내 부품을 뺀 남은 수량이에요. Studio에서 정한 새것과 중고도 함께 담겨요.',
  'Whole work': '작품 전체',
  'Every part of the work. Your own parts are not subtracted.': '작품에 쓰인 모든 부품이에요. 내 부품은 빼지 않아요.',
  'Hard-to-find parts first': '구하기 어려운 부품 먼저',
  'Your purchase list in two files: the hard-to-find parts, and the rest.': '내 구매 목록을 구하기 어려운 부품과 나머지, 두 파일로 나눠요.',
  'Export checked lines only': '확인한 항목만 내보내기',
  '{n} lines aren’t confirmed yet. Fix them in the table, or leave them out of this file.': '아직 확인하지 않은 줄이 {n}개 있어요. 표에서 해결하거나 이 파일에서 뺄 수 있어요.',
  'Counting…': '세는 중이에요',
  '{n} lines ({pieces}) are left out of this file and listed at its end.': '{n}줄({pieces})은 이 파일에서 빠지고, 파일 끝에 적혀 있어요.',
  'Get the hard-to-find parts (XML)': '구하기 어려운 부품 받기 (XML)',
  'Get the rest (XML)': '나머지 받기 (XML)',
  'Together the two files make your purchase list. Importing them with the whole-work file doubles the quantities.': '두 파일을 합치면 내 구매 목록이에요. 작품 전체 파일과 함께 가져오면 수량이 중복돼요.',
  '{amount} confirmed so far': '지금까지 확인된 금액 {amount}',
  '{n} of the pieces to buy are not priced yet. The total above leaves them out.': '사야 할 부품 중 {n}개는 아직 가격을 확인하지 못했어요. 위 금액에는 들어 있지 않아요.',
  '{n} lines have no price yet. The total above leaves them out.': '아직 가격이 없는 줄이 {n}개 있어요. 위 금액에는 들어 있지 않아요.',
};
