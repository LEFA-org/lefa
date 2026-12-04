// Studio › Analytics (S3 · AN01 ~ AN09): 조회 이벤트 연결 · 링크 id · 기간 집계 · 소량 집계 보호 · 주인만 보기 (lefa_test DB). 정책은 docs/analytics-events.md
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
describe.skipIf(!url)('studio analytics', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let an: typeof import('../src/lib/analytics'); let norm: typeof import('../src/lib/analytics-normalize');
  type Who = { id: string; cookie: string; handle: string };
  const stamp = Date.now();
  const who: Record<'owner' | 'fan' | 'other' | 'quiet' | 'inner', Who> = {} as never;
  let work = ''; let draft = ''; let postId = ''; let linkId = '';
  type Opt = { ua?: string; ip?: string; headers?: Record<string, string> };
  const web = (path: string, as: Who | null, o2: Opt = {}) => {
    const h = new Headers(o2.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); h.set('user-agent', o2.ua ?? UA); h.set('x-forwarded-for', o2.ip ?? '203.0.113.50');
    return app.request(`http://lefa.local${path}`, { headers: h, redirect: 'manual' });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}, o2: Opt = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as, o2)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const stats = async (as: Who | null, q: Record<string, string> = {}) => load('studio-stats', '/studio/stats', {}, as, q);
  const events = (ownerId: string) => db.select().from(t.analyticsEvents).where(o.eq(t.analyticsEvents.ownerId, ownerId));
  const today = () => new Date().toISOString().slice(0, 10);
  const daysAgo = (n: number) => new Date(Date.parse(`${today()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  let seq = 0;
  /** 이벤트를 직접 넣는다 (방문자 키는 줄마다 다르게) */
  const put = (ownerId: string, rows: Partial<typeof t.analyticsEvents.$inferInsert>[]) =>
    db.insert(t.analyticsEvents).values(rows.map((r) => ({ kind: 'work_view' as const, ownerId, day: today(), visitor: `v${stamp}-${seq++}`, source: 'direct', ...r })));
  const person = async (name: string): Promise<Who> => {
    const handle = `an-${name}-${stamp}`;
    const [u] = await db.insert(t.users).values({ email: `an-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `An ${name}`, handle, links: [{ kind: 'social', label: 'My Insta', url: 'https://instagram.com/an' }] as never });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie, handle };
  };
  /** 화면 데이터를 기다리지 않고 남기는 이벤트가 DB에 닿을 때까지 */
  const settle = async (ownerId: string, n: number) => { for (let i = 0; i < 40 && (await events(ownerId)).length < n; i++) await new Promise((r) => setTimeout(r, 25)); };

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); an = await import('../src/lib/analytics'); norm = await import('../src/lib/analytics-normalize');
    for (const n of ['owner', 'fan', 'other', 'quiet', 'inner'] as const) who[n] = await person(n);
    const mk = async (title: string, status: 'published' | 'draft') => (await db.insert(t.projects).values({ ownerId: who.owner.id, title, slug: `an-${title.replace(/\s/g, '-')}-${stamp}`, status, publishedAt: status === 'published' ? new Date() : null, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
    work = await mk('Steam Elephant', 'published'); draft = await mk('Secret draft', 'draft');
    const [rv] = await db.insert(t.revisions).values({ projectId: work, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: 'none', partCount: 12, publishedAt: new Date() }).returning();
    await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, work));
    postId = (await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'general', body: 'Trunk joint close-ups', visibility: 'public' }).returning())[0]!.id;
    linkId = (await db.insert(t.externalLinks).values({ projectId: work, kind: 'free', label: 'Instructions on Rebrickable', url: 'https://rebrickable.com/mocs/MOC-1/' }).returning())[0]!.id;
    await (await import('../src/lib/limits')).resetLimits('out:');
  });

  describe('events from the public pages', () => {
    it('counts a work view once per visitor and day, with the host, campaign and country the page request forwarded', async () => {
      const from = { headers: { referer: 'https://www.instagram.com/p/abc?igsh=secret', 'cf-ipcountry': 'KR' } };
      await load('project', `/projects/${work}`, { id: work }, null, { utm_campaign: 'Spring Drop' }, from);
      await load('project', `/projects/${work}`, { id: work }, null, { utm_campaign: 'Spring Drop' }, from); // 같은 사람 · 같은 날
      await load('project', `/projects/${work}`, { id: work }, null, {}, { ip: '203.0.113.51' }); // 다른 사람, referer 없음 → direct
      await load('project', `/projects/${work}`, { id: work }, who.owner, {}, from); // 주인 본인
      await load('project', `/projects/${work}`, { id: work }, null, {}, { ua: 'Googlebot/2.1 (+http://www.google.com/bot.html)', ip: '203.0.113.52' }); // 봇
      await load('project', `/projects/${work}`, { id: work }, null, {}, { ua: '', ip: '203.0.113.53' }); // 브라우저 정보 없음
      await load('project', `/projects/${draft}`, { id: draft }, who.owner); // 초안은 주인만 — 세지 않는다
      await settle(who.owner.id, 2);
      const views = (await events(who.owner.id)).filter((e) => e.kind === 'work_view');
      expect(views).toHaveLength(2);
      expect(views.find((v) => v.source === 'instagram.com')).toMatchObject({ targetKind: 'project', targetId: work, campaign: 'spring-drop', country: 'KR', day: today() });
      expect(views.find((v) => v.source === 'direct')).toMatchObject({ country: null });
      expect(JSON.stringify(views)).not.toMatch(/203\.0\.113|Mozilla|igsh|secret/); // IP · 브라우저 · 경로 · 검색어는 남지 않는다
    });

    it('counts the Parts tab once per visit, and post and profile views, never the owner', async () => {
      for (let i = 0; i < 2; i++) await load('project', `/projects/${work}`, { id: work }, who.fan, { tab: 'parts' });
      await load('project', `/projects/${work}`, { id: work }, who.owner, { tab: 'parts' });
      await load('post', `/posts/${postId}`, { id: postId }, who.fan);
      await load('post', `/posts/${postId}`, { id: postId }, who.owner);
      await load('profile', `/@${who.owner.handle}`, { handle: who.owner.handle }, who.fan, {}, { headers: { referer: 'https://reddit.com/r/lego' } });
      await load('profile', `/@${who.owner.handle}`, { handle: who.owner.handle }, who.fan, { tab: 'posts' });
      await load('profile', `/@${who.owner.handle}`, { handle: who.owner.handle }, who.owner);
      await settle(who.owner.id, 6);
      const kinds = (await events(who.owner.id)).map((e) => e.kind);
      expect(kinds.filter((k) => k === 'parts_viewed')).toHaveLength(1);
      expect(kinds.filter((k) => k === 'post_view')).toHaveLength(1);
      expect((await events(who.owner.id)).filter((e) => e.kind === 'profile_view')).toMatchObject([{ targetKind: 'profile', targetId: who.owner.id, source: 'reddit.com' }]);
      expect(kinds.filter((k) => k === 'work_view')).toHaveLength(3); // + 팬이 Parts 탭을 연 것 (작품 조회도 하루 한 번)
    });

    it('stores the link id on a work link click and keeps the all-time counter', async () => {
      const res = await web(`/out/${linkId}`, who.fan);
      expect(res.status).toBe(302);
      await web(`/out/${linkId}`, who.owner); // 주인은 세지 않는다
      const clicks = (await events(who.owner.id)).filter((e) => e.kind === 'external_link_clicked');
      expect(clicks).toMatchObject([{ linkId, targetKind: 'project', targetId: work, detail: 'rebrickable.com' }]);
      expect((await db.select().from(t.externalLinks).where(o.eq(t.externalLinks.id, linkId)))[0]!.clicks).toBe(1);
    });

    it('counts a visit that came from another Lefa page as From Lefa, not Direct, under the same small-number rule', async () => {
      const [w] = await db.insert(t.projects).values({ ownerId: who.inner.id, title: 'Inner work', slug: `an-inner-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
      const before = process.env.APP_URL; process.env.APP_URL = 'https://lefa.example';
      try {
        const from = (i: number) => ({ ip: `203.0.113.${100 + i}`, headers: { referer: 'https://lefa.example/explore?view=gallery' } });
        for (let i = 0; i < 3; i++) await load('project', `/projects/${w!.id}`, { id: w!.id }, null, {}, from(i));
        await settle(who.inner.id, 3);
        expect((await events(who.inner.id)).map((e) => e.source)).toEqual(['lefa', 'lefa', 'lefa']);
        let s = (await stats(who.inner)).data.overview.sources;
        expect(s.direct.n).toBe(0); // Direct에 섞이지 않는다
        expect(s.rows).toEqual([]); expect(s.hidden).toBe(true); // 3 < 5: 이름이 있는 칸과 같이 숨는다
        for (let i = 3; i < 6; i++) await load('project', `/projects/${w!.id}`, { id: w!.id }, null, {}, from(i));
        await settle(who.inner.id, 6);
        s = (await stats(who.inner)).data.overview.sources;
        expect(s.rows).toEqual([{ key: 'lefa', n: 6, prev: null }]);
        expect(s.total).toBe(6);
      } finally { if (before === undefined) delete process.env.APP_URL; else process.env.APP_URL = before; }
    });

    it('refuses a link id on anything but a link click', async () => {
      const ev = await import('../src/lib/analytics-events');
      expect(await ev.recordEvent({ kind: 'share_clicked', ownerId: who.quiet.id, linkId }, { ua: UA, ip: '1.2.3.4', country: null })).toBe(false);
      expect(await ev.recordEvent({ kind: 'external_link_clicked', ownerId: who.quiet.id, linkId: 'nope' }, { ua: UA, ip: '1.2.3.4', country: null })).toBe(false);
    });
  });

  describe('periods', () => {
    it('uses UTC days: today and the N-1 days before, compared with the N days before that', () => {
      expect(an.periodOf(7, new Date('2026-03-01T23:59:59Z'))).toEqual({ days: 7, from: '2026-02-23', to: '2026-03-01', prevFrom: '2026-02-16', prevTo: '2026-02-22' });
      expect(an.periodOf(30, new Date('2026-12-03T00:00:00Z'))).toMatchObject({ from: '2026-11-04', to: '2026-12-03', prevFrom: '2026-10-05', prevTo: '2026-11-03' }); // AN01의 날짜
      expect(an.periodOf(7, new Date('2026-03-02T00:00:00+09:00')).to).toBe('2026-03-01'); // 한국 자정은 아직 UTC 전날
    });

    it('adds up the period and the one before, at the day boundaries, and lines the days up', async () => {
      const q = who.quiet.id; const p = an.periodOf(7);
      await put(q, [
        { day: p.to }, { day: p.to }, { day: p.from }, // 지금 기간 3 (첫날 · 마지막 날 포함)
        { day: p.prevTo }, { day: p.prevFrom }, // 앞 기간 2 (경계)
        { day: daysAgo(14) }, // 앞 기간보다 앞 — 세지 않는다
        { kind: 'profile_view', targetKind: 'profile', day: p.to },
        { kind: 'external_link_clicked', targetKind: 'profile', detail: 'instagram.com', day: p.to, visitor: null },
        { kind: 'share_clicked', detail: 'copy-link', day: p.from }, { kind: 'share_clicked', detail: 'card', day: p.prevTo },
      ]);
      const s = (await stats(who.quiet, { days: '7' })).data;
      expect(s.period).toMatchObject({ from: p.from, to: p.to });
      expect(s.overview.kpis.views).toEqual({ n: 4, prev: 2 });
      expect(s.overview.kpis.linkClicks).toEqual({ n: 1, prev: 0 });
      expect(s.overview.kpis.shares).toEqual({ n: 1, prev: 1 });
      expect(s.overview.series).toHaveLength(7);
      expect(s.overview.series[0]).toEqual({ day: p.from, n: 1, prev: 1 });
      expect(s.overview.series[6]).toEqual({ day: p.to, n: 3, prev: 1 });
      expect(s.overview.sources).toMatchObject({ direct: { n: 4, prev: 2 }, rows: [], total: 4 }); // profile_view의 출처도 direct
      expect(s.overview.published).toBe(false); // 공개한 것이 없다 → "Your numbers start when you publish"
      const l = (await stats(who.quiet, { days: '7', tab: 'links' })).data.links;
      expect(l.links).toMatchObject([{ status: 'profile', label: 'My Insta', host: 'instagram.com', n: 1, prev: 0, allTime: 1 }]);
      expect(l.kpis.linkClicksProfile.n).toBe(1);
    });
  });

  describe('small numbers', () => {
    // 이름이 있는 칸(나라 · 사이트 · 캠페인)은 5 미만이면 API 밖으로 나가지 않는다
    const named = (list: { key?: string; n: number; prev: number | null }[]) => list.every((r) => r.n >= 5 && (r.prev === null || r.prev >= 5));
    it('groups countries and sites under 5 visits, and leaves a group under 5 out of the list and the totals', async () => {
      const o2 = who.other.id;
      const many = (n: number, r: Partial<typeof t.analyticsEvents.$inferInsert>) => Array.from({ length: n }, () => r);
      await put(o2, [
        ...many(7, { country: 'KR', source: 'instagram.com' }), ...many(3, { country: 'JP', source: 'reddit.com' }), ...many(1, { country: 'DE', source: 'x.com' }),
        ...many(2, { country: null, source: null }), // 나라 모름 · 미확인 유입 — 장소를 가리키지 않아 그대로
        ...many(3, { country: 'KR', source: 'instagram.com', day: daysAgo(40) }), // 앞 기간 3: "New"
        ...many(4, { country: 'FR', source: 'flickr.com', campaign: 'tiny', day: daysAgo(1) }), ...many(6, { country: 'US', source: 'google.com', campaign: 'big', medium: 'social' }),
      ]);
      const s = (await stats(who.other)).data.overview;
      // 나라: KR 7 · US 6 보임, JP 3 + DE 1 + FR 4 = 8 → 묶음 하나 (3곳)
      expect(s.countries.rows).toEqual([{ key: 'KR', n: 7, prev: null }, { key: 'US', n: 6, prev: null }]);
      expect(s.countries.grouped).toEqual({ n: 8, count: 3 });
      expect(s.countries.notKnown).toEqual({ n: 2, prev: 0 });
      expect(s.countries.total).toBe(23);
      expect(named(s.countries.rows)).toBe(true);
      // 사이트: 같은 모양, 미확인은 Direct와 따로
      expect(s.sources.rows.map((r: { key: string }) => r.key)).toEqual(['instagram', 'google']); // instagram.com → instagram (Tag a link와 같은 이름)
      expect(s.sources.grouped).toEqual({ n: 8, count: 3 });
      expect(s.sources.unknown).toEqual({ n: 2, prev: 0 });
      const raw = JSON.stringify(s);
      for (const small of ['JP', 'DE', 'FR', 'reddit', 'x', 'flickr.com']) expect(raw).not.toContain(`"${small}"`);
      // 캠페인도: tiny(4)는 묶음, 그 묶음도 5 미만이라 빠진다
      const c = (await stats(who.other, { tab: 'sources' })).data.sources.campaigns;
      expect(c.rows).toMatchObject([{ campaign: 'big', source: 'google', medium: 'social', n: 6 }]);
      expect(c.grouped).toBeNull(); expect(c.hidden).toBe(true);
      expect(JSON.stringify(c)).not.toContain('tiny');

      // 묶음이 5 미만이면 줄 · 합계 모두에서 빠진다 (몇인지도 알려 주지 않는다)
      await db.delete(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.ownerId, o2), o.inArray(t.analyticsEvents.country, ['FR', 'JP'])));
      const c2 = (await stats(who.other, { tab: 'countries' })).data.countries;
      expect(c2.rows.map((r: { key: string }) => r.key)).toEqual(['KR', 'US']);
      expect(c2.grouped).toBeNull();
      expect(c2.hidden).toBe(true);
      expect(c2.total).toBe(7 + 6 + 2); // DE 1은 합계에도 없다
      expect(JSON.stringify(c2)).not.toMatch(/"DE"|"n":1\b/);
    });

    it('protects a single work’s top sources too', async () => {
      await put(who.owner.id, Array.from({ length: 2 }, () => ({ targetKind: 'project' as const, targetId: work, source: 'tiny.example' })));
      const w = (await stats(who.owner, { tab: 'works', work })).data.work;
      expect(named(w.sources.rows)).toBe(true);
      expect(JSON.stringify(w)).not.toContain('tiny.example');
    });

    it('keeps suppressSmall’s contract for any mix', () => {
      for (let i = 0; i < 200; i++) {
        const rows = Array.from({ length: 1 + (i % 9) }, (_, j) => ({ key: `k${j}`, n: ((i * 7 + j * 13) % 12) + 1, prev: (i + j) % 9 }));
        const r = an.protect(rows);
        expect(named(r.rows)).toBe(true);
        if (r.grouped) expect(r.grouped.n).toBeGreaterThanOrEqual(5);
        expect(r.rows.length + (r.grouped?.count ?? 0) + (r.hidden ? 1 : 0)).toBeGreaterThan(0);
        expect(norm.suppressSmall(rows).shown.length).toBe(r.rows.length);
      }
    });
  });

  describe('work detail, links and parts', () => {
    it('shows one work’s numbers with per-link clicks this period, and parts opened and exported', async () => {
      await put(who.owner.id, [
        { kind: 'parts_exported', targetKind: 'project', targetId: work, detail: 'xml' }, { kind: 'parts_exported', targetKind: 'project', targetId: work, detail: 'csv' },
        { kind: 'parts_exported', targetKind: 'project', targetId: work, detail: 'xml', day: daysAgo(35) },
        { kind: 'external_link_clicked', targetKind: 'project', targetId: work, linkId, detail: 'rebrickable.com', day: daysAgo(31) },
      ]);
      const d = (await stats(who.owner, { tab: 'works', work })).data;
      expect(d.work.work).toMatchObject({ id: work, title: 'Steam Elephant', status: 'published' });
      expect(d.work.kpis.partsOpened.n).toBe(1);
      expect(d.work.kpis.partsExports).toEqual({ n: 2, prev: 1 });
      expect(d.work.links).toMatchObject([{ id: linkId, label: 'Instructions on Rebrickable', host: 'rebrickable.com', status: 'free', n: 1, prev: 1, allTime: 1 }]);
      const parts = (await stats(who.owner, { tab: 'parts' })).data.parts;
      expect(parts.kpis.partsXml.n).toBe(1); expect(parts.kpis.partsCsv.n).toBe(1);
      expect(parts.works).toMatchObject([{ id: work, opened: 1, xml: 1, csv: 1, exports: { n: 2, prev: 1 } }]);
      const list = (await stats(who.owner, { tab: 'works' })).data.works.items;
      expect(list.map((x: { id: string }) => x.id)).toEqual([work]); // 공개한 작품만 (초안은 없다)
      expect(list[0]).toMatchObject({ kind: 'project', linkClicks: 1, partsExports: 2 });
      const ov = (await stats(who.owner)).data.overview;
      expect(ov.items.find((x: { kind: string }) => x.kind === 'post')).toMatchObject({ id: postId, views: { n: 1, prev: 0 } });
    });
  });

  describe('who can see the numbers', () => {
    it('sends signed-out people to log in, shows other accounts only their own numbers, and hides other people’s works', async () => {
      expect((await stats(null)).redirect).toMatch(/^\/login/);
      const mine = (await stats(who.owner)).data.overview.kpis.views.n;
      expect(mine).toBeGreaterThan(0);
      const fan = (await stats(who.fan)).data;
      expect(fan.overview.kpis.views.n).toBe(0);
      expect(JSON.stringify(fan)).not.toContain(work);
      expect(await stats(who.fan, { tab: 'works', work })).toMatchObject({ notFound: true });
      expect(await stats(who.fan, { tab: 'works', work: 'not-a-uuid' })).toMatchObject({ notFound: true });
    });

    it('keeps the old Stats link working: ?days=7 still picks the period', async () => {
      const s = (await stats(who.owner, { days: '7' })).data;
      expect(s.tab).toBe('overview'); expect(s.period.days).toBe(7);
      expect((await stats(who.owner, { days: '12' })).data.period.days).toBe(30);
    });
  });
});
