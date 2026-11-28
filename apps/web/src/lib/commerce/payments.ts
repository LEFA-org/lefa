import 'server-only';
// 결제 어댑터. 출시 게이트(docs/parts-direct-sales-prd.md §12)를 통과하기 전에는 sandbox만 쓴다 — 실제 돈이 움직이지 않는다
import { randomBytes } from 'node:crypto';

export type Approval = { ok: true; providerKey: string; approvedAt: Date } | { ok: false; reason: string };
export type PaymentProvider = {
  name: string;
  /** 결제창을 띄울 키(sandbox는 서버가 만든다) */
  newKey(): string;
  /** 서버 금액으로 승인을 확인한다 — 클라이언트 금액은 믿지 않는다 */
  approve(input: { providerKey: string; orderNo: string; amountKrw: number }): Promise<Approval>;
  refund(input: { providerKey: string; amountKrw: number; idempotencyKey: string }): Promise<{ ok: true; refundId: string } | { ok: false; reason: string }>;
};

const sandbox: PaymentProvider = {
  name: 'sandbox',
  newKey: () => `sbx_${randomBytes(12).toString('base64url')}`,
  async approve({ providerKey, amountKrw }) { return amountKrw > 0 ? { ok: true, providerKey, approvedAt: new Date() } : { ok: false, reason: 'Amount must be above zero.' }; },
  async refund({ idempotencyKey }) { return { ok: true, refundId: `sbx_rf_${idempotencyKey}` }; },
};

export const TEST_MODE = process.env.COMMERCE_LIVE !== '1';
export function paymentProvider(): PaymentProvider {
  if (!TEST_MODE) throw new Error('Live payments stay off until the launch gate is passed (docs/parts-direct-sales-prd.md §12).');
  return sandbox;
}

/** 판매자 표시 정보 — 주문할 때 주문에 함께 저장된다. 실제 값은 사업자 등록 뒤 환경변수로 */
export const SELLER = {
  name: process.env.SELLER_NAME ?? 'LEFA',
  business: process.env.SELLER_BUSINESS ?? 'Business registration pending (test mode)',
  mailOrder: process.env.SELLER_MAIL_ORDER ?? 'Mail-order sales registration pending',
  contact: process.env.SELLER_CONTACT ?? 'help@lefa.local',
};
