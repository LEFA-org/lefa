import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { guest, makeApp, newCreation, publish, publishedBuild, seedCatalog, signup, sql, type Client } from './helpers.js';

// PRD S3 §8 test cases and §10 gates. SAMPLE_LDR BOM: 3001/blue ×1, 3001/red ×2, 3003/yellow ×2.
let app: App;
let owner: Client, mod: Client, beginner: Client, expert: Client;
let releaseId: string, slug: string;

beforeAll(async () => {
  app = await makeApp();
  owner = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
  beginner = await signup(app);
  expert = await signup(app);
  await seedCatalog();
  const b = await publishedBuild(owner, mod, '부품 준비 테스트');
  releaseId = b.releaseId;
  slug = b.creation.slug;
});
afterAll(async () => {
  // Market data is global: leave none behind, so other files see an empty market regardless of order.
  await sql.query("DELETE FROM part_offers WHERE seller_id IN (SELECT id FROM part_sellers WHERE name = '테스트 판매점')");
  await app.close();
});

const preview = (c: Client, body: object = {}) => c.req('POST', `/api/v1/releases/${releaseId}/prepare/preview`, body);
const collection = async (c: Client, name = '내 부품') => (await c.req('POST', '/api/v1/collections', { name })).json().id as string;
const line = (c: Client, id: string, partId: string, colorId: number, quantity: number, extra: object = {}) =>
  c.req('POST', `/api/v1/collections/${id}/lines`, { partId, colorId, quantity, ...extra });

describe('prepare: a beginner with nothing and an expert with some parts (데모)', () => {
  it('beginner (guest, "없어요") needs the full BOM and can export the list', async () => {
    const r = await preview(guest(app));
    expect(r.statusCode).toBe(200);
    const p = r.json();
    expect(p.preferences.owned).toBe('none');
    expect(p.totals).toMatchObject({ required: 5, needed: 5 });
    expect(p.status).toBe('short');
    const csv = await guest(app).req('POST', `/api/v1/releases/${releaseId}/prepare/preview?format=csv`, {});
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.split('\r\n').filter(Boolean)).toHaveLength(1 + 3);
  });

  it('expert deducts owned parts per colour and condition (PRT-01)', async () => {
    const col = await collection(expert);
    await line(expert, col, '3001', 4, 50);           // more than enough red
    await line(expert, col, '3003', 14, 1);           // one of two yellow
    await line(expert, col, '3001', 1, 1, { condition: 'damaged' });
    let p = (await preview(expert, { owned: 'collections' })).json();
    const byKey = Object.fromEntries(p.lines.map((l: any) => [`${l.partId}/${l.colorId}`, l]));
    expect(byKey['3001/4']).toMatchObject({ required: 2, owned: 2, needed: 0 });
    expect(byKey['3003/14']).toMatchObject({ required: 2, owned: 1, needed: 1 });
    expect(byKey['3001/1']).toMatchObject({ owned: 0, needed: 1 });   // damaged excluded by default
    p = (await preview(expert, { owned: 'collections', conditions: ['used', 'damaged'] })).json();
    expect(p.totals.needed).toBe(1);
  });

  it('guests cannot deduct collections; someone else\'s collection id is not found', async () => {
    expect((await preview(guest(app), { owned: 'collections' })).statusCode).toBe(401);
    const theirs = await collection(expert, '남의 것');
    expect((await preview(beginner, { owned: 'collections', collectionIds: [theirs] })).statusCode).toBe(404);
  });
});

