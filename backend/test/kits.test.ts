import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sandboxEvent, sign, SIGNATURE_HEADER } from '../src/commerce/provider.js';
import { LICENSE_VERSION, TERMS_VERSION } from '../src/routes/commerce.js';
import { approveRights, draftBuildRelease, guest, makeApp, newCreation, png, publish, seedCatalog, signup, sql, upload, type Client } from './helpers.js';

// PRD S6 §10 gates. SAMPLE_LDR BOM: 3001/blue ×1, 3001/red ×2, 3003/yellow ×2; SAMPLE_PDF has 3 pages.
let app: FastifyInstance;
let creator: Client, ops: Client, buyer: Client;
let creationId: string, releaseId: string, partnerId: string, partnerSecret: string, otherPartner: { id: string; secret: string };
const SHIP_TO = { name: '김구매', phone: '010-1234-5678', postcode: '04524', address1: '서울시 중구 세종대로 110', address2: '1층' };
const ACK = { contents: true, safety: true, returns: true };
const BAGS = [{ bagNo: 1, label: '바닥', firstPage: 1, lastPage: 2 }, { bagNo: 2, label: '지붕', firstPage: 3, lastPage: 3 }];
const EXACT = [
  { partId: '3001', colorId: 4, qty: 2, bagNo: 1 }, { partId: '3001', colorId: 1, qty: 1, bagNo: 1 }, { partId: '3003', colorId: 14, qty: 2, bagNo: 2 },
];

const partnerEvent = (pid: string, secret: string, ev: object) => {
  const body = JSON.stringify(ev);
  return app.inject({ method: 'POST', url: `/api/v1/kit-partners/${pid}/events`, headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: sign(secret, body) }, payload: body });
};
const pay = async (orderId: string) => {
  const o = (await sql.query('SELECT provider_ref, gross_amount FROM orders WHERE id = $1', [orderId])).rows[0];
  const body = JSON.stringify(sandboxEvent('payment.succeeded', { providerRef: o.provider_ref, amount: Number(o.gross_amount), currency: 'KRW' }));
  return (await app.inject({ method: 'POST', url: '/api/v1/payments/webhook', headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: sign('dev-only-pg-webhook-secret', body) }, payload: body })).json();
};

async function newSku(code: string, opts: { lines?: typeof EXACT; partner?: string } = {}) {
  const snap = (await ops.req('POST', '/api/v1/admin/kit-snapshots', { releaseId, lines: opts.lines ?? EXACT, bags: BAGS })).json();
  if (!snap.diff.identical) await creator.req('POST', `/api/v1/kit-snapshots/${snap.id}/creator-approve`, { note: '대체 부품 확인' });
  expect((await ops.req('POST', `/api/v1/admin/kit-snapshots/${snap.id}/lock`, {})).statusCode).toBe(200);
  const sku = await ops.req('POST', '/api/v1/admin/kit-skus', {
    skuCode: code, snapshotId: snap.id, partnerId: opts.partner ?? partnerId, title: '테스트 키트', contents: 'full_kit', partsOrigin: 'genuine_lego',
    priceMinor: 29000, shippingMinor: 3000, ageLabel: '14세 이상', warnings: ['작은 부품 — 3세 미만 어린이 질식 위험'],
    returnPolicy: '미개봉 7일 이내 반품, 누락·파손은 부품 재발송', royaltyBps: 1000, pilotLimit: 10,
  });
  expect(sku.statusCode).toBe(201);
  return sku.json();
}
async function readyToSell(skuId: string, lotNo = 'L1') {
  await ops.req('PATCH', `/api/v1/admin/kit-skus/${skuId}`, { safety: { state: 'kc_certified', ref: 'TEST-ONLY-CERT' } });
  const lot = (await ops.req('POST', `/api/v1/admin/kit-skus/${skuId}/lots`, { lotNo, packedBy: '파트너 A 라인', packedQty: 5 })).json();
  const qc = (await ops.req('POST', `/api/v1/admin/kit-lots/${lot.id}/qc`, { sampleSize: 1, counted: [{ bagNo: 1, counted: 3 }, { bagNo: 2, counted: 2 }] })).json();
  expect(qc.result).toBe('pass');
  return lot.id as string;
}

