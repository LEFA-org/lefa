// 08-04 · 08-09 통합 테스트 (lefa_test DB, 실제 웹 경로): 웹 액션도 같은 Idempotency-Key로 다시 보내면 처음 결과를 (다시 만들지 않는다),
// 읽기 전용 토큰은 읽기만
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('web action retries and read-only tokens', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  let me = ''; let cookie = ''; let project = '';
  const stamp = Date.now();
  const V1 = 'http://lefa.local/api/litor/v1';
  const rpc = (mod: string, fn: string, args: unknown[], key?: string) => app.request(`http://lefa.local/api/rpc/${mod}/${fn}`, {
    method: 'POST', body: wire.encode(args),
    headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', cookie: `lefa_session=${cookie}`, ...(key ? { 'idempotency-key': key } : {}) } });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-sec-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    const [u] = await db.insert(t.users).values({ email: `sec-${stamp}@t.local`, passwordHash: 'x' }).returning(); me = u!.id;
    await db.insert(t.profiles).values({ userId: me, displayName: 'Sec', handle: `sec-${stamp}` });
    cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: me, expiresAt: new Date(Date.now() + 3600_000) });
    const [pr] = await db.insert(t.projects).values({ ownerId: me, title: 'Retry', slug: `retry-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning(); project = pr!.id;
  });

  it('a web action sent again with the same key returns the first answer and does nothing twice (08-04)', async () => {
    const count = async () => (await db.select().from(t.comments).where(o.eq(t.comments.targetId, project))).length;
    const key = `retry-${randomBytes(8).toString('hex')}`;
    const first = await rpc('comments', 'addComment', ['project', project, 'Only once please'], key);
    expect(first.status).toBe(200);
    const firstBody = await first.text();
    const again = await rpc('comments', 'addComment', ['project', project, 'Only once please'], key);
    expect(again.headers.get('idempotent-replayed')).toBe('true');
    expect(await again.text()).toBe(firstBody);
    expect(await count()).toBe(1);
    // 같은 키로 다른 요청이면 거절
    expect((await rpc('comments', 'addComment', ['project', project, 'Something else entirely, longer'], key)).status).toBe(422);
    expect(await count()).toBe(1);
    // 키가 다르면 새 요청
    await rpc('comments', 'addComment', ['project', project, 'Only once please'], `retry-${randomBytes(8).toString('hex')}`);
    expect(await count()).toBe(2);
    // 키는 세션마다 따로 — 다른 사람이 같은 키를 써도 그 사람의 첫 요청
    const other = randomBytes(24).toString('base64url');
    const [u2] = await db.insert(t.users).values({ email: `sec2-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u2!.id, displayName: 'Sec two' });
    await db.insert(t.sessions).values({ id: createHash('sha256').update(other).digest('hex'), userId: u2!.id, expiresAt: new Date(Date.now() + 3600_000) });
    const theirs = await app.request(`http://lefa.local/api/rpc/comments/addComment`, { method: 'POST', body: wire.encode(['project', project, 'Only once please']),
      headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', cookie: `lefa_session=${other}`, 'idempotency-key': key } });
    expect(theirs.headers.get('idempotent-replayed')).toBeNull();
    expect(await count()).toBe(3);
  });

  it('a read-only token can read but not write (08-09)', async () => {
    const { createToken } = await import('../src/lib/tokens');
    const read = await createToken(me, 'Reader', 'read'); const full = await createToken(me, 'Writer');
    const as = (tok: string, path: string, init: RequestInit = {}) => app.request(`${V1}${path}`, { ...init, headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
    expect((await as(read, '/me')).status).toBe(200);
    expect((await as(read, '/projects')).status).toBe(200);
    const denied = await as(read, '/projects', { method: 'POST', body: JSON.stringify({ title: 'Nope' }) });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ code: 'forbidden', error: expect.stringContaining('only read') });
    expect((await as(full, '/projects', { method: 'POST', body: JSON.stringify({ title: 'Yes' }) })).status).toBe(201);
    // Settings에서 만든 읽기 전용 토큰
    const made = wire.decode<{ data?: { ok: boolean; token?: string } }>(await (await app.request('http://lefa.local/api/rpc/settings/newToken', {
      method: 'POST', body: (() => { const b = new FormData(); b.append('__1:name', 'Dashboard'); b.append('__1:readOnly', 'on'); b.set('__args', wire.encode([null, { __form: 1 }])); return b; })(),
      headers: { 'x-lefa-rpc': '1', cookie: `lefa_session=${cookie}` } })).text());
    expect(made.data?.token).toMatch(/^lefa_/);
    const [row] = await db.select().from(t.apiTokens).where(o.and(o.eq(t.apiTokens.userId, me), o.eq(t.apiTokens.name, 'Dashboard')));
    expect(row?.scope).toBe('read');
  });
});
