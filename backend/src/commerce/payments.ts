import type { Config } from '../config.js';
import type { Tx } from '../db.js';
import type { ProviderEvent } from './provider.js';

/**
 * Applies one verified provider event (service path). Idempotent: the (provider, event_id) row is
 * written first and a duplicate delivery stops right there, so entitlements and ledger rows can never
 * be created twice (PRD S5 §11 "웹훅 2회 수신 시 중복 0건").
 */
export async function applyEvent(tx: Tx, cfg: Config['commerce'], provider: string, ev: ProviderEvent): Promise<{ duplicate: boolean; outcome: string }> {
  const ins = await tx.query(
    `INSERT INTO payment_events (provider, event_id, type, amount, payload) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`,
    [provider, ev.id, ev.type, ev.data.amount, JSON.stringify(ev)]);
  if (!ins.rows[0]) return { duplicate: true, outcome: 'duplicate' };
  const eventRow = ins.rows[0].id;

  const order = (await tx.query('SELECT * FROM orders WHERE provider_ref = $1 FOR UPDATE', [ev.data.providerRef])).rows[0];
  const done = async (outcome: string) => {
    await tx.query('UPDATE payment_events SET order_id = $2, outcome = $3 WHERE id = $1', [eventRow, order?.id ?? null, outcome]);
    await tx.query('INSERT INTO audit_events (actor_id, action, object_type, object_id, metadata) VALUES (NULL, $1, $2, $3, $4)',
      [`payment.${ev.type}`, 'order', order?.id ?? null, JSON.stringify({ eventId: ev.id, outcome, amount: ev.data.amount })]);
    return { duplicate: false, outcome };
  };
  if (!order) return done('ignored:unknown_order');

  switch (ev.type) {
    case 'payment.succeeded': {
      if (order.state !== 'pending_payment') return done(`ignored:state_${order.state}`);
      if (Number(order.gross_amount) !== ev.data.amount || order.currency !== ev.data.currency) {
        // Never grant on a mismatched amount; the order waits for staff and its payout is held.
        await tx.query("UPDATE orders SET state = 'paid', hold_reason = 'amount_mismatch' WHERE id = $1", [order.id]);
        return done('held:amount_mismatch');
      }
      await tx.query("UPDATE orders SET state = 'paid' WHERE id = $1", [order.id]);
      const lines = (await tx.query('SELECT * FROM order_lines WHERE order_id = $1', [order.id])).rows;
      let outOfStock = false;
      for (const l of lines) {
        if (l.kit_sku_id) {
          outOfStock = !(await fulfilKit(tx, order, l)) || outOfStock;
          continue;
        }
        const price = Number(l.price_minor);
        await tx.query(
          `INSERT INTO entitlements (buyer_id, release_id, order_line_id, source) VALUES ($1, $2, $3, 'purchase')
           ON CONFLICT (buyer_id, release_id) WHERE state = 'active' DO NOTHING`,
          [order.buyer_id, l.release_id, l.id]);
        await ledger(tx, order.id, l, [
          ['sale', price],
          ['platform_fee', -fee(price, cfg.platformFeeBps)],
          ['pg_fee', -fee(price, cfg.pgFeeBps)],
        ]);
      }
      if (outOfStock) {
        // Paid but no QC-passed stock left: staff refunds or restocks; the buyer is never charged silently.
        await tx.query("UPDATE orders SET hold_reason = 'out_of_stock' WHERE id = $1", [order.id]);
        return done('held:out_of_stock');
      }
      await tx.query("UPDATE orders SET state = 'fulfilled' WHERE id = $1", [order.id]);
      return done('applied:fulfilled');
    }
    case 'payment.failed': {
      if (order.state !== 'pending_payment') return done(`ignored:state_${order.state}`);
      await tx.query("UPDATE orders SET state = 'failed' WHERE id = $1", [order.id]);
      await tx.query("UPDATE kit_shipments SET state = 'cancelled' WHERE order_id = $1 AND state = 'preparing'", [order.id]);
      return done('applied:failed');
    }
    case 'refund.succeeded':
    case 'refund.failed': {
      const refund = (await tx.query('SELECT * FROM refunds WHERE provider_ref = $1 FOR UPDATE', [ev.data.refundRef ?? ''])).rows[0];
      if (!refund || refund.order_id !== order.id) return done('ignored:unknown_refund');
      if (refund.state !== 'approved') return done(`ignored:refund_${refund.state}`);
      if (ev.type === 'refund.failed') {
        await tx.query("UPDATE refunds SET state = 'failed' WHERE id = $1", [refund.id]);
        return done('applied:refund_failed');
      }
      if (Number(refund.amount_minor) !== ev.data.amount) return done('held:refund_amount_mismatch');
      await tx.query("UPDATE refunds SET state = 'completed' WHERE id = $1", [refund.id]);
      await reverse(tx, cfg, order, 'refund', '환불');
      await tx.query("UPDATE orders SET state = 'refunded' WHERE id = $1", [order.id]);
      return done('applied:refunded');
    }
    case 'payment.chargeback': {
      if (!['paid', 'fulfilled'].includes(order.state)) return done(`ignored:state_${order.state}`);
      await reverse(tx, cfg, order, 'chargeback', '지급 거절(차지백)');
      await tx.query("UPDATE orders SET state = 'chargeback', hold_reason = coalesce(hold_reason, 'chargeback') WHERE id = $1", [order.id]);
      return done('applied:chargeback');
    }
  }
}

