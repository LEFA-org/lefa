// 분석 이벤트 (S0): recordEvent의 거르기 규칙과 POST /api/events (lefa_test DB). 정책은 docs/analytics-events.md
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
describe.skipIf(!url)('analytics events', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let ev: typeof import('../src/lib/analytics-events'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const camp = `c${stamp}`; // 이 시험의 행을 알아보는 캠페인 이름
  const who: Record<string, Who> = {}; const proj: Record<string, string> = {}; let postId = '';
  const ctx = (extra: Partial<import('../src/lib/analytics-events').EventContext> = {}) => ({ ua: UA, ip: '203.0.113.7', country: null, ...extra });
  const rows = (where?: ReturnType<typeof import('drizzle-orm').sql>) => db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.campaign, camp), where));
  const clear = () => db.delete(t.analyticsEvents).where(o.eq(t.analyticsEvents.campaign, camp));
  const post = (body: unknown, as: Who | null = null, headers: Record<string, string> = {}, raw?: string) =>
    app.request('http://lefa.local/api/events', { method: 'POST', body: raw ?? JSON.stringify(body), headers: { 'content-type': 'application/json', 'user-agent': UA, 'x-forwarded-for': `198.51.100.${stamp % 200}`, ...(as ? { cookie: `lefa_session=${as.cookie}` } : {}), ...headers } });
  const person = async (name: string): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `ev-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Ev ${name}`, handle: `ev-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    ev = await import('../src/lib/analytics-events'); limits = await import('../src/lib/limits');
    who.owner = await person('owner'); who.fan = await person('fan');
    const mk = async (name: string, status: 'published' | 'draft', extra: Partial<typeof t.projects.$inferInsert> = {}) => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.owner!.id, title: `ev ${name}`, slug: `ev-${name}-${stamp}`, status, permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning(); proj[name] = p!.id;
    };
    await mk('public', 'published'); await mk('draft', 'draft'); await mk('hidden', 'published', { hiddenAt: new Date() });
    postId = (await db.insert(t.posts).values({ authorId: who.owner!.id, kind: 'general', body: 'ev post', visibility: 'public' }).returning())[0]!.id;
    await limits.resetLimits('events:');
  });

  describe('recordEvent', () => {
    it('stores a view with a salted daily hash and no IP or user agent anywhere in the row', async () => {
      await clear();
      expect(await ev.recordEvent({ kind: 'work_view', target: { kind: 'project', id: proj.public! }, ownerId: who.owner!.id, viewerId: null, referrer: 'https://www.google.com/search?q=secret', utmCampaign: camp }, ctx({ country: 'KR' }))).toBe(true);
      const [r] = await rows();
      expect(r).toMatchObject({ kind: 'work_view', targetKind: 'project', targetId: proj.public, ownerId: who.owner!.id, source: 'google.com', medium: null, campaign: camp, country: 'KR', day: new Date().toISOString().slice(0, 10) });
      expect(r!.visitor).toMatch(/^[A-Za-z0-9_-]{22}$/);
      const text = JSON.stringify(r);
      expect(text).not.toMatch(/203\.0\.113|Mozilla|Safari|secret|search/);
    });

    it('counts one person once a day for views, but every click', async () => {
      await clear();
      const view = { kind: 'work_view', target: { kind: 'project', id: proj.public! }, ownerId: who.owner!.id, utmCampaign: camp } as const;
      expect(await ev.recordEvent(view, ctx())).toBe(true);
      expect(await ev.recordEvent(view, ctx())).toBe(false); // 같은 방문자 · 같은 날 · 같은 작품
      expect(await ev.recordEvent(view, ctx({ ip: '203.0.113.8' }))).toBe(true); // 다른 방문자
      const click = { kind: 'share_clicked', target: { kind: 'project', id: proj.public! }, ownerId: who.owner!.id, utmCampaign: camp, detail: 'Copy Link' } as const;
      expect(await ev.recordEvent(click, ctx())).toBe(true); expect(await ev.recordEvent(click, ctx())).toBe(true);
      expect((await rows()).map((r) => r.kind).sort()).toEqual(['share_clicked', 'share_clicked', 'work_view', 'work_view']);
      expect((await rows(o.sql`kind = 'share_clicked'`))[0]!.detail).toBe('copy-link');
    });

    it('drops bots, and audience events without a user agent', async () => {
      await clear();
      const e = { kind: 'landing_view', utmCampaign: camp } as const;
      for (const ua of ['Googlebot/2.1', 'HeadlessChrome/120', 'facebookexternalhit/1.1', '']) expect(await ev.recordEvent(e, ctx({ ua })), ua).toBe(false);
      expect(await rows()).toHaveLength(0);
      expect(await ev.recordEvent(e, ctx())).toBe(true);
    });

    it('skips the owner’s own audience events, but keeps what the owner does as a creator', async () => {
      await clear();
      const own = { ownerId: who.owner!.id, viewerId: who.owner!.id, utmCampaign: camp } as const;
      expect(await ev.recordEvent({ ...own, kind: 'work_view', target: { kind: 'project', id: proj.public! } }, ctx())).toBe(false);
      expect(await ev.recordEvent({ ...own, kind: 'profile_view', target: { kind: 'profile', id: who.owner!.id } }, ctx())).toBe(false);
      expect(await ev.recordEvent({ ...own, kind: 'external_link_clicked', detail: 'https://shop.example.com/x?y=1' }, ctx())).toBe(false);
      expect(await ev.recordEvent({ ...own, kind: 'work_published', target: { kind: 'project', id: proj.public! } }, ctx({ ua: '' }))).toBe(true); // 서버 안에서는 브라우저 정보가 없어도 된다
      expect(await ev.recordEvent({ ...own, kind: 'media_rendered' }, ctx())).toBe(true);
      expect(await ev.recordEvent({ ...own, viewerId: who.fan!.id, kind: 'work_view', target: { kind: 'project', id: proj.public! } }, ctx())).toBe(true);
      expect((await rows()).map((r) => r.kind).sort()).toEqual(['media_rendered', 'work_published', 'work_view']);
    });

    it('keeps only the host of an external link, and unattributed apart from direct', async () => {
      await clear();
      await ev.recordEvent({ kind: 'external_link_clicked', ownerId: who.owner!.id, utmCampaign: camp, detail: 'https://Shop.Example.com/item/1?ref=secret', referrer: 'not a url' }, ctx());
      await ev.recordEvent({ kind: 'landing_view', utmCampaign: camp }, ctx({ ip: '203.0.113.9' }));
      const [link, land] = await rows().then((r) => [r.find((x) => x.kind === 'external_link_clicked')!, r.find((x) => x.kind === 'landing_view')!]);
      expect(link).toMatchObject({ detail: 'shop.example.com', source: null }); // 읽을 수 없는 referrer = 미확인
      expect(land!.source).toBe('direct');
    });

    it('refuses unknown kinds and bad ids without throwing, and never throws when the database says no', async () => {
      await clear();
      const bad = [
        { kind: 'page_view' }, { kind: 'work_view; drop table users' }, { kind: 'work_view', target: { kind: 'project', id: 'nope' } },
        { kind: 'work_view', target: { kind: 'spaceship', id: proj.public! } }, { kind: 'work_view', ownerId: 'x' },
        { kind: 'work_view', ownerId: '00000000-0000-4000-8000-000000000000' }, // 없는 계정 — DB가 거절한다
      ] as unknown as import('../src/lib/analytics-events').EventInput[];
      for (const b of bad) expect(await ev.recordEvent({ ...b, utmCampaign: camp }, ctx())).toBe(false);
      expect(await rows()).toHaveLength(0);
    });
  });

  describe('POST /api/events', () => {
    it('records a landing view with utm and the country header, and answers 204', async () => {
      await clear();
      const res = await post({ kind: 'landing_view', referrer: 'https://t.co/abc?x=1', utm_source: 'X', utm_medium: 'Social', utm_campaign: camp }, null, { 'cf-ipcountry': 'jp' });
      expect(res.status).toBe(204);
      expect(await rows()).toMatchObject([{ kind: 'landing_view', source: 'x', medium: 'social', country: 'JP', ownerId: null, targetId: null }]);
    });

    it('only accepts the client kinds, and a well-formed body', async () => {
      await clear();
      for (const kind of ['work_published', 'signup_completed', 'import_completed', 'work_view', 'profile_view', 'nonsense', 5]) expect((await post({ kind, utm_campaign: camp })).status, String(kind)).toBe(400);
      expect((await post({}, null, {}, 'not json')).status).toBe(400);
      expect((await post(null)).status).toBe(400);
      expect((await post([1])).status).toBe(400);
      expect((await post({ kind: 'share_clicked', target: { kind: 'project', id: 'zzz' } })).status).toBe(400);
      expect((await post({ kind: 'share_clicked', target: { kind: 'planet', id: proj.public } })).status).toBe(400);
      expect((await post({ kind: 'share_clicked' })).status).toBe(400); // 대상이 없다
      expect((await post({ kind: 'landing_view', detail: 'x'.repeat(5000) })).status).toBe(413);
      expect((await post({ kind: 'landing_view' }, null, { 'content-type': 'text/plain' })).status).toBe(415);
      expect(await rows()).toHaveLength(0);
    });

    it('finds the owner itself and only counts public targets', async () => {
      await clear();
      const tag = { utm_campaign: camp };
      expect((await post({ kind: 'share_clicked', target: { kind: 'project', id: proj.public }, detail: 'copy', ...tag }, who.fan!)).status).toBe(204);
      expect((await post({ kind: 'parts_exported', target: { kind: 'post', id: postId }, ...tag })).status).toBe(204);
      expect((await post({ kind: 'external_link_clicked', target: { kind: 'profile', id: who.owner!.id }, detail: 'https://shop.example.com/a', ...tag })).status).toBe(204);
      // 비공개 · 숨김 · 없는 것은 같은 204 — 어떤 것이 세어지는지 알 수 없다
      for (const id of [proj.draft, proj.hidden, '00000000-0000-4000-8000-000000000000']) expect((await post({ kind: 'share_clicked', target: { kind: 'project', id }, ...tag })).status).toBe(204);
      const got = await rows();
      expect(got.map((r) => [r.kind, r.targetKind, r.ownerId]).sort()).toEqual([
        ['external_link_clicked', 'profile', who.owner!.id], ['parts_exported', 'post', who.owner!.id], ['share_clicked', 'project', who.owner!.id],
      ].sort());
      expect(got.find((r) => r.kind === 'external_link_clicked')!.detail).toBe('shop.example.com');
    });

    it('ignores the owner clicking their own work', async () => {
      await clear();
      expect((await post({ kind: 'share_clicked', target: { kind: 'project', id: proj.public }, utm_campaign: camp }, who.owner!)).status).toBe(204);
      expect(await rows()).toHaveLength(0);
    });

    it('records Media Lab events for a signed-in creator only, with their own project as the target', async () => {
      await clear();
      const tag = { utm_campaign: camp };
      expect((await post({ kind: 'media_downloaded', target: { kind: 'project', id: proj.public }, ...tag })).status).toBe(204); // 로그인하지 않았다
      expect(await rows()).toHaveLength(0);
      expect((await post({ kind: 'media_downloaded', target: { kind: 'project', id: proj.public }, detail: 'png', ...tag }, who.owner!)).status).toBe(204);
      expect((await post({ kind: 'media_downloaded', target: { kind: 'project', id: proj.public }, ...tag }, who.fan!)).status).toBe(204); // 남의 프로젝트는 대상으로 붙이지 않는다
      const got = await rows();
      expect(got.map((r) => [r.kind, r.ownerId, r.targetId, r.detail])).toEqual(expect.arrayContaining([
        ['media_downloaded', who.owner!.id, proj.public, 'png'], ['media_downloaded', who.fan!.id, null, null],
      ]));
      expect(got).toHaveLength(2);
      // 0059부터 렌더 완성은 서버만 남긴다 (render_succeeded) — 브라우저가 "만들었다"고 말할 수 없다
      expect((await post({ kind: 'media_rendered', target: { kind: 'project', id: proj.public }, detail: 'png', ...tag }, who.owner!)).status).toBe(400);
      for (const kind of ['render_succeeded', 'render_requested', 'media_project_created']) expect((await post({ kind, ...tag }, who.owner!)).status, kind).toBe(400);
    });

    it('slows down a flood from one place with 429, and counts a hashed key rather than the address', async () => {
      await limits.resetLimits('events:');
      const [limit] = limits.LIMITS.eventsPerIp;
      const flood = (i: number) => post({ kind: 'landing_view', utm_campaign: camp }, null, { 'x-forwarded-for': '192.0.2.77', 'user-agent': `${UA} ${i}` });
      for (let i = 0; i < limit; i++) expect((await flood(i)).status).toBe(204);
      expect((await flood(limit)).status).toBe(429);
      const keys = (await db.select().from(t.rateHits).where(o.sql`${t.rateHits.key} like 'events:%'`)).map((r) => r.key);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.join()).not.toContain('192.0.2.77');
      await limits.resetLimits('events:');
    });
  });
});
