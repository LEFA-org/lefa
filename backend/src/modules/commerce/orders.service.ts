import { Inject, Injectable } from '@nestjs/common';
import { audit, auditDetached } from '../../audit.js';
import { applyEvent } from '../../commerce/payments.js';
import { newRef, type ProviderEvent, sandboxEvent, verify } from '../../commerce/provider.js';
import type { Config } from '../../config.js';
import { CONFIG, isStaff, type User } from '../../core/context.js';
import { type Actor, Db, type Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { mediaUrl } from '../../shared/common.js';
import { type CheckoutInput, EventSchema } from './commerce.schemas.js';
import { mapListing, mapSeller, price } from './commerce.views.js';
import { ListingsService } from './listings.service.js';
import { SandboxPg } from './sandbox-pg.service.js';

/** Checkout, payment events, orders, refunds and the buyer's library (COMR-04…06, COMR-08). */
@Injectable()
export class OrdersService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(ListingsService) private readonly listings: ListingsService,
    @Inject(SandboxPg) private readonly pg: SandboxPg,
  ) {}

  private get cfg() {
    return this.config.commerce;
  }

  // ------------------------------------------------------------- checkout: server recalculates everything
  async checkout(actor: User, b: CheckoutInput) {
    const cfg = this.cfg;
    const order = await this.db.asActor(actor, async (tx) => {
      const l = await this.listings.detailRow(tx, b.listingId);
      if (l.status !== 'active') throw new HttpError(409, 'listing_unavailable', '지금은 판매하지 않는 설명서예요.');
      const blockers = (await this.db.asService((s) => s.query('SELECT listing_blockers($1) AS b', [l.id]))).rows[0].b as string[];
      if (blockers.length) {
        await this.db.asService((s) => s.query('SELECT pause_invalid_listings($1)', [l.creation_id]));
        throw new HttpError(409, 'listing_unavailable', '판매 조건이 바뀌어 판매가 중지됐어요.');
      }
      if (l.owner_id === actor.userId) throw new HttpError(422, 'own_listing', '내 작품은 구매할 수 없어요.');
      if ((await tx.query('SELECT has_entitlement($1) AS ok', [l.release_id])).rows[0].ok) throw new HttpError(409, 'already_owned', '이미 가지고 있는 설명서예요. 자료함에서 열 수 있어요.');
      const { rows } = await tx.query(
        "INSERT INTO orders (buyer_id, gross_amount, currency, payment_provider, buyer_notices) VALUES ($1, $2, $3, $4, $5) RETURNING *",
        [actor.userId, l.price_minor, l.currency, cfg.provider, JSON.stringify({ ...b.acknowledgements, refundWindowDays: cfg.refundWindowDays, at: new Date().toISOString() })]);
      await tx.query('INSERT INTO order_lines (order_id, listing_id, release_id, seller_id, price_minor) VALUES ($1, $2, $3, $4, $5)',
        [rows[0].id, l.id, l.release_id, l.seller_id, l.price_minor]);
      const o = (await tx.query("UPDATE orders SET state = 'pending_payment', provider_ref = $2 WHERE id = $1 RETURNING *", [rows[0].id, newRef('sbx_pay')])).rows[0];
      await audit(tx, { actorId: actor.userId, action: 'order.created', objectType: 'order', objectId: o.id, metadata: { listingId: l.id, amount: Number(l.price_minor) } });
      return o;
    });
    return { order: { id: order.id, state: order.state }, payment: { provider: cfg.provider, url: `/pay/sandbox/${order.id}` } };
  }

  /** Sandbox payment page outcome. Real PGs call the webhook themselves. */
  async simulate(actor: User, id: string, outcome: 'succeeded' | 'failed') {
    const o = await this.db.asActor(actor, async (tx) => (await tx.query('SELECT * FROM orders WHERE id = $1 AND buyer_id = $2', [id, actor.userId])).rows[0]);
    if (!o) throw notFound();
    if (o.state !== 'pending_payment') throw new HttpError(409, 'not_pending', '이미 처리된 결제예요.');
    const r = await this.pg.deliver(sandboxEvent(outcome === 'succeeded' ? 'payment.succeeded' : 'payment.failed',
      { providerRef: o.provider_ref, orderId: o.id, amount: Number(o.gross_amount), currency: o.currency }));
    return { outcome: r.outcome };
  }

  /** Provider webhook: verified over the raw body, no session, idempotent on the event id. */
  async webhook(raw: string, signature: string | undefined) {
    const cfg = this.cfg;
    if (cfg.provider === 'disabled' || !verify(cfg.webhookSecret, raw, signature)) {
      await auditDetached(this.db, { actorId: null, action: 'payment.webhook_rejected', objectType: 'payment_event', metadata: { reason: 'signature', bytes: raw.length } });
      throw new HttpError(400, 'bad_signature', 'invalid signature');
    }
    const ev = EventSchema.safeParse(JSON.parse(raw));
    if (!ev.success) throw new HttpError(400, 'bad_event', 'invalid event');
    return this.db.asService((tx) => applyEvent(tx, cfg, cfg.provider, ev.data as ProviderEvent));
  }

  // ------------------------------------------------------------- orders, refunds (COMR-06)
  private async refundEligibility(tx: Tx, o: Record<string, any>) {
    const cfg = this.cfg;
    if (o.state !== 'fulfilled' && !(o.state === 'paid' && o.hold_reason === 'out_of_stock')) return { allowed: false, selfService: false, reason: '완료된 결제만 환불을 요청할 수 있어요.' };
    if ((await tx.query('SELECT 1 FROM order_lines WHERE order_id = $1 AND kit_sku_id IS NOT NULL', [o.id])).rows[0]) {
      // Physical goods: always reviewed (return shipment, missing/damaged parts) — never automatic.
      return { allowed: true, selfService: false, reason: o.hold_reason === 'out_of_stock' ? '재고 부족으로 보내지 못한 주문이라 운영팀이 바로 환불해요.' : '실물 키트는 반품·상태 확인 뒤 운영팀이 처리해요. 누락·파손은 ‘키트 문제 접수’가 더 빨라요.' };
    }
    // Remedy: if LEFA can no longer distribute what was bought (rights revoked, release taken down), refund right away.
    const stopped = (await this.db.asService((s) => s.query(
      `SELECT bool_or(NOT creation_has_scope(r.creation_id, 'instructions_distribution') OR r.status = 'removed') AS stopped
         FROM order_lines l JOIN creation_releases r ON r.id = l.release_id WHERE l.order_id = $1`, [o.id]))).rows[0].stopped;
    if (stopped) return { allowed: true, selfService: true, reason: '권리 문제로 배포가 중단된 설명서라 바로 환불돼요.' };
    const opened = (await tx.query(
      `SELECT count(*)::int AS n FROM download_events d JOIN entitlements e ON e.id = d.entitlement_id JOIN order_lines l ON l.id = e.order_line_id
        WHERE l.order_id = $1`, [o.id])).rows[0].n;
    const withinWindow = Date.now() - new Date(o.paid_at).getTime() <= cfg.refundWindowDays * 86400_000;
    if (withinWindow && opened === 0) return { allowed: true, selfService: true, reason: `구매 후 ${cfg.refundWindowDays}일 안이고 설명서를 열지 않아 바로 환불돼요.` };
    return { allowed: true, selfService: false, reason: opened ? '설명서를 이미 열어 본 디지털 콘텐츠라 운영팀 검토 후 처리돼요.' : `구매 후 ${cfg.refundWindowDays}일이 지나 운영팀 검토 후 처리돼요.` };
  }

  private async orderDetail(tx: Tx, id: string, actor: Actor) {
    const o = (await tx.query('SELECT * FROM orders WHERE id = $1', [id])).rows[0];
    if (!o) throw notFound();
    const lines = (await tx.query(
      `SELECT l.*, r.version, c.slug, c.title, s.display_name AS seller_name, s.legal_name, s.business_type, s.business_number, s.mail_order_number,
              k.sku_code, k.title AS kit_title, k.contents AS kit_contents, p.display_name AS partner_name, p.legal_name AS partner_legal, p.business_number AS partner_bn,
              p.seller_of_record, p.support_contact
         FROM order_lines l JOIN creation_releases r ON r.id = l.release_id JOIN creations c ON c.id = r.creation_id
         LEFT JOIN seller_public s ON s.id = l.seller_id
         LEFT JOIN kit_skus k ON k.id = l.kit_sku_id LEFT JOIN kit_partners p ON p.id = k.partner_id
        WHERE l.order_id = $1`, [id])).rows;
    const refunds = (await tx.query('SELECT * FROM refunds WHERE order_id = $1 ORDER BY created_at DESC', [id])).rows;
    return {
      order: {
        id: o.id, state: o.state, amount: price(o.gross_amount, o.currency), provider: o.payment_provider, holdReason: isStaff(actor) ? o.hold_reason : (o.hold_reason ? '확인 중' : null),
        createdAt: o.created_at, paidAt: o.paid_at, notices: o.buyer_notices,
      },
      lines: lines.map((l) => ({
        id: l.id, listingId: l.listing_id, releaseId: l.release_id, version: l.version, creation: { slug: l.slug, title: l.title }, price: price(l.price_minor),
        quantity: l.quantity, shipping: price(l.shipping_minor),
        kit: l.kit_sku_id ? { skuCode: l.sku_code, title: l.kit_title, contents: l.kit_contents } : null,
        // Kits: the seller of record is the partner (or LEFA) per contract, with the customer-service contact.
        seller: l.kit_sku_id
          ? { displayName: l.seller_of_record === 'lefa' ? 'LEFA' : l.partner_name, businessType: 'business', legalName: l.seller_of_record === 'lefa' ? 'LEFA' : l.partner_legal, businessNumber: l.seller_of_record === 'lefa' ? null : l.partner_bn, mailOrderNumber: null, supportContact: l.support_contact }
          : { displayName: l.seller_name, legalName: l.legal_name, businessType: l.business_type, businessNumber: l.business_number, mailOrderNumber: l.mail_order_number },
      })),
      refunds: refunds.map((r) => ({ id: r.id, state: r.state, reason: r.reason, amount: price(r.amount_minor), autoApproved: r.auto_approved, decisionNote: r.decision_note, createdAt: r.created_at })),
      refund: await this.refundEligibility(tx, o),
    };
  }

  order(actor: User, id: string) {
    return this.db.asActor(actor, (tx) => this.orderDetail(tx, id, actor));
  }

  myOrders(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT o.*, (SELECT c.title FROM order_lines l JOIN creation_releases r ON r.id = l.release_id JOIN creations c ON c.id = r.creation_id WHERE l.order_id = o.id LIMIT 1) AS title
           FROM orders o WHERE o.buyer_id = $1 ORDER BY o.created_at DESC LIMIT 100`, [actor.userId]);
      return { items: rows.map((o) => ({ id: o.id, state: o.state, amount: price(o.gross_amount, o.currency), title: o.title, createdAt: o.created_at })) };
    });
  }

  cancel(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query("UPDATE orders SET state = 'cancelled' WHERE id = $1 AND buyer_id = $2 AND state IN ('created', 'pending_payment') RETURNING id", [id, actor.userId]);
      if (!rows[0]) throw new HttpError(409, 'not_cancellable', '결제 전 주문만 취소할 수 있어요.');
      await this.db.asService((s) => s.query("UPDATE kit_shipments SET state = 'cancelled' WHERE order_id = $1 AND state = 'preparing'", [id]));
      await audit(tx, { actorId: actor.userId, action: 'order.cancelled', objectType: 'order', objectId: id });
      return this.orderDetail(tx, id, actor);
    });
  }

  /** Refund policy (draft, pending legal review): unopened within the window → automatic; otherwise staff review. */
  async approveRefund(tx: Tx, refundId: string, actorId: string | null, note: string, auto: boolean) {
    const ref = newRef('sbx_ref');
    await tx.query(
      "UPDATE refunds SET state = 'approved', provider_ref = $2, decided_by = $3, decision_note = $4, auto_approved = $5 WHERE id = $1",
      [refundId, ref, actorId, note, auto]);
    return ref;
  }

  async sendRefund(refundId: string, refundRef: string) {
    const r = await this.db.asService(async (tx) => (await tx.query(
      'SELECT f.amount_minor, o.provider_ref, o.currency FROM refunds f JOIN orders o ON o.id = f.order_id WHERE f.id = $1', [refundId])).rows[0]);
    return this.pg.deliver(sandboxEvent('refund.succeeded', { providerRef: r.provider_ref, refundRef, amount: Number(r.amount_minor), currency: r.currency }));
  }

  async requestRefund(actor: User, id: string, reason: string) {
    const result = await this.db.asActor(actor, async (tx) => {
      const o = (await tx.query('SELECT * FROM orders WHERE id = $1 AND buyer_id = $2', [id, actor.userId])).rows[0];
      if (!o) throw notFound();
      const elig = await this.refundEligibility(tx, o);
      if (!elig.allowed) throw new HttpError(409, 'not_refundable', elig.reason);
      if ((await tx.query("SELECT 1 FROM refunds WHERE order_id = $1 AND state IN ('requested', 'approved')", [id])).rows[0]) {
        throw new HttpError(409, 'refund_pending', '이미 처리 중인 환불 요청이 있어요.');
      }
      const { rows } = await tx.query('INSERT INTO refunds (order_id, requested_by, reason, amount_minor) VALUES ($1, $2, $3, $4) RETURNING id', [id, actor.userId, reason, o.gross_amount]);
      await audit(tx, { actorId: actor.userId, action: 'refund.requested', objectType: 'order', objectId: id, metadata: { selfService: elig.selfService } });
      return { refundId: rows[0].id as string, selfService: elig.selfService };
    });
    if (result.selfService) {
      const ref = await this.db.asService((tx) => this.approveRefund(tx, result.refundId, null, '자동 승인: 기간 내 미열람', true));
      await this.sendRefund(result.refundId, ref);
    }
    return this.db.asActor(actor, (tx) => this.orderDetail(tx, id, actor));
  }

  // ------------------------------------------------------------- library (COMR-05)
  library(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT e.*, l.order_id, (SELECT count(*)::int FROM download_events d WHERE d.entitlement_id = e.id) AS downloads,
                (SELECT max(created_at) FROM download_events d WHERE d.entitlement_id = e.id) AS last_download
           FROM entitlements e LEFT JOIN order_lines l ON l.id = e.order_line_id
          WHERE e.buyer_id = $1 ORDER BY e.granted_at DESC`, [actor.userId]);
      // Release/creation facts via the service path: access to the item is the entitlement itself.
      const meta = new Map((await this.db.asService((s) => s.query(
        `SELECT r.id, r.version, r.status, r.created_at, r.creation_id, c.slug, c.title, c.cover_asset_id,
                (SELECT count(*)::int FROM instruction_assets i WHERE i.release_id = r.id) AS files,
                (SELECT json_build_object('id', n.id, 'version', n.version) FROM creation_releases n
                  WHERE n.creation_id = r.creation_id AND n.status = 'published' AND n.created_at > r.created_at ORDER BY n.created_at DESC LIMIT 1) AS newer
           FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = ANY($1)`, [rows.map((r) => r.release_id)]))).rows.map((r) => [r.id, r]));
      return {
        items: rows.map((e) => {
          const m = meta.get(e.release_id);
          return {
            id: e.id, state: e.state, source: e.source, revokeReason: e.revoke_reason, grantedAt: e.granted_at, orderId: e.order_id,
            downloads: e.downloads, lastDownloadAt: e.last_download,
            release: { id: m.id, version: m.version, status: m.status, files: m.files },
            creation: { id: m.creation_id, slug: m.slug, title: m.title, coverThumbUrl: mediaUrl(m.cover_asset_id, 'thumb') },
            newer: m.newer && !rows.some((x) => x.release_id === m.newer.id && x.state === 'active') ? m.newer : null,
          };
        }),
      };
    });
  }

  // ------------------------------------------------------------- creator sales view (COMR-08)
  sales(actor: User) {
    const cfg = this.cfg;
    return this.db.asActor(actor, async (tx) => {
      const seller = (await tx.query('SELECT * FROM seller_accounts WHERE user_id = $1', [actor.userId])).rows[0];
      if (!seller) return { seller: null, listings: [], totals: null, payouts: [], recent: [] };
      const listings = (await tx.query(
        `SELECT l.*, r.version, c.title, c.slug,
                (SELECT count(*)::int FROM order_lines ol JOIN orders o ON o.id = ol.order_id WHERE ol.listing_id = l.id AND o.state = 'fulfilled') AS sold
           FROM listings l JOIN creation_releases r ON r.id = l.release_id JOIN creations c ON c.id = l.creation_id
          WHERE l.seller_id = $1 ORDER BY l.created_at DESC`, [seller.id])).rows;
      const totals = (await tx.query(
        `SELECT coalesce(sum(amount_minor) FILTER (WHERE type = 'sale'), 0)::bigint AS gross,
                coalesce(sum(amount_minor) FILTER (WHERE type IN ('refund', 'chargeback')), 0)::bigint AS reversed,
                coalesce(sum(amount_minor) FILTER (WHERE type IN ('platform_fee', 'platform_fee_reversal')), 0)::bigint AS platform_fee,
                coalesce(sum(amount_minor) FILTER (WHERE type IN ('pg_fee', 'pg_fee_reversal')), 0)::bigint AS pg_fee,
                coalesce(sum(amount_minor), 0)::bigint AS net
           FROM ledger_entries WHERE seller_id = $1`, [seller.id])).rows[0];
      const payouts = (await tx.query('SELECT * FROM payouts WHERE seller_id = $1 ORDER BY period DESC', [seller.id])).rows;
      // Sellers see sales lines, never buyer identity.
      const recent = (await tx.query(
        `SELECT ol.id, ol.price_minor, o.state, o.created_at, c.title, r.version FROM order_lines ol JOIN orders o ON o.id = ol.order_id
           JOIN creation_releases r ON r.id = ol.release_id JOIN creations c ON c.id = r.creation_id
          WHERE ol.seller_id = $1 AND o.state IN ('fulfilled', 'refunded', 'chargeback') ORDER BY o.created_at DESC LIMIT 30`, [seller.id])).rows;
      return {
        seller: mapSeller(seller),
        listings: listings.map((l) => ({ ...mapListing(l), version: l.version, creation: { title: l.title, slug: l.slug }, sold: l.sold })),
        totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, Number(v)])),
        fees: { platformFeeBps: cfg.platformFeeBps, pgFeeBps: cfg.pgFeeBps },
        payouts: payouts.map((p) => ({ id: p.id, period: p.period, amount: price(p.amount_minor), status: p.status, holdReason: p.hold_reason, paidAt: p.paid_at })),
        recent: recent.map((r) => ({ id: r.id, title: r.title, version: r.version, price: price(r.price_minor), state: r.state, createdAt: r.created_at })),
      };
    });
  }
}
