// 공개 · 계정 화면 손질: 파일 고르기 · 구매 목록 자동 이름 · 내 부품의 확인 필요 까닭
import type { Catalog } from '..';

export const uiFixPublic: Catalog = {
  'Choose a file': '파일 선택',
  'No file chosen': '고른 파일이 없어요',
  'My wanted parts': '내가 구할 부품',
  '{title} — missing parts (v{v})': '{title} — 부족한 부품 (v{v})',
  'BrickLink {id} matches more than one LDraw part ({parts})': 'BrickLink {id}에 맞는 LDraw 부품이 여러 개예요 ({parts})',
  'BrickLink {id} matches more than one LDraw part': 'BrickLink {id}에 맞는 LDraw 부품이 여러 개예요',
  'BrickLink {id} isn’t in the LDraw library': 'BrickLink {id} 부품은 LDraw 부품 목록에 없어요',
  'BrickLink colour {n} has no LDraw match': 'BrickLink {n}번 색에 맞는 LDraw 색이 없어요',
  'Rebrickable colour {n} has no LDraw match': 'Rebrickable {n}번 색에 맞는 LDraw 색이 없어요',
  'colour “{value}” isn’t a colour number': '“{value}” 값은 색 번호가 아니에요',
  'part {id} isn’t in the LDraw library': '{id} 부품은 LDraw 부품 목록에 없어요',
  'no colour given': '색이 적혀 있지 않아요',
  'BrickLink condition is “any” (not new or used) — saved as new, confirm it': 'BrickLink 상태가 “any”(새것인지 중고인지 정하지 않음)라서 새것으로 저장했어요. 확인해 주세요',
};
