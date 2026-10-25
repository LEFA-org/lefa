import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, isStaff, parse, requireRole, requireUser } from '../app.js';
import { audit, auditDetached } from '../audit.js';
import { applyEvent } from '../commerce/payments.js';
import { newRef, type ProviderEvent, sandboxEvent, sign, SIGNATURE_HEADER, verify } from '../commerce/provider.js';
import type { Actor, Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import { findCreation, mediaUrl } from '../shared/common.js';
import { type Release } from '../builds/access.js';

const IdParam = z.object({ id: z.uuid() });
const PeriodQuery = z.object({ period: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/) });
const Onboarding = z.object({
  displayName: z.string().trim().min(1).max(60),
  businessType: z.enum(['individual', 'business']),
  legalName: z.string().trim().min(1).max(100),
  businessNumber: z.string().regex(/^[0-9]{3}-[0-9]{2}-[0-9]{5}$/).nullable().default(null),
  mailOrderNumber: z.string().trim().max(40).nullable().default(null),
  /** Last four digits only; the full account lives with the PG's settlement onboarding. */
  accountLast4: z.string().regex(/^[0-9]{4}$/),
  termsVersion: z.string().min(1).max(20),
  agree: z.literal(true),
});
const GrantBody = z.object({
  scopes: z.array(z.enum(['paid_instruction_sales', 'promotion', 'physical_kit_sales'])).min(1),
  territory: z.string().regex(/^(GLOBAL|[A-Z]{2})(,[A-Z]{2})*$/).default('KR'),
  endsAt: z.iso.datetime().nullable().default(null),
  agreementVersion: z.string().min(1).max(20),
  agree: z.literal(true),
});
const ListingBody = z.object({
  releaseId: z.uuid(),
  priceMinor: z.number().int().min(100).max(10000000),
  territory: z.string().regex(/^[A-Z]{2}(,[A-Z]{2})*$/).default('KR'),
  freeUpdates: z.boolean().default(true),
  supportNote: z.string().trim().max(1000).default(''),
});
const ListingPatch = ListingBody.omit({ releaseId: true }).partial();
const CheckoutBody = z.object({
  listingId: z.uuid(),
  /** What the buyer saw and accepted before paying (stored on the order). */
  acknowledgements: z.object({ partsNotIncluded: z.literal(true), digitalContent: z.literal(true), terms: z.literal(true) }),
});
const RefundBody = z.object({ reason: z.string().trim().min(2).max(1000) });
const SimulateBody = z.object({ outcome: z.enum(['succeeded', 'failed']) });
const SellerReview = z.object({ verificationState: z.enum(['verified', 'rejected', 'suspended', 'pending']), note: z.string().trim().min(1).max(2000) });
const ListingReview = z.object({ decision: z.enum(['approve', 'needs_info', 'reject', 'pause', 'remove']), note: z.string().trim().min(1).max(2000) });
const RefundReview = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().min(1).max(2000) });
const PayoutPatch = z.object({ status: z.enum(['approved', 'paid', 'held']), reference: z.string().trim().max(100).optional(), holdReason: z.string().trim().max(500).optional() });
const ListQuery = z.object({ status: z.string().max(30).optional() });

export const TERMS_VERSION = '2026-10-draft';
export const LICENSE_VERSION = '2026-10-draft';

const price = (minor: number | string, currency = 'KRW') => ({ status: 'confirmed' as const, amount: Number(minor), currency });

