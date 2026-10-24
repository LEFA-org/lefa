import type { SellerPublic } from '@/lib/types';

/** Seller disclosure on product / receipt pages. Individual sellers show a display name only. */
export function SellerInfo({ seller }: { seller: SellerPublic & { supportContact?: string } }) {
  return (
    <dl className="price-rows" aria-label="판매자 정보">
      <dt>판매자</dt><dd>{seller.displayName} · {seller.businessType === 'business' ? '사업자' : '개인'}</dd>
      {seller.businessType === 'business' && <>
        <dt>상호</dt><dd>{seller.legalName}</dd>
        <dt>사업자등록번호</dt><dd>{seller.businessNumber}</dd>
        {seller.mailOrderNumber && <><dt>통신판매업 신고</dt><dd>{seller.mailOrderNumber}</dd></>}
      </>}
      {seller.businessType === 'individual' && <><dt>판매자 신원</dt><dd className="lefa-muted">개인 판매자 — 분쟁 시 LEFA를 통해 확인할 수 있어요.</dd></>}
      {seller.supportContact && <><dt>고객 지원</dt><dd>{seller.supportContact}</dd></>}
    </dl>
  );
}
