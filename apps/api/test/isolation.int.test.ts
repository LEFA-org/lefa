// 02-09 · 남의 계정 데이터는 보이지도 바뀌지도 않는다: 토큰 · Wanted List · 부품 사기 · 주문 · 운영 화면 · Litor API (lefa_test DB)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('one account cannot reach another', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  const who: Record<'ana' | 'ben', { id: string; cookie: string; token: string; tokenId: string; list: string; project: string }> = {} as never;
  const web = (path: string, cookie: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); headers.set('cookie', `lefa_session=${cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  /** 화면 데이터: { data } · { notFound } · { redirect } */
  const load = async (name: string, path: string, params: Record<string, string>, as: 'ana' | 'ben') => {
    const sp = new URLSearchParams({ __p: JSON.stringify(params), __path: path });
    return wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${sp}`, who[as].cookie)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: 'ana' | 'ben') =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, who[as].cookie, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const litor = (path: string, as: 'ana' | 'ben') => app.request(`http://lefa.local/api/litor/v1${path}`, { headers: { authorization: `Bearer ${who[as].token}` } });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-iso-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    const { createToken } = await import('../src/lib/tokens');
    for (const name of ['ana', 'ben'] as const) {
      const [u] = await db.insert(t.users).values({ email: `iso-${name}-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      const token = await createToken(u!.id, `Litor on ${name}`);
      const [l] = await db.insert(t.wantedLists).values({ ownerId: u!.id, name: `${name}'s list` }).returning();
      const [p] = await db.insert(t.projects).values({ ownerId: u!.id, title: `${name}'s draft`, slug: `${name}-${Date.now()}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS }).returning();
      who[name] = { id: u!.id, cookie, token, tokenId: createHash('sha256').update(token).digest('hex'), list: l!.id, project: p!.id };
    }
  });

  it('shows and revokes only your own tokens', async () => {
    const mine = await load('settings', '/settings/connections', { section: 'connections' }, 'ben');
    expect(mine.data.tokens.map((x: { name: string }) => x.name)).toEqual(['Litor on ben']);
    await rpc('settings', 'revokeToken', [who.ana.tokenId], 'ben'); // 남의 토큰 id를 알아도
    expect(await db.select().from(t.apiTokens).where(o.eq(t.apiTokens.id, who.ana.tokenId))).toHaveLength(1);
    expect((await litor('/me', 'ana')).status).toBe(200);
  });

  it('hides another person’s lists, quotes, drafts and the staff screens', async () => {
    expect((await load('wanted', `/library/wanted/${who.ana.list}`, { id: who.ana.list }, 'ana')).data).toBeTruthy();
    expect(await load('wanted', `/library/wanted/${who.ana.list}`, { id: who.ana.list }, 'ben')).toMatchObject({ notFound: true });
    expect(await load('get-parts', `/get-parts/${who.ana.list}`, { id: who.ana.list }, 'ben')).toMatchObject({ notFound: true });
    expect(await load('studio-project', `/studio/projects/${who.ana.project}`, { id: who.ana.project }, 'ben')).toMatchObject({ notFound: true });
    expect(await load('project', `/projects/${who.ana.project}`, { id: who.ana.project }, 'ben')).toMatchObject({ notFound: true });
    for (const name of ['ops-quotes', 'ops-orders', 'ops-suppliers', 'ops-payments']) expect(await load(name, `/${name.replace('-', '/')}`, {}, 'ben'), name).toMatchObject({ notFound: true });
    // 직접 판매는 기본으로 꺼져 있다 — 켰을 때도 남의 주문은 보이지 않는다
    expect(await load('orders', '/orders', {}, 'ben')).toMatchObject({ notFound: true });
    process.env.COMMERCE_ENABLED = '1';
    try {
      const orders = await load('orders', '/orders', {}, 'ben');
      expect(JSON.stringify(orders.data)).not.toContain(who.ana.id);
    } finally { delete process.env.COMMERCE_ENABLED; }
  });

  it('a plan for another person’s list is not theirs to see or start', async () => {
    expect(await load('wanted-plan', `/library/wanted/${who.ana.list}/plan`, { id: who.ana.list }, 'ben')).toMatchObject({ notFound: true });
    expect(await rpc('plans', 'startPlan', [who.ana.list], 'ben')).toEqual({ error: 'That list is gone.' });
    expect((await web(`/api/wanted/${who.ana.list}/plan.xml`, who.ben.cookie)).status).toBe(404);
  });

  it('keeps one token to its own account on the Litor API', async () => {
    expect((await litor(`/projects/${who.ana.project}`, 'ben')).status).toBe(404);
    expect((await litor(`/projects/${who.ana.project}/revisions`, 'ben')).status).toBe(404);
    const list = await (await litor('/projects', 'ben')).json() as { projects: { id: string }[] };
    expect(list.projects.map((p) => p.id)).toEqual([who.ben.project]);
  });
});
