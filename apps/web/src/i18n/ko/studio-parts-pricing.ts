// Parts 탭 견적의 "확인한 범위" 표시 (PRD P0): 가격 띠의 확인 수 · 미확인 이유 · 수량 기준 부품가 · 평균가 기준 추정 · 다시 조회 안내
import type { Catalog } from '..';

export const studioPartsPricing: Catalog = {
  'Parts price by quantity': '수량 기준 부품가',
  'Fills the quantity you need from the cheapest listings found, lowest unit price first. Shipping and each shop’s order conditions aren’t included.': '조회한 매물 중 낮은 단가부터 필요한 개수를 채운 금액이에요. 배송비와 상점별 주문 조건은 포함되지 않아요.',
  'The average price of all the listings right now, weighted by quantity. Shown as an estimate based on the average.': '지금 매물 전체의 수량 평균 가격이에요. 평균가 기준 추정으로 표시해요.',
  'Estimate based on the average price': '평균가 기준 추정',
  'Shipping isn’t included.': '배송비는 포함되지 않아요.',
  'Prices confirmed: {n}/{m} pieces': '가격 확인 {n}/{m}개',
  '{n} pieces not confirmed': '{n}개 미확인',
  'Confirmed so far: {amount}': '확인한 부분의 금액: {amount}',
  'Short on stock: {n} pieces': '재고 부족 {n}개',
  'Unit prices not confirmed: {n} pieces': '단가 미확인 {n}개',
  'Not looked up yet: {n} pieces': '아직 조회 전 {n}개',
  'Needs a part number or colour: {n} pieces': '번호나 색 확인 필요 {n}개',
  'Lowest listed price, for reference only: {amount}': '참고용 최저 단가 {amount}',
  'Partly confirmed': '일부만 확인',
  'Pieces without a confirmed price': '가격을 확인하지 못한 것',
  'They’re left out of the sum, not counted as 0.': '합계에서 빼고, 0으로 세지 않아요.',
  'No used listing was found for this line. The new price is shown next to it for comparison.': '이 줄은 중고 매물을 찾지 못했어요. 비교할 수 있게 새것 가격을 옆에 같이 보여요.',
  'All listings together have {have}, but you need {need}. The missing pieces aren’t in the price.': '매물을 다 합쳐도 {have}개뿐이고 {need}개가 필요해요. 모자란 만큼은 금액에 넣지 않았어요.',
  'Some unit prices couldn’t be checked yet. Try again after {time}.': '일부 단가를 아직 확인하지 못했어요. {time} 이후에 다시 시도해 주세요.',
  'This time {n}/{m} kinds were confirmed.': '이번에 {n}/{m}종을 확인했어요.',
  'You can look up the remaining {n} again.': '남은 {n}종은 다시 조회할 수 있어요.',
  '{n} kinds can’t be filled by looking them up again.': '{n}종은 다시 조회해도 채워지지 않아요.',
  'Try again after {time}.': '{time} 이후에 다시 시도해 주세요.',
};