describe('costs keep instructions / parts / shipping apart; 미확인 is never ₩0 (PRT-05, §10)', () => {
  it('no permitted seller data → parts, shipping and total are unknown, instructions confirmed free', async () => {
    const p = (await preview(beginner)).json();
    expect(p.costs.instructions).toMatchObject({ status: 'confirmed', amount: 0 });
    expect(p.costs.parts.status).toBe('unknown');
    expect(p.costs.parts).not.toHaveProperty('amount');
    expect(p.costs.total.status).toBe('unknown');
    expect(p.quote.warnings).toContain('unfilled');
  });

  it('seller snapshots price the plan; unknown shipping keeps the total unknown; staff-only writes', async () => {
    const body = { name: '테스트 판매점', country: 'KR', shipsTo: ['KR'], dataSource: '테스트 데이터', isDemo: true, shippingState: 'unknown' };
    expect((await beginner.req('POST', '/api/v1/admin/part-sellers', body)).statusCode).toBe(403);
    const seller = (await mod.req('POST', '/api/v1/admin/part-sellers', body)).json();
    const csv = 'part_id,color_id,condition,unit_price,price_state,stock\n3001,4,new,120,confirmed,100\n3001,1,new,120,confirmed,100\n3003,14,new,90,estimated,100\n';
    const dry = (await mod.req('POST', '/api/v1/admin/part-offers/import', { sellerId: seller.id, csv })).json();
    expect(dry).toMatchObject({ rows: 3, applied: false });
    expect((await mod.req('POST', '/api/v1/admin/part-offers/import', { sellerId: seller.id, csv, apply: true })).json().applied).toBe(true);

    let p = (await preview(beginner)).json();
    expect(p.costs.parts).toMatchObject({ status: 'estimated', amount: 120 * 3 + 90 * 2 });
    expect(p.costs.shipping.status).toBe('unknown');
    expect(p.costs.total).toMatchObject({ status: 'unknown', knownAmount: 540 });
    expect(p.quote.sellers[0]).toMatchObject({ name: '테스트 판매점', isDemo: true });

    await mod.req('PATCH', `/api/v1/admin/part-sellers/${seller.id}`, { shippingState: 'estimated', shippingMinor: 3000 });
    p = (await preview(beginner)).json();
    expect(p.costs.total).toMatchObject({ status: 'estimated', amount: 540 + 3000 });

    // Readiness purchase_availability now reflects the snapshot (never a stock guarantee).
    const ready = (await guest(app).req('GET', `/api/v1/releases/${releaseId}/readiness`)).json().items.find((i: any) => i.kind === 'purchase_availability');
    expect(ready.state).toBe('checked');
    expect(ready.notes).toContain('현재 재고를 보장하지 않습니다');

    // Expired snapshot → stale warning and estimates only.
    await sql.query("UPDATE part_offers SET captured_at = now() - interval '10 days', expires_at = now() - interval '1 day' WHERE seller_id = $1", [seller.id]);
    p = (await preview(beginner)).json();
    expect(p.quote.warnings).toContain('stale_prices');
    expect(p.costs.parts.status).toBe('estimated');
  });

  it('creation sidebar shows the same separated costs', async () => {
    const d = (await guest(app).req('GET', `/api/v1/creations/${slug}`)).json();
    expect(d.pricing.instructions).toMatchObject({ status: 'confirmed', amount: 0 });
    expect(d.pricing.parts.status).toBe('estimated');
  });
});

describe('unverified part ids (§8)', () => {
  it('a BOM with an unknown id is never shown as fully ready', async () => {
    const c = await newCreation(owner, '미확인 품번');
    await publish(owner, c.id);
    const b = await publishedBuildWithBom(c.id, [{ partId: '3001', colorId: 4, quantity: 1 }, { partId: 'zz999', colorId: 4, quantity: 1 }]);
    const col = await collection(beginner, '전부 있음');
    await line(beginner, col, '3001', 4, 1);
    await line(beginner, col, 'zz999', 4, 1);
    const p = (await beginner.req('POST', `/api/v1/releases/${b}/prepare/preview`, { owned: 'collections', collectionIds: [col] })).json();
    expect(p.totals.needed).toBe(0);
    expect(p.status).toBe('uncertain');
    expect(p.lines.find((l: any) => l.partId === 'zz999').known).toBe(false);
  });
});

async function publishedBuildWithBom(creationId: string, rows: object[]) {
  const { approveRights, uploadInstructions } = await import('./helpers.js');
  await approveRights(owner, mod, creationId, { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: false });
  const rel = (await owner.req('POST', `/api/v1/creations/${creationId}/releases`, { version: '1.0' })).json();
  await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadInstructions(owner), kind: 'instructions' });
  await owner.req('PUT', `/api/v1/releases/${rel.id}/bom`, { rows });
  await owner.req('POST', `/api/v1/releases/${rel.id}/submit-review`, {});
  const pub = await mod.req('PATCH', `/api/v1/admin/reviews/releases/${rel.id}`, { status: 'published', note: 'ok' });
  if (pub.statusCode !== 200) throw new Error(pub.body);
  return rel.id as string;
}

