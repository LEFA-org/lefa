// 랜딩 · 이벤트 연결 (S1 · LND01 · GLB-10, lefa_test DB): /는 누구든 Explore로, 창작자 랜딩(/for-creators)은 Media Lab의 샘플 하나만 싣고 sitemap에 없다,
// landing_view는 한 사람 하루 한 번 · 봇은 안 셈, 가입(메일 · Google 새 계정)과 가져오기 완료는 서버가 한 번씩 남긴다. 정책은 docs/analytics-events.md
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
describe.skipIf(!url)('landing and event wiring', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire'); let limits: typeof import('../src/lib/limits');
  const stamp = Date.now(); const tag = `land${stamp}`; const camp = `c${stamp}`;
  const proj: Record<string, string> = {}; let owner = ''; let cookie = '';
  const ip = `198.51.100.${stamp % 200}`;
  const web = (path: string, init: RequestInit & { as?: string } = {}) => {
    const h = new Headers(init.headers); h.set('user-agent', h.get('user-agent') ?? `${UA} run/${stamp}`); // 실행마다 다른 방문자 (하루 한 번 규칙이 지난 실행과 겹치지 않게) h.set('x-forwarded-for', h.get('x-forwarded-for') ?? ip);
    if (init.as) h.set('cookie', `lefa_session=${init.as}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers: h });
  };
  const load = async <D,>(name: string, path: string, as?: string) => wire.decode<{ data?: D; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: '{}', __path: path })}`, { as })).text());
  type Creators = Awaited<ReturnType<typeof import('../src/loaders/for-creators')['load']>>;
  const events = (kind: string, where = o.sql`true`) => db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.kind, kind as 'landing_view'), where));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-land-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); limits = await import('../src/lib/limits');
    await limits.resetLimits('events:'); await limits.resetLimits('signup:');
    const [u] = await db.insert(t.users).values({ email: `${tag}@t.local`, passwordHash: 'x' }).returning(); owner = u!.id;
    await db.insert(t.profiles).values({ userId: owner, displayName: 'Land Owner', handle: tag });
    cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: owner, expiresAt: new Date(Date.now() + 3600_000) });
    const mk = async (name: string, status: 'draft' | 'published', visibility: 'public' | 'unlisted', cover = true) => {
      const [m] = await db.insert(t.media).values({ ownerId: owner, kind: 'image', storageKey: `media/${owner}/${name}.jpg`, mime: 'image/jpeg', bytes: 10 }).returning();
      const [p] = await db.insert(t.projects).values({ ownerId: owner, title: `${tag} ${name}`, slug: `${tag}-${name}`, status, visibility, permissions: t.DEFAULT_PERMISSIONS,
        coverMediaId: cover ? m!.id : null, publishedCoverMediaId: cover && status === 'published' ? m!.id : null, publishedAt: status === 'published' ? new Date() : null }).returning();
      proj[name] = p!.id;
    };
    await mk('public', 'published', 'public'); await mk('unlisted', 'published', 'unlisted'); await mk('draft', 'draft', 'public'); await mk('bare', 'published', 'public', false);
  });

  it('/ sends everyone to Explore, and the creators page carries only the Media Lab sample', async () => {
    expect((await load('home', '/')).redirect).toBe('/explore');
    expect((await load('home', '/', cookie)).redirect).toBe('/explore');
    const { sampleWorks } = await import('../src/lib/media-jobs');
    const [first] = await sampleWorks();
    for (const as of [undefined, cookie]) {
      const r = await load<Creators>('for-creators', '/for-creators', as);
      expect(r.redirect).toBeUndefined();
      expect(r.data!.sample?.id ?? null).toBe(first?.id ?? null); // 데모 작품이 아니라 샘플 계정의 작품 (없으면 null — 화면이 그 자리를 비운다)
      expect(Object.keys(r.data!.sample ?? {})).not.toContain('creator');
    }
  });

  it('the sitemap leaves out / (a redirect) and the unplaced creators page', async () => {
    const xml = await (await web('/sitemap.xml', { headers: { 'x-forwarded-host': 'lefa.example', 'x-forwarded-proto': 'https' } })).text();
    expect(xml).toContain('<loc>https://lefa.example/explore</loc>');
    expect(xml).not.toContain('<loc>https://lefa.example/</loc>');
    expect(xml).not.toContain('/for-creators');
  });

  it('a landing view counts once per visitor per day, never for bots, and keeps the campaign and country', async () => {
    const post = (headers: Record<string, string> = {}) => web('/api/events', { method: 'POST', body: JSON.stringify({ kind: 'landing_view', utm_source: 'Reddit', utm_campaign: camp, referrer: 'https://www.reddit.com/r/lego/comments/x' }), headers: { 'content-type': 'application/json', ...headers } });
    const mine = () => events('landing_view', o.eq(t.analyticsEvents.campaign, camp));
    for (const h of [{}, {}, { 'cf-ipcountry': 'DE' }] as Record<string, string>[]) expect((await post(h)).status).toBe(204);
    expect(await mine()).toMatchObject([{ source: 'reddit', campaign: camp, targetId: null, ownerId: null }]);
    for (const ua of ['Googlebot/2.1 (+http://www.google.com/bot.html)', 'facebookexternalhit/1.1', 'Twitterbot/1.0 preview']) expect((await post({ 'user-agent': ua, 'x-forwarded-for': '203.0.113.50' })).status).toBe(204);
    expect(await mine()).toHaveLength(1);
    await post({ 'x-forwarded-for': '203.0.113.51', 'cf-ipcountry': 'KR' }); // 다른 방문자
    expect((await mine()).map((e) => e.country).sort()).toEqual(['KR', null]);
  });

  it('a share click on a link-only work counts, on a draft it is dropped', async () => {
    const share = (id: string) => web('/api/events', { method: 'POST', body: JSON.stringify({ kind: 'share_clicked', target: { kind: 'project', id }, detail: 'copy-link', utm_campaign: camp }), headers: { 'content-type': 'application/json' } });
    expect((await share(proj.unlisted!)).status).toBe(204); expect((await share(proj.draft!)).status).toBe(204);
    expect((await events('share_clicked', o.eq(t.analyticsEvents.campaign, camp))).map((e) => [e.targetId, e.ownerId, e.detail])).toEqual([[proj.unlisted, owner, 'copy-link']]);
  });

  it('signing up with email records signup_completed once, with the campaign from the sign-up page', async () => {
    const email = `${tag}-new@t.local`;
    const f = new FormData();
    for (const [k, v] of Object.entries({ name: 'New Land', email, password: 'landing-123', age: 'on', agree: 'on', next: '/studio', utm_source: 'landing', utm_campaign: camp })) f.append(`__1:${k}`, v);
    f.set('__args', wire.encode([undefined, { __form: 1 }]));
    const res = await web('/api/rpc/auth/signup', { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1', 'cf-ipcountry': 'JP' } });
    expect(wire.decode<{ redirect?: string }>(await res.text()).redirect).toMatch(/^\/welcome\?next=%2Fstudio/);
    const [u] = await db.select().from(t.users).where(o.eq(t.users.email, email));
    expect(await events('signup_completed', o.eq(t.analyticsEvents.ownerId, u!.id))).toMatchObject([{ source: 'landing', campaign: camp, country: 'JP', detail: 'email', targetId: null }]);
  });

  it('a Google sign-in records signup_completed only when it creates the account', async () => {
    const g = await import('../src/lib/google');
    const who = { sub: `land-${stamp}`, email: `${tag}-g@t.local`, emailVerified: true, name: 'Google Lander' };
    const id = await g.googleUser(who);
    expect(await g.googleUser(who)).toBe(id); // 두 번째는 로그인
    expect(await events('signup_completed', o.eq(t.analyticsEvents.ownerId, id))).toMatchObject([{ detail: 'google' }]);
    await g.googleUser({ sub: `land2-${stamp}`, email: `${tag}@t.local`, emailVerified: true, name: 'Owner' }); // 확인 안 된 기존 계정에 잇는 것은 가입이 아니다
    expect(await events('signup_completed', o.eq(t.analyticsEvents.ownerId, owner))).toHaveLength(0);
  });

  it('an import records import_completed when it first finishes, not again on a retry', async () => {
    const run = await import('../src/lib/import/run');
    const [j] = await db.insert(t.importJobs).values({ userId: owner, source: 'files', title: 'Land import', status: 'ready', stats: {} }).returning();
    await run.processImport(j!.id);
    await run.processImport(j!.id);
    expect(await events('import_completed', o.eq(t.analyticsEvents.ownerId, owner))).toMatchObject([{ detail: 'files', targetId: null, country: null }]);
  });
});