export const fee = (price: number, bps: number) => Math.round((price * bps) / 10000);

async function ledger(tx: Tx, orderId: string, line: Record<string, any>, entries: Array<[string, number]>) {
  for (const [type, amount] of entries) {
    await tx.query('INSERT INTO ledger_entries (order_id, order_line_id, seller_id, type, amount_minor) VALUES ($1, $2, $3, $4, $5)',
      [orderId, line.id, line.seller_id, type, amount]);
  }
}

/** Refund / chargeback: access ends and the seller's earnings for the order go back to zero. */
async function reverse(tx: Tx, cfg: Config['commerce'], order: Record<string, any>, kind: 'refund' | 'chargeback', reason: string) {
  const lines = (await tx.query('SELECT * FROM order_lines WHERE order_id = $1', [order.id])).rows;
  for (const l of lines) {
    if (l.kit_sku_id) {
      // Kits: instructions access and the creator royalty go back; stock returns only when staff restock it.
      await tx.query("UPDATE entitlements SET state = 'revoked', revoke_reason = $2, revoked_at = now() WHERE order_line_id = $1 AND state = 'active'", [l.id, reason]);
      const roy = (await tx.query("SELECT seller_id, amount_minor FROM ledger_entries WHERE order_line_id = $1 AND type = 'kit_royalty'", [l.id])).rows[0];
      if (roy) await tx.query("INSERT INTO ledger_entries (order_id, order_line_id, seller_id, type, amount_minor) VALUES ($1, $2, $3, 'kit_royalty_reversal', $4)",
        [order.id, l.id, roy.seller_id, -Number(roy.amount_minor)]);
      await tx.query("UPDATE kit_shipments SET state = 'cancelled' WHERE order_line_id = $1 AND state IN ('preparing', 'packed')", [l.id]);
      continue;
    }
    const price = Number(l.price_minor);
    // Only entitlements from ledgered (i.e. honoured) sales exist to be reversed.
    if (!(await tx.query("SELECT 1 FROM ledger_entries WHERE order_line_id = $1 AND type = 'sale'", [l.id])).rows[0]) continue;
    await tx.query(
      `UPDATE entitlements SET state = 'revoked', revoke_reason = $2, revoked_at = now()
        WHERE buyer_id = $1 AND state = 'active'
          AND (order_line_id = $4
               OR (source = 'update' AND release_id IN (SELECT r2.id FROM creation_releases r2 JOIN creation_releases r1 ON r1.creation_id = r2.creation_id WHERE r1.id = $3)))`,
      [order.buyer_id, reason, l.release_id, l.id]);
    await ledger(tx, order.id, l, [
      [kind, -price],
      ['platform_fee_reversal', fee(price, cfg.platformFeeBps)],
      ['pg_fee_reversal', fee(price, cfg.pgFeeBps)],
    ]);
  }
}

/**
 * Kit line paid (S6): take QC-passed stock first-in-first-out, attach the lot to the prepared shipment,
 * grant the instructions for a full kit, and record the creator's royalty. Returns false when out of stock.
 */
async function fulfilKit(tx: Tx, order: Record<string, any>, l: Record<string, any>): Promise<boolean> {
  const sku = (await tx.query('SELECT * FROM kit_skus WHERE id = $1', [l.kit_sku_id])).rows[0];
  const lot = (await tx.query(
    "SELECT * FROM kit_lots WHERE sku_id = $1 AND qc_state = 'passed' AND available_qty >= $2 ORDER BY created_at LIMIT 1 FOR UPDATE",
    [sku.id, l.quantity])).rows[0];
  if (!lot) return false;
  await tx.query('UPDATE kit_lots SET available_qty = available_qty - $2, allocated_qty = allocated_qty + $2 WHERE id = $1', [lot.id, l.quantity]);
  await tx.query("UPDATE kit_shipments SET lot_id = $2 WHERE order_line_id = $1 AND kind = 'order'", [l.id, lot.id]);
  if (sku.contents === 'full_kit') {
    await tx.query(
      `INSERT INTO entitlements (buyer_id, release_id, order_line_id, source) VALUES ($1, $2, $3, 'kit')
       ON CONFLICT (buyer_id, release_id) WHERE state = 'active' DO NOTHING`, [order.buyer_id, sku.release_id, l.id]);
  }
  if (sku.royalty_bps > 0) {
    await tx.query("INSERT INTO ledger_entries (order_id, order_line_id, seller_id, type, amount_minor) VALUES ($1, $2, $3, 'kit_royalty', $4)",
      [order.id, l.id, sku.royalty_seller_id, fee(Number(l.price_minor) * l.quantity, sku.royalty_bps)]);
  }
  await tx.query("INSERT INTO kit_order_events (order_id, source, state, payload) VALUES ($1, 'provider', 'paid', $2)", [order.id, JSON.stringify({ lotNo: lot.lot_no })]);
  return true;
}
