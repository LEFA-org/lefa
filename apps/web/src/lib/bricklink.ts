// BrickLink 부품 카탈로그 주소: 색을 알면 그 색의 판매 목록(#T=S)으로, 모르면 부품 페이지로. 구매 계획 · 부품 화면이 같이 쓴다.
export const blPartHref = (itemId: string, blColor: number | null) => {
  const base = `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(itemId)}`;
  return blColor !== null ? `${base}&idColor=${blColor}#T=S&C=${blColor}` : base;
};
