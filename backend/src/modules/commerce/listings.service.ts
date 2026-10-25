import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import type { Config } from '../../config.js';
import { CONFIG, isStaff, type User } from '../../core/context.js';
import { type Actor, Db, type Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { findCreation } from '../../shared/common.js';
import type { ListingInput, ListingPatchInput } from './commerce.schemas.js';
import { blockerText, mapListing } from './commerce.views.js';

/** Owner-driven listing moves; anything else is refused before the DB guard sees it. */
export const OWNER_TRANSITIONS = {
  'submit-review': { to: 'review', from: ['draft', 'needs_info'], action: 'listing.submitted' },
  withdraw: { to: 'draft', from: ['review', 'rejected'], action: 'listing.withdrawn' },
  pause: { to: 'paused', from: ['active'], action: 'listing.paused', reason: '창작자가 판매를 잠시 멈춤' },
  resume: { to: 'active', from: ['paused'], action: 'listing.resumed' },
} as const satisfies Record<string, { to: string; from: readonly string[]; action: string; reason?: string }>;
export type OwnerTransition = keyof typeof OWNER_TRANSITIONS;

/** Paid instruction listings (COMR-01, COMR-03). */
@Injectable()
export class ListingsService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}

  /** Listing with what the product page needs; throws 404 when the actor may not see it. */
  async detailRow(tx: Tx, id: string) {
    const l = (await tx.query(
      `SELECT l.*, r.version, r.status AS release_status, c.slug, c.title, c.owner_id, s.display_name AS seller_name, s.business_type, s.legal_name, s.business_number, s.mail_order_number
         FROM listings l JOIN creation_releases r ON r.id = l.release_id JOIN creations c ON c.id = l.creation_id JOIN seller_public s ON s.id = l.seller_id
        WHERE l.id = $1`, [id])).rows[0];
    if (!l) throw notFound();
    return l;
  }

  ofCreation(actor: Actor, creationId: string) {
    return this.db.asActor(actor, async (tx) => {
      const c = await findCreation(tx, creationId);
      if (!c) throw notFound();
      const { rows } = await tx.query('SELECT l.*, r.version FROM listings l JOIN creation_releases r ON r.id = l.release_id WHERE l.creation_id = $1 ORDER BY l.created_at DESC', [creationId]);
      const owner = c.owner_id === actor.userId || isStaff(actor);
      const items = [];
      for (const r of rows) {
        const blockers = owner ? (await this.db.asService((s) => s.query('SELECT listing_blockers($1) AS b', [r.id]))).rows[0].b as string[] : [];
        items.push({ ...mapListing(r), version: r.version, blockers: blockers.map((b) => ({ code: b, text: blockerText(b) })) });
      }
      return { items };
    });
  }

  /** Product view: what the buyer gets — instructions only, never parts (PRD §7). */
  product(actor: Actor, id: string) {
    const cfg = this.config.commerce;
    return this.db.asActor(actor, async (tx) => {
      const l = await this.detailRow(tx, id);
      const files = (await this.db.asService((s) => s.query(
        `SELECT a.original_filename, i.format, i.page_count FROM instruction_assets i JOIN assets a ON a.id = i.asset_id WHERE i.release_id = $1 ORDER BY i.sort_order`, [l.release_id]))).rows;
      const bom = (await tx.query('SELECT count(*)::int AS lines, coalesce(sum(quantity), 0)::int AS pieces FROM part_requirements WHERE release_id = $1 AND NOT optional', [l.release_id])).rows[0];
      const owned = actor.userId ? (await tx.query('SELECT has_entitlement($1) AS ok', [l.release_id])).rows[0].ok : false;
      return {
        listing: mapListing(l),
        release: { id: l.release_id, version: l.version, status: l.release_status },
        creation: { id: l.creation_id, slug: l.slug, title: l.title },
        includes: { files: files.map((f) => ({ filename: f.original_filename, format: f.format, pages: f.page_count })), partsIncluded: false, bom },
        seller: { displayName: l.seller_name, businessType: l.business_type, legalName: l.legal_name, businessNumber: l.business_number, mailOrderNumber: l.mail_order_number },
        policy: { refundWindowDays: cfg.refundWindowDays, provider: cfg.provider },
        viewer: { owned, isSeller: l.owner_id === actor.userId },
      };
    });
  }

  async create(actor: User, b: ListingInput) {
    const l = await this.db.asActor(actor, async (tx) => {
      const seller = (await tx.query('SELECT id FROM seller_accounts WHERE user_id = $1', [actor.userId])).rows[0];
      if (!seller) throw new HttpError(422, 'no_seller_account', '먼저 판매자 정보를 등록해 주세요.');
      const rel = (await tx.query('SELECT r.id, r.creation_id, c.owner_id FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = $1', [b.releaseId])).rows[0];
      if (!rel || rel.owner_id !== actor.userId) throw notFound();
      const { rows } = await tx.query(
        `INSERT INTO listings (release_id, creation_id, seller_id, price_minor, territory, free_updates, support_note) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [rel.id, rel.creation_id, seller.id, b.priceMinor, b.territory, b.freeUpdates, b.supportNote]);
      await audit(tx, { actorId: actor.userId, action: 'listing.created', objectType: 'listing', objectId: rows[0].id, metadata: { releaseId: rel.id, priceMinor: b.priceMinor } });
      return rows[0];
    });
    return mapListing(l);
  }

  update(actor: User, id: string, b: ListingPatchInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE listings SET price_minor = coalesce($2, price_minor), territory = coalesce($3, territory), free_updates = coalesce($4, free_updates),
                support_note = coalesce($5, support_note) WHERE id = $1 RETURNING *`,
        [id, b.priceMinor ?? null, b.territory ?? null, b.freeUpdates ?? null, b.supportNote ?? null]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'listing.updated', objectType: 'listing', objectId: id, metadata: b });
      return mapListing(rows[0]);
    });
  }

  transition(actor: User, id: string, move: OwnerTransition) {
    const t: { to: string; from: readonly string[]; action: string; reason?: string } = OWNER_TRANSITIONS[move];
    return this.db.asActor(actor, async (tx) => {
      const cur = (await tx.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0];
      if (!cur) throw notFound();
      if (!t.from.includes(cur.status)) throw new HttpError(409, 'invalid_transition', '현재 상태에서는 할 수 없어요.');
      const { rows } = await tx.query('UPDATE listings SET status = $2, pause_reason = coalesce($3, pause_reason) WHERE id = $1 RETURNING *', [id, t.to, t.reason ?? null]);
      await audit(tx, { actorId: actor.userId, action: t.action, objectType: 'listing', objectId: id, metadata: { from: cur.status, to: t.to } });
      return mapListing(rows[0]);
    });
  }

  remove(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM listings WHERE id = $1', [id]);
      if (!rowCount) throw new HttpError(409, 'not_deletable', '초안이나 반려된 판매만 지울 수 있어요.');
      await audit(tx, { actorId: actor.userId, action: 'listing.deleted', objectType: 'listing', objectId: id });
      return { ok: true };
    });
  }
}
