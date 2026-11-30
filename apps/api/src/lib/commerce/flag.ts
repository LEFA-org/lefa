// 직접 판매(견적 · 결제 · 주문 · 운영)는 기본으로 꺼 둔다 — 법적 확인(KC · 통신판매)을 받은 뒤 COMMERCE_ENABLED=1로 다시 켠다.
// 꺼져 있으면 그 화면은 404, 액션은 없는 것으로, 웹은 버튼 · 메뉴를 숨긴다. 코드는 그대로 둔다
export const commerceOn = () => process.env.COMMERCE_ENABLED === '1';
