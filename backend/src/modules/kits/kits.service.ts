import { Inject, Injectable } from '@nestjs/common';
import { audit, auditDetached } from '../../audit.js';
import { newRef, verify } from '../../commerce/provider.js';
import type { Config } from '../../config.js';
import { CONFIG, isStaff, type User } from '../../core/context.js';
import { type Actor, Db } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { findCreation } from '../../shared/common.js';
import { assertOwnImage } from '../../shared/content.js';
import { KitRecords, price } from './kit-records.service.js';
import { type KitCheckoutInput, PartnerEvent, type SupportInput } from './kits.schemas.js';

/** Kits as buyers, creators and partners see them: product pages, checkout, support, partner events. */
@Injectable()
export class KitsService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, @Inject(KitRecords) private readonly kits: KitRecords) {}

  // ------------------------------------------------------------- public: kits of a creation, product page
  ofCreation(actor: Actor, creationId: string) {
    return this.db.asActor(actor, async (tx) => {
      const c = await findCreation(tx, creationId);
      if (!c) throw notFound();
      const rows = (await tx.query("SELECT * FROM kit_skus WHERE creation_id = $1 AND status IN ('pilot', 'active', 'paused') ORDER BY created_at DESC", [c.id])).rows;
      const items = [];
      for (const k of rows) items.push(await this.kits.skuView(tx, k));
      return { items };
    });
  }

  product(actor: Actor, sku: string) {
    return this.db.asActor(actor, async (tx) => {
      const k = (await tx.query('SELECT * FROM kit_skus WHERE sku_code = $1', [sku])).rows[0];
      if (!k) throw notFound();
      const view = await this.kits.skuView(tx, k, isStaff(actor));
      const rel = (await this.db.asService((s) => s.query('SELECT r.version, c.slug, c.title FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = $1', [k.release_id]))).rows[0];
      return { kit: view, release: { id: k.release_id, version: rel.version }, creation: { id: k.creation_id, slug: rel.slug, title: rel.title } };
    });
  }

  availability(actor: Actor, sku: string) {
    return this.db.asActor(actor, async (tx) => {
      const k = (await tx.query('SELECT * FROM kit_skus WHERE sku_code = $1', [sku])).rows[0];
      if (!k) throw notFound();
      const v = await this.kits.skuView(tx, k);
      return { status: v.status, ...v.availability };
    });
  }

  // ------------------------------------------------------------- checkout (KIT-04, KIT-06)
  async checkout(actor: User, sku: string, b: KitCheckoutInput) {
    const provider = this.config.commerce.provider;
    const order = await this.db.asActor(actor, async (tx) => {
      const k = (await tx.query('SELECT * FROM kit_skus WHERE sku_code = $1', [sku])).rows[0];
      if (!k || !['pilot', 'active'].includes(k.status)) throw new HttpError(409, 'kit_unavailable', '지금은 판매하지 않는 키트예요.');
      const v = await this.kits.skuView(tx, k);
      const blockers = (await this.db.asService((s) => s.query('SELECT kit_sku_blockers($1) AS b', [k.id]))).rows[0].b as string[];
      if (blockers.some((x) => x !== 'qc_passed_lot')) throw new HttpError(409, 'kit_unavailable', '판매 조건이 바뀌어 지금은 살 수 없어요.');
      if (v.availability.available < b.quantity || (v.availability.pilotLeft !== null && v.availability.pilotLeft < 1)) {
        throw new HttpError(409, 'out_of_stock', '재고가 없어요. 품절 상태예요.');
      }
      const gross = Number(k.price_minor) * b.quantity + Number(k.shipping_minor);
      const { rows } = await tx.query(
        'INSERT INTO orders (buyer_id, gross_amount, currency, payment_provider, buyer_notices) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [actor.userId, gross, k.currency, provider, JSON.stringify({ ...b.acknowledgements, kit: k.sku_code, at: new Date().toISOString() })]);
      const line = (await tx.query(
        'INSERT INTO order_lines (order_id, kit_sku_id, release_id, price_minor, quantity, shipping_minor) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
        [rows[0].id, k.id, k.release_id, k.price_minor, b.quantity, k.shipping_minor])).rows[0];
      // The address is kept only on the shipment (buyer + operators), never on the order.
      await tx.query('INSERT INTO kit_shipments (order_id, order_line_id, partner_id, ship_to) VALUES ($1, $2, $3, $4)',
        [rows[0].id, line.id, k.partner_id, JSON.stringify(b.shipTo)]);
      const o = (await tx.query("UPDATE orders SET state = 'pending_payment', provider_ref = $2 WHERE id = $1 RETURNING *", [rows[0].id, newRef('sbx_pay')])).rows[0];
      await audit(tx, { actorId: actor.userId, action: 'order.created', objectType: 'order', objectId: o.id, metadata: { kit: k.sku_code, quantity: b.quantity, amount: gross } });
      return o;
    });
    return { order: { id: order.id, state: order.state }, payment: { provider, url: `/pay/sandbox/${order.id}` } };
  }

  // ------------------------------------------------------------- partner webhook
  /** Signed with that partner's secret over the raw body, idempotent on (partner, event id). */
  async partnerEvent(partnerId: string, raw: string, signature: string | undefined) {
    const partner = (await this.db.asService((s) => s.query('SELECT id, webhook_secret, active FROM kit_partners WHERE id = $1', [partnerId]))).rows[0];
    if (!partner || !partner.active || !verify(partner.webhook_secret, raw, signature)) {
      await auditDetached(this.db, { actorId: null, action: 'kit_partner.webhook_rejected', objectType: 'kit_partner', objectId: partner ? partnerId : null });
      throw new HttpError(400, 'bad_signature', 'invalid signature');
    }
    const ev = PartnerEvent.safeParse(JSON.parse(raw));
    if (!ev.success) throw new HttpError(400, 'bad_event', 'invalid event');
    return this.db.asService(async (tx) => {
      const seen = (await tx.query('SELECT 1 FROM kit_order_events WHERE partner_id = $1 AND event_id = $2', [partnerId, ev.data.id])).rows[0];
      if (seen) return { duplicate: true };
      if (ev.data.type === 'support.note') {
        if (!ev.data.data.caseId) throw new HttpError(400, 'bad_event', 'caseId required');
        await tx.query("INSERT INTO kit_support_events (case_id, source, state, comment) VALUES ($1, 'partner', 'note', $2)", [ev.data.data.caseId, ev.data.data.note ?? '']);
        await tx.query("INSERT INTO kit_order_events (partner_id, source, event_id, state) VALUES ($1, 'partner', $2, 'support.note')", [partnerId, ev.data.id]);
        return { duplicate: false };
      }
      if (!ev.data.data.shipmentId) throw new HttpError(400, 'bad_event', 'shipmentId required');
      await this.kits.moveShipment(tx, ev.data.data.shipmentId, { state: ev.data.type.split('.')[1]!, carrier: ev.data.data.carrier, trackingNo: ev.data.data.trackingNo, note: ev.data.data.note }, 'partner', partnerId, ev.data.id);
      return { duplicate: false };
    });
  }

  // ------------------------------------------------------------- buyer support (KIT-08), order view
  async openSupportCase(actor: User, orderId: string, b: SupportInput) {
    const caseId = await this.db.asActor(actor, async (tx) => {
      const line = (await tx.query(
        `SELECT ol.*, o.state FROM order_lines ol JOIN orders o ON o.id = ol.order_id WHERE ol.order_id = $1 AND o.buyer_id = $2 AND ol.kit_sku_id IS NOT NULL`, [orderId, actor.userId])).rows[0];
      if (!line) throw notFound();
      if (!['fulfilled', 'paid'].includes(line.state)) throw new HttpError(409, 'not_supported', '결제가 끝난 키트 주문만 접수할 수 있어요.');
      await assertOwnImage(tx, b.mediaAssetId, actor.userId, 'kit_support');
      const meta = (await this.db.asService((s) => s.query(
        `SELECT p.support_scope, sh.lot_id FROM kit_skus k JOIN kit_partners p ON p.id = k.partner_id
           LEFT JOIN kit_shipments sh ON sh.order_line_id = $2 AND sh.kind = 'order' WHERE k.id = $1`, [line.kit_sku_id, line.id]))).rows[0];
      const { rows } = await tx.query(
        `INSERT INTO kit_support_cases (order_id, sku_id, lot_id, opened_by, issue_type, parts, description, media_asset_id, handled_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [orderId, line.kit_sku_id, meta.lot_id, actor.userId, b.issueType, JSON.stringify(b.parts), b.description, b.mediaAssetId, meta.support_scope]);
      await tx.query("INSERT INTO kit_support_events (case_id, actor_id, source, state, comment) VALUES ($1, $2, 'buyer', 'open', $3)", [rows[0].id, actor.userId, b.description]);
      await audit(tx, { actorId: actor.userId, action: 'kit_support.opened', objectType: 'kit_support_case', objectId: rows[0].id, metadata: { issueType: b.issueType } });
      return rows[0].id as string;
    });
    return { id: caseId };
  }

  /** Order-side kit facts for the buyer: shipments (with their own address) and support cases. */
  orderKit(actor: User, orderId: string) {
    return this.db.asActor(actor, async (tx) => {
      if (!(await tx.query('SELECT 1 FROM orders WHERE id = $1', [orderId])).rows[0]) throw notFound();
      const shipments = (await tx.query('SELECT * FROM kit_shipments WHERE order_id = $1 ORDER BY created_at', [orderId])).rows
        .map((s) => ({ id: s.id, kind: s.kind, state: s.state, carrier: s.carrier, trackingNo: s.tracking_no, shipTo: s.ship_to, deliveredAt: s.delivered_at }));
      const events = (await tx.query('SELECT state, source, occurred_at, payload FROM kit_order_events WHERE order_id = $1 ORDER BY id', [orderId])).rows
        .map((e) => ({ state: e.state, source: e.source, at: e.occurred_at, carrier: e.payload?.carrier, trackingNo: e.payload?.trackingNo }));
      const cases = (await tx.query('SELECT * FROM kit_support_cases WHERE order_id = $1 ORDER BY created_at DESC', [orderId])).rows;
      const sku = (await tx.query('SELECT k.* FROM order_lines ol JOIN kit_skus k ON k.id = ol.kit_sku_id WHERE ol.order_id = $1 LIMIT 1', [orderId])).rows[0];
      return { kit: sku ? await this.kits.skuView(tx, sku) : null, shipments, events, cases: await Promise.all(cases.map((c) => this.kits.caseView(tx, c))) };
    });
  }

  // ------------------------------------------------------------- creator view (snapshot sign-off, royalties)
  snapshot(actor: User, id: string) {
    return this.db.asActor(actor, (tx) => this.kits.snapshotView(tx, id));
  }

  /** The creator signs off a production BOM that differs from what they published (KIT-01, §4 대체 승인). */
  approveSnapshot(actor: User, id: string, note: string) {
    return this.db.asActor(actor, async (tx) => {
      const s = (await tx.query(
        `SELECT s.id FROM kit_bom_snapshots s JOIN creation_releases r ON r.id = s.release_id JOIN creations c ON c.id = r.creation_id
          WHERE s.id = $1 AND c.owner_id = $2`, [id, actor.userId])).rows[0];
      if (!s) throw notFound();
      await tx.query('UPDATE kit_bom_snapshots SET creator_approved_by = $2, creator_approved_at = now(), notes = notes || $3 WHERE id = $1 AND approved_at IS NULL',
        [id, actor.userId, `\n[창작자 승인] ${note}`]);
      await audit(tx, { actorId: actor.userId, action: 'kit_snapshot.creator_approved', objectType: 'kit_snapshot', objectId: id, metadata: { note } });
      return this.kits.snapshotView(tx, id);
    });
  }

  studio(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const snaps = (await tx.query(
        `SELECT s.id, s.release_diff, s.creator_approved_at, s.approved_at, r.version, c.title, c.slug
           FROM kit_bom_snapshots s JOIN creation_releases r ON r.id = s.release_id JOIN creations c ON c.id = r.creation_id
          WHERE c.owner_id = $1 ORDER BY s.created_at DESC`, [actor.userId])).rows;
      const skus = (await tx.query('SELECT k.* FROM kit_skus k JOIN creations c ON c.id = k.creation_id WHERE c.owner_id = $1 ORDER BY k.created_at DESC', [actor.userId])).rows;
      const royalty = (await tx.query(
        `SELECT coalesce(sum(l.amount_minor), 0)::bigint AS n FROM ledger_entries l JOIN seller_accounts s ON s.id = l.seller_id
          WHERE s.user_id = $1 AND l.type IN ('kit_royalty', 'kit_royalty_reversal')`, [actor.userId])).rows[0].n;
      const items = [];
      for (const k of skus) items.push(await this.kits.skuView(tx, k, true));
      return {
        snapshots: snaps.map((s) => ({ id: s.id, version: s.version, creation: { title: s.title, slug: s.slug }, diff: s.release_diff, creatorApprovedAt: s.creator_approved_at, locked: !!s.approved_at })),
        kits: items, royalty: price(royalty),
      };
    });
  }
}