export function mapListing(r: Record<string, any>) {
  return {
    id: r.id, releaseId: r.release_id, creationId: r.creation_id, sellerId: r.seller_id, kind: r.kind,
    price: price(r.price_minor, r.currency), territory: r.territory, freeUpdates: r.free_updates, supportNote: r.support_note,
    status: r.status, reviewNote: r.review_note, pauseReason: r.pause_reason, activatedAt: r.activated_at, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

const mapSeller = (s: Record<string, any>) => ({
  id: s.id, displayName: s.display_name, businessType: s.business_type, legalName: s.legal_name, businessNumber: s.business_number,
  mailOrderNumber: s.mail_order_number, settlementRef: s.settlement_ref, termsVersion: s.terms_version, agreedAt: s.agreed_at,
  verificationState: s.verification_state, reviewNote: s.review_note, reviewedAt: s.reviewed_at,
});

const BLOCKER_LABEL: Record<string, string> = {
  seller_not_verified: '판매자 확인 전', release_not_published: '릴리즈가 공개되지 않음', creation_not_active: '작품이 공개 상태가 아님',
};
export const blockerText = (b: string) => BLOCKER_LABEL[b] ?? (b.startsWith('rights:') ? `${b.slice(7)} 유료 판매 권리 승인 없음` : b.startsWith('license:') ? `${b.slice(8)} 판매 이용허락 없음` : b);

export async function commerceRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, config } = ctx;
  const cfg = config.commerce;
  const requireCommerce = () => {
    if (cfg.provider === 'disabled') throw new HttpError(503, 'commerce_disabled', '결제 기능이 아직 열리지 않았어요. (결제대행 계약·법무 검토 전)');
  };

  /** Sandbox stand-in for the PG's server-to-server call: same signed webhook path as production. */
  const deliver = async (ev: ProviderEvent) => {
    const body = JSON.stringify(ev);
    const res = await app.inject({ method: 'POST', url: '/api/v1/payments/webhook', headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: sign(cfg.webhookSecret, body) }, payload: body });
    if (res.statusCode !== 200) throw new HttpError(502, 'provider_error', '결제대행사 응답을 처리하지 못했어요.');
    return res.json() as { duplicate: boolean; outcome: string };
  };

  // ------------------------------------------------------------- seller onboarding (COMR-02)
  app.get('/sellers/me', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const s = (await tx.query('SELECT * FROM seller_accounts WHERE user_id = $1', [actor.userId])).rows[0];
      return { seller: s ? mapSeller(s) : null, termsVersion: TERMS_VERSION };
    });
  });

  app.post('/sellers/onboarding', async (req) => {
    const actor = requireRole(req, 'creator');
    const b = parse(Onboarding, req.body);
    if (b.termsVersion !== TERMS_VERSION) throw new HttpError(409, 'terms_changed', '판매자 약관이 바뀌었어요. 새 약관을 확인해 주세요.');
    if (b.businessType === 'business' && !b.businessNumber) throw new HttpError(400, 'bad_request', '사업자는 사업자등록번호가 필요해요.');
    return db.asActor(actor, async (tx) => {
      const ref = `sandbox:acct_****${b.accountLast4}`;
      const { rows } = await tx.query(
        `INSERT INTO seller_accounts (user_id, display_name, business_type, legal_name, business_number, mail_order_number, settlement_ref, terms_version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, business_type = EXCLUDED.business_type,
           legal_name = EXCLUDED.legal_name, business_number = EXCLUDED.business_number, mail_order_number = EXCLUDED.mail_order_number,
           settlement_ref = EXCLUDED.settlement_ref, terms_version = EXCLUDED.terms_version, agreed_at = now()
         RETURNING *`,
        [actor.userId, b.displayName, b.businessType, b.legalName, b.businessNumber, b.mailOrderNumber, ref, b.termsVersion]);
      await audit(tx, { actorId: actor.userId, action: 'seller.onboarded', objectType: 'seller_account', objectId: rows[0].id, metadata: { businessType: b.businessType, termsVersion: b.termsVersion } });
      return { seller: mapSeller(rows[0]) };
    });
  });

  // ------------------------------------------------------------- creator license grant
  app.get('/creations/:id/license-grants', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM creator_license_grants WHERE creation_id = $1 ORDER BY created_at DESC', [id]);
      return {
        agreementVersion: LICENSE_VERSION,
        items: rows.map((g) => ({ id: g.id, scopes: g.scopes, territory: g.territory, beginsAt: g.begins_at, endsAt: g.ends_at, endedAt: g.ended_at, agreementVersion: g.agreement_version, createdAt: g.created_at })),
      };
    });
  });

  app.post('/creations/:id/license-grants', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(GrantBody, req.body);
    if (b.agreementVersion !== LICENSE_VERSION) throw new HttpError(409, 'terms_changed', '이용허락 조건이 바뀌었어요. 다시 확인해 주세요.');
    const g = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        'INSERT INTO creator_license_grants (creation_id, granted_by, scopes, territory, ends_at, agreement_version) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
        [id, actor.userId, b.scopes, b.territory, b.endsAt, b.agreementVersion]);
      await audit(tx, { actorId: actor.userId, action: 'license.granted', objectType: 'creation', objectId: id, metadata: { scopes: b.scopes, territory: b.territory, endsAt: b.endsAt } });
      return rows[0];
    });
    return reply.status(201).send({ id: g.id, scopes: g.scopes, territory: g.territory, endsAt: g.ends_at });
  });

  app.post('/license-grants/:id/end', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('UPDATE creator_license_grants SET ended_at = now() WHERE id = $1 AND ended_at IS NULL RETURNING creation_id', [id]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'license.ended', objectType: 'creation', objectId: rows[0].creation_id });
      return { ok: true };
    });
  });

  // ------------------------------------------------------------- listings (COMR-01, COMR-03)
  const listingDetail = async (tx: Tx, id: string) => {
    const l = (await tx.query(
      `SELECT l.*, r.version, r.status AS release_status, c.slug, c.title, c.owner_id, s.display_name AS seller_name, s.business_type, s.legal_name, s.business_number, s.mail_order_number
         FROM listings l JOIN creation_releases r ON r.id = l.release_id JOIN creations c ON c.id = l.creation_id JOIN seller_public s ON s.id = l.seller_id
        WHERE l.id = $1`, [id])).rows[0];
    if (!l) throw notFound();
    return l;
  };

  app.get('/creations/:id/listings', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const c = await findCreation(tx, id);
      if (!c) throw notFound();
      const { rows } = await tx.query('SELECT l.*, r.version FROM listings l JOIN creation_releases r ON r.id = l.release_id WHERE l.creation_id = $1 ORDER BY l.created_at DESC', [id]);
      const owner = c.owner_id === req.actor.userId || isStaff(req.actor);
      const items = [];
      for (const r of rows) {
        const blockers = owner ? (await db.asService((s) => s.query('SELECT listing_blockers($1) AS b', [r.id]))).rows[0].b as string[] : [];
        items.push({ ...mapListing(r), version: r.version, blockers: blockers.map((b) => ({ code: b, text: blockerText(b) })) });
      }
      return { items };
    });
  });

  /** Product view: what the buyer gets — instructions only, never parts (PRD §7). */
  app.get('/listings/:id', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const l = await listingDetail(tx, id);
      const files = (await db.asService((s) => s.query(
        `SELECT a.original_filename, i.format, i.page_count FROM instruction_assets i JOIN assets a ON a.id = i.asset_id WHERE i.release_id = $1 ORDER BY i.sort_order`, [l.release_id]))).rows;
      const bom = (await tx.query('SELECT count(*)::int AS lines, coalesce(sum(quantity), 0)::int AS pieces FROM part_requirements WHERE release_id = $1 AND NOT optional', [l.release_id])).rows[0];
      const owned = req.actor.userId ? (await tx.query('SELECT has_entitlement($1) AS ok', [l.release_id])).rows[0].ok : false;
      return {
        listing: mapListing(l),
        release: { id: l.release_id, version: l.version, status: l.release_status },
        creation: { id: l.creation_id, slug: l.slug, title: l.title },
        includes: { files: files.map((f) => ({ filename: f.original_filename, format: f.format, pages: f.page_count })), partsIncluded: false, bom },
        seller: { displayName: l.seller_name, businessType: l.business_type, legalName: l.legal_name, businessNumber: l.business_number, mailOrderNumber: l.mail_order_number },
        policy: { refundWindowDays: cfg.refundWindowDays, provider: cfg.provider },
        viewer: { owned, isSeller: l.owner_id === req.actor.userId },
      };
    });
  });

  app.post('/listings', async (req, reply) => {
    const actor = requireRole(req, 'creator');
    const b = parse(ListingBody, req.body);
    const l = await db.asActor(actor, async (tx) => {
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
    return reply.status(201).send(mapListing(l));
  });

  app.patch('/listings/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(ListingPatch, req.body);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE listings SET price_minor = coalesce($2, price_minor), territory = coalesce($3, territory), free_updates = coalesce($4, free_updates),
                support_note = coalesce($5, support_note) WHERE id = $1 RETURNING *`,
        [id, b.priceMinor ?? null, b.territory ?? null, b.freeUpdates ?? null, b.supportNote ?? null]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'listing.updated', objectType: 'listing', objectId: id, metadata: b });
      return mapListing(rows[0]);
    });
  });

  const ownerTransition = (path: string, to: string, from: string[], action: string, reason?: string) =>
    app.post(`/listings/:id/${path}`, async (req) => {
      const actor = requireUser(req);
      const { id } = parse(IdParam, req.params);
      return db.asActor(actor, async (tx) => {
        const cur = (await tx.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0];
        if (!cur) throw notFound();
        if (!from.includes(cur.status)) throw new HttpError(409, 'invalid_transition', '현재 상태에서는 할 수 없어요.');
        const { rows } = await tx.query('UPDATE listings SET status = $2, pause_reason = coalesce($3, pause_reason) WHERE id = $1 RETURNING *', [id, to, reason ?? null]);
        await audit(tx, { actorId: actor.userId, action, objectType: 'listing', objectId: id, metadata: { from: cur.status, to } });
        return mapListing(rows[0]);
      });
    });
  ownerTransition('submit-review', 'review', ['draft', 'needs_info'], 'listing.submitted');
  ownerTransition('withdraw', 'draft', ['review', 'rejected'], 'listing.withdrawn');
  ownerTransition('pause', 'paused', ['active'], 'listing.paused', '창작자가 판매를 잠시 멈춤');
  ownerTransition('resume', 'active', ['paused'], 'listing.resumed');

  app.delete('/listings/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM listings WHERE id = $1', [id]);
      if (!rowCount) throw new HttpError(409, 'not_deletable', '초안이나 반려된 판매만 지울 수 있어요.');
      await audit(tx, { actorId: actor.userId, action: 'listing.deleted', objectType: 'listing', objectId: id });
      return { ok: true };
    });
  });

  // ------------------------------------------------------------- checkout (COMR-04): server recalculates everything
  app.post('/checkout/sessions', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    requireCommerce();
    const actor = requireUser(req);
    const b = parse(CheckoutBody, req.body);
    const order = await db.asActor(actor, async (tx) => {
      const l = await listingDetail(tx, b.listingId);
      if (l.status !== 'active') throw new HttpError(409, 'listing_unavailable', '지금은 판매하지 않는 설명서예요.');
      const blockers = (await db.asService((s) => s.query('SELECT listing_blockers($1) AS b', [l.id]))).rows[0].b as string[];
      if (blockers.length) {
        await db.asService((s) => s.query('SELECT pause_invalid_listings($1)', [l.creation_id]));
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
    return reply.status(201).send({ order: { id: order.id, state: order.state }, payment: { provider: cfg.provider, url: `/pay/sandbox/${order.id}` } });
  });

  /** Sandbox payment page outcome. Only reachable with the sandbox provider; real PGs call the webhook themselves. */
  app.post('/payments/sandbox/:id/simulate', async (req) => {
    requireCommerce();
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { outcome } = parse(SimulateBody, req.body);
    const o = await db.asActor(actor, async (tx) => (await tx.query('SELECT * FROM orders WHERE id = $1 AND buyer_id = $2', [id, actor.userId])).rows[0]);
    if (!o) throw notFound();
    if (o.state !== 'pending_payment') throw new HttpError(409, 'not_pending', '이미 처리된 결제예요.');
    const r = await deliver(sandboxEvent(outcome === 'succeeded' ? 'payment.succeeded' : 'payment.failed',
      { providerRef: o.provider_ref, orderId: o.id, amount: Number(o.gross_amount), currency: o.currency }));
    return { outcome: r.outcome };
  });

  // Provider webhook: raw body for signature verification, no session, idempotent on event id.
  await app.register(async (hook) => {
    hook.removeContentTypeParser('application/json');
    hook.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: 64 * 1024 }, (_r, body, done) => done(null, body));
    hook.post('/payments/webhook', async (req, reply) => {
      const raw = String(req.body ?? '');
      if (cfg.provider === 'disabled' || !verify(cfg.webhookSecret, raw, req.headers[SIGNATURE_HEADER] as string | undefined)) {
        await auditDetached(db, { actorId: null, action: 'payment.webhook_rejected', objectType: 'payment_event', metadata: { reason: 'signature', bytes: raw.length } });
        return reply.status(400).send({ error: { code: 'bad_signature', message: 'invalid signature' } });
      }
      const ev = EventSchema.safeParse(JSON.parse(raw));
      if (!ev.success) return reply.status(400).send({ error: { code: 'bad_event', message: 'invalid event' } });
      return db.asService((tx) => applyEvent(tx, cfg, cfg.provider, ev.data as ProviderEvent));
    });
  });

  // ------------------------------------------------------------- orders, refunds (COMR-06)
  const refundEligibility = async (tx: Tx, o: Record<string, any>) => {
    if (o.state !== 'fulfilled' && !(o.state === 'paid' && o.hold_reason === 'out_of_stock')) return { allowed: false, selfService: false, reason: '완료된 결제만 환불을 요청할 수 있어요.' };
    if ((await tx.query('SELECT 1 FROM order_lines WHERE order_id = $1 AND kit_sku_id IS NOT NULL', [o.id])).rows[0]) {
      // Physical goods: always reviewed (return shipment, missing/damaged parts) — never automatic.
      return { allowed: true, selfService: false, reason: o.hold_reason === 'out_of_stock' ? '재고 부족으로 보내지 못한 주문이라 운영팀이 바로 환불해요.' : '실물 키트는 반품·상태 확인 뒤 운영팀이 처리해요. 누락·파손은 ‘키트 문제 접수’가 더 빨라요.' };
    }
    // Remedy: if LEFA can no longer distribute what was bought (rights revoked, release taken down), refund right away.
    const stopped = (await db.asService((s) => s.query(
      `SELECT bool_or(NOT creation_has_scope(r.creation_id, 'instructions_distribution') OR r.status = 'removed') AS stopped
         FROM order_lines l JOIN creation_releases r ON r.id = l.release_id WHERE l.order_id = $1`, [o.id]))).rows[0].stopped;
    if (stopped) return { allowed: true, selfService: true, reason: '권리 문제로 배포가 중단된 설명서라 바로 환불돼요.' };
    const opened = (await tx.query(
      `SELECT count(*)::int AS n FROM download_events d JOIN entitlements e ON e.id = d.entitlement_id JOIN order_lines l ON l.id = e.order_line_id
        WHERE l.order_id = $1`, [o.id])).rows[0].n;
    const withinWindow = Date.now() - new Date(o.paid_at).getTime() <= cfg.refundWindowDays * 86400_000;
    if (withinWindow && opened === 0) return { allowed: true, selfService: true, reason: `구매 후 ${cfg.refundWindowDays}일 안이고 설명서를 열지 않아 바로 환불돼요.` };
    return { allowed: true, selfService: false, reason: opened ? '설명서를 이미 열어 본 디지털 콘텐츠라 운영팀 검토 후 처리돼요.' : `구매 후 ${cfg.refundWindowDays}일이 지나 운영팀 검토 후 처리돼요.` };
  };

  const orderDetail = async (tx: Tx, id: string, actor: Actor) => {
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
      refund: await refundEligibility(tx, o),
    };
  };

  app.get('/orders/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, (tx) => orderDetail(tx, id, actor));
  });

  app.get('/me/orders', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT o.*, (SELECT c.title FROM order_lines l JOIN creation_releases r ON r.id = l.release_id JOIN creations c ON c.id = r.creation_id WHERE l.order_id = o.id LIMIT 1) AS title
           FROM orders o WHERE o.buyer_id = $1 ORDER BY o.created_at DESC LIMIT 100`, [actor.userId]);
      return { items: rows.map((o) => ({ id: o.id, state: o.state, amount: price(o.gross_amount, o.currency), title: o.title, createdAt: o.created_at })) };
    });
  });

  app.post('/orders/:id/cancel', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query("UPDATE orders SET state = 'cancelled' WHERE id = $1 AND buyer_id = $2 AND state IN ('created', 'pending_payment') RETURNING id", [id, actor.userId]);
      if (!rows[0]) throw new HttpError(409, 'not_cancellable', '결제 전 주문만 취소할 수 있어요.');
      await db.asService((s) => s.query("UPDATE kit_shipments SET state = 'cancelled' WHERE order_id = $1 AND state = 'preparing'", [id]));
      await audit(tx, { actorId: actor.userId, action: 'order.cancelled', objectType: 'order', objectId: id });
      return orderDetail(tx, id, actor);
    });
  });

  /** Refund policy (draft, pending legal review): unopened within the window → automatic; otherwise staff review. */
  const approveRefund = async (tx: Tx, refundId: string, actorId: string | null, note: string, auto: boolean) => {
    const ref = newRef('sbx_ref');
    await tx.query(
      "UPDATE refunds SET state = 'approved', provider_ref = $2, decided_by = $3, decision_note = $4, auto_approved = $5 WHERE id = $1",
      [refundId, ref, actorId, note, auto]);
    return ref;
  };

  const sendRefund = async (refundId: string, refundRef: string) => {
    const r = await db.asService(async (tx) => (await tx.query(
      'SELECT f.amount_minor, o.provider_ref, o.currency FROM refunds f JOIN orders o ON o.id = f.order_id WHERE f.id = $1', [refundId])).rows[0]);
    return deliver(sandboxEvent('refund.succeeded', { providerRef: r.provider_ref, refundRef, amount: Number(r.amount_minor), currency: r.currency }));
  };

  app.post('/orders/:id/refund-request', async (req, reply) => {
    requireCommerce();
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { reason } = parse(RefundBody, req.body);
    const result = await db.asActor(actor, async (tx) => {
      const o = (await tx.query('SELECT * FROM orders WHERE id = $1 AND buyer_id = $2', [id, actor.userId])).rows[0];
      if (!o) throw notFound();
      const elig = await refundEligibility(tx, o);
      if (!elig.allowed) throw new HttpError(409, 'not_refundable', elig.reason);
      if ((await tx.query("SELECT 1 FROM refunds WHERE order_id = $1 AND state IN ('requested', 'approved')", [id])).rows[0]) {
        throw new HttpError(409, 'refund_pending', '이미 처리 중인 환불 요청이 있어요.');
      }
      const { rows } = await tx.query('INSERT INTO refunds (order_id, requested_by, reason, amount_minor) VALUES ($1, $2, $3, $4) RETURNING id', [id, actor.userId, reason, o.gross_amount]);
      await audit(tx, { actorId: actor.userId, action: 'refund.requested', objectType: 'order', objectId: id, metadata: { selfService: elig.selfService } });
      return { refundId: rows[0].id as string, selfService: elig.selfService };
    });
    if (result.selfService) {
      const ref = await db.asService((tx) => approveRefund(tx, result.refundId, null, '자동 승인: 기간 내 미열람', true));
      await sendRefund(result.refundId, ref);
    }
    return reply.status(201).send(await db.asActor(actor, (tx) => orderDetail(tx, id, actor)));
  });

  // ------------------------------------------------------------- library (COMR-05)
  app.get('/me/library', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT e.*, l.order_id, (SELECT count(*)::int FROM download_events d WHERE d.entitlement_id = e.id) AS downloads,
                (SELECT max(created_at) FROM download_events d WHERE d.entitlement_id = e.id) AS last_download
           FROM entitlements e LEFT JOIN order_lines l ON l.id = e.order_line_id
          WHERE e.buyer_id = $1 ORDER BY e.granted_at DESC`, [actor.userId]);
      // Release/creation facts via the service path: access to the item is the entitlement itself.
      const meta = new Map((await db.asService((s) => s.query(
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
  });

  // ------------------------------------------------------------- creator sales view (COMR-08)
  app.get('/studio/sales', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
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
  });

  // ------------------------------------------------------------- staff: sellers, listings, refunds, settlement
  app.get('/admin/sellers', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { status } = parse(ListQuery, req.query);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT s.*, pp.handle FROM seller_accounts s JOIN public_profiles pp ON pp.user_id = s.user_id
          ${status ? 'WHERE s.verification_state = $1' : ''} ORDER BY s.updated_at DESC LIMIT 200`, status ? [status] : []);
      return { items: rows.map((s) => ({ ...mapSeller(s), handle: s.handle })) };
    });
  });

  app.patch('/admin/sellers/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const b = parse(SellerReview, req.body);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('UPDATE seller_accounts SET verification_state = $2, review_note = $3 WHERE id = $1 RETURNING *', [id, b.verificationState, b.note]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'seller.reviewed', objectType: 'seller_account', objectId: id, metadata: b });
      if (b.verificationState !== 'verified') await tx.query('SELECT pause_invalid_listings()');
      return mapSeller(rows[0]);
    });
  });

  app.get('/admin/listings', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { status } = parse(ListQuery, req.query);
    return db.asActor(actor, async (tx) => {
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
  });

  app.patch('/admin/listings/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const b = parse(ListingReview, req.body);
    const to = { approve: 'active', needs_info: 'needs_info', reject: 'rejected', pause: 'paused', remove: 'removed' }[b.decision];
    return db.asActor(actor, async (tx) => {
      // Activation re-checks every requirement inside this update (listings_guard); failure leaves the status as it was.
      const { rows } = await tx.query(
        `UPDATE listings SET status = $2, review_note = $3, pause_reason = CASE WHEN $2 = 'paused' THEN $3 ELSE pause_reason END WHERE id = $1 RETURNING *`,
        [id, to, b.note]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'listing.reviewed', objectType: 'listing', objectId: id, metadata: { decision: b.decision, note: b.note } });
      return mapListing(rows[0]);
    });
  });

  /** Time-based expiry sweep (also run hourly by the server). */
  app.post('/admin/listings/recheck', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const paused = await db.asService(async (tx) => (await tx.query('SELECT pause_invalid_listings() AS n')).rows[0].n as number);
    await auditDetached(db, { actorId: actor.userId, action: 'listing.recheck', objectType: 'listing', metadata: { paused } });
    return { paused };
  });

  app.get('/admin/orders', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { status } = parse(ListQuery, req.query);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT o.*, pp.handle AS buyer_handle FROM orders o JOIN public_profiles pp ON pp.user_id = o.buyer_id
          ${status === 'hold' ? 'WHERE o.hold_reason IS NOT NULL' : status ? 'WHERE o.state = $1' : ''} ORDER BY o.created_at DESC LIMIT 200`,
        status && status !== 'hold' ? [status] : []);
      return { items: rows.map((o) => ({ id: o.id, state: o.state, amount: price(o.gross_amount), holdReason: o.hold_reason, buyer: o.buyer_handle, providerRef: o.provider_ref, createdAt: o.created_at, paidAt: o.paid_at })) };
    });
  });

  app.get('/admin/refunds', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { status } = parse(ListQuery, req.query);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT f.*, o.paid_at, o.gross_amount, pp.handle AS buyer_handle,
                (SELECT count(*)::int FROM download_events d JOIN entitlements e ON e.id = d.entitlement_id JOIN order_lines l ON l.id = e.order_line_id WHERE l.order_id = o.id) AS opened
           FROM refunds f JOIN orders o ON o.id = f.order_id JOIN public_profiles pp ON pp.user_id = o.buyer_id
          WHERE f.state = $1 ORDER BY f.created_at LIMIT 200`, [status ?? 'requested']);
      return { items: rows.map((f) => ({ id: f.id, orderId: f.order_id, state: f.state, reason: f.reason, amount: price(f.amount_minor), buyer: f.buyer_handle, paidAt: f.paid_at, opened: f.opened, autoApproved: f.auto_approved, createdAt: f.created_at })) };
    });
  });

  app.patch('/admin/refunds/:id', async (req) => {
    requireCommerce();
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const b = parse(RefundReview, req.body);
    const ref = await db.asActor(actor, async (tx) => {
      const f = (await tx.query('SELECT * FROM refunds WHERE id = $1', [id])).rows[0];
      if (!f) throw notFound();
      if (f.state !== 'requested') throw new HttpError(409, 'already_decided', '이미 처리된 요청이에요.');
      await audit(tx, { actorId: actor.userId, action: `refund.${b.decision}d`, objectType: 'order', objectId: f.order_id, metadata: { refundId: id, note: b.note } });
      if (b.decision === 'reject') {
        await tx.query("UPDATE refunds SET state = 'rejected', decided_by = $2, decision_note = $3 WHERE id = $1", [id, actor.userId, b.note]);
        return null;
      }
      return approveRefund(tx, id, actor.userId, b.note, false);
    });
    if (ref) await sendRefund(id, ref);
    return db.asActor(actor, async (tx) => (await tx.query('SELECT id, state, decision_note FROM refunds WHERE id = $1', [id])).rows[0]);
  });

  /** Provider-side money vs ledger, per order, for one month (UTC). Any difference holds the seller's payout. */
  const reconcile = async (tx: Tx, period: string) => {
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
  };

  app.get('/admin/reconciliation', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { period } = parse(PeriodQuery, req.query);
    return db.asActor(actor, (tx) => reconcile(tx, period));
  });

  app.post('/admin/payouts/generate', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { period } = parse(PeriodQuery, req.body);
    return db.asActor(actor, async (tx) => {
      const rec = await reconcile(tx, period);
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
      return { reconciliation: rec, payouts: await listPayouts(tx, period) };
    });
  });

  const listPayouts = async (tx: Tx, period: string) => (await tx.query(
    `SELECT p.*, s.display_name FROM payouts p JOIN seller_accounts s ON s.id = p.seller_id WHERE p.period = $1 ORDER BY s.display_name`, [period])).rows
    .map((p) => ({ id: p.id, seller: p.display_name, period: p.period, amount: price(p.amount_minor), entries: p.entry_count, status: p.status, holdReason: p.hold_reason, reference: p.reference, paidAt: p.paid_at }));

  app.get('/admin/payouts', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { period } = parse(PeriodQuery, req.query);
    return db.asActor(actor, async (tx) => ({ items: await listPayouts(tx, period) }));
  });

  app.patch('/admin/payouts/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const b = parse(PayoutPatch, req.body);
    return db.asActor(actor, async (tx) => {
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
  });
}

const EventSchema = z.object({
  id: z.string().min(1).max(100),
  type: z.enum(['payment.succeeded', 'payment.failed', 'refund.succeeded', 'refund.failed', 'payment.chargeback']),
  created: z.number().int(),
  data: z.object({
    providerRef: z.string().min(1).max(100), orderId: z.string().optional(), amount: z.number().int(),
    currency: z.string().length(3), refundRef: z.string().max(100).optional(),
  }),
});

