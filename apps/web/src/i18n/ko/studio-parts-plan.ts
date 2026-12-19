// Parts 탭 "가격 계산" 필터와 줄별 새것/중고 (D37) — 버튼 · 팝오버(폰은 시트) · 줄 펼침 · 전부 바꾸기 확인 · 서버가 돌려주는 안내 문구
// TBD: ⓘ 설명의 "평균 · 최저가" 정의가 BrickLink의 가격 가이드 정의와 맞는지는 확인 전이다 (최저가는 레파가 싼 매물부터 채워 계산한 값이다)
import type { Catalog } from '..';

export const studioPartsPlan: Catalog = {
  'Pricing': '가격 계산',
  'Pricing · {basis} · {state}': '가격 계산 · {basis} · {state}',
  'About the price basis': '가격 기준 설명',
  'The average price of all the listings right now, weighted by quantity.': '지금 매물 전체의 수량 평균 가격이에요.',
  'The average unit price when you fill the quantity you need from the cheapest listings first. Lines that can’t be filled are priced at the average.': '필요한 수량을 싼 매물부터 채웠을 때의 평균 단가예요. 다 채우지 못하는 줄은 평균으로 계산해요.',
  'Lines you picked yourself: {n}': '따로 고른 줄 {n}개',
  'Looking up used prices…': '중고 가격을 찾는 중이에요…',
  'Couldn’t look up the used prices right now. Lines without a used price are priced as new.': '지금은 중고 가격을 찾지 못했어요. 중고 가격이 없는 줄은 새것으로 계산해요.',
  'Change just this line': '이 줄만 바꿔요',
  'Follow the whole list': '전체 설정으로',
  'Condition of this line': '이 줄의 상태',
  'No used price yet, so this line is priced as new.': '중고 가격이 없어서 새것 가격으로 계산했어요.',
  'All listings together have {have}, but you need {need}, so this line is priced at the average.': '매물을 다 합쳐도 {have}개뿐이라 필요한 {need}개를 채우지 못해서 평균으로 계산했어요.',
  'You picked {n} lines yourself. Switch all of them to used?': '따로 고른 줄이 {n}개 있어요. 전부 중고로 바꿀까요?',
  'You picked {n} lines yourself. Switch all of them to new?': '따로 고른 줄이 {n}개 있어요. 전부 새것으로 바꿀까요?',
  'Switch all': '전부 바꾸기',
  'Keep my picks': '내가 고른 건 두기',
  '{n} lines with a price': '가격 있는 {n}줄',
  'The cheapest listings can’t fill {n} lines, so they’re priced at the average.': '싼 매물로 다 채우지 못해서 {n}줄은 평균으로 계산했어요.',
  'There’s no used price for {n} lines, so they’re priced as new.': '중고 가격이 없어서 {n}줄은 새것으로 계산했어요.',
  'Here’s how to cut the number of shops.': '가게 수를 줄이는 방법을 알려 드려요.',
  'Parts only: {n} lines, filling each from the cheapest current listings first.': '부품 값만이에요. {n}줄을 지금 매물 중 싼 것부터 채운 가격으로 계산했어요.',
  // 서버(setPartCondition 등)가 돌려주는 문구
  'Pick new or used.': '새것이나 중고를 골라 주세요.',
  'That line is gone.': '그 줄이 없어졌어요.',
  'Too many changes. Try again in a moment.': '너무 자주 바꿨어요. 잠시 뒤에 다시 해 주세요.',
  'You’ve chosen for too many lines. Reset some of them first.': '따로 고른 줄이 너무 많아요. 몇 개를 먼저 되돌려 주세요.',
};
