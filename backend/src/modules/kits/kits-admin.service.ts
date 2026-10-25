import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { audit, auditDetached } from '../../audit.js';
import { diffBom } from '../../builds/bom.js';
import type { User } from '../../core/context.js';
import { Db } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { assertOwnImage } from '../../shared/content.js';
import { KitRecords } from './kit-records.service.js';
import type {
  LotInput, PartnerInput, PartnerPatchInput, QcInput, ShipmentPatchInput, SkuInput, SkuPatchInput, SnapshotInput, SupportPatchInput,
} from './kits.schemas.js';

const snapshotHash = (lines: Array<{ part_id: string; color_id: number; qty: number; bag_no: number }>) =>
  createHash('sha256').update(lines.map((l) => `${l.part_id}|${l.color_id}|${l.qty}|${l.bag_no}`).sort().join('\n')).digest('hex');

/** Staff operations for partner kits: partners, production BOMs, SKUs, lots/QC, shipments, support (S6). */
@Injectable()
export class KitsAdminService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(KitRecords) private readonly kits: KitRecords) {}

  // ------------------------------------------------------------- partners
  partners(actor: User) {
    return this.db.asActor(actor, async (tx) => ({ items: (await tx.query('SELECT id, legal_name, display_name, business_number, contract_ref, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, active FROM kit_partners ORDER BY created_at')).rows }));
  }

  async createPartner(actor: User, b: PartnerInput) {
    const id = await this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO kit_partners (legal_name, display_name, business_number, contract_ref, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [b.legalName, b.displayName, b.businessNumber, b.contractRef, b.sellerOfRecord, b.fulfillmentScope, b.supportScope, b.supportContact, b.isDemo, b.active]);
      await audit(tx, { actorId: actor.userId, action: 'kit_partner.created', objectType: 'kit_partner', objectId: rows[0].id, metadata: { contractRef: b.contractRef } });
      return rows[0].id as string;
    });
    // The webhook secret is shown once, on creation; afterwards only the service path can read it.
    const secret = (await this.db.asService((s) => s.query('SELECT webhook_secret FROM kit_partners WHERE id = $1', [id]))).rows[0].webhook_secret;
    return { id, webhookSecret: secret };
  }

  updatePartner(actor: User, id: string, b: PartnerPatchInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query(
        `UPDATE kit_partners SET contract_ref = CASE WHEN $2::boolean THEN $3 ELSE contract_ref END, support_contact = coalesce($4, support_contact), active = coalesce($5, active) WHERE id = $1`,
        [id, b.contractRef !== undefined, b.contractRef ?? null, b.supportContact ?? null, b.active ?? null]);
      if (!rowCount) throw notFound();
      await tx.query('SELECT pause_invalid_kits()');
      await audit(tx, { actorId: actor.userId, action: 'kit_partner.updated', objectType: 'kit_partner', objectId: id, metadata: b });
      return { ok: true };
    });
  }

  // ------------------------------------------------------------- production BOM snapshots (KIT-01)
  async createSnapshot(actor: User, b: SnapshotInput) {
    const bagNos = new Set(b.bags.map((x) => x.bagNo));
    const missing = [...new Set(b.lines.map((l) => l.bagNo))].filter((n) => !bagNos.has(n));
    if (missing.length) throw new HttpError(422, 'bag_mapping', `쪽 범위가 없는 봉투가 있어요: ${missing.join(', ')}`);
    const id = await this.db.asActor(actor, async (tx) => {
      const rel = (await tx.query('SELECT id, status FROM creation_releases WHERE id = $1', [b.releaseId])).rows[0];
      if (!rel) throw notFound();
      const release = (await tx.query('SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = $1', [b.releaseId])).rows
        .map((r) => ({ partId: r.part_id, colorId: r.color_id, quantity: r.quantity, optional: r.optional }));
      // Bags split a part across lines; compare totals with the release's required BOM.
      const kit = new Map<string, number>();
      for (const l of b.lines) kit.set(`${l.partId}|${l.colorId}`, (kit.get(`${l.partId}|${l.colorId}`) ?? 0) + l.qty);
      const diff = diffBom(release, [...kit].map(([k, q]) => { const [partId, colorId] = k.split('|'); return { partId: partId!, colorId: Number(colorId), quantity: q }; }));
      const { rows } = await tx.query('INSERT INTO kit_bom_snapshots (release_id, release_diff, notes, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
        [b.releaseId, JSON.stringify(diff), b.notes, actor.userId]);
      for (const l of b.lines) {
        await tx.query('INSERT INTO kit_bom_lines (snapshot_id, part_id, color_id, qty, bag_no) VALUES ($1, $2, $3, $4, $5)', [rows[0].id, l.partId, l.colorId, l.qty, l.bagNo]);
      }
      for (const g of b.bags) {
        await tx.query('INSERT INTO kit_bags (snapshot_id, bag_no, label, first_page, last_page) VALUES ($1, $2, $3, $4, $5)', [rows[0].id, g.bagNo, g.label, g.firstPage, g.lastPage]);
      }
      await audit(tx, { actorId: actor.userId, action: 'kit_snapshot.created', objectType: 'kit_snapshot', objectId: rows[0].id, metadata: { releaseId: b.releaseId, identical: diff.identical } });
      return rows[0].id as string;
    });
    return this.db.asActor(actor, (tx) => this.kits.snapshotView(tx, id));
  }

  lockSnapshot(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const lines = (await tx.query('SELECT part_id, color_id, qty, bag_no FROM kit_bom_lines WHERE snapshot_id = $1', [id])).rows;
      if (!lines.length) throw notFound();
      // kit_bom_snapshots_guard refuses unless creator-approved (when different) and bag-mapped.
      await tx.query('UPDATE kit_bom_snapshots SET hash = $2, approved_by = $3, approved_at = now() WHERE id = $1 AND approved_at IS NULL', [id, snapshotHash(lines), actor.userId]);
      await audit(tx, { actorId: actor.userId, action: 'kit_snapshot.locked', objectType: 'kit_snapshot', objectId: id });
      return this.kits.snapshotView(tx, id);
    });
  }

  // ------------------------------------------------------------- SKUs
  list(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const rows = (await tx.query('SELECT * FROM kit_skus ORDER BY created_at DESC')).rows;
      const items = [];
      for (const k of rows) {
        const lots = (await tx.query('SELECT * FROM kit_lots WHERE sku_id = $1 ORDER BY created_at', [k.id])).rows
          .map((l) => ({ id: l.id, lotNo: l.lot_no, packedBy: l.packed_by, packedQty: l.packed_qty, available: l.available_qty, allocated: l.allocated_qty, qcState: l.qc_state }));
        items.push({ ...(await this.kits.skuView(tx, k, true)), lots });
      }
      return { items };
    });
  }

  async createSku(actor: User, b: SkuInput) {
    const id = await this.db.asActor(actor, async (tx) => {
      const snap = (await tx.query('SELECT s.release_id, r.creation_id, c.owner_id FROM kit_bom_snapshots s JOIN creation_releases r ON r.id = s.release_id JOIN creations c ON c.id = r.creation_id WHERE s.id = $1', [b.snapshotId])).rows[0];
      if (!snap) throw notFound();
      const royaltySeller = b.royaltyBps > 0 ? (await tx.query('SELECT id FROM seller_accounts WHERE user_id = $1', [snap.owner_id])).rows[0]?.id : null;
      if (b.royaltyBps > 0 && !royaltySeller) throw new HttpError(422, 'no_royalty_account', '로열티를 받으려면 창작자의 판매자 등록이 필요해요.');
      const { rows } = await tx.query(
        `INSERT INTO kit_skus (sku_code, release_id, creation_id, snapshot_id, partner_id, title, contents, parts_origin, price_minor, shipping_minor,
                               age_label, warnings, return_policy, royalty_bps, royalty_seller_id, pilot_limit, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id`,
        [b.skuCode, snap.release_id, snap.creation_id, b.snapshotId, b.partnerId, b.title, b.contents, b.partsOrigin, b.priceMinor, b.shippingMinor,
         b.ageLabel, b.warnings, b.returnPolicy, b.royaltyBps, royaltySeller, b.pilotLimit, b.isDemo]);
      await audit(tx, { actorId: actor.userId, action: 'kit_sku.created', objectType: 'kit_sku', objectId: rows[0].id, metadata: { skuCode: b.skuCode } });
      return rows[0].id as string;
    });
    return this.db.asActor(actor, async (tx) => this.kits.skuView(tx, (await tx.query('SELECT * FROM kit_skus WHERE id = $1', [id])).rows[0], true));
  }

  updateSku(actor: User, id: string, b: SkuPatchInput) {
    if (b.status && !b.note) throw new HttpError(400, 'bad_request', '상태를 바꿀 때는 메모를 남겨 주세요.');
    return this.db.asActor(actor, async (tx) => {
      const sets: string[] = [];
      const params: unknown[] = [id];
      const set = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
      if (b.ageLabel !== undefined) set('age_label', b.ageLabel);
      if (b.warnings !== undefined) set('warnings', b.warnings);
      if (b.returnPolicy !== undefined) set('return_policy', b.returnPolicy);
      if (b.shippingMinor !== undefined) set('shipping_minor', b.shippingMinor);
      if (b.pilotLimit !== undefined) set('pilot_limit', b.pilotLimit);
      if (b.safety) { set('safety_state', b.safety.state); set('safety_ref', b.safety.ref); set('safety_reviewed_by', actor.userId); sets.push('safety_reviewed_at = now()'); }
      if (b.status) { set('status', b.status); if (b.status === 'paused') set('pause_reason', b.note); }
      if (!sets.length) throw new HttpError(400, 'bad_request', '바꿀 항목이 없어요.');
      // Pilot/active re-check every requirement inside this update (kit_skus_guard).
      const { rows } = await tx.query(`UPDATE kit_skus SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: b.status ? `kit_sku.${b.status}` : b.safety ? 'kit_sku.safety_reviewed' : 'kit_sku.updated', objectType: 'kit_sku', objectId: id, metadata: b });
      return this.kits.skuView(tx, rows[0], true);
    });
  }

  async recheck(actor: User) {
    const paused = await this.db.asService(async (tx) => (await tx.query('SELECT pause_invalid_kits() AS n')).rows[0].n as number);
    await auditDetached(this.db, { actorId: actor.userId, action: 'kit_sku.recheck', objectType: 'kit_sku', metadata: { paused } });
    return { paused };
  }

  // ------------------------------------------------------------- lots & QC (KIT-05)
  async createLot(actor: User, skuId: string, b: LotInput) {
    const lot = await this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('INSERT INTO kit_lots (sku_id, lot_no, packed_by, packed_qty, available_qty) VALUES ($1, $2, $3, $4, $4) RETURNING *', [skuId, b.lotNo, b.packedBy, b.packedQty]);
      await audit(tx, { actorId: actor.userId, action: 'kit_lot.packed', objectType: 'kit_sku', objectId: skuId, metadata: b });
      return rows[0];
    });
    return { id: lot.id, lotNo: lot.lot_no, qcState: lot.qc_state };
  }

  /** Counts per bag are checked against the locked snapshot × sample size; the server decides pass/fail. */
  qc(actor: User, lotId: string, b: QcInput) {
    return this.db.asActor(actor, async (tx) => {
      const lot = (await tx.query('SELECT l.*, k.snapshot_id FROM kit_lots l JOIN kit_skus k ON k.id = l.sku_id WHERE l.id = $1', [lotId])).rows[0];
      if (!lot) throw notFound();
      if (b.sampleSize > lot.packed_qty) throw new HttpError(422, 'sample_too_large', '표본 수가 포장 수량보다 많아요.');
      await assertOwnImage(tx, b.evidenceAssetId, actor.userId, 'kit_qc');
      const expected = new Map<number, number>((await tx.query('SELECT bag_no, sum(qty)::int AS n FROM kit_bom_lines WHERE snapshot_id = $1 GROUP BY bag_no', [lot.snapshot_id])).rows
        .map((r) => [r.bag_no, r.n * b.sampleSize]));
      const counted = new Map(b.counted.map((c) => [c.bagNo, c.counted]));
      const checks = [...expected].map(([bagNo, exp]) => ({ bagNo, expected: exp, counted: counted.get(bagNo) ?? null }));
      const result = checks.every((c) => c.counted === c.expected) ? 'pass' : 'fail';
      const { rows } = await tx.query(
        'INSERT INTO kit_qc_records (lot_id, reviewed_by, sample_size, bag_checks, result, evidence_asset_id, notes) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [lotId, actor.userId, b.sampleSize, JSON.stringify(checks), result, b.evidenceAssetId, b.notes]);
      await audit(tx, { actorId: actor.userId, action: `kit_lot.qc_${result}`, objectType: 'kit_sku', objectId: lot.sku_id, metadata: { lotNo: lot.lot_no, checks } });
      return { id: rows[0].id, result, checks };
    });
  }

  // ------------------------------------------------------------- shipments
  shipments(actor: User, state?: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT s.*, k.sku_code, l.lot_no, p.display_name AS partner FROM kit_shipments s JOIN kit_partners p ON p.id = s.partner_id
           LEFT JOIN kit_lots l ON l.id = s.lot_id LEFT JOIN order_lines ol ON ol.id = s.order_line_id LEFT JOIN kit_skus k ON k.id = coalesce(ol.kit_sku_id, l.sku_id)
           JOIN orders o ON o.id = s.order_id
          WHERE o.state IN ('paid', 'fulfilled', 'refunded') ${state ? 'AND s.state = $1' : ''} ORDER BY s.created_at DESC LIMIT 200`, state ? [state] : []);
      return { items: rows.map((s) => ({ id: s.id, orderId: s.order_id, kind: s.kind, state: s.state, skuCode: s.sku_code, lotNo: s.lot_no, partner: s.partner, carrier: s.carrier, trackingNo: s.tracking_no, shipTo: s.ship_to, createdAt: s.created_at })) };
    });
  }

  moveShipment(actor: User, id: string, b: ShipmentPatchInput) {
    return this.db.asActor(actor, async (tx) => {
      await this.kits.moveShipment(tx, id, b, 'lefa', null, null);
      await audit(tx, { actorId: actor.userId, action: `kit_shipment.${b.state}`, objectType: 'kit_shipment', objectId: id, metadata: b });
      return { ok: true };
    });
  }

  // ------------------------------------------------------------- support (KIT-08)
  supportCases(actor: User, state?: string) {
    return this.db.asActor(actor, async (tx) => {
      const rows = (await tx.query(`SELECT * FROM kit_support_cases ${state ? 'WHERE state = $1' : "WHERE state NOT IN ('closed', 'refunded')"} ORDER BY created_at LIMIT 200`, state ? [state] : [])).rows;
      return { items: await Promise.all(rows.map((c) => this.kits.caseView(tx, c))) };
    });
  }

  updateSupportCase(actor: User, id: string, b: SupportPatchInput) {
    return this.db.asActor(actor, async (tx) => {
      const c = (await tx.query('SELECT * FROM kit_support_cases WHERE id = $1', [id])).rows[0];
      if (!c) throw notFound();
      if (b.replacement) {
        // Replacement parts ship to the original address with their own tracking (KIT-08 이력).
        const orig = (await tx.query("SELECT partner_id, ship_to FROM kit_shipments WHERE order_id = $1 AND kind = 'order' LIMIT 1", [c.order_id])).rows[0];
        const s = (await tx.query("INSERT INTO kit_shipments (order_id, support_case_id, partner_id, lot_id, kind, ship_to) VALUES ($1, $2, $3, $4, 'replacement', $5) RETURNING id",
          [c.order_id, id, orig.partner_id, c.lot_id, JSON.stringify(orig.ship_to)])).rows[0];
        await this.kits.moveShipment(tx, s.id, { state: 'packed' }, 'lefa', null, null);
        await this.kits.moveShipment(tx, s.id, { state: 'shipped', carrier: b.replacement.carrier, trackingNo: b.replacement.trackingNo }, 'lefa', null, null);
      }
      await tx.query('UPDATE kit_support_cases SET state = $2, resolution = coalesce($3, resolution) WHERE id = $1', [id, b.state, b.resolution ?? null]);
      await tx.query("INSERT INTO kit_support_events (case_id, actor_id, source, state, comment) VALUES ($1, $2, 'lefa', $3, $4)", [id, actor.userId, b.state, b.comment]);
      await audit(tx, { actorId: actor.userId, action: `kit_support.${b.state}`, objectType: 'kit_support_case', objectId: id, metadata: { lotId: c.lot_id } });
      return this.kits.caseView(tx, (await tx.query('SELECT * FROM kit_support_cases WHERE id = $1', [id])).rows[0]);
    });
  }
}