beforeAll(async () => {
  app = await makeApp();
  creator = await signup(app, ['creator']);
  ops = await signup(app, ['moderator']);
  buyer = await signup(app);
  await seedCatalog();
  const c = await newCreation(creator, '키트 작품');
  creationId = c.id;
  await publish(creator, c.id);
  await approveRights(creator, ops, c.id, { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: true });
  await creator.req('POST', `/api/v1/creations/${c.id}/license-grants`, { scopes: ['physical_kit_sales'], agreementVersion: LICENSE_VERSION, agree: true });
  const seller = (await creator.req('POST', '/api/v1/sellers/onboarding', { displayName: '창작자', businessType: 'individual', legalName: '김창작', accountLast4: '0001', termsVersion: TERMS_VERSION, agree: true })).json();
  await ops.req('PATCH', `/api/v1/admin/sellers/${seller.seller.id}`, { verificationState: 'verified', note: 'ok' });
  releaseId = await draftBuildRelease(creator, c.id);
  await creator.req('POST', `/api/v1/releases/${releaseId}/submit-review`, {});
  await ops.req('PATCH', `/api/v1/admin/reviews/releases/${releaseId}`, { status: 'published', note: 'ok' });
  const p = (await ops.req('POST', '/api/v1/admin/kit-partners', {
    legalName: '테스트키트(주)', displayName: '테스트 키트', businessNumber: '123-45-67890', contractRef: 'CT-2026-001',
    sellerOfRecord: 'partner', fulfillmentScope: 'partner_packs_and_ships', supportScope: 'partner', supportContact: 'help@kit.example',
  })).json();
  partnerId = p.id; partnerSecret = p.webhookSecret;
  const p2 = (await ops.req('POST', '/api/v1/admin/kit-partners', {
    legalName: '다른파트너', displayName: '다른', contractRef: 'CT-2', sellerOfRecord: 'partner', fulfillmentScope: 'partner_packs_and_ships', supportScope: 'partner', supportContact: 'x@y.z',
  })).json();
  otherPartner = { id: p2.id, secret: p2.webhookSecret };
});
afterAll(async () => { await app.close(); });