describe('collections (PRT-06) are private', () => {
  it('CSV import previews duplicates, external-id mapping and unknown ids before applying; export round-trips', async () => {
    await sql.query(`INSERT INTO part_identifiers (part_id, namespace, external_code, confidence, source) VALUES ('3003', 'bricklink', 'BL3003', 'exact', 'test') ON CONFLICT DO NOTHING`);
    const col = await collection(beginner, 'CSV');
    const csv = 'part,color,qty,condition\n3001,4,2,new\n3001,4,3,new\nBL3003,14,1,중고\nqq1,4,1,used\n3004,0,0,used\n';
    const pre = (await beginner.req('POST', `/api/v1/collections/${col}/import`, { csv })).json();
    expect(pre.applied).toBe(false);
    expect(pre.merged).toEqual([{ line: 3, into: 2 }]);
    expect(pre.errors.map((e: any) => [e.line, e.code])).toEqual([[6, 'qty']]);
    expect(pre.rows.find((r: any) => r.sourcePartId === 'bl3003')).toMatchObject({ partId: '3003', mapping: { namespace: 'bricklink', confidence: 'exact' } });
    expect(pre.unknown.map((u: any) => u.partId)).toEqual(['qq1']);
    expect((await beginner.req('POST', `/api/v1/collections/${col}/import`, { csv, apply: true })).statusCode).toBe(422);
    const fixed = csv.replace('3004,0,0,used\n', '');
    expect((await beginner.req('POST', `/api/v1/collections/${col}/import`, { csv: fixed, apply: true })).json().applied).toBe(true);
    const detail = (await beginner.req('GET', `/api/v1/collections/${col}`)).json();
    expect(detail.lines.map((l: any) => [l.partId, l.colorId, l.quantity, l.condition])).toEqual([['3001', 4, 5, 'new'], ['3003', 14, 1, 'used'], ['qq1', 4, 1, 'used']]);
    expect(detail.summary.unknown).toBe(1);

    const exported = await beginner.req('GET', `/api/v1/collections/${col}?format=csv`);
    const again = await collection(beginner, 'CSV 2');
    await beginner.req('POST', `/api/v1/collections/${again}/import`, { csv: exported.body, apply: true });
    expect((await beginner.req('GET', `/api/v1/collections/${again}`)).json().lines.map((l: any) => l.quantity)).toEqual([5, 1, 1]);
  });

  it('nobody else — not even staff — can read a collection; public part pages never reference it', async () => {
    const col = await collection(beginner, '비밀');
    await line(beginner, col, '3001', 4, 7);
    for (const c of [expert, mod, guest(app)]) expect([401, 404]).toContain((await c.req('GET', `/api/v1/collections/${col}`)).statusCode);
    expect((await expert.req('POST', `/api/v1/collections/${col}/lines`, { partId: '3001', colorId: 4, quantity: 1 })).statusCode).toBe(404);
    const { rows } = await sql.query(`SELECT count(*)::int AS n FROM collection_lines WHERE collection_id = $1`, [col]);
    expect(rows[0].n).toBe(1);
    const part = (await guest(app).req('GET', '/api/v1/parts/3001')).json();
    expect(part.owned).toBeNull();
    expect(JSON.stringify(part)).not.toContain(col);
    const mine = (await beginner.req('GET', '/api/v1/parts/3001')).json();
    expect(mine.owned.reduce((s: number, o: any) => s + o.quantity, 0)).toBeGreaterThanOrEqual(7);
  });

  it('part search finds by id, name and external code', async () => {
    const byId = (await guest(app).req('GET', '/api/v1/parts?q=3001')).json();
    expect(byId.items[0].id).toBe('3001');
    expect((await guest(app).req('GET', '/api/v1/parts?q=bl3003')).json().items[0].id).toBe('3003');
    expect((await guest(app).req('GET', `/api/v1/parts?q=${encodeURIComponent('2 x  2')}`)).json().items.map((i: any) => i.id)).toContain('3003');
    expect((await guest(app).req('GET', '/api/v1/parts/nope-404')).statusCode).toBe(404);
  });
});

