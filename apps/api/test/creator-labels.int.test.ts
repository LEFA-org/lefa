// /r/<slug>의 대상 확장 (프로필 · 시리즈 · 전시)과 QR 라벨 화면 로더 (통합 — lefa_test DB, 실제 웹 경로):
// 내 것만(남의 것은 404), 지금 공개인 것만 주소를 만들고, 공개가 아니게 되면 없는 slug와 똑같이 404. CREATOR_SPACE_ENABLED가 꺼지면 404(작품 링크는 그대로)
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)('QR labels and short links for profiles, series and exhibitions', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string; handle: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const load = async (name: string, params: Record<string, string>, path: string, as: Who | null, query: Record<string, string> = {}) => {
    const headers = new Headers({ 'x-forwarded-host': 'lefa.test:3000' });
    if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    const q = new URLSearchParams({ ...query, __p: JSON.stringify(params), __path: path });
    return wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await app.request(`http://lefa.local/api/load/${name}?${q}`, { headers })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const open = (slug: string, query: Record<string, string> = {}) => load('short-link', { slug }, `/r/${slug}`, null, query);
  const labels = (as: Who | null, query: Record<string, string>) => load('studio-portfolio-labels', {}, '/studio/portfolio/labels', as, query);
  const slugOf = (r: Awaited<ReturnType<typeof labels>>) => r.data.link.url.split('/r/')[1] as string;

  const work = async (owner: Who, patch: Record<string, unknown> = {}) =>
    (await db.insert(t.projects).values({ ownerId: owner.id, title: 'Label work', slug: `lw-${randomBytes(6).toString('hex')}`, description: 'Gears\nand chains.', status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date('2026-03-04'), ...patch }).returning())[0]!.id;

  beforeAll(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `labels-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      const handle = `lbl_${name}_${stamp}`.slice(0, 30);
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Labels ${name}`, handle, bio: 'Bio line' });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
  });

  it('a work label: the short address opens the work, ?scene= is passed on, and the same link is reused', async () => {
    const id = await work(who.a);
    const r = await labels(who.a, { kind: 'project', id });
    expect(r.data.selected).toMatchObject({ id, open: true, blurb: 'Gears and chains.', year: 2026, physical: true });
    expect(r.data.link.url).toMatch(/\/r\/[a-z2-9]{6,7}$/);
    expect(r.data.link.url.endsWith(r.data.link.text)).toBe(true);
    const slug = slugOf(r);
    expect(slugOf(await labels(who.a, { kind: 'project', id }))).toBe(slug);
    expect(await open(slug)).toEqual({ redirect: `/projects/${id}` });
    expect(await open(slug, { scene: 'blk 1' })).toEqual({ redirect: `/projects/${id}?scene=blk%201` });
  });

  it('only the owner, only public: others get 404, a private work gets no address, and hiding it closes an existing one', async () => {
    const id = await work(who.a);
    expect(await labels(who.b, { kind: 'project', id })).toEqual({ notFound: true });
    expect((await labels(null, { kind: 'project', id })).redirect).toContain('/login');
    for (const kind of ['series', 'exhibition']) expect(await labels(who.a, { kind, id })).toEqual({ notFound: true });
    expect(await labels(who.a, { kind: 'nope' })).toEqual({ notFound: true });
    const priv = await work(who.a, { visibility: 'private' });
    const p = await labels(who.a, { kind: 'project', id: priv });
    expect(p.data).toMatchObject({ selected: { open: false }, link: null });
    expect(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.workId, priv))).toHaveLength(0);
    const slug = slugOf(await labels(who.a, { kind: 'project', id }));
    await db.update(t.projects).set({ visibility: 'unlisted' }).where(o.eq(t.projects.id, id));
    expect(await open(slug)).toEqual({ notFound: true });
  });

  it('a creator card goes to /@handle — the published tagline, never the draft; suspended or flag off is a 404', async () => {
    const content = (tagline: string) => ({ tagline, philosophy: '', interests: [], startPoint: null, featuredIds: [], sections: [] });
    await db.insert(t.portfolios).values({ userId: who.a.id, draft: content('secret draft'), published: null });
    expect((await labels(who.a, { kind: 'profile' })).data.selected.blurb).toBe('Bio line');
    await db.update(t.portfolios).set({ published: content('I build machines') }).where(o.eq(t.portfolios.userId, who.a.id));
    const r = await labels(who.a, { kind: 'profile', id: who.b.id }); // profile은 id를 보지 않는다 — 늘 나
    expect(r.data.selected).toMatchObject({ id: who.a.id, blurb: 'I build machines' });
    const slug = slugOf(r);
    expect(await open(slug)).toEqual({ redirect: `/@${who.a.handle}` });
    // 핸들을 바꿔도 같은 QR이 새 주소로
    await db.update(t.profiles).set({ handle: `${who.a.handle}x`.slice(-30) }).where(o.eq(t.profiles.userId, who.a.id));
    expect(await open(slug)).toEqual({ redirect: `/@${`${who.a.handle}x`.slice(-30)}` });
    process.env.CREATOR_SPACE_ENABLED = '';
    expect(await open(slug)).toEqual({ notFound: true });
    expect(await labels(who.a, { kind: 'profile' })).toEqual({ notFound: true });
    process.env.CREATOR_SPACE_ENABLED = '1';
    await db.update(t.users).set({ suspendedUntil: new Date(Date.now() + 3600_000) }).where(o.eq(t.users.id, who.a.id));
    expect(await open(slug)).toEqual({ notFound: true });
    await db.update(t.users).set({ suspendedUntil: null }).where(o.eq(t.users.id, who.a.id));
  });

  it('series and exhibition labels open only while public (an exhibition needs its visitor page)', async () => {
    const [s] = await db.insert(t.series).values({ ownerId: who.b.id, title: 'Zoo', visibility: 'public' }).returning();
    const [x] = await db.insert(t.exhibitions).values({ ownerId: who.b.id, title: 'Show', visibility: 'public', mode: 'page', startsOn: '2026-05-01', venue: 'Hall' }).returning();
    const series = slugOf(await labels(who.b, { kind: 'series', id: s!.id }));
    const ex = await labels(who.b, { kind: 'exhibition', id: x!.id });
    expect(ex.data.selected).toMatchObject({ starts: '2026-05-01', venue: 'Hall' });
    expect(await open(series)).toEqual({ redirect: `/@${who.b.handle}/series/${s!.id}` });
    expect(await open(slugOf(ex))).toEqual({ redirect: `/exhibitions/${x!.id}` });
    for (const visibility of ['unlisted', 'private'] as const) {
      await db.update(t.series).set({ visibility }).where(o.eq(t.series.id, s!.id));
      expect(await open(series)).toEqual({ notFound: true });
      expect((await labels(who.b, { kind: 'series', id: s!.id })).data.link).toBeNull();
    }
    await db.update(t.exhibitions).set({ mode: 'record' }).where(o.eq(t.exhibitions.id, x!.id));
    expect(await open(slugOf(ex))).toEqual({ notFound: true });
    await db.delete(t.exhibitions).where(o.eq(t.exhibitions.id, x!.id));
    expect(await open(slugOf(ex))).toEqual({ notFound: true });
  });

  it('a poster carries only what a visitor sees: public works in viewing order, nothing private, hidden or draft', async () => {
    const open_ = await work(who.b, { title: 'Poster open' });
    const hidden = [
      await work(who.b, { title: 'Poster private', visibility: 'private' }), await work(who.b, { title: 'Poster unlisted', visibility: 'unlisted' }),
      await work(who.b, { title: 'Poster draft', status: 'draft', publishedAt: null }), await work(who.b, { title: 'Poster hidden', hiddenAt: new Date() }),
    ];
    const second = await work(who.b, { title: 'Poster second' });
    const [x] = await db.insert(t.exhibitions).values({ ownerId: who.b.id, title: 'Poster show', visibility: 'public', mode: 'page', role: 'Solo exhibitor', intro: 'Come\nand see.' }).returning();
    await db.insert(t.exhibits).values([second, ...hidden, open_].map((projectId, position) => ({ exhibitionId: x!.id, projectId, position, labelText: '' })));
    const r = await labels(who.b, { kind: 'poster', id: x!.id });
    expect(r.data.poster).toEqual({ role: 'Solo exhibitor', intro: 'Come and see.', works: [{ title: 'Poster second', image: null }, { title: 'Poster open', image: null }] });
    expect(await open(slugOf(r))).toEqual({ redirect: `/exhibitions/${x!.id}` });
    // 전시 라벨과 같은 짧은 주소
    expect(slugOf(await labels(who.b, { kind: 'exhibition', id: x!.id }))).toBe(slugOf(r));
    // 남의 전시는 404
    expect(await labels(who.a, { kind: 'poster', id: x!.id })).toEqual({ notFound: true });
    // 끝났고 '안내만'이면 소개 · 작품이 빠지고, 비공개면 주소가 없다
    await db.update(t.exhibitions).set({ startsOn: '2020-01-01', endsOn: '2020-01-02', endedBehavior: 'notice' }).where(o.eq(t.exhibitions.id, x!.id));
    expect((await labels(who.b, { kind: 'poster', id: x!.id })).data.poster).toMatchObject({ intro: '', works: [] });
    await db.update(t.exhibitions).set({ visibility: 'private' }).where(o.eq(t.exhibitions.id, x!.id));
    expect((await labels(who.b, { kind: 'poster', id: x!.id })).data.link).toBeNull();
  });
});
