import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, newCreation, PDF_CLEAN, publish, signup, sql, upload, type Client } from './helpers.js';

// UAT: "rights_records 없이 paid 판매 상태로 전환할 수 없다."
let app: FastifyInstance;
let owner: Client, mod: Client;
const FULL = { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: true, physical_kit: false };

beforeAll(async () => {
  app = await makeApp();
  owner = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
});
afterAll(async () => { await app.close(); });

async function activeCreation() {
  const c = await newCreation(owner);
  await publish(owner, c.id);
  return c;
}
async function rights(creationId: string, scope = FULL, extra: object = {}) {
  const res = await owner.req('POST', `/api/v1/rights/${creationId}`, { rightsType: 'original', scope, declaration: '오리지널', ...extra });
  expect(res.statusCode).toBe(201);
  return res.json().id as string;
}
const goPaid = (id: string) => owner.req('PATCH', `/api/v1/creations/${id}`, { saleMode: 'paid' });

describe('paid sale gate', () => {
  it('blocks paid with no rights record', async () => {
    const c = await activeCreation();
    const res = await goPaid(c.id);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('rule_violation');
  });

  it('blocks paid with a self-declared (draft or submitted) record', async () => {
    const c = await activeCreation();
    const id = await rights(c.id);
    expect((await goPaid(c.id)).statusCode).toBe(422);
    await owner.req('PATCH', `/api/v1/rights/record/${id}`, { reviewState: 'submitted' });
    expect((await goPaid(c.id)).statusCode).toBe(422);
  });

  it('blocks paid when the approved scope does not include paid_sale', async () => {
    const c = await activeCreation();
    const id = await rights(c.id, { ...FULL, paid_sale: false });
    await owner.req('PATCH', `/api/v1/rights/record/${id}`, { reviewState: 'submitted' });
    await mod.req('PATCH', `/api/v1/admin/reviews/rights/${id}`, { reviewState: 'approved', note: 'ok' });
    expect((await goPaid(c.id)).statusCode).toBe(422);
  });

  it('blocks paid when the approved grant has expired', async () => {
    const c = await activeCreation();
    const id = await rights(c.id, FULL, { validUntil: '2020-01-01' });
    await owner.req('PATCH', `/api/v1/rights/record/${id}`, { reviewState: 'submitted' });
    await mod.req('PATCH', `/api/v1/admin/reviews/rights/${id}`, { reviewState: 'approved', note: 'ok' });
    expect((await goPaid(c.id)).statusCode).toBe(422);
  });

  it('allows paid after moderator approval with paid_sale, and revocation drops it', async () => {
    const c = await activeCreation();
    const id = await rights(c.id);
    await owner.req('PATCH', `/api/v1/rights/record/${id}`, { reviewState: 'submitted' });
    const approved = await mod.req('PATCH', `/api/v1/admin/reviews/rights/${id}`, { reviewState: 'approved', note: '증빙 확인' });
    expect(approved.json().reviewState).toBe('approved');
    expect((await goPaid(c.id)).json().saleMode).toBe('paid');
    await mod.req('PATCH', `/api/v1/admin/reviews/rights/${id}`, { reviewState: 'revoked', note: '이의 제기 접수' });
    const { rows } = await sql.query('SELECT sale_mode FROM creations WHERE id = $1', [c.id]);
    expect(rows[0].sale_mode).toBe('none');
  });

  it('the database itself refuses paid without rights (not only the API)', async () => {
    const c = await activeCreation();
    await expect(sql.query("UPDATE creations SET sale_mode = 'paid' WHERE id = $1", [c.id])).rejects.toThrow(/paid sale requires/);
  });
});

describe('rights review workflow', () => {
  it('owner cannot approve their own record', async () => {
    const c = await activeCreation();
    const id = await rights(c.id);
    await owner.req('PATCH', `/api/v1/rights/record/${id}`, { reviewState: 'submitted' });
    expect((await owner.req('PATCH', `/api/v1/admin/reviews/rights/${id}`, { reviewState: 'approved', note: 'me' })).statusCode).toBe(403);
    const { rows } = await sql.query('SELECT review_state FROM rights_records WHERE id = $1', [id]);
    expect(rows[0].review_state).toBe('submitted');
  });

  it('locks content once submitted; needs_info reopens editing', async () => {
    const c = await activeCreation();
    const id = await rights(c.id);
    await owner.req('PATCH', `/api/v1/rights/record/${id}`, { reviewState: 'submitted' });
    expect((await owner.req('PATCH', `/api/v1/rights/record/${id}`, { declaration: 'changed' })).statusCode).toBe(403);
    await mod.req('PATCH', `/api/v1/admin/reviews/rights/${id}`, { reviewState: 'needs_info', note: '증빙 추가 필요' });
    expect((await owner.req('PATCH', `/api/v1/rights/record/${id}`, { declaration: 'changed' })).statusCode).toBe(200);
  });

  it('evidence must be the owner\'s own rights_evidence asset; staff can access it, others cannot', async () => {
    const c = await activeCreation();
    const other = await signup(app, ['creator']);
    const foreign = await upload(other, PDF_CLEAN, { filename: 'x.pdf', mime: 'application/pdf', purpose: 'rights_evidence' });
    const bad = await owner.req('POST', `/api/v1/rights/${c.id}`, { rightsType: 'licensed', scope: FULL, evidenceAssetId: foreign.assetId });
    expect(bad.statusCode).toBe(422);
    const mine = await upload(owner, PDF_CLEAN, { filename: 'license.pdf', mime: 'application/pdf', purpose: 'rights_evidence' });
    expect((await owner.req('POST', `/api/v1/rights/${c.id}`, { rightsType: 'licensed', scope: FULL, evidenceAssetId: mine.assetId })).statusCode).toBe(201);
    expect((await mod.req('GET', `/api/v1/assets/${mine.assetId}`)).json().downloadUrl).toBeTruthy();
    expect((await other.req('GET', `/api/v1/assets/${mine.assetId}`)).statusCode).toBe(404);
    const { rows } = await sql.query("SELECT 1 FROM audit_events WHERE action = 'asset.evidence_access_granted' AND object_id = $1 AND actor_id = $2", [mine.assetId, mod.userId]);
    expect(rows).toHaveLength(1);
  });
});
