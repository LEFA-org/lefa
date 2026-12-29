// 검색 E02 (통합 — lefa_test DB, 실제 웹 경로): 시리즈 · 전시는 전체 공개(관람 페이지)만 — 비공개 · 링크 공개 · 정지 · 차단은 제목 · id가 응답에 없다.
// 주제 · 제작 방식 · 감상 방식 거르기, 조건을 걸어도 작품 탭에 남는 개수, 플래그가 꺼지면 예전 결과 그대로
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
/* eslint-disable @typescript-eslint/no-explicit-any */

describe.skipIf(!url)('creator search: series, exhibitions and work filters', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const q = `zz${stamp}`; const flag = process.env.CREATOR_SPACE_ENABLED;
  const who: Record<'maker' | 'viewer' | 'banned', Who> = {} as never;
  const works: Record<'physical' | 'digital' | 'plain' | 'hidden', string> = {} as never;

  const load = async (sp: Record<string, string>, as: Who | null = null) => {
    const headers = new Headers({ 'x-forwarded-for': `203.0.113.${stamp % 200}` }); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    const raw = await (await app.request(`http://lefa.local/api/load/search?${new URLSearchParams({ __p: '{}', __path: '/search', q, ...sp })}`, { headers })).text();
    return { ...wire.decode<{ data: any }>(raw).data, raw };
  };
  const titles = (list: { title: string }[]) => list.map((x) => x.title.replace(` ${q}`, '')).sort();

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['maker', 'viewer', 'banned'] as const) {
      const [u] = await db.insert(t.users).values({ email: `cs-${name}-${stamp}@t.local`, passwordHash: 'x', ...(name === 'banned' ? { suspendedUntil: new Date(Date.now() + 86400_000) } : {}) }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `CS ${name}`, handle: `cs${name}${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const work = async (key: keyof typeof works, extra: Record<string, unknown>) => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.maker.id, title: `${key} ${q}`, slug: `cs-${key}-${stamp}`, permissions: t.DEFAULT_PERMISSIONS, status: 'published', visibility: 'public', publishedAt: new Date(), ...extra }).returning();
      works[key] = p!.id;
    };
    await work('physical', { productionMethod: 'physical', topics: ['technique'] });
    await work('digital', { productionMethod: 'digital', topics: ['story'] });
    await work('plain', {});
    await work('hidden', { visibility: 'private', productionMethod: 'physical', topics: ['technique'] });
    // 사진은 physical에만, 게시한 투어는 digital에만
    const [m] = await db.insert(t.media).values({ ownerId: who.maker.id, kind: 'image', storageKey: `cs/${stamp}.png`, mime: 'image/png', bytes: 1 }).returning();
    await db.insert(t.projectMediaPublished).values({ projectId: works.physical, mediaId: m!.id, position: 0 });
    await db.insert(t.webTours).values({ ownerId: who.maker.id, workId: works.digital, status: 'published', publishedAt: new Date(), published: { hash: 'h', images: [], points: [] } });

    const series = async (name: string, ownerId: string, visibility: 'public' | 'unlisted' | 'private') => {
      const [s] = await db.insert(t.series).values({ ownerId, title: `${name} ${q}`, visibility }).returning();
      await db.insert(t.seriesWorks).values([{ seriesId: s!.id, projectId: works.physical, position: 0 }, { seriesId: s!.id, projectId: works.hidden, position: 1 }]);
    };
    await series('open-series', who.maker.id, 'public');
    await series('unlisted-series', who.maker.id, 'unlisted');
    await series('private-series', who.maker.id, 'private');
    await series('banned-series', who.banned.id, 'public');
    // 공개 작품이 0점인 전체 공개 시리즈 (비공개 작품만 · 아무것도 없음)
    const [onlyHidden] = await db.insert(t.series).values({ ownerId: who.maker.id, title: `empty-series ${q}`, visibility: 'public' }).returning();
    await db.insert(t.seriesWorks).values({ seriesId: onlyHidden!.id, projectId: works.hidden, position: 0 });
    await db.insert(t.series).values({ ownerId: who.maker.id, title: `empty-bare-series ${q}`, visibility: 'public' });
    const ex = (name: string, extra: Record<string, unknown>) => db.insert(t.exhibitions).values({ ownerId: who.maker.id, title: `${name} ${q}`, mode: 'page', visibility: 'public', ...extra });
    await ex('open-show', { startsOn: '2999-03-06', endsOn: '2999-03-21' });
    await ex('record-show', { mode: 'record' });
    await ex('private-show', { visibility: 'private' });
    await ex('unlisted-show', { visibility: 'unlisted' });
    await db.insert(t.exhibitions).values({ ownerId: who.banned.id, title: `banned-show ${q}`, mode: 'page', visibility: 'public' });
    // 끝났고 안내만: 감춘 소개 글로는 찾지 못한다
    await db.insert(t.exhibitions).values({ ownerId: who.maker.id, title: 'ended notice', intro: `secretintro${stamp}`, mode: 'page', visibility: 'public', endedBehavior: 'notice', startsOn: '2000-01-01', endsOn: '2000-01-02' });
  });
  afterAll(async () => {
    if (flag === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = flag;
    for (const w of Object.values(who)) await db.delete(t.users).where(o.eq(t.users.id, w.id));
  });

  it('keeps the old result shape while the flag is off', async () => {
    delete process.env.CREATOR_SPACE_ENABLED;
    const d = await load({ tab: 'projects', method: 'physical' });
    expect(d.space).toBe(false);
    expect(d.counts).toMatchObject({ series: 0, exhibitions: 0, projects: 3 });
    expect(d.series).toBeNull();
    expect(titles(d.projects.items)).toEqual(['digital', 'plain', 'physical'].sort());
  });

  it('lists only public series and exhibition pages of creators in good standing', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    for (const as of [null, who.viewer, who.maker]) {
      const s = await load({ tab: 'series' }, as);
      expect(titles(s.series)).toEqual(['open-series']);
      expect(s.series[0]).toMatchObject({ works: 1 }); // 비공개 작품은 세지 않는다
      const e = await load({ tab: 'exhibitions' }, as);
      expect(titles(e.exhibitions)).toEqual(['open-show']);
      expect(e.exhibitions[0]).toMatchObject({ status: 'upcoming' });
      expect(s.counts).toMatchObject({ series: 1, exhibitions: 1 });
      for (const raw of [s.raw, e.raw]) expect(raw).not.toMatch(/(private|unlisted|record|banned|empty|empty-bare)-(series|show)/);
      expect(s.raw).not.toContain(works.hidden);
    }
    expect((await load({ q: `secretintro${stamp}`, tab: 'exhibitions', exact: '1' })).counts.exhibitions).toBe(0);
  });

  it('hides them from people who blocked each other', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    await db.insert(t.blocks).values({ blockerId: who.maker.id, blockedId: who.viewer.id });
    try {
      expect((await load({ tab: 'series' }, who.viewer)).counts).toMatchObject({ series: 0, exhibitions: 0, projects: 0 });
    } finally { await db.delete(t.blocks).where(o.eq(t.blocks.blockerId, who.maker.id)); }
  });

  it('filters works by topic, build method and ways to view, and stays on Works when nothing matches', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    const got = async (sp: Record<string, string>) => titles((await load(sp)).projects.items);
    expect(await got({ topic: 'technique' })).toEqual(['physical']);
    expect(await got({ topic: 'technique,story' })).toEqual(['digital', 'physical']);
    expect(await got({ method: 'physical,digital' })).toEqual(['digital', 'physical']);
    expect(await got({ view: 'photo' })).toEqual(['physical']);
    expect(await got({ view: 'tour' })).toEqual(process.env.MEDIA_LAB_V2 === '1' ? ['digital'] : []);
    expect(await got({ view: '3d' })).toEqual([]);
    expect(await got({ '3d': '1' })).toEqual([]);
    // 모르는 값은 버린다 (주입 안전)
    expect(await got({ method: "physical'); drop table projects;--", topic: 'nope' })).toHaveLength(3);
    const none = await load({ method: 'digital', topic: 'technique' });
    expect(none.tab).toBe('projects');
    expect(none.counts).toMatchObject({ projects: 0, series: 1 });
    const d = await load({ view: 'photo' });
    expect(d.views[works.physical]).toEqual(['photo']);
    expect(d.facets).toEqual({ topics: [], methods: [], views: ['photo'] });
  });

  it('keeps the filter screen when only the conditions leave nothing', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    // 작품에만 걸리는 검색어: 거른 뒤에는 모든 탭이 0이다
    const d = await load({ q: `plain ${q}`, method: 'digital', exact: '1' });
    expect(d.counts).toEqual({ posts: 0, projects: 0, creators: 0, series: 0, exhibitions: 0 });
    expect(d).toMatchObject({ none: false, popular: null });
    expect((await load({ q: `nothing${stamp}`, exact: '1' })).none).toBe(true);
  });

  it('counts 3D only for people allowed to open the model', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    const [rv] = await db.insert(t.revisions).values({ projectId: works.plain, number: 1, source: 'web_upload', sourceFileKey: `cs/${stamp}.ldr`, sourceFileName: 'a.ldr', status: 'ready', publishedAt: new Date(), capabilities: { view3d: true, partSelection: true, poses: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, works.plain));
    const may = async (viewModel: 'everyone' | 'followers' | 'nobody', as: Who | null) => {
      await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewModel } }).where(o.eq(t.projects.id, works.plain));
      const d = await load({ view: '3d' }, as);
      const listed = titles(d.projects.items).includes('plain');
      expect((await load({}, as)).views[works.plain].includes('3d')).toBe(listed); // 거르기와 표시가 같다
      return listed;
    };
    try {
      expect(await may('everyone', null)).toBe(true);
      expect(await may('followers', null)).toBe(false);
      expect(await may('followers', who.viewer)).toBe(false);
      expect(await may('nobody', who.viewer)).toBe(false);
      expect(await may('nobody', who.maker)).toBe(true);
      await db.insert(t.follows).values({ followerId: who.viewer.id, followeeId: who.maker.id });
      expect(await may('followers', who.viewer)).toBe(true);
    } finally {
      await db.delete(t.follows).where(o.eq(t.follows.followerId, who.viewer.id));
      await db.update(t.projects).set({ currentRevisionId: null, permissions: t.DEFAULT_PERMISSIONS }).where(o.eq(t.projects.id, works.plain));
      await db.delete(t.revisions).where(o.eq(t.revisions.id, rv!.id));
    }
  });
});