describe('procurement plans (PRT-04) stay pinned to their release', () => {
  it('save → reopen later → same release; a newer release is announced, not swapped in', async () => {
    const created = await beginner.req('POST', '/api/v1/procurement-plans', { releaseId, preferences: { strategy: 'fewest_sellers' } });
    expect(created.statusCode).toBe(201);
    const plan = created.json();
    expect(plan.release).toMatchObject({ id: releaseId, version: '1.0' });
    expect(plan.plan.strategy).toBe('fewest_sellers');
    const todo = plan.lines.filter((l: any) => l.needed > 0);
    expect(todo.every((l: any) => l.checklist?.status === 'todo')).toBe(true);

    // Checklist is manual: no "paid"/"ordered by LEFA" state exists.
    const lineId = todo[0].id;
    expect((await beginner.req('PATCH', `/api/v1/procurement-plans/${plan.plan.id}/checklist/${lineId}`, { manualStatus: 'paid' })).statusCode).toBe(400);
    expect((await beginner.req('PATCH', `/api/v1/procurement-plans/${plan.plan.id}/checklist/${lineId}`, { manualStatus: 'ordered', note: '외부몰 주문' })).json().status).toBe('ordered');

    // Creator ships v1.1 — the plan keeps v1.0.
    const v11 = (await owner.req('POST', `/api/v1/creations/${plan.release.creation.id}/releases`, { version: '1.1', fromReleaseId: releaseId })).json();
    await owner.req('PUT', `/api/v1/releases/${v11.id}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: 9 }] });
    await owner.req('POST', `/api/v1/releases/${v11.id}/submit-review`, {});
    expect((await mod.req('PATCH', `/api/v1/admin/reviews/releases/${v11.id}`, { status: 'published', note: 'v1.1' })).statusCode).toBe(200);

    await sql.query("UPDATE procurement_plans SET snapshot_at = now() - interval '1 day' WHERE id = $1", [plan.plan.id]);
    const reopened = (await beginner.req('GET', `/api/v1/procurement-plans/${plan.plan.id}`)).json();
    expect(reopened.release.id).toBe(releaseId);
    expect(reopened.newerRelease.version).toBe('1.1');
    expect(reopened.lines.find((l: any) => l.id === lineId).checklist.status).toBe('ordered');

    const refreshed = (await beginner.req('POST', `/api/v1/procurement-plans/${plan.plan.id}/refresh`, {})).json();
    expect(refreshed.release.id).toBe(releaseId);
    expect(refreshed.lines.reduce((s: number, l: any) => s + l.required, 0)).toBe(5);
    expect(refreshed.lines.find((l: any) => l.partId === todo[0].partId && l.colorId === todo[0].colorId).checklist.status).toBe('ordered');
    await expect(sql.query('UPDATE procurement_plans SET release_id = $2 WHERE id = $1', [plan.plan.id, v11.id])).rejects.toThrow(/pinned/);

    const csv = await beginner.req('GET', `/api/v1/procurement-plans/${plan.plan.id}?format=csv`);
    expect(csv.body).toContain('checklist');
    expect(csv.body).toContain('ordered');
  });

  it('plans are private and only start from published releases', async () => {
    const mine = (await beginner.req('POST', '/api/v1/procurement-plans', { releaseId })).json();
    expect((await expert.req('GET', `/api/v1/procurement-plans/${mine.plan.id}`)).statusCode).toBe(404);
    expect((await expert.req('GET', '/api/v1/procurement-plans')).json().items.some((p: any) => p.id === mine.plan.id)).toBe(false);
    const draft = (await owner.req('POST', `/api/v1/creations/${mine.release.creation.id}/releases`, { version: '9.0' })).json();
    expect((await owner.req('POST', '/api/v1/procurement-plans', { releaseId: draft.id })).statusCode).toBe(422);
    expect((await beginner.req('POST', '/api/v1/procurement-plans', { releaseId: draft.id })).statusCode).toBe(404);
  });
});

describe('creator alternatives (PRT-09)', () => {
  it('are release content: editable in draft, frozen after submit, applied only when the user allows', async () => {
    const c = await newCreation(owner, '대체 부품');
    await publish(owner, c.id);
    const { approveRights, uploadInstructions } = await import('./helpers.js');
    await approveRights(owner, mod, c.id, { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: false });
    const rel = (await owner.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' })).json();
    await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadInstructions(owner), kind: 'instructions' });
    await owner.req('PUT', `/api/v1/releases/${rel.id}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: 2 }] });
    expect((await owner.req('PUT', `/api/v1/releases/${rel.id}/alternatives`, { rows: [{ fromPartId: '9999', fromColorId: 4, toPartId: '3001', toColorId: 1, kind: 'color_variant' }] })).statusCode).toBe(422);
    const saved = await owner.req('PUT', `/api/v1/releases/${rel.id}/alternatives`, {
      rows: [{ fromPartId: '3001', fromColorId: 4, toPartId: '3001', toColorId: 1, kind: 'color_variant', creatorApproved: true, notes: '안쪽이라 안 보여요' }],
    });
    expect(saved.json().items).toHaveLength(1);
    expect((await expert.req('PUT', `/api/v1/releases/${rel.id}/alternatives`, { rows: [] })).statusCode).toBe(404);
    await owner.req('POST', `/api/v1/releases/${rel.id}/submit-review`, {});
    expect((await owner.req('PUT', `/api/v1/releases/${rel.id}/alternatives`, { rows: [] })).statusCode).toBe(403);
    await mod.req('PATCH', `/api/v1/admin/reviews/releases/${rel.id}`, { status: 'published', note: 'ok' });

    const col = await collection(expert, '파란 벽돌');
    await line(expert, col, '3001', 1, 5);
    const exact = (await expert.req('POST', `/api/v1/releases/${rel.id}/prepare/preview`, { owned: 'collections', collectionIds: [col] })).json();
    expect(exact.totals.needed).toBe(2);
    expect(exact.suggestions[0].reason).toBe('not_allowed');
    const alt = (await expert.req('POST', `/api/v1/releases/${rel.id}/prepare/preview`, { owned: 'collections', collectionIds: [col], allowAlternatives: true })).json();
    expect(alt.totals.needed).toBe(0);
    expect(alt.lines[0].viaAlternatives[0]).toMatchObject({ partId: '3001', colorId: 1, qty: 2, colorName: 'Blue' });
  });
});
