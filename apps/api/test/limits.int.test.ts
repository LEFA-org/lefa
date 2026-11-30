// 크기 · 횟수 제한: 본문을 읽기 전에 413, 토큰마다 쓰기 횟수 429, 변환 대기 수 (lefa_test DB)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { rateLimited } from '../src/lib/limits';

describe('rateLimited', () => {
  it('counts within the window and forgets older hits', () => {
    const k = `unit-${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(rateLimited(k, 3, 1000, 10_000 + i)).toBe(false);
    expect(rateLimited(k, 3, 1000, 10_500)).toBe(true);
    expect(rateLimited(k, 3, 1000, 11_100)).toBe(false); // 처음 것들이 창 밖으로 나갔다
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('request limits', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let up: typeof import('../src/lib/revision-upload'); let limits: typeof import('../src/lib/limits');
  let token = ''; let me = '';
  const V1 = 'http://lefa.local/api/litor/v1';
  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-limits-'));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    up = await import('../src/lib/revision-upload'); limits = await import('../src/lib/limits');
    const [u] = await db.insert(t.users).values({ email: `limits-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); me = u!.id;
    await db.insert(t.profiles).values({ userId: me, displayName: 'Limits' });
    token = await (await import('../src/lib/tokens')).createToken(me, 'Litor on test');
  });

  it('rejects an oversized body with 413 before reading it', async () => {
    const r = await app.request(`${V1}/projects`, { method: 'POST', body: JSON.stringify({ title: 'x'.repeat(2 * 1024 * 1024) }), headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ error: 'That request is larger than 1 MB.', code: 'too_large' });
  });

  it('limits writes per token with 429, and leaves reads alone', async () => {
    limits.resetLimits();
    const [n] = limits.LIMITS.litorWritesPerToken;
    const post = () => app.request(`${V1}/projects`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    for (let i = 0; i < n; i++) expect((await post()).status).not.toBe(429);
    const r = await post();
    expect(r.status).toBe(429);
    expect((await app.request(`${V1}/me`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
    limits.resetLimits();
  });

  it('stops new uploads while too many versions are still converting', async () => {
    const [p] = await db.insert(t.projects).values({ ownerId: me, title: 'Busy', slug: `busy-${Date.now()}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    expect(await up.uploadBlocked(me)).toBeNull();
    await db.insert(t.revisions).values(Array.from({ length: limits.MAX_PENDING_CONVERSIONS }, (_, i) => ({ projectId: p!.id, number: i + 1, source: 'litor' as const, sourceFileKey: `sources/x/${i}`, sourceFileName: 'm.ldr' })));
    expect(await up.uploadBlocked(me)).toMatch(/still converting/);
  });
});
