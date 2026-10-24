import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sandboxEvent, sign, SIGNATURE_HEADER, type ProviderEvent } from '../src/commerce/provider.js';
import { LICENSE_VERSION, TERMS_VERSION } from '../src/routes/commerce.js';
import { guest, makeApp, newCreation, PDF_CLEAN, publish, seedCatalog, signup, sql, upload, uploadInstructions, type Client } from './helpers.js';

// PRD S5 §11 gates, against the sandbox provider.
let app: FastifyInstance;
let creator: Client, mod: Client, buyer: Client, buyer2: Client;
const SECRET = 'dev-only-pg-webhook-secret';
const ACK = { partsNotIncluded: true, digitalContent: true, terms: true };
const PAID = { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: true, physical_kit: false };

const webhook = (ev: ProviderEvent, secret = SECRET) => {
  const body = JSON.stringify(ev);
  return app.inject({ method: 'POST', url: '/api/v1/payments/webhook', headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: sign(secret, body) }, payload: body });
};

async function onboard(c: Client, verify = true) {
  const r = await c.req('POST', '/api/v1/sellers/onboarding', { displayName: '앨리스 브릭', businessType: 'individual', legalName: '김앨리스', accountLast4: '1234', termsVersion: TERMS_VERSION, agree: true });
  expect(r.statusCode).toBe(200);
  if (verify) expect((await mod.req('PATCH', `/api/v1/admin/sellers/${r.json().seller.id}`, { verificationState: 'verified', note: '신원 확인 (샌드박스)' })).statusCode).toBe(200);
  return r.json().seller.id as string;
}

async function rights(creationId: string, extra: object = {}) {
  const r = await creator.req('POST', `/api/v1/rights/${creationId}`, { rightsType: 'original', scope: PAID, territory: 'KR', declaration: '오리지널', ...extra });
  await creator.req('PATCH', `/api/v1/rights/record/${r.json().id}`, { reviewState: 'submitted' });
  expect((await mod.req('PATCH', `/api/v1/admin/reviews/rights/${r.json().id}`, { reviewState: 'approved', note: '확인' })).statusCode).toBe(200);
  return r.json().id as string;
}

