import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { guest, makeApp, newCreation, PNG_1PX, publish, signup, sql, upload, type Client } from './helpers.js';

// UAT: "창작자 A의 비공개 Draft URL을 B가 열어도 내용·파일 노출이 없다." (FND-03, FND-05)
let app: FastifyInstance;
let a: Client, b: Client;
let draft: { id: string; slug: string };
let fileId: string;

beforeAll(async () => {
  app = await makeApp();
  a = await signup(app, ['creator']);
  b = await signup(app, ['creator']);
  draft = await newCreation(a, 'A의 비밀 초안');
  const up = await upload(a, PNG_1PX, { filename: 'secret.png', mime: 'image/png', purpose: 'gallery' });
  expect(up.put!.statusCode).toBe(200);
  fileId = up.assetId!;
  await a.req('POST', `/api/v1/creations/${draft.id}/releases`, { version: '0.1', changelog: 'wip' });
});
afterAll(async () => { await app.close(); });

describe('private draft isolation', () => {
  it('owner can read their draft', async () => {
    const res = await a.req('GET', `/api/v1/creations/${draft.slug}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().viewer.isOwner).toBe(true);
    expect(res.json().releases).toHaveLength(1);
  });

  it('another creator and guests get 404 by slug and by id (existence not leaked)', async () => {
    for (const c of [b, guest(app)]) {
      expect((await c.req('GET', `/api/v1/creations/${draft.slug}`)).statusCode).toBe(404);
      expect((await c.req('GET', `/api/v1/creations/${draft.id}`)).statusCode).toBe(404);
      expect((await c.req('GET', `/api/v1/creations/${draft.id}/releases`)).statusCode).toBe(404);
    }
  });

  it('another creator cannot modify, add releases or rights to the draft', async () => {
    expect((await b.req('PATCH', `/api/v1/creations/${draft.id}`, { title: 'pwned' })).statusCode).toBe(404);
    expect((await b.req('POST', `/api/v1/creations/${draft.id}/releases`, { version: '9.9' })).statusCode).toBe(404);
    expect((await b.req('POST', `/api/v1/rights/${draft.id}`, { rightsType: 'original', scope: {} })).statusCode).toBe(404);
    const { rows } = await sql.query('SELECT title FROM creations WHERE id = $1', [draft.id]);
    expect(rows[0].title).toBe('A의 비밀 초안');
  });

  it('draft does not appear in the public feed or the other creator studio', async () => {
    const feed = await guest(app).req('GET', '/api/v1/creations?limit=48');
    expect(feed.json().items.map((i: any) => i.id)).not.toContain(draft.id);
    const studio = await b.req('GET', '/api/v1/studio/creations');
    expect(studio.json().items.map((i: any) => i.id)).not.toContain(draft.id);
  });

  it('another creator cannot get file metadata or a signed URL for A\'s private file', async () => {
    expect((await b.req('GET', `/api/v1/assets/${fileId}`)).statusCode).toBe(404);
    expect((await guest(app).req('GET', `/api/v1/assets/${fileId}`)).statusCode).toBe(404);
    expect((await b.req('GET', `/api/v1/assets/${fileId}/public`)).statusCode).toBe(404);
  });

  it('signed download URLs are required, tamper-proof and expire', async () => {
    const meta = await a.req('GET', `/api/v1/assets/${fileId}`);
    const url: string = meta.json().downloadUrl;
    const ok = await guest(app).req('GET', url);
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-security-policy']).toContain('sandbox');
    expect((await guest(app).req('GET', `/api/v1/assets/${fileId}/content`)).statusCode).toBe(400);
    expect((await guest(app).req('GET', url.replace(/sig=[^&]+/, 'sig=AAAA'))).statusCode).toBe(403);
    const past = Math.floor(Date.now() / 1000) - 10;
    expect((await guest(app).req('GET', url.replace(/exp=\d+/, `exp=${past}`))).statusCode).toBe(403);
  });

  it('another user cannot complete an upload with someone else\'s signed upload URL', async () => {
    const pre = await a.req('POST', '/api/v1/assets/presign', { filename: 'x.png', mime: 'image/png', byteSize: PNG_1PX.length, purpose: 'gallery' });
    const res = await b.req('PUT', pre.json().upload.url, PNG_1PX, { 'content-type': 'image/png' });
    expect(res.statusCode).toBe(404);
  });

  it('RLS blocks the request role even with raw SQL (defense in depth)', async () => {
    const client = await sql.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE lefa_app');
      await client.query("SELECT set_config('app.user_id', $1, true), set_config('app.roles', 'user,creator', true)", [b.userId]);
      const c = await client.query('SELECT count(*)::int AS n FROM creations WHERE id = $1', [draft.id]);
      const f = await client.query('SELECT count(*)::int AS n FROM assets WHERE id = $1', [fileId]);
      const r = await client.query('SELECT count(*)::int AS n FROM creation_releases WHERE creation_id = $1', [draft.id]);
      const upd = await client.query("UPDATE creations SET title = 'x' WHERE id = $1", [draft.id]);
      expect([c.rows[0].n, f.rows[0].n, r.rows[0].n, upd.rowCount]).toEqual([0, 0, 0, 0]);
      for (const table of ['sessions', 'user_credentials']) {
        await client.query('SAVEPOINT s');
        await expect(client.query(`SELECT * FROM ${table} LIMIT 1`)).rejects.toThrow(/permission denied/);
        await client.query('ROLLBACK TO SAVEPOINT s');
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('public creations are visible to guests once the owner publishes', async () => {
    await publish(a, draft.id);
    const res = await guest(app).req('GET', `/api/v1/creations/${draft.slug}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().viewer.isOwner).toBe(false);
    expect(res.json().rights).toBeUndefined();
    // Unpublished (draft) release stays hidden from guests.
    expect(res.json().releases).toHaveLength(0);
  });
});