describe('production BOM vs release (KIT-01, §10)', () => {
  it('a substituted production BOM is recorded and cannot be locked without the creator; locked lines are frozen', async () => {
    const swapped = [{ partId: '3001', colorId: 4, qty: 3, bagNo: 1 }, { partId: '3003', colorId: 14, qty: 2, bagNo: 2 }];
    const snap = (await ops.req('POST', '/api/v1/admin/kit-snapshots', { releaseId, lines: swapped, bags: BAGS, notes: '파랑 2x4 단종 → 빨강으로' })).json();
    expect(snap.diff).toMatchObject({ identical: false, removed: [{ partId: '3001', colorId: 1, quantity: 1 }], changed: [{ partId: '3001', colorId: 4, from: 2, to: 3 }] });
    const refused = await ops.req('POST', `/api/v1/admin/kit-snapshots/${snap.id}/lock`, {});
    expect(refused.statusCode).toBe(422);
    expect(refused.json().error.message).toContain('창작자 승인');
    expect((await buyer.req('POST', `/api/v1/kit-snapshots/${snap.id}/creator-approve`, { note: 'x' })).statusCode).toBe(404);
    await creator.req('POST', `/api/v1/kit-snapshots/${snap.id}/creator-approve`, { note: '빨강도 괜찮아요' });
    const locked = (await ops.req('POST', `/api/v1/admin/kit-snapshots/${snap.id}/lock`, {})).json();
    expect(locked).toMatchObject({ locked: true, hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    await expect(sql.query('UPDATE kit_bom_lines SET qty = 9 WHERE snapshot_id = $1', [snap.id])).rejects.toThrow(/locked/);
    expect((await ops.req('POST', '/api/v1/admin/kit-snapshots', { releaseId, lines: EXACT, bags: [BAGS[0]] })).statusCode).toBe(422);   // bag 2 has no pages
  });
});

describe('sales gate: safety, QC, rights, physical test (KIT-03, KIT-05, §10)', () => {
  it('pilot is refused until every requirement holds', async () => {
    const sku = await newSku('TEST-GATE-01');
    let r = await ops.req('PATCH', `/api/v1/admin/kit-skus/${sku.id}`, { status: 'pilot', note: '시범' });
    expect(r.statusCode).toBe(422);
    for (const b of ['safety_review', 'physical_build_test', 'qc_passed_lot']) expect(r.json().error.message).toContain(b);

    // A miscounted bag fails the lot; failed lots are never sellable.
    const lot = (await ops.req('POST', `/api/v1/admin/kit-skus/${sku.id}/lots`, { lotNo: 'BAD1', packedBy: '라인 B', packedQty: 3 })).json();
    const qc = (await ops.req('POST', `/api/v1/admin/kit-lots/${lot.id}/qc`, { sampleSize: 2, counted: [{ bagNo: 1, counted: 6 }, { bagNo: 2, counted: 3 }] })).json();
    expect(qc).toMatchObject({ result: 'fail', checks: [{ bagNo: 1, expected: 6, counted: 6 }, { bagNo: 2, expected: 4, counted: 3 }] });

    await readyToSell(sku.id);
    // Creator's photo + staff review of the physical build.
    const photo = await upload(creator, png(), { filename: 'built.png', mime: 'image/png', purpose: 'build_evidence' });
    await creator.req('POST', `/api/v1/releases/${releaseId}/physical-evidence`, { assetId: photo.assetId });
    r = await ops.req('PATCH', `/api/v1/admin/kit-skus/${sku.id}`, { status: 'pilot', note: '시범' });
    expect(r.json().error.message).toContain('physical_build_test');   // creator self-report is not enough
    await ops.req('PATCH', `/api/v1/admin/releases/${releaseId}/readiness/physical_build`, { state: 'evidenced', notes: '실물 조립 확인' });
    r = await ops.req('PATCH', `/api/v1/admin/kit-skus/${sku.id}`, { status: 'pilot', note: '시범 판매 시작' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ status: 'pilot', availability: { available: 5, inStock: true, pilotLeft: 10 } });
    expect((await ops.req('PATCH', `/api/v1/admin/kit-skus/${sku.id}`, { safety: { state: 'kc_not_applicable', ref: null } })).statusCode).toBe(422);
  });

  it('revoking kit rights pauses the SKU at once', async () => {
    const sku = await newSku('TEST-RIGHTS-01');
    await readyToSell(sku.id, 'R1');
    expect((await ops.req('PATCH', `/api/v1/admin/kit-skus/${sku.id}`, { status: 'pilot', note: '시범' })).statusCode).toBe(200);
    await creator.req('POST', `/api/v1/license-grants/${(await sql.query("SELECT id FROM creator_license_grants WHERE creation_id = $1 AND 'physical_kit_sales' = ANY(scopes)", [creationId])).rows[0].id}/end`, {});
    const k = (await sql.query('SELECT status, pause_reason FROM kit_skus WHERE id = $1', [sku.id])).rows[0];
    expect(k).toMatchObject({ status: 'paused', pause_reason: expect.stringContaining('license:physical_kit_sales') });
    await creator.req('POST', `/api/v1/creations/${creationId}/license-grants`, { scopes: ['physical_kit_sales'], agreementVersion: LICENSE_VERSION, agree: true });
  });
});

describe('buying a kit (KIT-04, KIT-06, §10)', () => {
  let sku: { id: string; skuCode: string };
  let orderId: string;
  beforeAll(async () => {
    sku = await newSku('TEST-BUY-01');
    await readyToSell(sku.id, 'B1');
    await ops.req('PATCH', `/api/v1/admin/kit-skus/${sku.id}`, { status: 'pilot', note: '시범' });
  });

  it('the product page states contents, origin, safety, total and who sells / supports it', async () => {
    const v = (await guest(app).req('GET', `/api/v1/kits/${sku.skuCode}`)).json().kit;
    expect(v).toMatchObject({
      contents: 'full_kit', partsOrigin: 'genuine_lego', ageLabel: '14세 이상', safety: { state: 'kc_certified', ref: 'TEST-ONLY-CERT' },
      price: { status: 'confirmed', amount: 29000 }, shipping: { status: 'confirmed', amount: 3000 }, total: { amount: 32000 },
      partner: { sellerOfRecord: 'partner', supportContact: 'help@kit.example' }, bom: { locked: true },
    });
    expect(v.partner).not.toHaveProperty('contractRef');
    expect(v.bags.map((b: any) => b.bagNo)).toEqual([1, 2]);
  });

  it('paid → lot allocated, shipment prepared with the address, instructions granted, creator royalty booked', async () => {
    const r = await buyer.req('POST', `/api/v1/kits/${sku.skuCode}/checkout`, { shipTo: SHIP_TO, acknowledgements: ACK });
    expect(r.statusCode).toBe(201);
    orderId = r.json().order.id;
    expect((await sql.query('SELECT buyer_notices FROM orders WHERE id = $1', [orderId])).rows[0].buyer_notices).not.toHaveProperty('shipTo');
    expect((await pay(orderId)).outcome).toBe('applied:fulfilled');
    const kit = (await buyer.req('GET', `/api/v1/orders/${orderId}/kit`)).json();
    expect(kit.shipments[0]).toMatchObject({ kind: 'order', state: 'preparing', shipTo: { postcode: '04524' } });
    expect((await sql.query("SELECT available_qty, allocated_qty FROM kit_lots WHERE lot_no = 'B1'")).rows[0]).toEqual({ available_qty: 4, allocated_qty: 1 });
    expect((await buyer.req('GET', `/api/v1/releases/${releaseId}`)).json().permissions.downloadInstructions).toBe(true);
    const roy = (await sql.query("SELECT amount_minor FROM ledger_entries WHERE order_id = $1 AND type = 'kit_royalty'", [orderId])).rows[0];
    expect(Number(roy.amount_minor)).toBe(2900);
    const receipt = (await buyer.req('GET', `/api/v1/orders/${orderId}`)).json();
    expect(receipt.lines[0]).toMatchObject({ kit: { skuCode: sku.skuCode }, seller: { displayName: '테스트 키트', supportContact: 'help@kit.example' }, shipping: { amount: 3000 } });
    // Build Mode shows bag numbers for kit buyers.
    const s = (await buyer.req('POST', '/api/v1/build-sessions', { releaseId })).json().session;
    expect((await buyer.req('GET', `/api/v1/build-sessions/${s.id}`)).json().bags).toEqual([
      { bagNo: 1, label: '바닥', firstPage: 1, lastPage: 2 }, { bagNo: 2, label: '지붕', firstPage: 3, lastPage: 3 },
    ]);
    expect((await ops.req('GET', `/api/v1/orders/${orderId}/kit`)).statusCode).toBe(200);
    const stranger = await signup(app);
    expect((await stranger.req('GET', `/api/v1/orders/${orderId}/kit`)).statusCode).toBe(404);
  });

  it("partner shipping events are signed, idempotent and limited to that partner's shipments", async () => {
    const shipmentId = (await sql.query("SELECT id FROM kit_shipments WHERE order_id = $1 AND kind = 'order'", [orderId])).rows[0].id;
    const packed = { id: 'p-evt-1', type: 'shipment.packed', data: { shipmentId } };
    expect((await partnerEvent(partnerId, 'wrong', packed)).statusCode).toBe(400);
    expect((await partnerEvent(otherPartner.id, otherPartner.secret, { ...packed, id: 'x-1' })).statusCode).toBe(404);
    expect((await partnerEvent(partnerId, partnerSecret, packed)).json()).toEqual({ duplicate: false });
    expect((await partnerEvent(partnerId, partnerSecret, packed)).json()).toEqual({ duplicate: true });
    expect((await partnerEvent(partnerId, partnerSecret, { id: 'p-evt-2', type: 'shipment.shipped', data: { shipmentId } })).statusCode).toBe(422);  // needs tracking
    await partnerEvent(partnerId, partnerSecret, { id: 'p-evt-3', type: 'shipment.shipped', data: { shipmentId, carrier: 'CJ대한통운', trackingNo: '1234567890' } });
    await partnerEvent(partnerId, partnerSecret, { id: 'p-evt-4', type: 'shipment.delivered', data: { shipmentId } });
    const kit = (await buyer.req('GET', `/api/v1/orders/${orderId}/kit`)).json();
    expect(kit.shipments[0]).toMatchObject({ state: 'delivered', carrier: 'CJ대한통운', trackingNo: '1234567890' });
    expect(kit.events.map((e: any) => e.state)).toEqual(['paid', 'shipment.packed', 'shipment.shipped', 'shipment.delivered']);
  });

  it('a missing part case is tied to the lot, gets a tracked replacement and a full trail', async () => {
    const c = (await buyer.req('POST', `/api/v1/orders/${orderId}/kit-support`, { issueType: 'missing_part', parts: [{ partId: '3003', colorId: 14, qty: 1, bagNo: 2 }], description: '2번 봉투에 노랑 2x2가 하나 없어요.' })).json();
    let kit = (await buyer.req('GET', `/api/v1/orders/${orderId}/kit`)).json();
    expect(kit.cases[0]).toMatchObject({ lotNo: 'B1', handledBy: 'partner', state: 'open' });
    expect((await buyer.req('PATCH', `/api/v1/admin/kit-support/${c.id}`, { state: 'closed', comment: 'x' })).statusCode).toBe(403);
    await ops.req('PATCH', `/api/v1/admin/kit-support/${c.id}`, { state: 'investigating', comment: '로트 B1 QC 기록 확인 중' });
    await ops.req('PATCH', `/api/v1/admin/kit-support/${c.id}`, { state: 'replacement_sent', comment: '부품 재발송', replacement: { carrier: '우체국', trackingNo: 'R-0001' } });
    kit = (await buyer.req('GET', `/api/v1/orders/${orderId}/kit`)).json();
    expect(kit.shipments.find((s: any) => s.kind === 'replacement')).toMatchObject({ state: 'shipped', trackingNo: 'R-0001', shipTo: { postcode: '04524' } });
    expect(kit.cases[0].events.map((e: any) => e.state)).toEqual(['open', 'investigating', 'replacement_sent']);
  });

  it('kit refunds are reviewed, revoke the instructions and reverse the royalty', async () => {
    const detail = (await buyer.req('GET', `/api/v1/orders/${orderId}`)).json();
    expect(detail.refund).toMatchObject({ allowed: true, selfService: false });
    const req = (await buyer.req('POST', `/api/v1/orders/${orderId}/refund-request`, { reason: '파손으로 반품' })).json();
    expect(req.refunds[0].state).toBe('requested');
    await ops.req('PATCH', `/api/v1/admin/refunds/${req.refunds[0].id}`, { decision: 'approve', note: '반품 수거 확인' });
    // (This release is also free to read; what the kit granted is revoked.)
    expect((await sql.query("SELECT state, revoke_reason FROM entitlements WHERE buyer_id = $1 AND source = 'kit'", [buyer.userId])).rows[0]).toEqual({ state: 'revoked', revoke_reason: '환불' });
    expect((await buyer.req('GET', `/api/v1/orders/${orderId}`)).json().order.state).toBe('refunded');
    const net = (await sql.query("SELECT sum(amount_minor)::int AS n FROM ledger_entries WHERE order_id = $1", [orderId])).rows[0].n;
    expect(net).toBe(0);
  });

  it('pending orders can be cancelled (shipment cancelled); a sold-out SKU refuses checkout', async () => {
    const o = (await buyer.req('POST', `/api/v1/kits/${sku.skuCode}/checkout`, { shipTo: SHIP_TO, acknowledgements: ACK })).json();
    await buyer.req('POST', `/api/v1/orders/${o.order.id}/cancel`, {});
    expect((await buyer.req('GET', `/api/v1/orders/${o.order.id}/kit`)).json().shipments[0].state).toBe('cancelled');
    await sql.query("UPDATE kit_lots SET available_qty = 0 WHERE sku_id = $1", [sku.id]);
    expect((await buyer.req('GET', `/api/v1/kits/${sku.skuCode}/availability`)).json()).toMatchObject({ inStock: false, available: 0 });
    expect((await buyer.req('POST', `/api/v1/kits/${sku.skuCode}/checkout`, { shipTo: SHIP_TO, acknowledgements: ACK })).statusCode).toBe(409);
  });
});
