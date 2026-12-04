// S2 · Founding Creators · 혜택(entitlements) · 창작자 피드백 통합 테스트 (lefa_test DB, 웹 경로)
// 신청 상태 전이 · 중복 방지 · 혜택 계산(끝남 · 거둠 · 대신함) · 권한(Ops는 운영자만, 신청한 사람은 자기 것만) · 피드백 한도 · 감사 로그
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('founding creators, entitlements and feedback', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let ent: typeof import('../src/lib/entitlements'); let cfg: typeof import('../src/lib/founding-config');
  type Who = { id: string; cookie: string; handle: string };
  const who: Record<'ana' | 'ben' | 'cy' | 'dee' | 'staff' | 'staff2', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers: h }); };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const sendForm = async (fields: Record<string, string | File>, as: Who) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(`__0:${k}`, v);
    f.set('__args', wire.encode([{ __form: 0 }]));
    return wire.decode<{ data?: any; notFound?: boolean }>(await (await web('/api/rpc/creator-feedback/sendFeedback', as, { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const work = async (owner: Who, title: string, published = true) => (await db.insert(t.projects).values({ ownerId: owner.id, title: `${title} ${stamp}`, slug: `${title.toLowerCase()}-${stamp}-${Math.random().toString(36).slice(2, 6)}`, status: published ? 'published' : 'draft', publishedAt: published ? new Date() : null, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
  const audits = (action: string, targetId: string) => db.select().from(t.auditLog).where(o.and(o.eq(t.auditLog.action, action), o.eq(t.auditLog.targetId, targetId)));
  const notes = (u: Who) => db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, u.id), o.eq(t.notifications.kind, 'founding'))).orderBy(o.desc(t.notifications.createdAt));
  const appOf = async (u: Who) => (await db.select().from(t.creatorApplications).where(o.eq(t.creatorApplications.userId, u.id)).orderBy(o.desc(t.creatorApplications.createdAt)))[0]!;
  const good = (extra: Record<string, unknown> = {}) => ({ builds: ['Mecha', 'Technic', 'Not a kind'], links: ['https://instagram.com/someone', ' '], ownBuilds: true, readConditions: true, message: 'Turntables for Reels', ...extra });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-fnd-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    ent = await import('../src/lib/entitlements'); cfg = await import('../src/lib/founding-config');
    for (const name of ['ana', 'ben', 'cy', 'dee', 'staff', 'staff2'] as const) {
      const [u] = await db.insert(t.users).values({ email: `fnd-${name}-${stamp}@t.local`, passwordHash: 'x', role: name.startsWith('staff') ? 'staff' : 'member' }).returning();
      const handle = `fnd_${name}_${stamp}`; // 밑줄: Ops 찾기가 _ · %를 글자 그대로 찾는지
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Fnd ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
    // 다른 테스트가 남긴 승인 · 닫힌 라운드가 자리 계산에 끼지 않게: 이 라운드는 넉넉히
    (cfg.FOUNDING as { spotsPerRound: number }).spotsPerRound = 10_000;
    await db.delete(t.foundingRounds).where(o.eq(t.foundingRounds.round, cfg.FOUNDING.round));
  });

  describe('entitlements', () => {
    const grant = (u: Who, v: Partial<typeof t.entitlements.$inferInsert>) => db.insert(t.entitlements).values({ userId: u.id, kind: 'media_video_monthly', limit: 50, period: 'month', source: 'grant', ...v }).returning().then((r) => r[0]!);

    it('free limits come from the config; an active grant replaces the free limit (it is not added); the most generous active grant wins', async () => {
      const free = await ent.getLimits(who.dee.id, 'media_video_monthly');
      expect(free).toMatchObject({ limit: cfg.FREE_LIMITS.media_video_monthly.limit, source: 'free', period: 'month', endsAt: null, entitlementId: null });
      expect(free.window.start.getUTCDate()).toBe(1);
      expect(free.resetsAt!.getTime()).toBe(free.window.end.getTime());
      const g = await grant(who.dee, { limit: 7 });
      const l = await ent.getLimits(who.dee.id, 'media_video_monthly');
      expect(l).toMatchObject({ limit: 7, source: 'grant', entitlementId: g.id }); // 대신한다: 7 (무료 3 + 7이 아니다)
      await grant(who.dee, { limit: 12, endsAt: new Date(Date.now() + 86400_000) });
      expect((await ent.getLimits(who.dee.id, 'media_video_monthly')).limit).toBe(12);
      // 다른 종류는 그대로 무료
      expect((await ent.getLimits(who.dee.id, 'media_image_monthly')).source).toBe('free');
    });

    it('expired, revoked and not-yet-started grants fall back to the free plan; a one-off grant counts over its own dates', async () => {
      const u = who.cy; const now = new Date();
      await grant(u, { kind: 'media_image_monthly', limit: 99, endsAt: new Date(now.getTime() - 1000) });
      await grant(u, { kind: 'media_image_monthly', limit: 98, revokedAt: now });
      await grant(u, { kind: 'media_image_monthly', limit: 97, startsAt: new Date(now.getTime() + 86400_000), endsAt: new Date(now.getTime() + 2 * 86400_000) });
      expect(await ent.getLimits(u.id, 'media_image_monthly')).toMatchObject({ source: 'free', limit: cfg.FREE_LIMITS.media_image_monthly.limit });
      const starts = new Date(now.getTime() - 3 * 86400_000), ends = new Date(now.getTime() + 3 * 86400_000);
      await grant(u, { kind: 'media_image_monthly', limit: 40, period: 'once', startsAt: starts, endsAt: ends });
      const once = await ent.getLimits(u.id, 'media_image_monthly', { countUsed: async (_u, _k, w) => (w.start.getTime() === starts.getTime() && w.end.getTime() === ends.getTime() ? 39 : -1) });
      expect(once).toMatchObject({ limit: 40, period: 'once', used: 39, resetsAt: null });
      // 끝난 뒤에는 다시 무료
      expect((await ent.getLimits(u.id, 'media_image_monthly', { now: new Date(ends.getTime() + 1000) })).source).toBe('free');
    });

    it('assertWithinLimit refuses past the limit on the server, and parallel starts in transactions can not slip past it', async () => {
      const u = who.ben;
      await grant(u, { kind: 'media_video_monthly', limit: 2 });
      // 쓴 양: 이 테스트에서는 rate_hits에 적은 줄을 렌더 작업처럼 센다
      const key = `test-usage:${u.id}`;
      const counter: import('../src/lib/entitlements').UsageCounter = async (uid, _k, w) => {
        const [r] = await db.execute(o.sql`select count(*)::int as n from rate_hits where key = ${`test-usage:${uid}`} and at >= ${w.start.toISOString()}::timestamptz and at < ${w.end.toISOString()}::timestamptz`) as unknown as { n: number }[];
        return r!.n;
      };
      const start = () => db.transaction(async (tx) => {
        const r = await ent.assertWithinLimit(u.id, 'media_video_monthly', counter, { tx });
        if (r.ok) { await new Promise((res) => setTimeout(res, 20)); await tx.insert(t.rateHits).values({ key }); }
        return r.ok;
      });
      const results = await Promise.all(Array.from({ length: 6 }, start));
      expect(results.filter(Boolean)).toHaveLength(2);
      const last = await ent.assertWithinLimit(u.id, 'media_video_monthly', counter);
      expect(last).toMatchObject({ ok: false, code: 'limit_reached', limits: { used: 2, limit: 2 } });
      // need가 음수 · 0이어도 1로 센다 (한도를 거꾸로 늘리지 못한다)
      expect((await ent.assertWithinLimit(u.id, 'media_video_monthly', counter, { need: -5 })).ok).toBe(false);
      // 세지 않는 종류 · 모르는 종류로 묻는 것은 오류
      await expect(ent.getLimits(u.id, 'founding_badge' as never)).rejects.toThrow();
      await expect(ent.getLimits(u.id, 'unlimited' as never)).rejects.toThrow();
      await db.delete(t.rateHits).where(o.eq(t.rateHits.key, key));
    });

    it('only staff grant and revoke: members get a 404, and the grant needs a reason that goes to the audit log', async () => {
      const input = { handle: `@${who.dee.handle}`, kind: 'media_video_monthly', limit: 30, period: 'month', reason: 'Winter build contest winner', endsAt: new Date(Date.now() + 30 * 86400_000).toISOString() };
      expect(await rpc('entitlements', 'grantBenefit', [input], who.dee)).toMatchObject({ notFound: true });
      expect(await rpc('entitlements', 'grantBenefit', [input], null)).toMatchObject({ notFound: true });
      expect(await load('ops-entitlements', '/ops/entitlements', {}, who.dee)).toMatchObject({ notFound: true });
      expect((await rpc('entitlements', 'grantBenefit', [{ ...input, reason: ' ' }], who.staff)).data.error).toMatch(/reason/);
      expect((await rpc('entitlements', 'grantBenefit', [{ ...input, limit: -1 }], who.staff)).data.error).toMatch(/whole number/);
      expect((await rpc('entitlements', 'grantBenefit', [{ ...input, kind: 'unlimited' }], who.staff)).data.error).toMatch(/kind/);
      expect((await rpc('entitlements', 'grantBenefit', [{ ...input, period: 'once', endsAt: '' }], who.staff)).data.error).toMatch(/end date/);
      const r = (await rpc('entitlements', 'grantBenefit', [input], who.staff)).data;
      expect(r).toMatchObject({ ok: true });
      expect(await audits('entitlement.grant', r.id)).toHaveLength(1);
      expect((await notes(who.dee))[0]!.data.founding).toMatchObject({ action: 'granted', kind: 'media_video_monthly', limit: 30 });
      const list = (await load('ops-entitlements', '/ops/entitlements', {}, who.staff, { q: who.dee.handle })).data;
      expect(list.rows.find((x: { id: string }) => x.id === r.id)).toMatchObject({ from: expect.stringMatching(/^Manual · /), state: 'ends_soon' });
      expect(await rpc('entitlements', 'revokeBenefit', [r.id, { reason: 'mistake' }], who.dee)).toMatchObject({ notFound: true });
      expect((await rpc('entitlements', 'revokeBenefit', [r.id, { reason: 'because' }], who.staff)).data.error).toMatch(/reason/);
      expect((await rpc('entitlements', 'revokeBenefit', [r.id, { reason: 'mistake', message: 'Sorry, wrong account.' }], who.staff)).data).toMatchObject({ ok: true, revoked: 1 });
      expect((await rpc('entitlements', 'revokeBenefit', [r.id, { reason: 'mistake' }], who.staff)).data.error).toMatch(/already/);
      expect(await audits('entitlement.revoke', r.id)).toHaveLength(1);
      expect((await notes(who.dee))[0]!.data.founding).toMatchObject({ action: 'revoked', message: 'Sorry, wrong account.' });
    });
  });

  describe('applications', () => {
    it('validates the form: what you build, https links, at least one link or public work, and both confirmations', async () => {
      expect((await rpc('founding', 'applyFounding', [good()], null)).data).toMatchObject({ code: 'login' });
      expect((await rpc('founding', 'applyFounding', [good({ builds: [] })], who.ana)).data.error).toMatch(/what you build/);
      expect((await rpc('founding', 'applyFounding', [good({ links: ['https://ok.example/a', 'http://instagram.com/x'] })], who.ana)).data).toMatchObject({ error: 'Link 2 must start with https://.', field: 'link-1' });
      expect((await rpc('founding', 'applyFounding', [good({ links: ['javascript:alert(1)'] })], who.ana)).data.error).toMatch(/Link 1/);
      expect((await rpc('founding', 'applyFounding', [good({ links: [] })], who.ana)).data.error).toMatch(/at least one link or one public work/);
      // 남의 작품 · 공개하지 않은 내 작품은 세지 않는다
      const others = await work(who.ben, 'Bens'); const draft = await work(who.ana, 'Draft', false);
      expect((await rpc('founding', 'applyFounding', [good({ links: [], workIds: [others, draft] })], who.ana)).data.error).toMatch(/at least one link/);
      expect((await rpc('founding', 'applyFounding', [good({ ownBuilds: false })], who.ana)).data.field).toBe('ownBuilds');
      expect((await rpc('founding', 'applyFounding', [good({ readConditions: 'yes' })], who.ana)).data.field).toBe('readConditions');
      expect(await db.select().from(t.creatorApplications).where(o.eq(t.creatorApplications.userId, who.ana.id))).toEqual([]);
    });

    it('one open application per account — also when two arrive at once; the applicant sees only their own', async () => {
      const mine = await work(who.ana, 'Elephant');
      const [a, b] = await Promise.all([rpc('founding', 'applyFounding', [good({ workIds: [mine] })], who.ana), rpc('founding', 'applyFounding', [good({ workIds: [mine] })], who.ana)]);
      expect([a.data, b.data].filter((x) => x.ok)).toHaveLength(1);
      expect([a.data, b.data].find((x) => !x.ok)).toMatchObject({ code: 'already_applied' });
      expect((await rpc('founding', 'applyFounding', [good()], who.ana)).data).toMatchObject({ code: 'already_applied' });
      const app = await appOf(who.ana);
      expect(app).toMatchObject({ status: 'received', builds: ['Mecha', 'Technic'], links: ['https://instagram.com/someone'], workIds: [mine], ownBuilds: true });
      expect((await notes(who.ana))[0]!.data.founding).toMatchObject({ action: 'received' });
      expect(await audits('application.create', app.id)).toHaveLength(1);
      // 신청 화면: 내 것만. 신청하지 않은 사람은 공개 페이지로
      const seen = (await load('founding-application', '/founding-creators/application', {}, who.ana)).data;
      expect(seen.app).toMatchObject({ id: app.id, status: 'received', works: [{ id: mine }] });
      expect(await load('founding-application', '/founding-creators/application', {}, who.cy)).toMatchObject({ redirect: '/founding-creators' });
      expect((await load('founding-apply', '/founding-creators/apply', {}, who.ana)).data.can).toMatchObject({ ok: false, code: 'already_applied' });
      expect((await load('founding-creators', '/founding-creators', {}, who.ana)).data.viewer).toMatchObject({ status: 'received', founding: false });
      expect((await load('founding-creators', '/founding-creators', {}, null)).data.viewer).toBeNull();
    });

    it('Ops is staff-only; the list filters and searches; a reject needs a message, sets the apply-again date and tells the applicant', async () => {
      await rpc('founding', 'applyFounding', [good({ links: ['https://flickr.com/photos/cy'] })], who.cy);
      const app = await appOf(who.cy);
      for (const [name, path, params] of [['ops-applications', '/ops/applications', {}], ['ops-application', `/ops/applications/${app.id}`, { id: app.id }], ['ops-feedback', '/ops/feedback', {}]] as const) {
        expect(await load(name, path, params, who.cy)).toMatchObject({ notFound: true });
        expect(await load(name, path, params, null)).toMatchObject({ notFound: true });
      }
      expect(await rpc('founding', 'decideApplication', [app.id, 'x', { action: 'approve' }], who.cy)).toMatchObject({ notFound: true });
      const list = (await load('ops-applications', '/ops/applications', {}, who.staff, { s: 'received', q: who.cy.handle })).data;
      expect(list.rows.map((r: { id: string }) => r.id)).toEqual([app.id]);
      expect((await load('ops-applications', '/ops/applications', {}, who.staff, { q: 'flickr.com/photos/cy' })).data.rows.map((r: { id: string }) => r.id)).toContain(app.id);
      // 찾는 말의 % · _는 글자 그대로 (모두 맞추는 와일드카드가 아니다)
      expect((await load('ops-applications', '/ops/applications', {}, who.staff, { q: '%' })).data.rows).toEqual([]);
      const d = (await load('ops-application', `/ops/applications/${app.id}`, { id: app.id }, who.staff)).data.a;
      expect(d).toMatchObject({ status: 'received', who: { handle: who.cy.handle } });
      expect((await rpc('founding', 'assignApplication', [app.id], who.staff)).data).toEqual({ ok: true });
      const fresh = (await load('ops-application', `/ops/applications/${app.id}`, { id: app.id }, who.staff)).data.a;
      expect(fresh.assignee).toBe('Fnd'); expect(fresh.history[0]).toMatchObject({ action: 'application.assign' });
      expect((await rpc('founding', 'decideApplication', [app.id, fresh.version, { action: 'reject', reason: 'not_enough', message: '' }], who.staff)).data.error).toMatch(/required/);
      expect((await rpc('founding', 'decideApplication', [app.id, fresh.version, { action: 'reject', reason: 'not_enough', message: 'Publish two or three on Lefa and apply again.', applyAgainAfter: '2001-01-01' }], who.staff)).data.error).toMatch(/after today/);
      const again = new Date(Date.now() + 10 * 86400_000);
      expect((await rpc('founding', 'decideApplication', [app.id, fresh.version, { action: 'reject', reason: 'not_enough', message: 'Publish two or three on Lefa and apply again.', applyAgainAfter: again.toISOString() }], who.staff)).data).toEqual({ ok: true });
      expect(await appOf(who.cy)).toMatchObject({ status: 'rejected', reason: 'not_enough', decidedBy: who.staff.id });
      expect((await notes(who.cy))[0]!.data.founding).toMatchObject({ action: 'rejected', message: 'Publish two or three on Lefa and apply again.' });
      expect(await audits('application.reject', app.id)).toHaveLength(1);
      // 신청한 사람은 말과 날짜를 보고 — 누가 정했는지는 보지 않는다
      const seen = (await load('founding-application', '/founding-creators/application', {}, who.cy)).data.app;
      expect(seen).toMatchObject({ status: 'rejected', messageToApplicant: 'Publish two or three on Lefa and apply again.' });
      expect(JSON.stringify(seen)).not.toMatch(new RegExp(who.staff.id));
      // 그 날 전에는 다시 신청할 수 없고, 지나면 된다
      expect((await rpc('founding', 'applyFounding', [good()], who.cy)).data).toMatchObject({ code: 'too_soon' });
      await db.update(t.creatorApplications).set({ applyAgainAfter: new Date(Date.now() - 1000) }).where(o.eq(t.creatorApplications.id, app.id));
      expect((await rpc('founding', 'applyFounding', [good()], who.cy)).data).toMatchObject({ ok: true });
      expect((await rpc('founding', 'withdrawFounding', [], who.cy)).data).toEqual({ ok: true });
      expect((await appOf(who.cy)).status).toBe('withdrawn');
      expect((await rpc('founding', 'withdrawFounding', [], who.cy)).data.error).toBeTruthy();
    });

    it('a stale or second decision is not saved: the reviewer is told who decided first', async () => {
      await rpc('founding', 'applyFounding', [good({ links: [`https://instagram.com/brickbuilt${stamp}`] })], who.ben);
      const app = await appOf(who.ben);
      const v = (await load('ops-application', `/ops/applications/${app.id}`, { id: app.id }, who.staff)).data.a.version;
      const v2 = (await load('ops-application', `/ops/applications/${app.id}`, { id: app.id }, who.staff2)).data.a.version;
      await rpc('founding', 'assignApplication', [app.id], who.staff2); // 그 사이 바뀌었다
      expect((await rpc('founding', 'decideApplication', [app.id, v, { action: 'approve' }], who.staff)).data).toMatchObject({ code: 'conflict' });
      const cur = (await load('ops-application', `/ops/applications/${app.id}`, { id: app.id }, who.staff)).data.a.version;
      expect((await rpc('founding', 'decideApplication', [app.id, cur, { action: 'duplicate', of: app.id }], who.staff)).data.error).toMatch(/duplicates/);
      expect((await rpc('founding', 'decideApplication', [app.id, cur, { action: 'duplicate', of: (await appOf(who.ana)).id, note: 'You applied twice.' }], who.staff)).data).toEqual({ ok: true });
      expect((await rpc('founding', 'decideApplication', [app.id, v2, { action: 'approve' }], who.staff2)).data).toMatchObject({ code: 'conflict', status: 'duplicate', error: expect.stringMatching(/Someone else decided.*Duplicate/) });
      expect((await appOf(who.ben)).status).toBe('duplicate');
      expect(await db.select().from(t.entitlements).where(o.and(o.eq(t.entitlements.userId, who.ben.id), o.eq(t.entitlements.source, 'founding')))).toEqual([]);
      // 같은 링크로 들어온 다른 신청이 운영 화면에 보인다
      await rpc('founding', 'applyFounding', [good({ links: [`https://www.instagram.com/brickbuilt${stamp}/`] })], who.dee);
      const dee = await appOf(who.dee);
      const m = (await load('ops-application', `/ops/applications/${dee.id}`, { id: dee.id }, who.staff)).data.a.matches;
      expect(m).toEqual([expect.objectContaining({ id: app.id, on: 'link', link: `instagram.com/brickbuilt${stamp}` })]);
    });

    it('approving grants the badge and the Founding limits at once; the badge shows on profile and cards; revoking takes them back to the free plan', async () => {
      const app = await appOf(who.ana);
      const v = (await load('ops-application', `/ops/applications/${app.id}`, { id: app.id }, who.staff)).data.a.version;
      // 라운드가 다 찼으면 승인이 막힌다
      (cfg.FOUNDING as { spotsPerRound: number }).spotsPerRound = 0;
      expect((await rpc('founding', 'decideApplication', [app.id, v, { action: 'approve' }], who.staff)).data).toMatchObject({ code: 'round_full' });
      expect((await load('founding-creators', '/founding-creators', {}, who.cy)).data.round.closed).toBe(true);
      (cfg.FOUNDING as { spotsPerRound: number }).spotsPerRound = 10_000;
      expect((await rpc('founding', 'decideApplication', [app.id, v, { action: 'approve', note: 'Welcome!' }], who.staff)).data).toEqual({ ok: true });
      expect((await notes(who.ana))[0]!.data.founding).toMatchObject({ action: 'approved', message: 'Welcome!' });
      expect(await audits('application.approve', app.id)).toHaveLength(1);
      const rows = await db.select().from(t.entitlements).where(o.eq(t.entitlements.applicationId, app.id));
      expect(rows.map((r) => r.kind).sort()).toEqual(['founding_badge', 'media_image_monthly', 'media_video_monthly']);
      expect(await ent.getLimits(who.ana.id, 'media_video_monthly')).toMatchObject({ source: 'founding', limit: cfg.FOUNDING.mediaLimits.media_video_monthly });
      expect(await ent.hasFoundingBadge(who.ana.id)).toBe(true);
      // 배지: 프로필 머리 · 작품 카드 · 작품 페이지
      const prof = (await load('profile', `/@${who.ana.handle}`, { handle: who.ana.handle }, null)).data;
      expect(prof.p.founding).toBe(true);
      expect(prof.projects.items[0].owner.founding).toBe(true);
      const pid = prof.projects.items[0].id as string;
      expect((await load('project', `/projects/${pid}`, { id: pid }, null)).data.p.owner.founding).toBe(true);
      expect((await load('profile', `/@${who.cy.handle}`, { handle: who.cy.handle }, null)).data.p.founding).toBeUndefined();
      // 이미 Founding이면 다시 신청할 수 없다
      expect((await rpc('founding', 'applyFounding', [good()], who.ana)).data).toMatchObject({ code: 'already_founding' });
      // Settings › Benefits
      const b = (await load('settings', '/settings/benefits', { section: 'benefits' }, who.ana)).data.benefits;
      expect(b.founding).toMatchObject({ badge: 'active', media: 'active', removed: null });
      expect(b.meters.find((m: { kind: string }) => m.kind === 'media_image_monthly')).toMatchObject({ source: 'founding', limit: cfg.FOUNDING.mediaLimits.media_image_monthly });
      // 거두기: 배지와 다른 Founding 혜택까지
      const badge = rows.find((r) => r.kind === 'founding_badge')!;
      const listed = (await load('ops-entitlements', '/ops/entitlements', {}, who.staff, { q: who.ana.handle })).data.rows.find((r: { id: string }) => r.id === badge.id);
      expect(listed).toMatchObject({ from: `Application A-${String(app.number).padStart(4, '0')}`, otherFounding: 2 });
      expect((await rpc('entitlements', 'revokeBenefit', [badge.id, { reason: 'not_their_work', message: 'The builds belong to another creator.', alsoFounding: true }], who.staff)).data).toEqual({ ok: true, revoked: 3 });
      expect(await ent.hasFoundingBadge(who.ana.id)).toBe(false);
      expect(await ent.getLimits(who.ana.id, 'media_video_monthly')).toMatchObject({ source: 'free' });
      expect((await load('profile', `/@${who.ana.handle}`, { handle: who.ana.handle }, null)).data.p.founding).toBeUndefined();
      const after = (await load('settings', '/settings/benefits', { section: 'benefits' }, who.ana)).data.benefits;
      expect(after.founding).toMatchObject({ badge: 'revoked', media: 'revoked', removed: { message: 'The builds belong to another creator.' } });
      // 결정 자체는 기록에 남는다 (거둬도 신청은 approved)
      expect((await appOf(who.ana)).status).toBe('approved');
    });

    it('closing the round stops new applications; staff only', async () => {
      expect(await rpc('founding', 'closeFoundingRound', [], who.ben)).toMatchObject({ notFound: true });
      expect((await rpc('founding', 'closeFoundingRound', [], who.staff)).data).toEqual({ ok: true });
      expect(await audits('founding.round_close', String(cfg.FOUNDING.round))).not.toHaveLength(0);
      const [u] = await db.insert(t.users).values({ email: `fnd-late-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Late', handle: `fnd-late-${stamp}` });
      const { canApply } = await import('../src/lib/founding');
      expect(await canApply(u!.id)).toMatchObject({ ok: false, code: 'closed' });
      expect((await rpc('founding', 'watchFoundingRound', [true], who.ben)).data).toMatchObject({ ok: true, watching: true });
      await db.delete(t.foundingRounds).where(o.eq(t.foundingRounds.round, cfg.FOUNDING.round));
    });
  });

  describe('creator feedback', () => {
    it('checks kind, length, the work and the screenshot; the screenshot is private to the sender and staff', async () => {
      const u = who.dee;
      expect((await sendForm({ kind: 'rant', message: 'Something long enough' }, u)).data).toMatchObject({ code: 'kind' });
      expect((await sendForm({ kind: 'idea', message: 'Nice' }, u)).data).toMatchObject({ code: 'too_short', error: 'Write at least 10 characters.' });
      expect((await sendForm({ kind: 'idea', message: 'x'.repeat(2001) }, u)).data).toMatchObject({ code: 'too_long' });
      const theirs = await work(who.ana, 'NotDees');
      expect((await sendForm({ kind: 'idea', message: 'About someone else’s work', projectId: theirs }, u)).data).toMatchObject({ code: 'work' });
      const big = new File([Buffer.alloc(cfg.FEEDBACK.screenshotMaxBytes + 1)], 'IMG_2231.PNG', { type: 'image/png' });
      expect((await sendForm({ kind: 'broken', message: 'The video stops at 80%', screenshot: big }, u)).data).toMatchObject({ code: 'screenshot', error: expect.stringMatching(/Over 10 MB/) });
      expect((await sendForm({ kind: 'broken', message: 'The video stops at 80%', screenshot: new File(['not an image'], 'x.png', { type: 'image/png' }) }, u)).data).toMatchObject({ code: 'screenshot' });
      const mine = await work(u, 'Turntable');
      const r = (await sendForm({ kind: 'idea', message: 'Could the turntable stop for a second at the front?', projectId: mine, mayEmail: 'true', screenshot: new File([PNG], 'first-frame.png', { type: 'image/png' }) }, u)).data;
      expect(r).toMatchObject({ ok: true });
      const [f] = await db.select().from(t.creatorFeedback).where(o.eq(t.creatorFeedback.id, r.id));
      expect(f).toMatchObject({ kind: 'idea', projectId: mine, mayEmail: true, status: 'sent' });
      const [m] = await db.select().from(t.media).where(o.eq(t.media.id, f!.screenshotMediaId!));
      expect((await web(`/files/${m!.storageKey}`, u)).status).toBe(200);
      expect((await web(`/files/${m!.storageKey}`, who.ben)).status).toBe(404);
      expect((await web(`/files/${m!.storageKey}`, null)).status).toBe(404);
      expect((await web(`/files/${m!.storageKey}`, who.staff)).status).toBe(200);
      const help = (await load('settings', '/settings/help', { section: 'help' }, u, { tab: 'feedback' })).data;
      expect(help.feedback.list[0]).toMatchObject({ id: r.id, status: 'sent' });
      expect(help.feedback.works.map((w: { id: string }) => w.id)).toContain(mine);
    });

    it('has a daily limit; staff see it in Ops and mark it read — the sender sees Read, and it is logged', async () => {
      const u = who.ben;
      const sent: string[] = [];
      for (let i = 0; i < cfg.FEEDBACK.perDay; i++) sent.push((await sendForm({ kind: 'other', message: `Feedback number ${i} for Lefa` }, u)).data.id);
      expect(sent.every(Boolean)).toBe(true);
      expect((await sendForm({ kind: 'other', message: 'One more than allowed today' }, u)).data).toMatchObject({ code: 'daily_limit' });
      expect(await rpc('creator-feedback', 'markFeedback', [sent[0], true], u)).toMatchObject({ notFound: true });
      const ops = (await load('ops-feedback', '/ops/feedback', {}, who.staff, { q: `@${u.handle}` })).data;
      expect(ops.rows.map((r: { id: string }) => r.id).sort()).toEqual([...sent].sort());
      expect((await rpc('creator-feedback', 'markFeedback', [sent[0], true], who.staff)).data).toEqual({ ok: true });
      expect(await audits('feedback.read', sent[0]!)).toHaveLength(1);
      const mine = (await load('settings', '/settings/help', { section: 'help' }, u, { tab: 'feedback' })).data.feedback;
      expect(mine.list.find((r: { id: string }) => r.id === sent[0])).toMatchObject({ status: 'read' });
      expect(mine.sentToday).toBe(cfg.FEEDBACK.perDay);
      // 남의 피드백은 보이지 않는다
      const other = (await load('settings', '/settings/help', { section: 'help' }, who.cy, { tab: 'feedback' })).data.feedback;
      expect(other.list).toEqual([]);
      expect((await load('ops-feedback', '/ops/feedback', {}, who.staff, { s: 'read', q: `@${u.handle}` })).data.rows.map((r: { id: string }) => r.id)).toEqual([sent[0]]);
    });
  });
});
