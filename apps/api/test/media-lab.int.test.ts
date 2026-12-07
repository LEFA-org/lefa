// Media Lab (S2 · MED-01 ~ 07 · GLB-07) 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media · /api/load):
// 시작 → 끝 = 이번 달에 셈, 실패 · 취소 · 끊김은 세지 않음, 같은 토큰 다시 쓰기 · 동시에 여러 번 시작 · 남의 작업 · 남의 작품 · 한도 넘기기를 서버가 막는다,
// "Try again"(retryMedia)은 같은 설정으로 새 작업 — 두 번 눌러도 하나, 한도는 그대로,
// 로그인 없는 샘플 체험은 샘플 작품만 · 하루 횟수, render_requested · render_succeeded(0059 전 media_rendered) · render_failed · media_downloaded는 서버가 한 번씩 남긴다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MEDIA_CONFIG } from '../src/lib/media-config';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
describe.skipIf(!url)('media lab', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const ip = `198.51.100.${stamp % 200}`;
  const who: Record<'a' | 'b', Who> = {} as never;
  const proj: Record<'model' | 'photos' | 'bModel' | 'sample' | 'samplePrivate' | 'notSample', string> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    if (!headers.has('user-agent')) headers.set('user-agent', UA);
    if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', ip);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, headers: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as, { headers })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who | null, headers: Record<string, string> = {}) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/media/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', ...headers } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const input = (projectId: string, kind: 'image' | 'video' = 'image', extra: Record<string, unknown> = {}) =>
    ({ projectId, kind, aspect: kind === 'image' ? '4:5' : '9:16', format: kind === 'image' ? 'png' : 'mp4', settings: { background: 'studio_light', text: { title: true, byline: true, position: 'bottom_left' } }, ...extra });
  const start = (as: Who, projectId = proj.model, kind: 'image' | 'video' = 'image', extra: Record<string, unknown> = {}) => rpc('startMedia', [input(projectId, kind, extra)], as);
  const finish = (as: Who, token: string, format = 'png') => rpc('finishMedia', [token, { format, width: 1080, height: 1350, bytes: 123456 }], as);
  const jobs = (u: Who) => db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, u.id));
  const usage = async (u: Who) => (await load('studio-media', '/studio/media', {}, u)).data.usage as { image: { used: number; limit: number }; video: { used: number; limit: number } };
  const events = (u: Who, kind: 'render_requested' | 'render_succeeded' | 'render_failed' | 'media_downloaded') => db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.kind, kind), o.eq(t.analyticsEvents.ownerId, u.id))).orderBy(t.analyticsEvents.id); // .at(-1) = 마지막에 남긴 것

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-media-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); limits = await import('../src/lib/limits');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `med-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Med ${name}`, handle: `med_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    // 샘플 계정 (MEDIA_CONFIG.sample.ownerHandles) — 다른 실행이 만들어 두었으면 그것을 쓴다
    const handle = MEDIA_CONFIG.sample.ownerHandles[0]!;
    let [sp] = await db.select().from(t.profiles).where(o.eq(t.profiles.handle, handle));
    if (!sp) {
      const [u] = await db.insert(t.users).values({ email: `med-samples-${stamp}@t.local`, passwordHash: 'x' }).returning();
      [sp] = await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Lefa Samples', handle }).returning();
    }
    const work = async (ownerId: string, name: string, o2: { model?: boolean; status?: 'draft' | 'published'; visibility?: 'public' | 'unlisted' | 'private' } = {}) => {
      const status = o2.status ?? 'draft';
      const [p] = await db.insert(t.projects).values({ ownerId, title: `Med ${name} ${stamp}`, slug: `med-${name}-${stamp}`, status, visibility: o2.visibility ?? 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: status === 'published' ? new Date() : null }).returning();
      if (o2.model !== false) {
        const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready', packageKey: `packages/${p!.id}/1`, partCount: 61,
          capabilities: { view3d: true, partSelection: true, poses: false }, publishedAt: status === 'published' ? new Date() : null }).returning();
        await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      }
      return p!.id;
    };
    proj.model = await work(who.a.id, 'model');
    proj.photos = await work(who.a.id, 'photos', { model: false });
    proj.bModel = await work(who.b.id, 'bmodel');
    proj.sample = await work(sp!.userId, 'sample', { status: 'published' });
    proj.samplePrivate = await work(sp!.userId, 'sample-private', { status: 'published', visibility: 'private' });
    proj.notSample = await work(who.b.id, 'public-not-sample', { status: 'published' });
  });
  // 사람마다 이 테스트가 만든 작업을 비운다 (각 시험이 빈 달에서 시작하게)
  beforeEach(async () => { await db.delete(t.mediaJobs).where(o.inArray(t.mediaJobs.userId, [who.a.id, who.b.id])); await limits.resetLimits('media-sample:'); });

  it('start → finish counts once; the same token can’t finish twice; the list shows it ready', async () => {
    const s = await start(who.a);
    expect(s).toMatchObject({ ok: true, usage: { kind: 'image', used: 1, limit: MEDIA_CONFIG.free.imagesPerMonth, source: 'free' } });
    expect(s.token).toMatch(/^[\w-]{30,}$/);
    // 토큰 원문은 저장하지 않는다
    expect((await jobs(who.a))[0]!.tokenHash).toBe(createHash('sha256').update(s.token).digest('hex'));
    expect(await rpc('mediaProgress', [s.token, 40], who.a)).toEqual({ ok: true });
    expect((await jobs(who.a))[0]!.progress).toBe(40);
    expect(await finish(who.a, s.token)).toEqual({ ok: true });
    expect(await finish(who.a, s.token)).toMatchObject({ code: 'gone' }); // 다시 보내도 두 번 세지 않는다
    expect(await rpc('failMedia', [s.token, 'late'], who.a)).toMatchObject({ code: 'gone' }); // 끝난 것을 실패로 돌려 한도를 되찾을 수도 없다
    expect((await usage(who.a)).image.used).toBe(1);
    const list = (await load('studio-media', '/studio/media', {}, who.a)).data.jobs;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: s.jobId, status: 'ready', kind: 'image', aspect: '4:5', format: 'png', width: 1080, height: 1350, progress: 100, work: { id: proj.model, shareable: false } });
  });

  it('failed, cancelled and interrupted jobs don’t count, and a stale job can’t be finished later', async () => {
    const a = await start(who.a);
    expect(await rpc('failMedia', [a.token, 'Ran out of memory while encoding'], who.a)).toEqual({ ok: true });
    const b = await start(who.a);
    expect(await rpc('cancelMedia', [b.jobId], who.a)).toEqual({ ok: true });
    const c = await start(who.a);
    // 탭을 닫았다: 소식이 staleAfterMs보다 오래 없다
    await db.update(t.mediaJobs).set({ heartbeatAt: new Date(Date.now() - MEDIA_CONFIG.staleAfterMs - 5_000) }).where(o.eq(t.mediaJobs.id, c.jobId));
    expect(await finish(who.a, c.token)).toMatchObject({ code: 'interrupted' });
    expect(await rpc('mediaProgress', [c.token, 80], who.a)).toMatchObject({ code: 'interrupted' });
    const d = await start(who.a); // 같은 탭을 새로 고쳤다
    expect(await rpc('interruptMedia', [d.token], who.a)).toEqual({ ok: true });
    const rows = Object.fromEntries((await jobs(who.a)).map((j) => [j.id, j]));
    expect([rows[a.jobId]!.status, rows[a.jobId]!.error, rows[b.jobId]!.status, rows[c.jobId]!.status, rows[d.jobId]!.status]).toEqual(['failed', 'Ran out of memory while encoding', 'cancelled', 'interrupted', 'interrupted']);
    expect((await usage(who.a)).image.used).toBe(0);
  });

  it('one at a time: a second start waits; parallel starts let exactly one through', async () => {
    const first = await start(who.a, proj.model, 'video');
    const busy = await start(who.a);
    expect(busy).toMatchObject({ code: 'busy', active: { id: first.jobId, kind: 'video', aspect: '9:16', progress: 0 } });
    expect(await rpc('cancelMedia', [first.jobId], who.a)).toEqual({ ok: true }); // "Cancel it and start"
    expect(await start(who.a)).toMatchObject({ ok: true });
    await db.delete(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.a.id));
    const many = await Promise.all(Array.from({ length: 6 }, () => start(who.a)));
    expect(many.filter((r) => r.ok)).toHaveLength(1);
    expect(many.filter((r) => r.code === 'busy')).toHaveLength(5);
    expect(await jobs(who.a)).toHaveLength(1);
  });

  it('Try again starts a new job with the same work, kind, aspect, format and settings — only for failed, interrupted or cancelled ones', async () => {
    const settings = { background: 'studio_dark', text: { title: false, byline: true, position: 'top_left' }, camera: { position: [1, 2, 3], target: [0, 0, 0], fov: 40 }, speed: 'fast', clockwise: false, smaller: true };
    const first = await start(who.a, proj.model, 'video', { aspect: '16:9', format: 'webm', settings });
    expect(first).toMatchObject({ ok: true, revisionId: expect.any(String) });
    // 아직 만드는 중 · 다 된 것은 다시 할 것이 없다
    expect(await rpc('retryMedia', [first.jobId], who.a)).toMatchObject({ code: 'bad_input' });
    expect(await rpc('failMedia', [first.token, 'This device ran out of memory while saving the file.'], who.a)).toEqual({ ok: true });
    const again = await rpc('retryMedia', [first.jobId], who.a);
    expect(again).toMatchObject({ ok: true, revisionId: first.revisionId, usage: { kind: 'video', used: 1 } });
    expect(again.jobId).not.toBe(first.jobId);
    expect(again.token).not.toBe(first.token);
    const rows = Object.fromEntries((await jobs(who.a)).map((j) => [j.id, j]));
    const [was, now] = [rows[first.jobId]!, rows[again.jobId]!];
    expect(now).toMatchObject({ projectId: was.projectId, revisionId: was.revisionId, kind: 'video', aspect: '16:9', format: 'webm', status: 'rendering', progress: 0, error: null });
    expect(now.settings).toEqual(was.settings);
    expect(now.settings).toEqual(settings);
    expect(was.status).toBe('failed'); // 실패한 것은 그대로 남는다
    // 새 작업은 보통 작업처럼 끝낸다
    expect(await finish(who.a, again.token, 'webm')).toEqual({ ok: true });
    expect(await rpc('retryMedia', [again.jobId], who.a)).toMatchObject({ code: 'bad_input' }); // 다 된 것
    // 취소한 것 · 탭을 닫아 끊긴 것(소식이 끊긴 rendering)도 다시 할 수 있다
    const c = await start(who.a); await rpc('cancelMedia', [c.jobId], who.a);
    const c2 = await rpc('retryMedia', [c.jobId], who.a);
    expect(c2).toMatchObject({ ok: true });
    await db.update(t.mediaJobs).set({ heartbeatAt: new Date(Date.now() - MEDIA_CONFIG.staleAfterMs - 5_000) }).where(o.eq(t.mediaJobs.id, c2.jobId));
    expect(await rpc('retryMedia', [c2.jobId], who.a)).toMatchObject({ ok: true });
    expect((await jobs(who.a)).find((j) => j.id === c2.jobId)!.status).toBe('interrupted');
    // 남의 작업 · 엉뚱한 id · 로그인 없이는 안 된다
    expect(await rpc('retryMedia', [first.jobId], who.b)).toMatchObject({ code: 'not_found' });
    expect(await rpc('retryMedia', ['not-a-uuid'], who.a)).toMatchObject({ code: 'not_found' });
    expect(await rpc('retryMedia', [first.jobId], null)).toMatchObject({ error: 'Log in first.' });
    expect(await jobs(who.b)).toEqual([]);
  });

  it('Try again is safe against double clicks: parallel retries start exactly one job', async () => {
    const f = await start(who.a, proj.model, 'video');
    await rpc('failMedia', [f.token, 'x'], who.a);
    const many = await Promise.all(Array.from({ length: 5 }, () => rpc('retryMedia', [f.jobId], who.a)));
    const won = many.filter((r) => r.ok);
    expect(won).toHaveLength(1);
    expect(many.filter((r) => r.code === 'busy')).toHaveLength(4);
    expect(many.find((r) => r.code === 'busy')).toMatchObject({ active: { id: won[0].jobId, kind: 'video' } });
    const all = await jobs(who.a);
    expect(all).toHaveLength(2);
    expect(all.filter((j) => j.status === 'rendering')).toHaveLength(1);
    // 그 사이에 다른 작업이 만드는 중이어도 busy — 대기열은 브라우저가 이 답을 보고 기다린다
    expect(await rpc('retryMedia', [f.jobId], who.a)).toMatchObject({ code: 'busy', active: { id: won[0].jobId } });
  });

  it('Try again still respects the monthly limit, and failed or interrupted tries never count', async () => {
    const lim = MEDIA_CONFIG.free.videosPerMonth;
    await db.insert(t.mediaJobs).values(Array.from({ length: lim - 1 }, () => ({ userId: who.a.id, projectId: proj.model, kind: 'video' as const, format: 'mp4', aspect: '9:16', status: 'ready' as const, tokenHash: randomBytes(16).toString('hex') })));
    const f = await start(who.a, proj.model, 'video');
    await rpc('failMedia', [f.token, 'x'], who.a);
    const i = await start(who.a, proj.model, 'video');
    expect(await rpc('interruptMedia', [i.token], who.a)).toEqual({ ok: true });
    expect((await usage(who.a)).video.used).toBe(lim - 1); // 실패 · 끊김은 세지 않는다
    const r = await rpc('retryMedia', [f.jobId], who.a);
    expect(r).toMatchObject({ ok: true, usage: { used: lim, limit: lim } });
    expect(await finish(who.a, r.token, 'mp4')).toEqual({ ok: true });
    expect((await usage(who.a)).video.used).toBe(lim);
    // 한도를 다 쓴 뒤의 다시 하기는 막힌다 (새 작업도 생기지 않는다)
    const count = (await jobs(who.a)).length;
    expect(await rpc('retryMedia', [i.jobId], who.a)).toMatchObject({ code: 'limit', usage: { used: lim, limit: lim } });
    expect(await rpc('retryMedia', [f.jobId], who.a)).toMatchObject({ code: 'limit' });
    expect(await jobs(who.a)).toHaveLength(count);
  });

  it('the monthly limit holds: at the limit no start, parallel starts at limit−1 let one through, last month doesn’t count', async () => {
    const lim = MEDIA_CONFIG.free.videosPerMonth;
    const seed = (n: number, createdAt = new Date()) => db.insert(t.mediaJobs).values(Array.from({ length: n }, () => ({ userId: who.a.id, projectId: proj.model, kind: 'video' as const, format: 'mp4', aspect: '9:16', status: 'ready' as const, tokenHash: randomBytes(16).toString('hex'), createdAt })));
    const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) - 86_400_000);
    await seed(lim, lastMonth);
    await seed(lim - 1);
    expect((await usage(who.a)).video).toMatchObject({ used: lim - 1, limit: lim });
    // 마지막 한 자리: 동시에 눌러도 하나만 (나머지는 busy — 한 번에 하나가 먼저 막는다)
    const race = await Promise.all(Array.from({ length: 4 }, () => start(who.a, proj.model, 'video')));
    const won = race.find((r) => r.ok)!;
    expect(race.filter((r) => r.ok)).toHaveLength(1);
    expect(await finish(who.a, won.token, 'webm')).toEqual({ ok: true }); // MP4를 못 만든 브라우저는 WebM으로 끝낸다
    const over = await start(who.a, proj.model, 'video');
    expect(over).toMatchObject({ code: 'limit', usage: { used: lim, limit: lim } });
    // 이미지는 따로 센다
    expect(await start(who.a)).toMatchObject({ ok: true, usage: { kind: 'image', used: 1 } });
    // 실패를 끼워 넣어도 한도는 늘지 않는다
    expect((await usage(who.a)).video.used).toBe(lim);
  });

  it('a live benefit replaces the free limit, revoking it brings the free limit back, and Settings › Benefits shows the same usage', async () => {
    const lim = MEDIA_CONFIG.free.videosPerMonth;
    await db.insert(t.mediaJobs).values(Array.from({ length: lim }, () => ({ userId: who.a.id, projectId: proj.model, kind: 'video' as const, format: 'mp4', aspect: '9:16', status: 'ready' as const, tokenHash: randomBytes(16).toString('hex') })));
    expect(await start(who.a, proj.model, 'video')).toMatchObject({ code: 'limit' });
    const [g] = await db.insert(t.entitlements).values({ userId: who.a.id, kind: 'media_video_monthly', limit: lim + 1, period: 'month', source: 'grant', note: 'media-lab test' }).returning();
    try {
      expect((await usage(who.a)).video).toMatchObject({ used: lim, limit: lim + 1, source: 'benefit' });
      const s = await start(who.a, proj.model, 'video');
      expect(s).toMatchObject({ ok: true, usage: { used: lim + 1, limit: lim + 1 } });
      expect(await finish(who.a, s.token, 'mp4')).toEqual({ ok: true });
      const meters = (await load('settings', '/settings/benefits', { section: 'benefits' }, who.a)).data.benefits.meters as { kind: string; used: number | null; limit: number; source: string }[];
      expect(meters.find((m) => m.kind === 'media_video_monthly')).toMatchObject({ used: lim + 1, limit: lim + 1, source: 'grant' });
      expect(meters.find((m) => m.kind === 'media_image_monthly')).toMatchObject({ used: 0, limit: MEDIA_CONFIG.free.imagesPerMonth, source: 'free' });
      await db.update(t.entitlements).set({ revokedAt: new Date() }).where(o.eq(t.entitlements.id, g!.id));
      expect((await usage(who.a)).video).toMatchObject({ used: lim + 1, limit: lim, source: 'free' });
      expect(await start(who.a, proj.model, 'video')).toMatchObject({ code: 'limit' });
    } finally { await db.delete(t.entitlements).where(o.eq(t.entitlements.id, g!.id)); }
  });

  it('only your own works with a 3D model, and only valid settings', async () => {
    expect(await start(who.a, proj.bModel)).toMatchObject({ code: 'not_found' }); // 남의 작품
    expect(await start(who.a, proj.notSample)).toMatchObject({ code: 'not_found' }); // 공개된 남의 작품도
    expect(await start(who.a, proj.photos)).toMatchObject({ code: 'no_model' });
    expect(await start(who.a, proj.model, 'image', { format: 'mp4' })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, proj.model, 'image', { aspect: '3:2' })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, proj.model, 'image', { format: 'jpg', settings: { background: 'transparent' } })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, proj.model, 'video', { settings: { background: 'transparent' } })).toMatchObject({ code: 'bad_input' });
    expect(await rpc('startMedia', [input(proj.model)], null)).toMatchObject({ error: 'Log in first.' });
    // 모르는 설정 값은 기본값으로 정리해 저장한다
    const ok = await start(who.a, proj.model, 'image', { settings: { background: 'neon', text: { position: 'middle', title: false }, camera: { position: [1, 2, 'x'], target: [0, 0, 0], fov: 40 }, evil: '<script>' } });
    expect(ok.ok).toBe(true);
    expect((await jobs(who.a))[0]!.settings).toEqual({ background: 'studio_light', text: { title: false, byline: true, position: 'bottom_left' }, camera: null, speed: 'medium', clockwise: true, smaller: false });
    // 끝낼 때 형식이 종류와 맞지 않으면 받지 않는다
    expect(await finish(who.a, ok.token, 'mp4')).toMatchObject({ code: 'bad_input' });
  });

  it('another account can’t touch your job: progress, finish, fail, cancel, download or open it', async () => {
    const s = await start(who.a);
    expect(await rpc('mediaProgress', [s.token, 50], who.b)).toMatchObject({ code: 'gone' });
    expect(await finish(who.b, s.token)).toMatchObject({ code: 'gone' });
    expect(await rpc('failMedia', [s.token, 'x'], who.b)).toMatchObject({ code: 'gone' });
    expect(await rpc('interruptMedia', [s.token], who.b)).toMatchObject({ code: 'gone' });
    expect(await rpc('cancelMedia', [s.jobId], who.b)).toMatchObject({ code: 'gone' });
    expect((await load('studio-media-job', `/studio/media/${s.jobId}`, { jobId: s.jobId }, who.b)).notFound).toBe(true);
    expect((await jobs(who.a))[0]).toMatchObject({ status: 'rendering', progress: 0 });
    // 토큰 없이는 끝낼 수 없다 (작업 id는 토큰이 아니다)
    expect(await finish(who.a, s.jobId)).toMatchObject({ code: 'gone' });
    expect(await finish(who.a, s.token)).toEqual({ ok: true });
    expect(await rpc('mediaDownloaded', [s.jobId], who.b)).toMatchObject({ code: 'gone' });
    expect((await load('studio-media-job', `/studio/media/${s.jobId}`, { jobId: s.jobId }, who.a)).data.job).toMatchObject({ id: s.jobId, status: 'ready' });
    expect((await load('studio-media', '/studio/media', {}, who.b)).data.jobs).toEqual([]);
  });

  it('records render_requested on start, render_succeeded when a job finishes, render_failed with a code, and media_downloaded on download', async () => {
    const before = (await events(who.a, 'render_succeeded')).length; const asked = (await events(who.a, 'render_requested')).length;
    const s = await start(who.a);
    await finish(who.a, s.token);
    const f = await start(who.a);
    await rpc('failMedia', [f.token, 'x'], who.a);
    const rendered = await events(who.a, 'render_succeeded');
    expect(rendered).toHaveLength(before + 1);
    expect(rendered.at(-1)).toMatchObject({ targetKind: 'project', targetId: proj.model, detail: 'png', linkId: s.jobId });
    expect(await events(who.a, 'render_requested')).toHaveLength(asked + 2);
    expect((await events(who.a, 'render_failed')).at(-1)).toMatchObject({ targetId: proj.model, detail: 'other', linkId: f.jobId });
    expect(await rpc('mediaDownloaded', [s.jobId], who.a)).toEqual({ ok: true });
    expect(await rpc('mediaDownloaded', [f.jobId], who.a)).toMatchObject({ code: 'gone' }); // 실패한 것은 내려받을 것이 없다
    expect((await events(who.a, 'media_downloaded')).at(-1)).toMatchObject({ targetId: proj.model, detail: 'png' });
  });

  it('a sample with a known title carries its original author credit — on the try page and in a v2 project started from it', async () => {
    const title = `Med sample ${stamp}`;
    const pick = async () => (await load('tools-media-try', '/tools/media/try', {}, null)).data.samples.find((s: { id: string }) => s.id === proj.sample);
    expect((await pick()).credit).toBeNull(); // 표기가 없는 제목
    await db.update(t.projects).set({ title: 'Voltron' }).where(o.eq(t.projects.id, proj.sample));
    try {
      expect(await pick()).toMatchObject({ title: 'Voltron', credit: 'Model: Orion Pobursky · CC BY 2.0' });
      const mp = await import('../src/lib/media-projects'); const ex = await import('../src/lib/media-export-jobs');
      const made = await mp.createProject(who.b.id, { source: 'sample', sampleId: proj.sample, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'From the sample' });
      if (!('ok' in made) || !made.ok) throw new Error(JSON.stringify(made));
      expect((await mp.getProject(who.b.id, made.id))!.model).toMatchObject({ sample: true, credit: 'Model: Orion Pobursky · CC BY 2.0' });
      const src = (await ex.exportSource(who.b.id, made.id))!;
      expect(src.assets.filter((a) => a.kind === 'model')).toEqual([expect.objectContaining({ credit: 'Model: Orion Pobursky · CC BY 2.0' })]);
      // 내 작품으로 시작한 프로젝트는 제목이 같아도 표기가 없다
      await db.update(t.projects).set({ title: 'Voltron' }).where(o.eq(t.projects.id, proj.bModel));
      const own = await mp.createProject(who.b.id, { source: 'work', workId: proj.bModel, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'My own' });
      if (!('ok' in own) || !own.ok) throw new Error(JSON.stringify(own));
      expect((await mp.getProject(who.b.id, own.id))!.model).toMatchObject({ sample: false, credit: null });
    } finally {
      await db.update(t.projects).set({ title }).where(o.eq(t.projects.id, proj.sample));
      await db.update(t.projects).set({ title: `Med bmodel ${stamp}` }).where(o.eq(t.projects.id, proj.bModel));
    }
  });

  it('signed out: only sample builds, limited per day per place; signed-in tries are counted per account', async () => {
    const tries = MEDIA_CONFIG.sample.triesPerDay;
    const page = await load('tools-media-try', '/tools/media/try', {}, null);
    expect(page.data.samples.map((s: { id: string }) => s.id)).toContain(proj.sample);
    expect(page.data.samples.map((s: { id: string }) => s.id)).not.toContain(proj.samplePrivate);
    expect(page.data.tries).toEqual({ used: 0, limit: tries });
    expect(await rpc('trySample', [proj.notSample, 'image'], null)).toMatchObject({ code: 'not_sample' });
    expect(await rpc('trySample', [proj.samplePrivate, 'image'], null)).toMatchObject({ code: 'not_sample' });
    expect(await rpc('trySample', [proj.model, 'image'], null)).toMatchObject({ code: 'not_sample' }); // 남의 비공개 초안
    for (let i = 1; i <= tries; i++) expect(await rpc('trySample', [proj.sample, i % 2 ? 'image' : 'video'], null)).toEqual({ ok: true, tries: { used: i, limit: tries } });
    expect(await rpc('trySample', [proj.sample, 'image'], null)).toMatchObject({ code: 'limit', tries: { used: tries, limit: tries } });
    expect((await load('tools-media-try', '/tools/media/try', {}, null)).data.tries).toEqual({ used: tries, limit: tries });
    // 다른 곳(IP)은 따로 센다. 브라우저가 x-forwarded-for 앞에 끼워 넣은 값은 웹 서버가 지운다 (client-ip.mjs) — API는 웹 서버가 붙인 첫 값을 쓴다
    expect(await rpc('trySample', [proj.sample, 'image'], null, { 'x-forwarded-for': '203.0.113.77' })).toEqual({ ok: true, tries: { used: 1, limit: tries } });
    // 로그인했으면 계정으로 센다 (같은 IP여도 따로)
    expect(await rpc('trySample', [proj.sample, 'image'], who.b)).toEqual({ ok: true, tries: { used: 1, limit: tries } });
    expect(await rpc('trySample', ['not-a-uuid', 'image'], null)).toMatchObject({ code: 'bad_input' });
    // 샘플 체험은 작업 목록 · 한도에 남지 않는다
    expect(await jobs(who.b)).toEqual([]);
  });

  it('the editor and picker loaders show only your works and their 3D state', async () => {
    const pick = (await load('studio-media-new', '/studio/media/new', {}, who.a)).data;
    expect(pick.mode).toBe('pick');
    const ids = pick.works.map((w: { id: string }) => w.id);
    expect(ids).toEqual(expect.arrayContaining([proj.model, proj.photos]));
    expect(ids).not.toContain(proj.bModel);
    expect(pick.works.find((w: { id: string }) => w.id === proj.photos)).toMatchObject({ model: 'none', revisionId: null });
    expect(pick.works.find((w: { id: string }) => w.id === proj.model)).toMatchObject({ model: 'ready', version: 1, parts: 61 });
    const edit = (await load('studio-media-new', '/studio/media/new', {}, who.a, {})).data;
    expect(edit.work).toBeNull();
    const other = await web(`/api/load/studio-media-new?${new URLSearchParams({ __p: '{}', __path: '/studio/media/new', work: proj.bModel })}`, who.a);
    expect(wire.decode<{ data: { work: unknown } }>(await other.text()).data.work).toBeNull();
    const mine = await web(`/api/load/studio-media-new?${new URLSearchParams({ __p: '{}', __path: '/studio/media/new', work: proj.model })}`, who.a);
    expect(wire.decode<{ data: { mode: string; work: { id: string } } }>(await mine.text()).data).toMatchObject({ mode: 'edit', work: { id: proj.model } });
    expect((await load('studio-media', '/studio/media', {}, null)).redirect).toMatch(/^\/login/);
  });

  it('sample entry points: every loader says whether a sample exists, so a dead “Try a sample” is never shown', async () => {
    vi.stubEnv('MEDIA_LAB_V2', '1');
    const { hasSamples } = await import('../src/lib/media-jobs');
    const look = async () => ({
      lib: await hasSamples(),
      intro: (await load('tools-media', '/tools/media', {}, null)).data.hasSamples as boolean,
      template: (await load('tools-media-template', '/tools/media/templates/cinematic-reveal', { slug: 'cinematic-reveal' }, null)).data.hasSamples as boolean,
      list: (await load('studio-media', '/studio/media', {}, who.a)).data.hasSamples as boolean,
      wizard: ((await load('studio-media-new', '/studio/media/new', {}, who.a)).data.wizard.samples as { id: string }[]).map((x) => x.id),
      tryPage: ((await load('tools-media-try', '/tools/media/try', {}, null)).data.samples as { id: string }[]).map((x) => x.id),
    });
    try {
      const on = await look();
      expect(on).toMatchObject({ lib: true, intro: true, template: true, list: true });
      expect(on.wizard).toContain(proj.sample); expect(on.tryPage).toContain(proj.sample);
      // 샘플 계정이 공개한 3D 작품이 없을 때 (운영의 지금 모습): 핸들을 잠깐 바꿔 둔다
      const handle = MEDIA_CONFIG.sample.ownerHandles[0]!; const away = `gone_${stamp}`.slice(0, 30);
      await db.update(t.profiles).set({ handle: away }).where(o.eq(t.profiles.handle, handle));
      try {
        expect(await look()).toEqual({ lib: false, intro: false, template: false, list: false, wizard: [], tryPage: [] });
        expect(await rpc('trySample', [proj.sample, 'image'], null)).toMatchObject({ code: 'not_sample' });
      } finally {
        await db.update(t.profiles).set({ handle }).where(o.eq(t.profiles.handle, away));
      }
      expect(await hasSamples()).toBe(true);
    } finally { vi.unstubAllEnvs(); }
  });
});
