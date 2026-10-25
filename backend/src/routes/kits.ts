import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, isStaff, parse, requireRole, requireUser } from '../app.js';
import { audit, auditDetached } from '../audit.js';
import { diffBom } from '../builds/bom.js';
import { newRef, SIGNATURE_HEADER, verify } from '../commerce/provider.js';
import type { Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import { findCreation } from '../shared/common.js';
import { assertOwnImage } from '../shared/content.js';


const IdParam = z.object({ id: z.uuid() });
const SkuParam = z.object({ sku: z.string().regex(/^[A-Z0-9-]{4,40}$/) });
const PartnerBody = z.object({
  legalName: z.string().trim().min(1).max(100), displayName: z.string().trim().min(1).max(60),
  businessNumber: z.string().regex(/^[0-9]{3}-[0-9]{2}-[0-9]{5}$/).nullable().default(null),
  contractRef: z.string().trim().max(100).nullable().default(null),
  sellerOfRecord: z.enum(['partner', 'lefa']), fulfillmentScope: z.enum(['partner_packs_and_ships', 'lefa_packs_partner_ships', 'lefa_packs_and_ships']),
  supportScope: z.enum(['partner', 'lefa', 'shared']), supportContact: z.string().trim().min(3).max(200),
  isDemo: z.boolean().default(false), active: z.boolean().default(true),
});
const PartnerPatch = z.object({ contractRef: z.string().trim().max(100).nullable().optional(), supportContact: z.string().trim().min(3).max(200).optional(), active: z.boolean().optional() });
const Line = z.object({ partId: z.string().trim().toLowerCase().min(1).max(64), colorId: z.number().int(), qty: z.number().int().min(1).max(100000), bagNo: z.number().int().min(1).max(99) });
const Bag = z.object({ bagNo: z.number().int().min(1).max(99), label: z.string().trim().max(60).default(''), firstPage: z.number().int().min(1), lastPage: z.number().int().min(1) });
const SnapshotBody = z.object({ releaseId: z.uuid(), lines: z.array(Line).min(1).max(5000), bags: z.array(Bag).min(1).max(99), notes: z.string().max(2000).default('') });
const CreatorApprove = z.object({ note: z.string().trim().min(1).max(2000) });
const SkuBody = z.object({
  skuCode: z.string().regex(/^[A-Z0-9-]{4,40}$/), snapshotId: z.uuid(), partnerId: z.uuid(), title: z.string().trim().min(1).max(120),
  contents: z.enum(['full_kit', 'parts_pack']), partsOrigin: z.enum(['genuine_lego', 'compatible', 'mixed']),
  priceMinor: z.number().int().min(1000).max(10000000), shippingMinor: z.number().int().min(0).max(1000000),
  ageLabel: z.string().trim().max(20).default(''), warnings: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
  returnPolicy: z.string().trim().max(2000).default(''), royaltyBps: z.number().int().min(0).max(5000).default(0),
  pilotLimit: z.number().int().min(1).max(1000).nullable().default(null), isDemo: z.boolean().default(false),
});
const SkuPatch = z.object({
  ageLabel: z.string().trim().max(20).optional(), warnings: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  returnPolicy: z.string().trim().max(2000).optional(), shippingMinor: z.number().int().min(0).max(1000000).optional(),
  pilotLimit: z.number().int().min(1).max(1000).nullable().optional(),
  /** Safety review outcome (KIT-03) with the certificate number or review memo reference. */
  safety: z.object({ state: z.enum(['kc_certified', 'kc_not_applicable', 'blocked', 'unreviewed']), ref: z.string().trim().min(1).max(200).nullable() }).optional(),
  status: z.enum(['pilot', 'active', 'paused', 'discontinued']).optional(),
  note: z.string().trim().max(2000).optional(),
});
const LotBody = z.object({ lotNo: z.string().regex(/^[A-Z0-9-]{2,30}$/), packedBy: z.string().trim().min(1).max(100), packedQty: z.number().int().min(1).max(100000) });
const QcBody = z.object({
  sampleSize: z.number().int().min(1).max(1000),
  counted: z.array(z.object({ bagNo: z.number().int().min(1).max(99), counted: z.number().int().min(0) })).min(1),
  evidenceAssetId: z.uuid().nullable().default(null), notes: z.string().max(2000).default(''),
});
const ShipTo = z.object({
  name: z.string().trim().min(1).max(40), phone: z.string().regex(/^[0-9-]{9,15}$/), postcode: z.string().regex(/^[0-9]{5}$/),
  address1: z.string().trim().min(3).max(200), address2: z.string().trim().max(200).default(''),
});
const KitCheckout = z.object({
  quantity: z.number().int().min(1).max(5).default(1), shipTo: ShipTo,
  acknowledgements: z.object({ contents: z.literal(true), safety: z.literal(true), returns: z.literal(true) }),
});
const ShipmentPatch = z.object({ state: z.enum(['packed', 'shipped', 'delivered', 'returned', 'cancelled']), carrier: z.string().trim().max(40).optional(), trackingNo: z.string().trim().max(60).optional(), note: z.string().max(500).default('') });
const SupportBody = z.object({
  issueType: z.enum(['missing_part', 'damaged', 'wrong_part', 'not_delivered', 'build_error', 'other']),
  parts: z.array(z.object({ partId: z.string().trim().toLowerCase().min(1).max(64), colorId: z.number().int(), qty: z.number().int().min(1).max(100), bagNo: z.number().int().min(1).max(99).nullable().default(null) })).max(50).default([]),
  description: z.string().trim().min(5).max(2000), mediaAssetId: z.uuid().nullable().default(null),
});
const SupportPatch = z.object({
  state: z.enum(['investigating', 'replacement_sent', 'refunded', 'closed']), comment: z.string().trim().min(1).max(2000),
  resolution: z.string().trim().max(2000).optional(), replacement: z.object({ carrier: z.string().trim().min(1).max(40), trackingNo: z.string().trim().min(1).max(60) }).optional(),
});
const PartnerEvent = z.object({
  id: z.string().min(1).max(100),
  type: z.enum(['shipment.packed', 'shipment.shipped', 'shipment.delivered', 'shipment.returned', 'support.note']),
  data: z.object({ shipmentId: z.uuid().optional(), caseId: z.uuid().optional(), carrier: z.string().max(40).optional(), trackingNo: z.string().max(60).optional(), note: z.string().max(2000).optional() }),
});
const ListQuery = z.object({ state: z.string().max(30).optional() });

const BLOCKER_LABEL: Record<string, string> = {
  bom_not_locked: '생산 BOM 잠금 전', partner_contract: '파트너 계약 미등록', safety_review: '안전·KC 검토 전', product_display: '연령·반품 표시 미입력',
  'rights:physical_kit': '실물 키트 권리 승인 없음', 'license:physical_kit_sales': '창작자 키트 이용허락 없음', release_not_published: '릴리즈가 공개되지 않음',
  physical_build_test: '운영 검토된 실물 조립 테스트 없음', qc_passed_lot: 'QC 통과 로트 없음', royalty_account: '창작자 정산 계정 확인 전',
};
export const kitBlockerText = (b: string) => BLOCKER_LABEL[b] ?? b;
const SAFETY_LABEL: Record<string, string> = { unreviewed: '검토 전', kc_certified: 'KC 인증', kc_not_applicable: 'KC 적용 대상 아님(전문가 검토)', blocked: '판매 불가' };
const price = (n: number | string) => ({ status: 'confirmed' as const, amount: Number(n), currency: 'KRW' });

const snapshotHash = (lines: Array<{ part_id: string; color_id: number; qty: number; bag_no: number }>) =>
  createHash('sha256').update(lines.map((l) => `${l.part_id}|${l.color_id}|${l.qty}|${l.bag_no}`).sort().join('\n')).digest('hex');

export async function kitRoutes(app: FastifyInstance, { db, config }: AppContext) {
  const staff = (req: Parameters<typeof requireRole>[0]) => requireRole(req, 'moderator', 'admin');

  const skuView = async (tx: Tx, k: Record<string, any>, withOps = false) => {
    const partner = (await tx.query('SELECT id, display_name, legal_name, business_number, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, contract_ref FROM kit_partners WHERE id = $1', [k.partner_id])).rows[0];
    const stock = (await db.asService((s) => s.query(
      `SELECT coalesce(sum(available_qty) FILTER (WHERE qc_state = 'passed'), 0)::int AS available,
              (SELECT count(*)::int FROM order_lines ol JOIN orders o ON o.id = ol.order_id WHERE ol.kit_sku_id = $1 AND o.state IN ('paid', 'fulfilled')) AS sold
         FROM kit_lots WHERE sku_id = $1`, [k.id]))).rows[0];
    const snap = (await tx.query('SELECT release_diff, approved_at, creator_approved_at, hash FROM kit_bom_snapshots WHERE id = $1', [k.snapshot_id])).rows[0];
    const bags = (await tx.query('SELECT bag_no, label, first_page, last_page FROM kit_bags WHERE snapshot_id = $1 ORDER BY bag_no', [k.snapshot_id])).rows;
    const pilotLeft = k.status === 'pilot' && k.pilot_limit ? Math.max(0, k.pilot_limit - stock.sold) : null;
    const blockers = withOps ? ((await db.asService((s) => s.query('SELECT kit_sku_blockers($1) AS b', [k.id]))).rows[0].b as string[]) : [];
    return {
      id: k.id, skuCode: k.sku_code, title: k.title, status: k.status, pauseReason: k.pause_reason, isDemo: k.is_demo,
      contents: k.contents, partsOrigin: k.parts_origin, region: k.region, ageLabel: k.age_label, warnings: k.warnings, returnPolicy: k.return_policy,
      price: price(k.price_minor), shipping: price(k.shipping_minor), total: price(Number(k.price_minor) + Number(k.shipping_minor)),
      safety: { state: k.safety_state, label: SAFETY_LABEL[k.safety_state], ref: k.safety_ref, reviewedAt: k.safety_reviewed_at },
      partner: partner && {
        id: partner.id, displayName: partner.display_name, legalName: partner.legal_name, businessNumber: partner.business_number,
        sellerOfRecord: partner.seller_of_record, fulfillmentScope: partner.fulfillment_scope, supportScope: partner.support_scope,
        supportContact: partner.support_contact, isDemo: partner.is_demo, ...(withOps && { contractRef: partner.contract_ref }),
      },
      releaseId: k.release_id, creationId: k.creation_id,
      bom: { locked: !!snap?.approved_at, hash: snap?.hash, diff: snap?.release_diff, creatorApprovedAt: snap?.creator_approved_at },
      bags: bags.map((b) => ({ bagNo: b.bag_no, label: b.label, firstPage: b.first_page, lastPage: b.last_page })),
      availability: { available: stock.available, inStock: stock.available > 0 && (pilotLeft === null || pilotLeft > 0), pilotLeft },
      ...(withOps && { royaltyBps: k.royalty_bps, pilotLimit: k.pilot_limit, sold: stock.sold, blockers: blockers.map((b) => ({ code: b, text: kitBlockerText(b) })) }),
    };
  };

  // ------------------------------------------------------------- partners (staff)
  app.get('/admin/kit-partners', async (req) => {
    const actor = staff(req);
    return db.asActor(actor, async (tx) => ({ items: (await tx.query('SELECT id, legal_name, display_name, business_number, contract_ref, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, active FROM kit_partners ORDER BY created_at')).rows }));
  });

  app.post('/admin/kit-partners', async (req, reply) => {
    const actor = staff(req);
    const b = parse(PartnerBody, req.body);
    const id = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO kit_partners (legal_name, display_name, business_number, contract_ref, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [b.legalName, b.displayName, b.businessNumber, b.contractRef, b.sellerOfRecord, b.fulfillmentScope, b.supportScope, b.supportContact, b.isDemo, b.active]);
      await audit(tx, { actorId: actor.userId, action: 'kit_partner.created', objectType: 'kit_partner', objectId: rows[0].id, metadata: { contractRef: b.contractRef } });
      return rows[0].id as string;
    });
    // The webhook secret is shown once, on creation; afterwards only the service path can read it.
    const secret = (await db.asService((s) => s.query('SELECT webhook_secret FROM kit_partners WHERE id = $1', [id]))).rows[0].webhook_secret;
    return reply.status(201).send({ id, webhookSecret: secret });
  });

  app.patch('/admin/kit-partners/:id', async (req) => {
    const actor = staff(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(PartnerPatch, req.body);
    return db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query(
        `UPDATE kit_partners SET contract_ref = CASE WHEN $2::boolean THEN $3 ELSE contract_ref END, support_contact = coalesce($4, support_contact), active = coalesce($5, active) WHERE id = $1`,
        [id, b.contractRef !== undefined, b.contractRef ?? null, b.supportContact ?? null, b.active ?? null]);
      if (!rowCount) throw notFound();
      await tx.query('SELECT pause_invalid_kits()');
      await audit(tx, { actorId: actor.userId, action: 'kit_partner.updated', objectType: 'kit_partner', objectId: id, metadata: b });
      return { ok: true };
    });
  });

  // ------------------------------------------------------------- production BOM snapshots (KIT-01)
  const snapshotView = async (tx: Tx, id: string) => {
    const s = (await tx.query('SELECT * FROM kit_bom_snapshots WHERE id = $1', [id])).rows[0];
    if (!s) throw notFound();
    const lines = (await tx.query(
      `SELECT l.*, p.name AS part_name, co.name AS color_name FROM kit_bom_lines l LEFT JOIN parts p ON p.id = l.part_id LEFT JOIN colors co ON co.id = l.color_id
        WHERE l.snapshot_id = $1 ORDER BY l.bag_no, l.part_id, l.color_id`, [id])).rows;
    const bags = (await tx.query('SELECT * FROM kit_bags WHERE snapshot_id = $1 ORDER BY bag_no', [id])).rows;
    return {
      id: s.id, releaseId: s.release_id, hash: s.hash, diff: s.release_diff, notes: s.notes, createdAt: s.created_at,
      creatorApprovedAt: s.creator_approved_at, approvedAt: s.approved_at, locked: !!s.approved_at,
      lines: lines.map((l) => ({ partId: l.part_id, colorId: l.color_id, qty: l.qty, bagNo: l.bag_no, partName: l.part_name, colorName: l.color_name })),
      bags: bags.map((b) => ({ bagNo: b.bag_no, label: b.label, firstPage: b.first_page, lastPage: b.last_page })),
    };
  };

  app.post('/admin/kit-snapshots', async (req, reply) => {
    const actor = staff(req);
    const b = parse(SnapshotBody, req.body);
    const bagNos = new Set(b.bags.map((x) => x.bagNo));
    const missing = [...new Set(b.lines.map((l) => l.bagNo))].filter((n) => !bagNos.has(n));
    if (missing.length) throw new HttpError(422, 'bag_mapping', `쪽 범위가 없는 봉투가 있어요: ${missing.join(', ')}`);
    const id = await db.asActor(actor, async (tx) => {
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
    return reply.status(201).send(await db.asActor(actor, (tx) => snapshotView(tx, id)));
  });

  app.get('/kit-snapshots/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, (tx) => snapshotView(tx, id));
  });

  /** The creator signs off a production BOM that differs from what they published (KIT-01, §4 대체 승인). */
  app.post('/kit-snapshots/:id/creator-approve', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { note } = parse(CreatorApprove, req.body);
    return db.asActor(actor, async (tx) => {
      const s = (await tx.query(
        `SELECT s.id FROM kit_bom_snapshots s JOIN creation_releases r ON r.id = s.release_id JOIN creations c ON c.id = r.creation_id
          WHERE s.id = $1 AND c.owner_id = $2`, [id, actor.userId])).rows[0];
      if (!s) throw notFound();
      await tx.query('UPDATE kit_bom_snapshots SET creator_approved_by = $2, creator_approved_at = now(), notes = notes || $3 WHERE id = $1 AND approved_at IS NULL',
        [id, actor.userId, `\n[창작자 승인] ${note}`]);
      await audit(tx, { actorId: actor.userId, action: 'kit_snapshot.creator_approved', objectType: 'kit_snapshot', objectId: id, metadata: { note } });
      return snapshotView(tx, id);
    });
  });

  app.post('/admin/kit-snapshots/:id/lock', async (req) => {
    const actor = staff(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const lines = (await tx.query('SELECT part_id, color_id, qty, bag_no FROM kit_bom_lines WHERE snapshot_id = $1', [id])).rows;
      if (!lines.length) throw notFound();
      // kit_bom_snapshots_guard refuses unless creator-approved (when different) and bag-mapped.
      await tx.query('UPDATE kit_bom_snapshots SET hash = $2, approved_by = $3, approved_at = now() WHERE id = $1 AND approved_at IS NULL', [id, snapshotHash(lines), actor.userId]);
      await audit(tx, { actorId: actor.userId, action: 'kit_snapshot.locked', objectType: 'kit_snapshot', objectId: id });
      return snapshotView(tx, id);
    });
  });

  // ------------------------------------------------------------- SKUs (staff ops)
  app.get('/admin/kits', async (req) => {
    const actor = staff(req);
    return db.asActor(actor, async (tx) => {
      const rows = (await tx.query('SELECT * FROM kit_skus ORDER BY created_at DESC')).rows;
      const items = [];
      for (const k of rows) {
        const lots = (await tx.query('SELECT * FROM kit_lots WHERE sku_id = $1 ORDER BY created_at', [k.id])).rows
          .map((l) => ({ id: l.id, lotNo: l.lot_no, packedBy: l.packed_by, packedQty: l.packed_qty, available: l.available_qty, allocated: l.allocated_qty, qcState: l.qc_state }));
        items.push({ ...(await skuView(tx, k, true)), lots });
      }
      return { items };
    });
  });

  app.post('/admin/kit-skus', async (req, reply) => {
    const actor = staff(req);
    const b = parse(SkuBody, req.body);
    const id = await db.asActor(actor, async (tx) => {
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
    return reply.status(201).send(await db.asActor(actor, async (tx) => skuView(tx, (await tx.query('SELECT * FROM kit_skus WHERE id = $1', [id])).rows[0], true)));
  });

  app.patch('/admin/kit-skus/:id', async (req) => {
    const actor = staff(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(SkuPatch, req.body);
    if (b.status && !b.note) throw new HttpError(400, 'bad_request', '상태를 바꿀 때는 메모를 남겨 주세요.');
    return db.asActor(actor, async (tx) => {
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
      return skuView(tx, rows[0], true);
    });
  });

  app.post('/admin/kits/recheck', async (req) => {
    const actor = staff(req);
    const paused = await db.asService(async (tx) => (await tx.query('SELECT pause_invalid_kits() AS n')).rows[0].n as number);
    await auditDetached(db, { actorId: actor.userId, action: 'kit_sku.recheck', objectType: 'kit_sku', metadata: { paused } });
    return { paused };
  });

  // ------------------------------------------------------------- lots & QC (KIT-05)
  app.post('/admin/kit-skus/:id/lots', async (req, reply) => {
    const actor = staff(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(LotBody, req.body);
    const lot = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('INSERT INTO kit_lots (sku_id, lot_no, packed_by, packed_qty, available_qty) VALUES ($1, $2, $3, $4, $4) RETURNING *', [id, b.lotNo, b.packedBy, b.packedQty]);
      await audit(tx, { actorId: actor.userId, action: 'kit_lot.packed', objectType: 'kit_sku', objectId: id, metadata: b });
      return rows[0];
    });
    return reply.status(201).send({ id: lot.id, lotNo: lot.lot_no, qcState: lot.qc_state });
  });

  /** Counts per bag are checked against the locked snapshot × sample size; the server decides pass/fail. */
  app.post('/admin/kit-lots/:id/qc', async (req, reply) => {
    const actor = staff(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(QcBody, req.body);
    const out = await db.asActor(actor, async (tx) => {
      const lot = (await tx.query('SELECT l.*, k.snapshot_id FROM kit_lots l JOIN kit_skus k ON k.id = l.sku_id WHERE l.id = $1', [id])).rows[0];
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
        [id, actor.userId, b.sampleSize, JSON.stringify(checks), result, b.evidenceAssetId, b.notes]);
      await audit(tx, { actorId: actor.userId, action: `kit_lot.qc_${result}`, objectType: 'kit_sku', objectId: lot.sku_id, metadata: { lotNo: lot.lot_no, checks } });
      return { id: rows[0].id, result, checks };
    });
    return reply.status(201).send(out);
  });

  // ------------------------------------------------------------- public: kits of a creation, product page
  app.get('/creations/:id/kits', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const c = await findCreation(tx, id);
      if (!c) throw notFound();
      const rows = (await tx.query("SELECT * FROM kit_skus WHERE creation_id = $1 AND status IN ('pilot', 'active', 'paused') ORDER BY created_at DESC", [c.id])).rows;
      const items = [];
      for (const k of rows) items.push(await skuView(tx, k));
      return { items };
    });
  });

  app.get('/kits/:sku', async (req) => {
    const { sku } = parse(SkuParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const k = (await tx.query('SELECT * FROM kit_skus WHERE sku_code = $1', [sku])).rows[0];
      if (!k) throw notFound();
      const view = await skuView(tx, k, isStaff(req.actor));
      const rel = (await db.asService((s) => s.query('SELECT r.version, c.slug, c.title FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = $1', [k.release_id]))).rows[0];
      return { kit: view, release: { id: k.release_id, version: rel.version }, creation: { id: k.creation_id, slug: rel.slug, title: rel.title } };
    });
  });

  app.get('/kits/:sku/availability', async (req) => {
    const { sku } = parse(SkuParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const k = (await tx.query('SELECT * FROM kit_skus WHERE sku_code = $1', [sku])).rows[0];
      if (!k) throw notFound();
      const v = await skuView(tx, k);
      return { status: v.status, ...v.availability };
    });
  });

  // ------------------------------------------------------------- checkout (KIT-04, KIT-06)
  app.post('/kits/:sku/checkout', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (config.commerce.provider === 'disabled') throw new HttpError(503, 'commerce_disabled', '결제 기능이 아직 열리지 않았어요.');
    const actor = requireUser(req);
    const { sku } = parse(SkuParam, req.params);
    const b = parse(KitCheckout, req.body);
    const order = await db.asActor(actor, async (tx) => {
      const k = (await tx.query('SELECT * FROM kit_skus WHERE sku_code = $1', [sku])).rows[0];
      if (!k || !['pilot', 'active'].includes(k.status)) throw new HttpError(409, 'kit_unavailable', '지금은 판매하지 않는 키트예요.');
      const v = await skuView(tx, k);
      const blockers = (await db.asService((s) => s.query('SELECT kit_sku_blockers($1) AS b', [k.id]))).rows[0].b as string[];
      if (blockers.some((x) => x !== 'qc_passed_lot')) throw new HttpError(409, 'kit_unavailable', '판매 조건이 바뀌어 지금은 살 수 없어요.');
      if (v.availability.available < b.quantity || (v.availability.pilotLeft !== null && v.availability.pilotLeft < 1)) {
        throw new HttpError(409, 'out_of_stock', '재고가 없어요. 품절 상태예요.');
      }
      const gross = Number(k.price_minor) * b.quantity + Number(k.shipping_minor);
      const { rows } = await tx.query(
        'INSERT INTO orders (buyer_id, gross_amount, currency, payment_provider, buyer_notices) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [actor.userId, gross, k.currency, config.commerce.provider, JSON.stringify({ ...b.acknowledgements, kit: k.sku_code, at: new Date().toISOString() })]);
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
    return reply.status(201).send({ order: { id: order.id, state: order.state }, payment: { provider: config.commerce.provider, url: `/pay/sandbox/${order.id}` } });
  });

  // ------------------------------------------------------------- shipping updates (LEFA ops + partner webhook)
  const moveShipment = async (tx: Tx, id: string, b: { state: string; carrier?: string; trackingNo?: string; note?: string }, source: 'lefa' | 'partner', partnerId: string | null, eventId: string | null) => {
    const s = (await tx.query('SELECT * FROM kit_shipments WHERE id = $1', [id])).rows[0];
    if (!s || (partnerId && s.partner_id !== partnerId)) throw notFound();
    await tx.query('UPDATE kit_shipments SET state = $2, carrier = coalesce($3, carrier), tracking_no = coalesce($4, tracking_no) WHERE id = $1', [id, b.state, b.carrier ?? null, b.trackingNo ?? null]);
    if (b.state === 'returned' && s.lot_id) await tx.query('UPDATE kit_lots SET allocated_qty = allocated_qty - 1 WHERE id = $1 AND allocated_qty > 0', [s.lot_id]);
    await tx.query('INSERT INTO kit_order_events (order_id, shipment_id, partner_id, source, event_id, state, payload) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [s.order_id, id, partnerId, source, eventId, `shipment.${b.state}`, JSON.stringify({ carrier: b.carrier, trackingNo: b.trackingNo, note: b.note })]);
    if (s.support_case_id && b.state === 'shipped') {
      await tx.query("UPDATE kit_support_cases SET state = 'replacement_sent' WHERE id = $1 AND state IN ('open', 'investigating')", [s.support_case_id]);
    }
  };

  app.get('/admin/kit-shipments', async (req) => {
    const actor = staff(req);
    const { state } = parse(ListQuery, req.query);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT s.*, k.sku_code, l.lot_no, p.display_name AS partner FROM kit_shipments s JOIN kit_partners p ON p.id = s.partner_id
           LEFT JOIN kit_lots l ON l.id = s.lot_id LEFT JOIN order_lines ol ON ol.id = s.order_line_id LEFT JOIN kit_skus k ON k.id = coalesce(ol.kit_sku_id, l.sku_id)
           JOIN orders o ON o.id = s.order_id
          WHERE o.state IN ('paid', 'fulfilled', 'refunded') ${state ? 'AND s.state = $1' : ''} ORDER BY s.created_at DESC LIMIT 200`, state ? [state] : []);
      return { items: rows.map((s) => ({ id: s.id, orderId: s.order_id, kind: s.kind, state: s.state, skuCode: s.sku_code, lotNo: s.lot_no, partner: s.partner, carrier: s.carrier, trackingNo: s.tracking_no, shipTo: s.ship_to, createdAt: s.created_at })) };
    });
  });

  app.patch('/admin/kit-shipments/:id', async (req) => {
    const actor = staff(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(ShipmentPatch, req.body);
    return db.asActor(actor, async (tx) => {
      await moveShipment(tx, id, b, 'lefa', null, null);
      await audit(tx, { actorId: actor.userId, action: `kit_shipment.${b.state}`, objectType: 'kit_shipment', objectId: id, metadata: b });
      return { ok: true };
    });
  });

  // Partner webhook: signed with that partner's secret, idempotent on (partner, event id).
  await app.register(async (hook) => {
    hook.removeContentTypeParser('application/json');
    hook.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: 64 * 1024 }, (_r, body, done) => done(null, body));
    hook.post('/kit-partners/:id/events', async (req, reply) => {
      const { id } = parse(IdParam, req.params);
      const raw = String(req.body ?? '');
      const partner = (await db.asService((s) => s.query('SELECT id, webhook_secret, active FROM kit_partners WHERE id = $1', [id]))).rows[0];
      if (!partner || !partner.active || !verify(partner.webhook_secret, raw, req.headers[SIGNATURE_HEADER] as string | undefined)) {
        await auditDetached(db, { actorId: null, action: 'kit_partner.webhook_rejected', objectType: 'kit_partner', objectId: partner ? id : null });
        return reply.status(400).send({ error: { code: 'bad_signature', message: 'invalid signature' } });
      }
      const ev = PartnerEvent.safeParse(JSON.parse(raw));
      if (!ev.success) return reply.status(400).send({ error: { code: 'bad_event', message: 'invalid event' } });
      return db.asService(async (tx) => {
        const seen = (await tx.query('SELECT 1 FROM kit_order_events WHERE partner_id = $1 AND event_id = $2', [id, ev.data.id])).rows[0];
        if (seen) return { duplicate: true };
        if (ev.data.type === 'support.note') {
          if (!ev.data.data.caseId) throw new HttpError(400, 'bad_event', 'caseId required');
          await tx.query("INSERT INTO kit_support_events (case_id, source, state, comment) VALUES ($1, 'partner', 'note', $2)", [ev.data.data.caseId, ev.data.data.note ?? '']);
          await tx.query("INSERT INTO kit_order_events (partner_id, source, event_id, state) VALUES ($1, 'partner', $2, 'support.note')", [id, ev.data.id]);
          return { duplicate: false };
        }
        if (!ev.data.data.shipmentId) throw new HttpError(400, 'bad_event', 'shipmentId required');
        await moveShipment(tx, ev.data.data.shipmentId, { state: ev.data.type.split('.')[1]!, carrier: ev.data.data.carrier, trackingNo: ev.data.data.trackingNo, note: ev.data.data.note }, 'partner', id, ev.data.id);
        return { duplicate: false };
      });
    });
  });

  // ------------------------------------------------------------- support (KIT-08)
  app.post('/orders/:id/kit-support', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(SupportBody, req.body);
    const caseId = await db.asActor(actor, async (tx) => {
      const line = (await tx.query(
        `SELECT ol.*, o.state FROM order_lines ol JOIN orders o ON o.id = ol.order_id WHERE ol.order_id = $1 AND o.buyer_id = $2 AND ol.kit_sku_id IS NOT NULL`, [id, actor.userId])).rows[0];
      if (!line) throw notFound();
      if (!['fulfilled', 'paid'].includes(line.state)) throw new HttpError(409, 'not_supported', '결제가 끝난 키트 주문만 접수할 수 있어요.');
      await assertOwnImage(tx, b.mediaAssetId, actor.userId, 'kit_support');
      const meta = (await db.asService((s) => s.query(
        `SELECT p.support_scope, sh.lot_id FROM kit_skus k JOIN kit_partners p ON p.id = k.partner_id
           LEFT JOIN kit_shipments sh ON sh.order_line_id = $2 AND sh.kind = 'order' WHERE k.id = $1`, [line.kit_sku_id, line.id]))).rows[0];
      const { rows } = await tx.query(
        `INSERT INTO kit_support_cases (order_id, sku_id, lot_id, opened_by, issue_type, parts, description, media_asset_id, handled_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [id, line.kit_sku_id, meta.lot_id, actor.userId, b.issueType, JSON.stringify(b.parts), b.description, b.mediaAssetId, meta.support_scope]);
      await tx.query("INSERT INTO kit_support_events (case_id, actor_id, source, state, comment) VALUES ($1, $2, 'buyer', 'open', $3)", [rows[0].id, actor.userId, b.description]);
      await audit(tx, { actorId: actor.userId, action: 'kit_support.opened', objectType: 'kit_support_case', objectId: rows[0].id, metadata: { issueType: b.issueType } });
      return rows[0].id as string;
    });
    return reply.status(201).send({ id: caseId });
  });

  const caseView = async (tx: Tx, c: Record<string, any>) => {
    const events = (await tx.query('SELECT e.*, pp.handle FROM kit_support_events e LEFT JOIN public_profiles pp ON pp.user_id = e.actor_id WHERE e.case_id = $1 ORDER BY e.id', [c.id])).rows;
    const lot = c.lot_id ? (await db.asService((s) => s.query('SELECT lot_no FROM kit_lots WHERE id = $1', [c.lot_id]))).rows[0]?.lot_no : null;
    return {
      id: c.id, orderId: c.order_id, issueType: c.issue_type, parts: c.parts, description: c.description, state: c.state, handledBy: c.handled_by,
      resolution: c.resolution, lotNo: lot, createdAt: c.created_at, updatedAt: c.updated_at,
      events: events.map((e) => ({ id: Number(e.id), source: e.source, state: e.state, comment: e.comment, actor: e.handle, createdAt: e.created_at })),
    };
  };

  app.get('/admin/kit-support', async (req) => {
    const actor = staff(req);
    const { state } = parse(ListQuery, req.query);
    return db.asActor(actor, async (tx) => {
      const rows = (await tx.query(`SELECT * FROM kit_support_cases ${state ? 'WHERE state = $1' : "WHERE state NOT IN ('closed', 'refunded')"} ORDER BY created_at LIMIT 200`, state ? [state] : [])).rows;
      return { items: await Promise.all(rows.map((c) => caseView(tx, c))) };
    });
  });

  app.patch('/admin/kit-support/:id', async (req) => {
    const actor = staff(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(SupportPatch, req.body);
    return db.asActor(actor, async (tx) => {
      const c = (await tx.query('SELECT * FROM kit_support_cases WHERE id = $1', [id])).rows[0];
      if (!c) throw notFound();
      if (b.replacement) {
        // Replacement parts ship to the original address with their own tracking (KIT-08 이력).
        const orig = (await tx.query("SELECT partner_id, ship_to FROM kit_shipments WHERE order_id = $1 AND kind = 'order' LIMIT 1", [c.order_id])).rows[0];
        const s = (await tx.query("INSERT INTO kit_shipments (order_id, support_case_id, partner_id, lot_id, kind, ship_to) VALUES ($1, $2, $3, $4, 'replacement', $5) RETURNING id",
          [c.order_id, id, orig.partner_id, c.lot_id, JSON.stringify(orig.ship_to)])).rows[0];
        await moveShipment(tx, s.id, { state: 'packed' }, 'lefa', null, null);
        await moveShipment(tx, s.id, { state: 'shipped', carrier: b.replacement.carrier, trackingNo: b.replacement.trackingNo }, 'lefa', null, null);
      }
      await tx.query('UPDATE kit_support_cases SET state = $2, resolution = coalesce($3, resolution) WHERE id = $1', [id, b.state, b.resolution ?? null]);
      await tx.query("INSERT INTO kit_support_events (case_id, actor_id, source, state, comment) VALUES ($1, $2, 'lefa', $3, $4)", [id, actor.userId, b.state, b.comment]);
      await audit(tx, { actorId: actor.userId, action: `kit_support.${b.state}`, objectType: 'kit_support_case', objectId: id, metadata: { lotId: c.lot_id } });
      return caseView(tx, (await tx.query('SELECT * FROM kit_support_cases WHERE id = $1', [id])).rows[0]);
    });
  });

  /** Order-side kit facts for the buyer: shipments (with their own address) and support cases. */
  app.get('/orders/:id/kit', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      if (!(await tx.query('SELECT 1 FROM orders WHERE id = $1', [id])).rows[0]) throw notFound();
      const shipments = (await tx.query('SELECT * FROM kit_shipments WHERE order_id = $1 ORDER BY created_at', [id])).rows
        .map((s) => ({ id: s.id, kind: s.kind, state: s.state, carrier: s.carrier, trackingNo: s.tracking_no, shipTo: s.ship_to, deliveredAt: s.delivered_at }));
      const events = (await tx.query('SELECT state, source, occurred_at, payload FROM kit_order_events WHERE order_id = $1 ORDER BY id', [id])).rows
        .map((e) => ({ state: e.state, source: e.source, at: e.occurred_at, carrier: e.payload?.carrier, trackingNo: e.payload?.trackingNo }));
      const cases = (await tx.query('SELECT * FROM kit_support_cases WHERE order_id = $1 ORDER BY created_at DESC', [id])).rows;
      const sku = (await tx.query('SELECT k.* FROM order_lines ol JOIN kit_skus k ON k.id = ol.kit_sku_id WHERE ol.order_id = $1 LIMIT 1', [id])).rows[0];
      return { kit: sku ? await skuView(tx, sku) : null, shipments, events, cases: await Promise.all(cases.map((c) => caseView(tx, c))) };
    });
  });

  // ------------------------------------------------------------- creator view (snapshot sign-off, royalties)
  app.get('/studio/kits', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const snaps = (await tx.query(
        `SELECT s.id, s.release_diff, s.creator_approved_at, s.approved_at, r.version, c.title, c.slug
           FROM kit_bom_snapshots s JOIN creation_releases r ON r.id = s.release_id JOIN creations c ON c.id = r.creation_id
          WHERE c.owner_id = $1 ORDER BY s.created_at DESC`, [actor.userId])).rows;
      const skus = (await tx.query('SELECT k.* FROM kit_skus k JOIN creations c ON c.id = k.creation_id WHERE c.owner_id = $1 ORDER BY k.created_at DESC', [actor.userId])).rows;
      const royalty = (await tx.query(
        `SELECT coalesce(sum(l.amount_minor), 0)::bigint AS n FROM ledger_entries l JOIN seller_accounts s ON s.id = l.seller_id
          WHERE s.user_id = $1 AND l.type IN ('kit_royalty', 'kit_royalty_reversal')`, [actor.userId])).rows[0].n;
      const items = [];
      for (const k of skus) items.push(await skuView(tx, k, true));
      return {
        snapshots: snaps.map((s) => ({ id: s.id, version: s.version, creation: { title: s.title, slug: s.slug }, diff: s.release_diff, creatorApprovedAt: s.creator_approved_at, locked: !!s.approved_at })),
        kits: items, royalty: price(royalty),
      };
    });
  });
}
