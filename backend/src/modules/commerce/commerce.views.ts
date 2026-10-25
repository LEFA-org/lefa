import type { Config } from '../../config.js';
import { HttpError } from '../../errors.js';

// Response shapes and small rules shared by the commerce services.

export const price = (minor: number | string, currency = 'KRW') => ({ status: 'confirmed' as const, amount: Number(minor), currency });

export function mapListing(r: Record<string, any>) {
  return {
    id: r.id, releaseId: r.release_id, creationId: r.creation_id, sellerId: r.seller_id, kind: r.kind,
    price: price(r.price_minor, r.currency), territory: r.territory, freeUpdates: r.free_updates, supportNote: r.support_note,
    status: r.status, reviewNote: r.review_note, pauseReason: r.pause_reason, activatedAt: r.activated_at, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

export const mapSeller = (s: Record<string, any>) => ({
  id: s.id, displayName: s.display_name, businessType: s.business_type, legalName: s.legal_name, businessNumber: s.business_number,
  mailOrderNumber: s.mail_order_number, settlementRef: s.settlement_ref, termsVersion: s.terms_version, agreedAt: s.agreed_at,
  verificationState: s.verification_state, reviewNote: s.review_note, reviewedAt: s.reviewed_at,
});

const BLOCKER_LABEL: Record<string, string> = {
  seller_not_verified: '판매자 확인 전', release_not_published: '릴리즈가 공개되지 않음', creation_not_active: '작품이 공개 상태가 아님',
};
export const blockerText = (b: string) => BLOCKER_LABEL[b] ?? (b.startsWith('rights:') ? `${b.slice(7)} 유료 판매 권리 승인 없음` : b.startsWith('license:') ? `${b.slice(8)} 판매 이용허락 없음` : b);

export function assertCommerceEnabled(cfg: Config['commerce']) {
  if (cfg.provider === 'disabled') throw new HttpError(503, 'commerce_disabled', '결제 기능이 아직 열리지 않았어요. (결제대행 계약·법무 검토 전)');
}
