import { Inject, Injectable } from '@nestjs/common';
import { audit, auditDetached } from '../../audit.js';
import type { User } from '../../core/context.js';
import { Db, type Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import type { ListingReviewInput, PayoutPatchInput, RefundReviewInput, SellerReviewInput } from './commerce.schemas.js';
import { blockerText, mapListing, mapSeller, price } from './commerce.views.js';
import { OrdersService } from './orders.service.js';

/** Staff: seller verification, listing review, orders, refunds, reconciliation and payouts. */
@Injectable()
export class CommerceAdminService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(OrdersService) private readonly orders: OrdersService) {}

  sellers(actor: User, status?: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT s.*, pp.handle FROM seller_accounts s JOIN public_profiles pp ON pp.user_id = s.user_id
          ${status ? 'WHERE s.verification_state = $1' : ''} ORDER BY s.updated_at DESC LIMIT 200`, status ? [status] : []);
      return { items: rows.map((s) => ({ ...mapSeller(s), handle: s.handle })) };
    });
  }

  reviewSeller(actor: User, id: string, b: SellerReviewInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('UPDATE seller_accounts SET verification_state = $2, review_note = $3 WHERE id = $1 RETURNING *', [id, b.verificationState, b.note]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'seller.reviewed', objectType: 'seller_account', objectId: id, metadata: b });
      if (b.verificationState !== 'verified') await tx.query('SELECT pause_invalid_listings()');
      return mapSeller(rows[0]);
    });
  }

  listings(actor: User, status?: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT l.*, r.version, r.status AS release_status, c.title, c.slug, s.display_name AS seller_name, s.verification_state, listing_blockers(l.id) AS blockers,
                (SELECT json_agg(json_build_object('rightsType', rr.rights_type, 'scope', rr.scope_json, 'territory', rr.territory, 'validUntil', rr.valid_until,
                                                   'reviewState', rr.review_state, 'hasEvidence', rr.evidence_asset_id IS NOT NULL, 'ipHolder', rr.ip_holder))
                   FROM rights_records rr WHERE rr.creation_id = l.creation_id) AS rights
           FROM listings l JOIN creation_releases r ON r.id = l.release_id JOIN creations c ON c.id = l.creation_id JOIN seller_accounts s ON s.id = l.seller_id
          WHERE l.status = $1 ORDER BY l.updated_at ASC LIMIT 200`, [status ?? 'review']);
      return {
        items: rows.map((l) => ({
          ...mapListing(l), version: l.version, releaseStatus: l.release_status, creation: { title: l.title, slug: l.slug },
          seller: { displayName: l.seller_name, verificationState: l.verification_state },
          blockers: (l.blockers as string[]).map((b) => ({ code: b, text: blockerText(b) })), rights: l.rights ?? [],
        })),
      };
    });
  }

  reviewListing(actor: User, id: string, b: ListingReviewInput) {
    const to = { approve: 'active', needs_info: 'needs_info', reject: 'rejected', pause: 'paused', remove: 'removed' }[b.decision];
    return this.db.asActor(actor, async (tx) => {
      // Activation re-checks every requirement inside this update (listings_guard); failure leaves the status as it was.
      const { rows } = await tx.query(
        `UPDATE listings SET status = $2, review_note = $3, pause_reason = CASE WHEN $2 = 'paused' THEN $3 ELSE pause_reason END WHERE id = $1 RETURNING *`,
        [id, to, b.note]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'listing.reviewed', objectType: 'listing', objectId: id, metadata: { decision: b.decision, note: b.note } });
      return mapListing(rows[0]);
    });
  }

  /** Time-based expiry sweep (also run hourly by the server). */
  async recheckListings(actor: User) {
    const paused = await this.db.asService(async (tx) => (await tx.query('SELECT pause_invalid_listings() AS n')).rows[0].n as number);
    await auditDetached(this.db, { actorId: actor.userId, action: 'listing.recheck', objectType: 'listing', metadata: { paused } });
    return { paused };
  }

  orderList(actor: User, status?: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT o.*, pp.handle AS buyer_handle FROM orders o JOIN public_profiles pp ON pp.user_id = o.buyer_id
          ${status === 'hold' ? 'WHERE o.hold_reason IS NOT NULL' : status ? 'WHERE o.state = $1' : ''} ORDER BY o.created_at DESC LIMIT 200`,
        status && status !== 'hold' ? [status] : []);
      return { items: rows.map((o) => ({ id: o.id, state: o.state, amount: price(o.gross_amount), holdReason: o.hold_reason, buyer: o.buyer_handle, providerRef: o.provider_ref, createdAt: o.created_at, paidAt: o.paid_at })) };
    });
  }

  refunds(actor: User, status?: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT f.*, o.paid_at, o.gross_amount, pp.handle AS buyer_handle,
                (SELECT count(*)::int FROM download_events d JOIN entitlements e ON e.id = d.entitlement_id JOIN order_lines l ON l.id = e.order_line_id WHERE l.order_id = o.id) AS opened
           FROM refunds f JOIN orders o ON o.id = f.order_id JOIN public_profiles pp ON pp.user_id = o.buyer_id
          WHERE f.state = $1 ORDER BY f.created_at LIMIT 200`, [status ?? 'requested']);
      return { items: rows.map((f) => ({ id: f.id, orderId: f.order_id, state: f.state, reason: f.reason, amount: price(f.amount_minor), buyer: f.buyer_handle, paidAt: f.paid_at, opened: f.opened, autoApproved: f.auto_approved, createdAt: f.created_at })) };
    });
  }

  async decideRefund(actor: User, id: string, b: RefundReviewInput) {
    const ref = await this.db.asActor(actor, async (tx) => {
      const f = (await tx.query('SELECT * FROM refunds WHERE id = $1', [id])).rows[0];
      if (!f) throw notFound();
      if (f.state !== 'requested') throw new HttpError(409, 'already_decided', '이미 처리된 요청이에요.');
      await audit(tx, { actorId: actor.userId, action: `refund.${b.decision}d`, objectType: 'order', objectId: f.order_id, metadata: { refundId: id, note: b.note } });
      if (b.decision === 'reject') {
        await tx.query("UPDATE refunds SET state = 'rejected', decided_by = $2, decision_note = $3 WHERE id = $1", [id, actor.userId, b.note]);
        return null;
      }
      return this.orders.approveRefund(tx, id, actor.userId, b.note, false);
    });
    if (ref) await this.orders.sendRefund(id, ref);
    return this.db.asActor(actor, async (tx) => (await tx.query('SELECT id, state, decision_note FROM refunds WHERE id = $1', [id])).rows[0]);
  }

  /** Provider-side money vs ledger, per order, for one month (UTC). Any difference holds the seller's payout. */
  private async reconcile(tx: Tx, period: string) {
    const { rows } = await tx.query(
      `WITH prov AS (
         SELECT order_id, sum(CASE WHEN type = 'payment.succeeded' THEN amount WHEN type IN ('refund.succeeded', 'payment.chargeback') THEN -amount ELSE 0 END)::bigint AS provider
           FROM payment_events WHERE outcome LIKE 'applied%' AND to_char(verified_at AT TIME ZONE 'UTC', 'YYYY-MM') = $1
            -- Instruction sales only: kit revenue belongs to the seller of record under the partner contract.
            AND order_id IN (SELECT order_id FROM order_lines WHERE listing_id IS NOT NULL) GROUP BY order_id),
       led AS (
         SELECT order_id, sum(amount_minor) FILTER (WHERE type IN ('sale', 'refund', 'chargeback'))::bigint AS ledger
           FROM ledger_entries WHERE to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM') = $1 GROUP BY order_id)
       SELECT coalesce(prov.order_id, led.order_id) AS order_id, coalesce(prov.provider, 0) AS provider, coalesce(led.ledger, 0) AS ledger
         FROM prov FULL JOIN led ON led.order_id = prov.order_id`, [period]);
    const held = (await tx.query(
      `SELECT id FROM orders WHERE hold_reason IS NOT NULL AND to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') = $1`, [period])).rows.map((r) => r.id);
    const items = rows.map((r) => ({ orderId: r.order_id, provider: Number(r.provider), ledger: Number(r.ledger), matched: Number(r.provider) === Number(r.ledger) }));
    return {
      period, orders: items.length,
      provider: items.reduce((s, i) => s + i.provider, 0), ledger: items.reduce((s, i) => s + i.ledger, 0),
      mismatches: items.filter((i) => !i.matched), heldOrders: held,
    };
  }

  reconciliation(actor: User, period: string) {
    return this.db.asActor(actor, (tx) => this.reconcile(tx, period));
  }

  generatePayouts(actor: User, period: string) {
    return this.db.asActor(actor, async (tx) => {
      const rec = await this.reconcile(tx, period);
      const badOrders = new Set([...rec.mismatches.map((m) => m.orderId), ...rec.heldOrders]);
      const { rows } = await tx.query(
        `SELECT seller_id, sum(amount_minor)::bigint AS amount, count(*)::int AS n, array_agg(DISTINCT order_id) AS orders
           FROM ledger_entries WHERE to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM') = $1 GROUP BY seller_id`, [period]);
      for (const r of rows) {
        const amount = Number(r.amount);
        const hold = (r.orders as string[]).some((o) => badOrders.has(o)) ? '대사 불일치 또는 보류 주문 포함' : amount < 0 ? '정산액이 음수' : null;
        await tx.query(
          `INSERT INTO payouts (seller_id, period, amount_minor, entry_count, status, hold_reason, decided_by) VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (seller_id, period) DO UPDATE SET amount_minor = EXCLUDED.amount_minor, entry_count = EXCLUDED.entry_count,
             status = EXCLUDED.status, hold_reason = EXCLUDED.hold_reason, decided_by = EXCLUDED.decided_by
           WHERE payouts.status IN ('draft', 'held')`,
          [r.seller_id, period, amount, r.n, hold ? 'held' : 'draft', hold, actor.userId]);
      }
      await audit(tx, { actorId: actor.userId, action: 'payouts.generated', objectType: 'payout', metadata: { period, sellers: rows.length, mismatches: rec.mismatches.length } });
      return { reconciliation: rec, payouts: await this.listPayouts(tx, period) };
    });
  }

  private async listPayouts(tx: Tx, period: string) {
    return (await tx.query(
      `SELECT p.*, s.display_name FROM payouts p JOIN seller_accounts s ON s.id = p.seller_id WHERE p.period = $1 ORDER BY s.display_name`, [period])).rows
      .map((p) => ({ id: p.id, seller: p.display_name, period: p.period, amount: price(p.amount_minor), entries: p.entry_count, status: p.status, holdReason: p.hold_reason, reference: p.reference, paidAt: p.paid_at }));
  }

  payouts(actor: User, period: string) {
    return this.db.asActor(actor, async (tx) => ({ items: await this.listPayouts(tx, period) }));
  }

  updatePayout(actor: User, id: string, b: PayoutPatchInput) {
    return this.db.asActor(actor, async (tx) => {
      const p = (await tx.query('SELECT * FROM payouts WHERE id = $1', [id])).rows[0];
      if (!p) throw notFound();
      if (p.status === 'paid') throw new HttpError(409, 'already_paid', '이미 지급된 정산이에요.');
      if (b.status === 'paid' && (p.status !== 'approved' || !b.reference)) throw new HttpError(422, 'needs_approval', '승인된 정산만 지급 처리할 수 있고, 이체 참조가 필요해요.');
      if (b.status === 'approved' && p.status === 'held' && !b.holdReason) throw new HttpError(422, 'held', '보류 사유를 해소했다는 메모(holdReason)를 남겨 주세요.');
      const { rows } = await tx.query(
        `UPDATE payouts SET status = $2, reference = coalesce($3, reference), hold_reason = CASE WHEN $2 = 'held' THEN $4 ELSE hold_reason END,
                decided_by = $5, paid_at = CASE WHEN $2 = 'paid' THEN now() ELSE paid_at END WHERE id = $1 RETURNING *`,
        [id, b.status, b.reference ?? null, b.holdReason ?? null, actor.userId]);
      await audit(tx, { actorId: actor.userId, action: `payout.${b.status}`, objectType: 'payout', objectId: id, metadata: b });
      return { id: rows[0].id, status: rows[0].status, reference: rows[0].reference };
    });
  }
}
