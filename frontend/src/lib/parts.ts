// S3 Smart Parts wording. Prices follow the shared rule: 확정 / 추정 / 미확인, never ₩0 for unknown.
import type { ChecklistStatus, OwnedAllocation, OwnedCondition, Preparation, Strategy } from './types';

export const CONDITION_LABEL: Record<OwnedCondition, string> = { new: '새것', used: '중고', damaged: '손상' };
export const ALLOCATION_LABEL: Record<OwnedAllocation, string> = { free: '바로 쓸 수 있음', in_set: '다른 세트에 들어 있음', lent: '빌려줌' };
export const STRATEGY_LABEL: Record<Strategy, string> = { total_cost: '확인된 비용이 낮은 순', fewest_sellers: '판매점 수 적게' };
export const STRATEGY_HELP: Record<Strategy, string> = {
  total_cost: '확인된 가격 기준으로 낮은 곳부터 고릅니다. 판매점이 늘어나면 배송비도 늘 수 있어요.',
  fewest_sellers: '한 곳에서 최대한 많이 사도록 묶습니다. 부품 가격은 조금 오를 수 있어요.',
};
export const PLAN_STATUS_LABEL: Record<string, string> = { active: '준비 중', completed: '준비 완료', archived: '보관' };
export const CHECKLIST_LABEL: Record<ChecklistStatus, string> = { todo: '살 예정', ordered: '주문함', received: '받음', skipped: '안 사기로 함' };
export const NAMESPACE_LABEL: Record<string, string> = { bricklink: 'BrickLink', lego_element: 'LEGO Element', rebrickable: 'Rebrickable', brickowl: 'BrickOwl' };
export const CONFIDENCE_LABEL: Record<string, string> = { exact: '확인됨', probable: '유력', unverified: '미확인' };
export const ALT_KIND_LABEL: Record<string, string> = { same_mold: '같은 몰드', color_variant: '다른 색', different_part: '다른 부품' };

export const READY_LABEL: Record<Preparation['status'], { text: string; tone: 'success' | 'warning' | 'info' }> = {
  ready: { text: '부품 준비 완료 — 더 살 부품이 없어요', tone: 'success' },
  short: { text: '부족한 부품이 있어요', tone: 'info' },
  uncertain: { text: '확인되지 않은 부품 번호가 있어 준비 완료로 표시하지 않아요', tone: 'warning' },
};

export const WARNING_LABEL: Record<string, string> = {
  unfilled: '판매 정보를 찾지 못한 부품이 있어요. 그 부품의 가격은 미확인입니다.',
  stale_prices: '오래된 가격·재고 정보가 섞여 있어요. 실제 구매 전에 판매처에서 다시 확인해 주세요.',
  estimated_prices: '일부 가격은 추정치예요.',
  min_order_unmet: '최소 주문 금액에 못 미치는 판매점이 있어요.',
  shipping_unknown: '배송비를 모르는 판매점이 있어 총액을 확정할 수 없어요.',
  split_across_sellers: '같은 부품을 여러 판매점에서 나눠 사요. 배송비가 판매점마다 따로 붙어요.',
  no_sellers_for_region: '이 지역으로 배송하는 판매 정보가 없어요.',
  currency_excluded: '다른 통화로 파는 판매점은 환율을 확인할 수 없어 제외했어요.',
};

export const fmtMoney = (amount: number, currency = 'KRW') =>
  new Intl.NumberFormat('ko-KR', { style: 'currency', currency }).format(amount);
