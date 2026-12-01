// 크기 · 횟수 제한: 본문을 읽기 전에 413, 토큰마다 쓰기 횟수 429, 변환 대기 수 (lefa_test DB)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('rateLimited (shared in Postgres, 08-10)', () => {
  it('counts within the window, forgets older hits, and lets no more than the limit through at once', async () => {
    const { rateLimited } = await import('../src/lib/limits');
    const k = `unit-${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(await rateLimited(k, 3, 400)).toBe(false);
    expect(await rateLimited(k, 3, 400)).toBe(true);
    await new Promise((r) => setTimeout(r, 450));
    expect(await rateLimited(k, 3, 400)).toBe(false); // 처음 것들이 창 밖으로 나갔다
    // 동시에 20개가 와도 5개만 — 프로세스 여러 대가 같은 DB를 볼 때와 같다
    const k2 = `burst-${Math.random()}`;
    const r = await Promise.all(Array.from({ length: 20 }, () => rateLimited(k2, 5, 60_000)));
    expect(r.filter((x) => !x)).toHaveLength(5);
  });
});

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
    await limits.resetLimits('litor:');
    const [n] = limits.LIMITS.litorWritesPerToken;
    const post = () => app.request(`${V1}/projects`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    for (let i = 0; i < n; i++) expect((await post()).status).not.toBe(429);
    const r = await post();
    expect(r.status).toBe(429);
    expect((await app.request(`${V1}/me`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
    await limits.resetLimits('litor:');
  });

  it('stops new uploads while too many versions are still converting', async () => {
    const [p] = await db.insert(t.projects).values({ ownerId: me, title: 'Busy', slug: `busy-${Date.now()}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    expect(await up.uploadBlocked(me)).toBeNull();
    await db.insert(t.revisions).values(Array.from({ length: limits.MAX_PENDING_CONVERSIONS }, (_, i) => ({ projectId: p!.id, number: i + 1, source: 'litor' as const, sourceFileKey: `sources/x/${i}`, sourceFileName: 'm.ldr' })));
    expect(await up.uploadBlocked(me)).toMatch(/still converting/);
  });

  it('stops new uploads from anyone while the whole conversion queue is full (08-10)', async () => {
    const [u] = await db.insert(t.users).values({ email: `limits-q-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    expect(await up.uploadBlocked(u!.id)).toBeNull();
    const filler = await db.insert(t.jobs).values(Array.from({ length: limits.MAX_QUEUED_CONVERSIONS }, () => ({ kind: 'convert_revision', payload: { revisionId: '00000000-0000-0000-0000-000000000000', filler: true }, runAfter: new Date(Date.now() + 3600_000) }))).returning({ id: t.jobs.id });
    try { expect(await up.uploadBlocked(u!.id)).toMatch(/a lot of models/); }
    finally { const { inArray } = await import('drizzle-orm'); await db.delete(t.jobs).where(inArray(t.jobs.id, filler.map((f) => f.id))); }
    expect(await up.uploadBlocked(u!.id)).toBeNull();
  });

  it('limits comments from one network across accounts (08-11)', async () => {
    const { createHash, randomBytes } = await import('node:crypto');
    const wire = await import('../src/wire');
    const [pr] = await db.insert(t.projects).values({ ownerId: me, title: 'Chatty', slug: `chatty-${Date.now()}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    await limits.resetLimits(`comment-ip:${ip}`);
    const say = async (cookie: string, n: number, from = ip) => wire.decode<{ data?: { ok: boolean; error?: string } }>(await (await app.request('http://lefa.local/api/rpc/comments/addComment', { method: 'POST', body: wire.encode(['project', pr!.id, `hello ${n}`]),
      headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', cookie: `lefa_session=${cookie}`, 'x-forwarded-for': from } })).text());
    const cookies: string[] = [];
    for (let i = 0; i < 4; i++) {
      const [x] = await db.insert(t.users).values({ email: `limits-c${i}-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: x!.id, displayName: `Chatty ${i}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: x!.id, expiresAt: new Date(Date.now() + 3600_000) });
      cookies.push(cookie);
    }
    const [n] = limits.LIMITS.commentsPerIp;
    let sent = 0;
    for (let i = 0; i < n; i++) expect((await say(cookies[Math.floor(i / 8)]!, sent++)).data?.ok).toBe(true); // 한 사람 8개씩 — 1분 10개 아래
    const over = await say(cookies[3]!, sent++);
    expect(over.data).toMatchObject({ ok: false, error: expect.stringContaining('your network') });
    // 다른 네트워크는 그대로
    expect((await say(cookies[3]!, sent++, '198.51.100.7')).data?.ok).toBe(true);
  });
});
