// Litor 연동 안전: 오래 안 쓴 토큰 · PKCE · Idempotency-Key (lefa_test DB)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('Litor integration safety', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let tokens: typeof import('../src/lib/tokens'); let me = ''; let token = '';
  const V1 = 'http://lefa.local/api/litor/v1';
  const call = (path: string, init: RequestInit & { key?: string } = {}) => {
    const h = new Headers(init.headers); h.set('authorization', `Bearer ${token}`); if (init.key) h.set('idempotency-key', init.key);
    if (typeof init.body === 'string') h.set('content-type', 'application/json');
    return app.request(`${V1}${path}`, { ...init, headers: h });
  };
  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-litorsafe-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; tokens = await import('../src/lib/tokens');
    const [u] = await db.insert(t.users).values({ email: `ls-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); me = u!.id;
    await db.insert(t.profiles).values({ userId: me, displayName: 'Safe Litor' });
    token = await tokens.createToken(me, 'Litor on test');
  });

  it('stops accepting a token that has gone unused for 180 days', async () => {
    const old = await tokens.createToken(me, 'Old Mac');
    const id = createHash('sha256').update(old).digest('hex');
    await db.update(t.apiTokens).set({ lastUsedAt: new Date(Date.now() - (tokens.TOKEN_IDLE_DAYS + 1) * 86_400_000) }).where(o.eq(t.apiTokens.id, id));
    expect((await app.request(`${V1}/me`, { headers: { authorization: `Bearer ${old}` } })).status).toBe(401);
    await db.update(t.apiTokens).set({ lastUsedAt: new Date(Date.now() - 10 * 86_400_000) }).where(o.eq(t.apiTokens.id, id));
    expect((await app.request(`${V1}/me`, { headers: { authorization: `Bearer ${old}` } })).status).toBe(200);
  });

  it('requires the PKCE verifier that matches the challenge', async () => {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const exchange = (body: Record<string, string>) => app.request(`${V1}/connect/exchange`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    expect((await exchange({ code: await tokens.createConnectCode(me, 'Litor on A', challenge) })).status).toBe(400); // verifier 없음
    expect((await exchange({ code: await tokens.createConnectCode(me, 'Litor on A', challenge), code_verifier: randomBytes(32).toString('base64url') })).status).toBe(400);
    const ok = await exchange({ code: await tokens.createConnectCode(me, 'Litor on A', challenge), code_verifier: verifier });
    expect(ok.status).toBe(200);
    expect((await ok.json() as { token: string }).token).toMatch(/^lefa_/);
    // PKCE 전에 만든 코드(challenge 없음)는 더는 바뀌지 않는다
    const legacy = randomBytes(32).toString('base64url');
    await db.insert(t.connectCodes).values({ id: createHash('sha256').update(legacy).digest('hex'), userId: me, tokenName: 'Litor on B', expiresAt: new Date(Date.now() + 60_000) });
    expect((await exchange({ code: legacy })).status).toBe(400);
    expect(tokens.pkceChallenge('short')).toBeNull();
  });

  it('replays the first result for a repeated Idempotency-Key instead of doing it twice', async () => {
    const key = `create-${Date.now()}`;
    const a = await call('/projects', { method: 'POST', body: JSON.stringify({ title: 'Once' }), key });
    const b = await call('/projects', { method: 'POST', body: JSON.stringify({ title: 'Once' }), key });
    expect(a.status).toBe(201); expect(b.status).toBe(201);
    expect(b.headers.get('idempotent-replayed')).toBe('true');
    const pa = (await a.json() as { project: { id: string } }).project; const pb = (await b.json() as { project: { id: string } }).project;
    expect(pb.id).toBe(pa.id);
    expect(await db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, me), o.eq(t.projects.title, 'Once')))).toHaveLength(1);
    // 같은 키로 다른 요청은 422, 형식이 틀린 키는 400
    expect((await call(`/projects/${pa.id}`, { method: 'PATCH', body: JSON.stringify({ title: 'Twice' }), key })).status).toBe(422);
    expect((await call('/projects', { method: 'POST', body: JSON.stringify({ title: 'x' }), key: 'bad key!' })).status).toBe(400);
    // 키가 없으면 그대로 두 번
    await call('/projects', { method: 'POST', body: JSON.stringify({ title: 'Twice' }) }); await call('/projects', { method: 'POST', body: JSON.stringify({ title: 'Twice' }) });
    expect(await db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, me), o.eq(t.projects.title, 'Twice')))).toHaveLength(2);
  });

  it('lets a request that failed be retried with the same key', async () => {
    const key = `fail-${Date.now()}`;
    expect((await call('/projects/00000000-0000-0000-0000-000000000000', { method: 'PATCH', body: JSON.stringify({ title: 'x' }), key })).status).toBe(404);
    // 404 같은 확정된 답은 그대로 돌려준다 (다시 해도 같다)
    const again = await call('/projects/00000000-0000-0000-0000-000000000000', { method: 'PATCH', body: JSON.stringify({ title: 'x' }), key });
    expect(again.status).toBe(404); expect(again.headers.get('idempotent-replayed')).toBe('true');
  });
});