/** Creation with an unpublished release, a draft listing on it, and the release then published (paywalled). */
async function paidWork(opts: { rights?: object; license?: boolean; title?: string } = {}) {
  const c = await newCreation(creator, opts.title ?? '유료 설명서 작품');
  await publish(creator, c.id);
  const rightsId = await rights(c.id, opts.rights);
  if (opts.license !== false) {
    expect((await creator.req('POST', `/api/v1/creations/${c.id}/license-grants`, { scopes: ['paid_instruction_sales'], agreementVersion: LICENSE_VERSION, agree: true })).statusCode).toBe(201);
  }
  const rel = (await creator.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' })).json();
  await creator.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadInstructions(creator), kind: 'instructions' });
  await creator.req('PUT', `/api/v1/releases/${rel.id}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: 2 }] });
  const listing = await creator.req('POST', '/api/v1/listings', { releaseId: rel.id, priceMinor: 5000 });
  expect(listing.statusCode).toBe(201);
  await creator.req('POST', `/api/v1/releases/${rel.id}/submit-review`, {});
  expect((await mod.req('PATCH', `/api/v1/admin/reviews/releases/${rel.id}`, { status: 'published', note: 'ok' })).statusCode).toBe(200);
  return { creation: c, releaseId: rel.id as string, listingId: listing.json().id as string, rightsId };
}

async function activate(listingId: string) {
  await creator.req('POST', `/api/v1/listings/${listingId}/submit-review`, {});
  return mod.req('PATCH', `/api/v1/admin/listings/${listingId}`, { decision: 'approve', note: '오리지널, 증빙 확인' });
}

async function buy(c: Client, listingId: string) {
  const s = await c.req('POST', '/api/v1/checkout/sessions', { listingId, acknowledgements: ACK });
  expect(s.statusCode).toBe(201);
  const orderId = s.json().order.id as string;
  const ref = (await sql.query('SELECT provider_ref, gross_amount FROM orders WHERE id = $1', [orderId])).rows[0];
  return { orderId, providerRef: ref.provider_ref as string, amount: Number(ref.gross_amount) };
}

beforeAll(async () => {
  app = await makeApp();
  creator = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
  buyer = await signup(app);
  buyer2 = await signup(app);
  await seedCatalog();
  await onboard(creator);
});
afterAll(async () => { await app.close(); });

describe('rights review gates activation (COMR-01, §11)', () => {
  it('third-party IP without evidence, missing license or unverified seller cannot go on sale', async () => {
    const noEvidence = await paidWork({ rights: { rightsType: 'third_party_ip', ipHolder: '어느 영화사' } });
    let r = await activate(noEvidence.listingId);
    expect(r.statusCode).toBe(422);
    expect(r.json().error.message).toContain('rights:KR');
    expect((await sql.query('SELECT status FROM listings WHERE id = $1', [noEvidence.listingId])).rows[0].status).toBe('review');

    const ev = await upload(creator, PDF_CLEAN, { filename: 'license.pdf', mime: 'application/pdf', purpose: 'rights_evidence' });
    const withEvidence = await paidWork({ rights: { rightsType: 'licensed', ipHolder: '권리사', evidenceAssetId: ev.assetId } });
    expect((await activate(withEvidence.listingId)).statusCode).toBe(200);

    const noLicense = await paidWork({ license: false });
    r = await activate(noLicense.listingId);
    expect(r.json().error.message).toContain('license:KR');
  });

  it('a listing can only be put on a release that was never free; reviewed terms are locked', async () => {
    const c = await newCreation(creator, '이미 무료');
    await publish(creator, c.id);
    await rights(c.id);
    const rel = (await creator.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' })).json();
    await creator.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadInstructions(creator), kind: 'instructions' });
    await creator.req('PUT', `/api/v1/releases/${rel.id}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: 1 }] });
    await creator.req('POST', `/api/v1/releases/${rel.id}/submit-review`, {});
    await mod.req('PATCH', `/api/v1/admin/reviews/releases/${rel.id}`, { status: 'published', note: 'free' });
    const r = await creator.req('POST', '/api/v1/listings', { releaseId: rel.id, priceMinor: 3000 });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.message).toContain('무료로 공개하지 않은');

    const w = await paidWork({ title: '조건 잠금' });
    await activate(w.listingId);
    expect((await creator.req('PATCH', `/api/v1/listings/${w.listingId}`, { priceMinor: 100 })).statusCode).toBe(403);
  });
});

