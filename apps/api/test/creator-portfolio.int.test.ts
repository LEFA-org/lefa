// 작가 전시관 (A01 · A02, CREATOR_SPACE_ENABLED) 통합 테스트: 초안 · 게시 분리, 주인만, 검증 · 한도, 방문자에게 공개된 것만, 꺼져 있으면 없음
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { normalizeContent, resolveGallery, sameContent, type GalleryBase } from '../src/lib/portfolio-content';

const work = (id: string, year: number) => ({ id, title: id, description: '', category: '', year, parts: null, coverUrl: null });
const A = '00000000-0000-4000-8000-00000000000a'; const B = '00000000-0000-4000-8000-00000000000b'; const GONE = '00000000-0000-4000-8000-00000000000c';

describe('portfolio content', () => {
  it('fills every section once and keeps a stable shape', () => {
    const c = normalizeContent({ sections: [{ id: 'works', hidden: true }, { id: 'works' }, { id: 'nope' }], interests: [' a ', 'a', ''], featuredIds: [A, A, 'x'] });
    expect(c.sections.map((s) => s.id)).toEqual(['works', 'start', 'intro', 'featured', 'series', 'exhibitions']);
    expect(c.sections[0]!.hidden).toBe(true);
    expect(c.interests).toEqual(['a']); expect(c.featuredIds).toEqual([A]);
    expect(sameContent(c, { featuredIds: c.featuredIds, interests: c.interests, sections: c.sections, philosophy: '', tagline: '', startPoint: null })).toBe(true);
  });
  it('shows only works that are public now, and the newest one when none is chosen', () => {
    const base: GalleryBase = { works: [work(A, 2024), work(B, 2026)], latestId: B, scenes: { [A]: [{ id: 'p1', title: 'P', description: '', imageUrl: null }] }, series: [], exhibitions: [] };
    const none = resolveGallery(base, normalizeContent({ featuredIds: [GONE, A], startPoint: { projectId: GONE, viewpointId: 'p1' } }));
    expect(none.hero!.work.id).toBe(B); expect(none.hero!.scene).toBeNull(); expect(none.featured.map((w) => w.id)).toEqual([A]);
    const picked = resolveGallery(base, normalizeContent({ startPoint: { projectId: A, viewpointId: 'p1' }, sections: [{ id: 'series', hidden: true }] }));
    expect(picked.hero!.scene!.id).toBe('p1'); expect(picked.sections).not.toContain('series');
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('creator gallery', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string; handle: string };
  const stamp = Date.now();
  const who: Record<'owner' | 'other', Who> = {} as never;
  const proj: Record<'a' | 'b' | 'unlisted' | 'private' | 'draft' | 'hidden' | 'theirs', string> = {} as never;
  const before = process.env.CREATOR_SPACE_ENABLED;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('x-forwarded-for', '198.51.100.77');
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...q, __p: JSON.stringify(params), __path: path })}`, as)).text());
  /** 편집 화면이 읽어 둔 판(version). 저장한 적 없으면 '' */
  const version = async (as: Who) => ((await db.execute(o.sql`select updated_at::text as v from portfolios where user_id = ${as.id}`)) as unknown as { v: string }[])[0]?.v ?? '';
  /** 따로 주지 않으면 '방금 연 탭'처럼 지금 판을 끝에 싣는다 */
  const rpc = async (fn: string, args0: unknown[], as: Who | null, at?: string) => {
    const args = [...args0, at ?? (as ? await version(as) : '')];
    const res = await web(`/api/rpc/portfolio/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1' } });
    return { status: res.status, data: wire.decode<{ data?: any }>(await res.text()).data };
  };
  const profile = async (as: Who | null, q: Record<string, string> = {}) => (await load('profile', `/u/${who.owner.handle}`, { handle: who.owner.handle }, as, q)).data;
  const content = (extra: Record<string, unknown> = {}) => normalizeContent({ tagline: 'Gears', featuredIds: [proj.a, proj.private, proj.draft, proj.hidden, proj.unlisted, proj.theirs], startPoint: { projectId: proj.private }, ...extra });

  beforeAll(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['owner', 'other'] as const) {
      const handle = `gal_${name}_${stamp}`.slice(0, 30);
      const [u] = await db.insert(t.users).values({ email: `gal-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Gal ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
    const mk = async (k: keyof typeof proj, extra: Partial<typeof t.projects.$inferInsert> = {}) => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Gal ${k} ${stamp}`, slug: `gal-${k}-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning();
      proj[k] = p!.id;
    };
    await mk('a'); await mk('b'); await mk('unlisted', { visibility: 'unlisted' }); await mk('private', { visibility: 'private' });
    await mk('draft', { status: 'draft', publishedAt: null }); await mk('hidden', { hiddenAt: new Date() }); await mk('theirs', { ownerId: who.other.id });
    await db.insert(t.series).values([{ ownerId: who.owner.id, title: `Series open ${stamp}`, visibility: 'public' }, { ownerId: who.owner.id, title: `Series secret ${stamp}`, visibility: 'private' }, { ownerId: who.owner.id, title: `Series link ${stamp}`, visibility: 'unlisted' }]);
    await db.insert(t.exhibitions).values([{ ownerId: who.owner.id, title: `Show open ${stamp}`, visibility: 'public', startsOn: '2020-01-01', endsOn: '2020-01-02' }, { ownerId: who.owner.id, title: `Show secret ${stamp}` }]);
  });
  afterAll(() => { process.env.CREATOR_SPACE_ENABLED = before; });

  it('keeps the plain profile until the gallery is published', async () => {
    expect((await profile(null)).gallery).toBeNull();
    expect((await rpc('savePortfolioDraft', [content()], who.owner)).data.ok).toBe(true);
    expect((await profile(null)).gallery).toBeNull();
    // 초안 미리보기는 주인에게만
    expect((await profile(null, { preview: 'draft' })).gallery).toBeNull();
    expect((await profile(who.other, { preview: 'draft' })).gallery).toBeNull();
    expect((await profile(who.owner, { preview: 'draft' })).gallery).toMatchObject({ preview: true, tagline: 'Gears' });
  });

  it('publishes only what is public, and a later draft stays private', async () => {
    expect((await rpc('publishPortfolio', [content()], who.owner)).data.ok).toBe(true);
    await rpc('savePortfolioDraft', [content({ tagline: 'Secret draft' })], who.owner);
    const g = (await profile(null)).gallery;
    expect(g.tagline).toBe('Gears');
    expect(g.featured.map((w: any) => w.id)).toEqual([proj.a]);
    expect(g.works.map((w: any) => w.id).sort()).toEqual([proj.a, proj.b].sort());
    expect([proj.a, proj.b]).toContain(g.hero.work.id);
    expect(g.series.map((s: any) => s.title)).toEqual([`Series open ${stamp}`]);
    expect(g.exhibitions.map((e: any) => [e.title, e.status])).toEqual([[`Show open ${stamp}`, 'ended']]);
    const sent = JSON.stringify(g);
    for (const k of ['private', 'draft', 'hidden', 'unlisted', 'theirs'] as const) expect(sent).not.toContain(proj[k]);
    expect(sent).not.toContain('secret');
    // 게시한 뒤 비공개가 된 작품은 바로 빠진다
    await db.update(t.projects).set({ visibility: 'private' }).where(o.eq(t.projects.id, proj.a));
    const g2 = (await profile(null)).gallery;
    expect(g2.featured).toEqual([]); expect(g2.works.map((w: any) => w.id)).toEqual([proj.b]);
    await db.update(t.projects).set({ visibility: 'public' }).where(o.eq(t.projects.id, proj.a));
  });

  it('drops other people’s works and refuses text over the limits', async () => {
    const [row] = await db.select().from(t.portfolios).where(o.eq(t.portfolios.userId, who.owner.id));
    expect(row!.published!.featuredIds).not.toContain(proj.theirs);
    expect((await rpc('savePortfolioDraft', [content({ tagline: 'x'.repeat(81) })], who.owner)).data.error).toBeTruthy();
    expect((await rpc('savePortfolioDraft', [content({ interests: Array.from({ length: 9 }, (_, i) => `t${i}`) })], who.owner)).data.error).toBeTruthy();
    expect((await rpc('savePortfolioDraft', [content()], null)).data.error).toBeTruthy();
    expect((await db.select().from(t.portfolios).where(o.eq(t.portfolios.userId, who.other.id))).length).toBe(0);
  });

  it('hides a suspended creator and can be taken down', async () => {
    await db.update(t.users).set({ suspendedUntil: new Date(Date.now() + 3600_000) }).where(o.eq(t.users.id, who.owner.id));
    expect((await load('profile', `/u/${who.owner.handle}`, { handle: who.owner.handle }, null)).notFound).toBe(true);
    await db.update(t.users).set({ suspendedUntil: null }).where(o.eq(t.users.id, who.owner.id));
    expect((await rpc('unpublishPortfolio', [], who.owner)).data.ok).toBe(true);
    expect((await profile(null)).gallery).toBeNull();
  });

  it('refuses a draft, publish or take-down from a tab that opened before another save', async () => {
    const opened = await version(who.owner);
    expect((await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data.space.version).toBe(opened);
    const first = (await rpc('savePortfolioDraft', [content({ tagline: 'First tab' })], who.owner, opened)).data;
    expect(first).toMatchObject({ ok: true, version: await version(who.owner) });
    const [before] = await db.select().from(t.portfolios).where(o.eq(t.portfolios.userId, who.owner.id));
    for (const [fn, args] of [['savePortfolioDraft', [content({ tagline: 'Second tab' })]], ['publishPortfolio', [content({ tagline: 'Second tab' })]], ['unpublishPortfolio', []]] as const) {
      expect((await rpc(fn, [...args], who.owner, opened)).data).toMatchObject({ stale: true, error: 'This changed in another tab. Reload the page and save again.' });
    }
    expect((await rpc('savePortfolioDraft', [content()], who.owner, '')).data.stale).toBe(true); // 저장한 적 없는 줄 알았던 탭
    expect((await db.select().from(t.portfolios).where(o.eq(t.portfolios.userId, who.owner.id)))[0]).toEqual(before);
    expect((await rpc('publishPortfolio', [content()], who.owner, first.version)).data.ok).toBe(true);
  });

  it('keeps name, introduction, links and public series as published until published again', async () => {
    const studio = async () => (await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data.space;
    const set = (v: Partial<typeof t.profiles.$inferInsert>) => db.update(t.profiles).set(v).where(o.eq(t.profiles.userId, who.owner.id));
    const link = (label: string) => ({ kind: 'website' as const, label, url: `https://example.com/${label}` });
    await set({ bio: 'Old words', links: [link('keep'), link('gone'), link('old')] });
    const cover = async (name: string) => (await db.insert(t.media).values({ ownerId: who.owner.id, kind: 'image', storageKey: `media/${who.owner.id}/${name}-${stamp}.png`, mime: 'image/png', bytes: 1 }).returning())[0]!;
    const [oldCover, newCover] = [await cover('old-cover'), await cover('new-cover')];
    const [s] = await db.select().from(t.series).where(o.eq(t.series.title, `Series open ${stamp}`));
    await db.update(t.series).set({ coverMediaId: oldCover.id, intro: 'Old intro' }).where(o.eq(t.series.id, s!.id));
    await db.insert(t.seriesWorks).values({ seriesId: s!.id, projectId: proj.a, position: 0 });
    expect((await rpc('publishPortfolio', [content()], who.owner)).data.ok).toBe(true);
    expect((await studio()).liveChanged).toBe(false);

    // 저장만 한 것: 이름 · 소개 · 링크 · 시리즈(제목 · 표지 · 작품 · 새 시리즈)
    // 'keep'은 이름만 고치고, 'old'는 남기고, 'gone'은 지우고, 'new'를 더한다
    await set({ displayName: 'Renamed', bio: 'New words', links: [{ ...link('keep'), label: 'relabelled' }, link('old'), link('new')] });
    await db.update(t.series).set({ title: 'Retitled', intro: 'New intro', coverMediaId: newCover.id }).where(o.eq(t.series.id, s!.id));
    await db.insert(t.seriesWorks).values({ seriesId: s!.id, projectId: proj.b, position: 1 });
    const [added] = await db.insert(t.series).values({ ownerId: who.owner.id, title: `Series new ${stamp}`, visibility: 'public' }).returning();
    const before = await profile(null);
    expect(before.p).toMatchObject({ displayName: 'Gal owner', bio: 'Old words' });
    // 지운 링크는 다시 게시하지 않아도 바로 빠진다. 더한 것 · 고친 것은 게시해야 반영된다
    expect(before.p.links).toEqual([link('keep'), link('old')]);
    await set({ links: [] });
    expect((await profile(null)).p.links).toEqual([]);
    await set({ links: [{ ...link('keep'), label: 'relabelled' }, link('old'), link('new')] });
    expect(before.gallery.series).toHaveLength(1);
    expect(before.gallery.series[0]).toMatchObject({ title: `Series open ${stamp}`, intro: 'Old intro', works: 1 });
    expect(before.gallery.series[0].coverUrl).toContain('old-cover');
    // 바꾸기 전 표지 파일은 계속 열리고 정리 대상이 아니다
    const access = await import('../src/lib/media-access'); const derive = await import('../src/lib/media-derive');
    expect(await access.mediaAccess(null, oldCover.storageKey)).toBe('public');
    expect(((await db.execute(o.sql`select ${derive.inUse(o.sql`m.id`)} as u from media m where m.id = ${oldCover.id}`)) as unknown as { u: boolean }[])[0]!.u).toBe(true);
    // 주인의 초안 미리보기 · 편집 화면은 지금 값, 게시한 뒤 달라졌다고 알린다
    expect((await profile(who.owner, { preview: 'draft' })).p.displayName).toBe('Renamed');
    expect((await studio()).liveChanged).toBe(true);

    // 비공개로 바꾼 시리즈 · 작품은 다시 게시하지 않아도 바로 빠진다
    await db.update(t.series).set({ visibility: 'private' }).where(o.eq(t.series.id, s!.id));
    expect((await profile(null)).gallery.series).toEqual([]);
    expect(await access.mediaAccess(null, oldCover.storageKey)).toBeNull();
    await db.update(t.series).set({ visibility: 'public' }).where(o.eq(t.series.id, s!.id));

    expect((await rpc('publishPortfolio', [content()], who.owner)).data.ok).toBe(true);
    const after = await profile(null);
    expect(after.p).toMatchObject({ displayName: 'Renamed', bio: 'New words' });
    expect(after.p.links).toEqual([{ ...link('keep'), label: 'relabelled' }, link('old'), link('new')]);
    expect(after.gallery.series.map((x: any) => x.title)).toEqual(['Retitled', `Series new ${stamp}`]);
    expect(after.gallery.series[0].works).toBe(2);
    expect((await studio()).liveChanged).toBe(false);
    await db.delete(t.series).where(o.eq(t.series.id, added!.id));
  });

  it('does nothing while the flag is off', async () => {
    await rpc('publishPortfolio', [content()], who.owner);
    process.env.CREATOR_SPACE_ENABLED = '';
    expect((await profile(null)).gallery).toBeNull();
    expect((await profile(who.owner, { preview: 'draft' })).gallery).toBeNull();
    expect((await rpc('publishPortfolio', [content()], who.owner)).status).toBe(404);
    expect((await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data.space).toBeNull();
    process.env.CREATOR_SPACE_ENABLED = '1';
    expect((await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data.space.published).toBeTruthy();
  });
});
