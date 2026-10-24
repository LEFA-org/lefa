// S5 Creator Commerce wording. LEFA sells instructions only — never parts — and payment results come from the PG.
import type { ListingStatus, OrderState } from './types';

export const LISTING_STATUS_LABEL: Record<ListingStatus, string> = {
  draft: '초안', review: '판매 검토 중', needs_info: '보완 요청', active: '판매 중', paused: '판매 중지', rejected: '반려', removed: '내려감',
};
export const LISTING_STATUS_TONE: Record<ListingStatus, 'neutral' | 'info' | 'warning' | 'success' | 'danger'> = {
  draft: 'neutral', review: 'info', needs_info: 'warning', active: 'success', paused: 'warning', rejected: 'danger', removed: 'danger',
};
export const ORDER_STATE_LABEL: Record<OrderState, string> = {
  created: '주문 생성', pending_payment: '결제 대기', paid: '결제 확인 중', fulfilled: '구매 완료', failed: '결제 실패',
  cancelled: '취소됨', refunded: '환불됨', chargeback: '지급 거절(차지백)',
};
export const SELLER_STATE_LABEL: Record<string, string> = { pending: '확인 대기', verified: '확인됨', rejected: '반려', suspended: '정지' };

/** Draft wording pending legal / PG review (PRD S5 §9, §11) — shown as such. */
export const LEGAL_DRAFT_NOTICE_TEXT = '아래 고지와 환불 기준은 법무·결제대행사 검토 전 초안입니다.';
export const DIGITAL_CONTENT_NOTICE = (days: number) =>
  `디지털 설명서는 파일을 열거나 내려받으면 단순 변심에 의한 청약철회가 제한될 수 있어요. 구매 후 ${days}일 안에 한 번도 열지 않았다면 바로 환불돼요. 파일 결함이나 권리 문제로 배포가 중단된 경우에는 언제든 환불을 요청할 수 있어요.`;
export const PLATFORM_ROLE_NOTICE = 'LEFA는 창작자의 설명서 판매를 중개합니다. 설명서의 저작권은 창작자에게 있으며, 판매자 정보는 아래와 같습니다.';