describe('payments: idempotent webhooks, entitlements, ledger (COMR-04, COMR-05, §11)', () => {
  let work: Awaited<ReturnType<typeof paidWork>>;
  beforeAll(async () => {
    work = await paidWork({ title: '결제 테스트' });
    expect((await activate(work.listingId)).statusCode).toBe(200);
  });

  it('instructions are paywalled; the BOM and sidebar price stay public', async () => {
    const d = (await guest(app).req('GET', `/api/v1/creations/${work.creation.slug}`)).json();
    expect(d.build).toMatchObject({ paid: true, entitled: false, available: true, listing: { price: { status: 'confirmed', amount: 5000 } } });
    expect(d.pricing.instructions).toMatchObject({ status: 'confirmed', amount: 5000 });
    const rel = (await buyer.req('GET', `/api/v1/releases/${work.releaseId}`)).json();
    expect(rel.permissions.downloadInstructions).toBe(false);
    expect(rel.bom.rows).toHaveLength(1);
    const file = `/api/v1/releases/${work.releaseId}/instructions/${(await sql.query('SELECT id FROM instruction_assets WHERE release_id = $1', [work.releaseId])).rows[0].id}/file`;
    expect((await buyer.req('GET', file)).statusCode).toBe(402);
    expect((await buyer.req('POST', '/api/v1/build-sessions', { releaseId: work.releaseId })).statusCode).toBe(402);
    expect((await creator.req('POST', '/api/v1/checkout/sessions', { listingId: work.listingId, acknowledgements: ACK })).statusCode).toBe(422);
    expect((await buyer.req('POST', '/api/v1/checkout/sessions', { listingId: work.listingId, acknowledgements: { ...ACK, partsNotIncluded: false } })).statusCode).toBe(400);
  });

  it('a forged or unsigned webhook changes nothing; the same event twice creates one entitlement and one ledger set', async () => {
    const o = await buy(buyer, work.listingId);
    const ev = sandboxEvent('payment.succeeded', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' });
    expect((await webhook(ev, 'wrong-secret')).statusCode).toBe(400);
    expect((await sql.query('SELECT state FROM orders WHERE id = $1', [o.orderId])).rows[0].state).toBe('pending_payment');

    const first = await webhook(ev);
    const second = await webhook(ev);
    expect(first.json()).toMatchObject({ duplicate: false, outcome: 'applied:fulfilled' });
    expect(second.json()).toMatchObject({ duplicate: true });
    const counts = (await sql.query(
      `SELECT (SELECT count(*)::int FROM entitlements WHERE buyer_id = $1 AND release_id = $2) AS ent,
              (SELECT count(*)::int FROM ledger_entries WHERE order_id = $3) AS led`, [buyer.userId, work.releaseId, o.orderId])).rows[0];
    expect(counts).toEqual({ ent: 1, led: 3 });
    const ledger = (await sql.query('SELECT type, amount_minor FROM ledger_entries WHERE order_id = $1 ORDER BY id', [o.orderId])).rows.map((r) => [r.type, Number(r.amount_minor)]);
    expect(ledger).toEqual([['sale', 5000], ['platform_fee', -750], ['pg_fee', -165]]);

    const lib = (await buyer.req('GET', '/api/v1/me/library')).json();
    expect(lib.items[0]).toMatchObject({ state: 'active', source: 'purchase', release: { id: work.releaseId, version: '1.0' } });
    expect((await buyer.req('GET', `/api/v1/releases/${work.releaseId}`)).json().permissions.downloadInstructions).toBe(true);
    expect((await buyer.req('POST', '/api/v1/checkout/sessions', { listingId: work.listingId, acknowledgements: ACK })).statusCode).toBe(409);
  });

  it('a failed payment grants nothing; an amount mismatch is held without access', async () => {
    const failed = await buy(buyer2, work.listingId);
    await webhook(sandboxEvent('payment.failed', { providerRef: failed.providerRef, amount: failed.amount, currency: 'KRW' }));
    expect((await buyer2.req('GET', `/api/v1/orders/${failed.orderId}`)).json().order.state).toBe('failed');

    const short = await buy(buyer2, work.listingId);
    const r = await webhook(sandboxEvent('payment.succeeded', { providerRef: short.providerRef, amount: 100, currency: 'KRW' }));
    expect(r.json().outcome).toBe('held:amount_mismatch');
    expect((await sql.query('SELECT count(*)::int AS n FROM entitlements WHERE buyer_id = $1', [buyer2.userId])).rows[0].n).toBe(0);
    expect((await mod.req('GET', '/api/v1/admin/orders?status=hold')).json().items.some((o: any) => o.id === short.orderId)).toBe(true);
  });

  it('sandbox payment page: only the buyer can complete it, through the signed webhook', async () => {
    const c3 = await signup(app);
    const s = (await c3.req('POST', '/api/v1/checkout/sessions', { listingId: work.listingId, acknowledgements: ACK })).json();
    expect(s.payment.url).toBe(`/pay/sandbox/${s.order.id}`);
    expect((await buyer.req('POST', `/api/v1/payments/sandbox/${s.order.id}/simulate`, { outcome: 'succeeded' })).statusCode).toBe(404);
    expect((await c3.req('POST', `/api/v1/payments/sandbox/${s.order.id}/simulate`, { outcome: 'succeeded' })).json().outcome).toBe('applied:fulfilled');
    expect((await c3.req('GET', `/api/v1/orders/${s.order.id}`)).json().order.state).toBe('fulfilled');
  });
});

describe('refunds and chargebacks keep access and settlement in sync (COMR-06, §11)', () => {
  let work: Awaited<ReturnType<typeof paidWork>>;
  beforeAll(async () => {
    work = await paidWork({ title: '환불 테스트' });
    await activate(work.listingId);
  });

  it('unopened within the window → automatic refund; access ends; seller net returns to zero', async () => {
    const b = await signup(app);
    const o = await buy(b, work.listingId);
    await webhook(sandboxEvent('payment.succeeded', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' }));
    const r = await b.req('POST', `/api/v1/orders/${o.orderId}/refund-request`, { reason: '잘못 샀어요' });
    expect(r.statusCode).toBe(201);
    expect(r.json().order.state).toBe('refunded');
    expect(r.json().refunds[0]).toMatchObject({ state: 'completed', autoApproved: true });
    expect((await b.req('GET', `/api/v1/releases/${work.releaseId}`)).json().permissions.downloadInstructions).toBe(false);
    const net = (await sql.query('SELECT sum(amount_minor)::int AS n FROM ledger_entries WHERE order_id = $1', [o.orderId])).rows[0].n;
    expect(net).toBe(0);
  });

  it('after opening the file the request goes to staff; rejection keeps access, approval removes it', async () => {
    const b = await signup(app);
    const o = await buy(b, work.listingId);
    await webhook(sandboxEvent('payment.succeeded', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' }));
    const rowId = (await sql.query('SELECT id FROM instruction_assets WHERE release_id = $1', [work.releaseId])).rows[0].id;
    expect((await b.req('GET', `/api/v1/releases/${work.releaseId}/instructions/${rowId}/file`)).statusCode).toBe(200);
    const detail = (await b.req('GET', `/api/v1/orders/${o.orderId}`)).json();
    expect(detail.refund).toMatchObject({ allowed: true, selfService: false });
    const req = (await b.req('POST', `/api/v1/orders/${o.orderId}/refund-request`, { reason: '설명서가 너무 어려워요' })).json();
    expect(req.refunds[0].state).toBe('requested');
    const refundId = req.refunds[0].id;
    expect((await mod.req('PATCH', `/api/v1/admin/refunds/${refundId}`, { decision: 'reject', note: '청약철회 제한 고지 후 열람' })).json().state).toBe('rejected');
    expect((await b.req('GET', `/api/v1/releases/${work.releaseId}`)).json().permissions.downloadInstructions).toBe(true);
    const again = (await b.req('POST', `/api/v1/orders/${o.orderId}/refund-request`, { reason: '파일이 깨져요' })).json();
    expect((await mod.req('PATCH', `/api/v1/admin/refunds/${again.refunds[0].id}`, { decision: 'approve', note: '파일 결함 확인' })).json().state).toBe('completed');
    expect((await b.req('GET', `/api/v1/me/library`)).json().items[0]).toMatchObject({ state: 'revoked', revokeReason: '환불' });
  });

  it('a chargeback revokes access, reverses the ledger and holds that seller payout', async () => {
    const b = await signup(app);
    const o = await buy(b, work.listingId);
    await webhook(sandboxEvent('payment.succeeded', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' }));
    await webhook(sandboxEvent('payment.chargeback', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' }));
    expect((await b.req('GET', `/api/v1/orders/${o.orderId}`)).json().order.state).toBe('chargeback');
    expect((await b.req('GET', `/api/v1/releases/${work.releaseId}`)).json().permissions.downloadInstructions).toBe(false);
  });

  it('settlement reconciles provider money with the ledger; held orders hold the payout', async () => {
    const period = new Date().toISOString().slice(0, 7);
    const rec = (await mod.req('GET', `/api/v1/admin/reconciliation?period=${period}`)).json();
    expect(rec.mismatches).toEqual([]);
    expect(rec.provider).toBe(rec.ledger);
    const gen = (await mod.req('POST', '/api/v1/admin/payouts/generate', { period })).json();
    const mine = gen.payouts.find((p: any) => p.seller === '앨리스 브릭');
    // The amount-mismatch order and the chargeback above are in this period → held.
    expect(mine.status).toBe('held');
    expect((await mod.req('PATCH', `/api/v1/admin/payouts/${mine.id}`, { status: 'paid', reference: 'x' })).statusCode).toBe(422);
    const sales = (await creator.req('GET', '/api/v1/studio/sales')).json();
    expect(sales.totals.net).toBe(Number((await sql.query("SELECT sum(amount_minor)::int AS n FROM ledger_entries l JOIN seller_accounts s ON s.id = l.seller_id WHERE s.user_id = $1", [creator.userId])).rows[0].n));
    expect(JSON.stringify(sales.recent)).not.toContain(buyer.handle);
    await expect(sql.query('UPDATE ledger_entries SET amount_minor = 0')).rejects.toThrow(/append-only/);
  });
});

describe('rights expiry, takedown and new versions (COMR-09, §11)', () => {
  it('revoked rights stop sales at once; buyers lose access but get an immediate refund', async () => {
    const w = await paidWork({ title: '권리 만료' });
    await activate(w.listingId);
    const b = await signup(app);
    const o = await buy(b, w.listingId);
    await webhook(sandboxEvent('payment.succeeded', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' }));

    // Staff revokes the rights → the listing stops in the same transaction.
    await mod.req('PATCH', `/api/v1/admin/reviews/rights/${w.rightsId}`, { reviewState: 'revoked', note: '권리자 이의 제기' });
    const l = (await sql.query('SELECT status, pause_reason FROM listings WHERE id = $1', [w.listingId])).rows[0];
    expect(l.status).toBe('paused');
    expect(l.pause_reason).toContain('rights:KR');
    expect((await buyer2.req('POST', '/api/v1/checkout/sessions', { listingId: w.listingId, acknowledgements: ACK })).statusCode).toBe(409);
    expect((await b.req('GET', `/api/v1/releases/${w.releaseId}`)).json().permissions.downloadInstructions).toBe(false);
    expect((await b.req('GET', `/api/v1/orders/${o.orderId}`)).json().refund).toMatchObject({ allowed: true, selfService: true });
    expect((await b.req('POST', `/api/v1/orders/${o.orderId}/refund-request`, { reason: '배포 중단' })).json().order.state).toBe('refunded');
    expect((await creator.req('POST', `/api/v1/listings/${w.listingId}/resume`, {})).statusCode).toBe(422);
  });

  it('a license period that has run out pauses the listing (time-based sweep)', async () => {
    const w = await paidWork({ title: '이용허락 만료' });
    await activate(w.listingId);
    const b = await signup(app);
    const o = await buy(b, w.listingId);
    await webhook(sandboxEvent('payment.succeeded', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' }));
    // Simulate the clock passing the grant's end: the period now lies in the past.
    await sql.query("UPDATE creator_license_grants SET begins_at = now() - interval '30 days', ends_at = now() - interval '1 day' WHERE creation_id = $1", [w.creation.id]);
    expect((await sql.query('SELECT status, pause_reason FROM listings WHERE id = $1', [w.listingId])).rows[0]).toMatchObject({ status: 'paused', pause_reason: expect.stringContaining('license:KR') });
    expect((await b.req('GET', `/api/v1/releases/${w.releaseId}`)).json().permissions.downloadInstructions).toBe(true);   // a bought copy stays
    expect((await mod.req('POST', '/api/v1/admin/listings/recheck', {})).json().paused).toBe(0);   // nothing left to stop
    expect((await buyer.req('POST', '/api/v1/admin/listings/recheck', {})).statusCode).toBe(403);
  });

  it('a moderation hold on the work pauses its listing immediately', async () => {
    const w = await paidWork({ title: '침해 신고' });
    await activate(w.listingId);
    const rep = (await buyer.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: w.creation.id, reason: 'copyright', details: '제 디자인을 무단으로 판매하고 있어요.' })).json();
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${rep.id}`, { status: 'in_review' });
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${rep.id}`, { status: 'temporary_action', note: '판매 일시 중지' });
    expect((await sql.query('SELECT status FROM listings WHERE id = $1', [w.listingId])).rows[0].status).toBe('paused');
  });

  it('v1.1 on sale: v1.0 buyers get the update in their library (free updates)', async () => {
    const w = await paidWork({ title: '버전 업데이트' });
    await activate(w.listingId);
    const b = await signup(app);
    const o = await buy(b, w.listingId);
    await webhook(sandboxEvent('payment.succeeded', { providerRef: o.providerRef, amount: o.amount, currency: 'KRW' }));
    const v11 = (await creator.req('POST', `/api/v1/creations/${w.creation.id}/releases`, { version: '1.1', fromReleaseId: w.releaseId })).json();
    const l11 = (await creator.req('POST', '/api/v1/listings', { releaseId: v11.id, priceMinor: 6000 })).json();
    await creator.req('POST', `/api/v1/releases/${v11.id}/submit-review`, {});
    await mod.req('PATCH', `/api/v1/admin/reviews/releases/${v11.id}`, { status: 'published', note: 'ok' });
    let lib = (await b.req('GET', '/api/v1/me/library')).json().items;
    expect(lib.find((i: any) => i.release.version === '1.0').newer).toMatchObject({ version: '1.1' });
    await activate(l11.id);
    lib = (await b.req('GET', '/api/v1/me/library')).json().items;
    expect(lib.map((i: any) => [i.release.version, i.source]).sort()).toEqual([['1.0', 'purchase'], ['1.1', 'update']]);
    expect((await b.req('GET', `/api/v1/releases/${v11.id}`)).json().permissions.downloadInstructions).toBe(true);
  });
});
