// 전시 구성(S03)의 대표 이미지 · 시리즈 연결 (통합 — lefa_test DB, 실제 웹 경로): 주인만 · 남의 것은 404 · 연결은 맨 뒤 · 열어 둔 시리즈 편집은 덮어쓰지 않는다 ·
// 게시한 작품의 대표 이미지는 고치는 쪽만 바뀐다 · 꺼져 있으면 액션이 없다
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
/* eslint-disable @typescript-eslint/no-explicit-any */

describe.skipIf(!url)('story editor: series links and featured image', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const works: Record<'first' | 'second' | 'theirs', string> = {} as never;
  const photos: string[] = [];

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('x-forwarded-for', `203.0.113.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (id: string, as: Who) => wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-project-story?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: '/' })}`, as)).text());
  const call = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  const link = (workId: string, seriesId: string, on: boolean, as: Who = who.a) => call('story-edit', 'linkStorySeries', [workId, seriesId, on], as);
  const inSeries = async (id: string) => (await db.execute(o.sql`select project_id from series_works where series_id = ${id} order by position`) as unknown as { project_id: string }[]).map((r) => r.project_id);
  const version = async (id: string) => ((await db.execute(o.sql`select updated_at::text as v from series where id = ${id}`)) as unknown as { v: string }[])[0]!.v;
  const newSeries = async (owner: Who, title: string) => (await db.insert(t.series).values({ ownerId: owner.id, title, visibility: 'public' }).returning())[0]!.id;

  beforeAll(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `story-edit-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Edit ${name}`, handle: `se${name}${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    for (const [key, owner] of [['first', 'a'], ['second', 'a'], ['theirs', 'b']] as const) {
      const [p] = await db.insert(t.projects).values({ ownerId: who[owner].id, title: `Work ${key}`, slug: `story-edit-${key}-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
      works[key] = p!.id;
    }
    for (let i = 0; i < 2; i++) {
      const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/story-edit-${stamp}-${i}.png`, mime: 'image/png', width: 4, height: 3, bytes: 10 }).returning();
      photos.push(m!.id);
      await db.insert(t.projectMedia).values({ projectId: works.first, mediaId: m!.id, position: i });
    }
    await db.update(t.projects).set({ coverMediaId: photos[0]!, publishedCoverMediaId: photos[0]! }).where(o.eq(t.projects.id, works.first));
  });

  it('links a work to the end of my series and unlinks it, moving the series version', async () => {
    const id = await newSeries(who.a, 'Zoo');
    expect((await link(works.second, id, true)).data?.ok).toBe(true);
    const before = await version(id);
    expect((await link(works.first, id, true)).data?.ok).toBe(true);
    expect((await link(works.first, id, true)).data?.ok).toBe(true); // 두 번 눌러도 한 번
    expect(await inSeries(id)).toEqual([works.second, works.first]);
    expect(await version(id)).not.toBe(before);
    const page = await load(works.first, who.a);
    expect(page.data.edit.series.find((s: any) => s.id === id)).toMatchObject({ count: 2, position: 2, visibility: 'public' });
    expect((await link(works.first, id, false)).data?.ok).toBe(true);
    expect(await inSeries(id)).toEqual([works.second]);
  });

  it('is only for the owner: someone else’s work or series is not found', async () => {
    const mine = await newSeries(who.a, 'Mine'); const other = await newSeries(who.b, 'Theirs');
    expect((await link(works.first, other, true)).notFound).toBe(true);
    expect((await link(works.theirs, mine, true)).notFound).toBe(true);
    expect((await link(works.first, mine, true, who.b)).notFound).toBe(true);
    expect((await link(works.first, 'nope', true)).notFound).toBe(true);
    expect(await inSeries(mine)).toEqual([]); expect(await inSeries(other)).toEqual([]);
    expect((await load(works.first, who.b)).notFound).toBe(true);
    expect((await call('story-edit', 'createStorySeries', [works.theirs, 'Sneaky', 'public'], who.a)).notFound).toBe(true);
    expect((await load(works.first, who.a)).data.edit.series.map((s: any) => s.id)).not.toContain(other);
  });

  it('makes a new series with the work in it, private unless chosen', async () => {
    expect((await call('story-edit', 'createStorySeries', [works.first, '  ', 'public'], who.a)).data).toEqual({ error: 'Enter a title.' });
    expect((await call('story-edit', 'createStorySeries', [works.first, 'Desk', 'whatever'], who.a)).data?.ok).toBe(true);
    const made = (await load(works.first, who.a)).data.edit.series.find((s: any) => s.title === 'Desk');
    expect(made).toMatchObject({ visibility: 'private', count: 1, position: 1 });
  });

  it('keeps a published work’s new featured image on the editing side until it is published', async () => {
    const first = (await load(works.first, who.a)).data.edit;
    expect(first).toMatchObject({ coverId: photos[0], coverPending: false });
    expect(first.photos.map((p: any) => p.id)).toEqual(photos);
    expect((await call('studio', 'setCover', [works.first, photos[1], photos[0]], who.a)).data).toMatchObject({ ok: true });
    expect((await load(works.first, who.a)).data.edit).toMatchObject({ coverId: photos[1], coverPending: true });
    const [p] = await db.select({ live: t.projects.publishedCoverMediaId }).from(t.projects).where(o.eq(t.projects.id, works.first));
    expect(p!.live).toBe(photos[0]);
  });

  it('has no such action while the creator space is off', async () => {
    const id = await newSeries(who.a, 'Off');
    process.env.CREATOR_SPACE_ENABLED = '';
    try {
      expect((await web('/api/rpc/story-edit/linkStorySeries', who.a, { method: 'POST', body: wire.encode([works.first, id, true]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).status).toBe(404);
    } finally { process.env.CREATOR_SPACE_ENABLED = '1'; }
    expect(await inSeries(id)).toEqual([]);
  });
});
