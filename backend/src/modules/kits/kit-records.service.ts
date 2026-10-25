import { Inject, Injectable } from '@nestjs/common';
import { Db, type Tx } from '../../db.js';
import { notFound } from '../../errors.js';

const BLOCKER_LABEL: Record<string, string> = {
  bom_not_locked: '생산 BOM 잠금 전', partner_contract: '파트너 계약 미등록', safety_review: '안전·KC 검토 전', product_display: '연령·반품 표시 미입력',
  'rights:physical_kit': '실물 키트 권리 승인 없음', 'license:physical_kit_sales': '창작자 키트 이용허락 없음', release_not_published: '릴리즈가 공개되지 않음',
  physical_build_test: '운영 검토된 실물 조립 테스트 없음', qc_passed_lot: 'QC 통과 로트 없음', royalty_account: '창작자 정산 계정 확인 전',
};
export const kitBlockerText = (b: string) => BLOCKER_LABEL[b] ?? b;
const SAFETY_LABEL: Record<string, string> = { unreviewed: '검토 전', kc_certified: 'KC 인증', kc_not_applicable: 'KC 적용 대상 아님(전문가 검토)', blocked: '판매 불가' };
export const price = (n: number | string) => ({ status: 'confirmed' as const, amount: Number(n), currency: 'KRW' });

export interface ShipmentMove { state: string; carrier?: string; trackingNo?: string; note?: string }

/** Kit views and the one shipment state change, shared by the buyer, creator, staff and partner paths. */
@Injectable()
export class KitRecords {
  constructor(@Inject(Db) private readonly db: Db) {}

  async skuView(tx: Tx, k: Record<string, any>, withOps = false) {
    const partner = (await tx.query('SELECT id, display_name, legal_name, business_number, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, contract_ref FROM kit_partners WHERE id = $1', [k.partner_id])).rows[0];
    const stock = (await this.db.asService((s) => s.query(
      `SELECT coalesce(sum(available_qty) FILTER (WHERE qc_state = 'passed'), 0)::int AS available,
              (SELECT count(*)::int FROM order_lines ol JOIN orders o ON o.id = ol.order_id WHERE ol.kit_sku_id = $1 AND o.state IN ('paid', 'fulfilled')) AS sold
         FROM kit_lots WHERE sku_id = $1`, [k.id]))).rows[0];
    const snap = (await tx.query('SELECT release_diff, approved_at, creator_approved_at, hash FROM kit_bom_snapshots WHERE id = $1', [k.snapshot_id])).rows[0];
    const bags = (await tx.query('SELECT bag_no, label, first_page, last_page FROM kit_bags WHERE snapshot_id = $1 ORDER BY bag_no', [k.snapshot_id])).rows;
    const pilotLeft = k.status === 'pilot' && k.pilot_limit ? Math.max(0, k.pilot_limit - stock.sold) : null;
    const blockers = withOps ? ((await this.db.asService((s) => s.query('SELECT kit_sku_blockers($1) AS b', [k.id]))).rows[0].b as string[]) : [];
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
  }

  async snapshotView(tx: Tx, id: string) {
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
  }

  async caseView(tx: Tx, c: Record<string, any>) {
    const events = (await tx.query('SELECT e.*, pp.handle FROM kit_support_events e LEFT JOIN public_profiles pp ON pp.user_id = e.actor_id WHERE e.case_id = $1 ORDER BY e.id', [c.id])).rows;
    const lot = c.lot_id ? (await this.db.asService((s) => s.query('SELECT lot_no FROM kit_lots WHERE id = $1', [c.lot_id]))).rows[0]?.lot_no : null;
    return {
      id: c.id, orderId: c.order_id, issueType: c.issue_type, parts: c.parts, description: c.description, state: c.state, handledBy: c.handled_by,
      resolution: c.resolution, lotNo: lot, createdAt: c.created_at, updatedAt: c.updated_at,
      events: events.map((e) => ({ id: Number(e.id), source: e.source, state: e.state, comment: e.comment, actor: e.handle, createdAt: e.created_at })),
    };
  }

  /** One shipment state change (LEFA ops or a partner event), with its event row and lot/support side effects. */
  async moveShipment(tx: Tx, id: string, b: ShipmentMove, source: 'lefa' | 'partner', partnerId: string | null, eventId: string | null) {
    const s = (await tx.query('SELECT * FROM kit_shipments WHERE id = $1', [id])).rows[0];
    if (!s || (partnerId && s.partner_id !== partnerId)) throw notFound();
    await tx.query('UPDATE kit_shipments SET state = $2, carrier = coalesce($3, carrier), tracking_no = coalesce($4, tracking_no) WHERE id = $1', [id, b.state, b.carrier ?? null, b.trackingNo ?? null]);
    if (b.state === 'returned' && s.lot_id) await tx.query('UPDATE kit_lots SET allocated_qty = allocated_qty - 1 WHERE id = $1 AND allocated_qty > 0', [s.lot_id]);
    await tx.query('INSERT INTO kit_order_events (order_id, shipment_id, partner_id, source, event_id, state, payload) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [s.order_id, id, partnerId, source, eventId, `shipment.${b.state}`, JSON.stringify({ carrier: b.carrier, trackingNo: b.trackingNo, note: b.note })]);
    if (s.support_case_id && b.state === 'shipped') {
      await tx.query("UPDATE kit_support_cases SET state = 'replacement_sent' WHERE id = $1 AND state IN ('open', 'investigating')", [s.support_case_id]);
    }
  }
}
