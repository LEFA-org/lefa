import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Payment provider adapter (COMR-04). LEFA never trusts the browser about payment outcomes: only a
 * provider event with a valid signature changes an order. The sandbox provider below mimics a PG
 * (hosted payment page + signed server-to-server webhooks) without moving money.
 */
export interface ProviderEvent {
  id: string;
  type: 'payment.succeeded' | 'payment.failed' | 'refund.succeeded' | 'refund.failed' | 'payment.chargeback';
  created: number;
  data: { providerRef: string; orderId?: string; amount: number; currency: string; refundRef?: string };
}

export const SIGNATURE_HEADER = 'x-lefa-pg-signature';
const TOLERANCE_S = 300;

export function sign(secret: string, body: string, now = Date.now()) {
  const t = Math.floor(now / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

/** Verifies `t=<unix>,v1=<hex>` over the raw body; rejects replays older than five minutes. */
export function verify(secret: string, body: string, header: string | undefined, now = Date.now()): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1 || Math.abs(now / 1000 - t) > TOLERANCE_S) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${t}.${body}`).digest('hex'));
  const given = Buffer.from(parts.v1);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const newRef = (prefix: string) => `${prefix}_${randomBytes(12).toString('hex')}`;

export function sandboxEvent(type: ProviderEvent['type'], data: ProviderEvent['data']): ProviderEvent {
  return { id: newRef('evt'), type, created: Math.floor(Date.now() / 1000), data };
}
