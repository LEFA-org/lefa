// 브랜드 엔딩 크레딧(outro) 내보내기 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-export): 켜면 얼린 스냅샷에 카드가 붙고 settings.v2.outro가 남는다(프로젝트 스냅샷은 그대로),
// 끄면 없고, 작품 없는 프로젝트는 프로젝트 이름, 이미지 · 캐러셀 · 잘못된 모양은 거절, 길이 한도, 내 로고(브랜드 프리셋의 로고)는 있을 때만,
// Try again은 얼린 카드를 그대로(두 번 붙지 않는다), 남의 프로젝트는 404
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { LENGTH_CONFIG } from '../src/lib/media-length-config';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = readFileSync(new URL('./fixtures/media/still-4x5.png', import.meta.url));

describe.skipIf(!url)('media lab v2 · export outro', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let jobs: typeof import('../src/lib/media-jobs');
  type Who = { id: string; cookie: string };
  type Snap = import('../src/lib/media-scene').ProjectSnapshot;
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const mp: Record<'work' | 'photos' | 'long' | 'image' | 'branded', string> = {} as never;
  let workId = ''; let handle = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 31) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const form = async (mod: string, fn: string, args: unknown[], fields: [string, File | string][], as: Who) => {
    const body = new FormData(); const at = args.findIndex((a) => a === 'FORM');
    body.set('__args', wire.encode(args.map((a) => (a === 'FORM' ? { __form: at } : a))));
    for (const [k, v] of fields) body.append(`__${at}:${k}`, v);
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } });
    return wire.decode<{ data?: any }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const start = async (as: Who, extra: Record<string, unknown>) => (await rpc('media-export', 'startExport', [{ kind: 'video', format: 'mp4', aspect: '9:16', quality: '1080p', fps: 30, ...extra }], as)).data;
  const row = async (id: string) => (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, id)))[0]!;
  const done = async (as: Who, r: { jobId: string }) => { await jobs.cancelJob(as.id, r.jobId); };
  const clip = (s: Snap, id: string) => s.tracks.flatMap((c) => c.clips).find((c) => c.id === id);
  const hasCard = (s: Snap) => s.scenes.some((x) => x.id === 'scene-outro');
  const saved = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-outro-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); jobs = await import('../src/lib/media-jobs');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `outro-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      handle = `outro_${name}_${stamp}`.slice(0, 30);
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Outro ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    handle = `outro_a_${stamp}`.slice(0, 30);
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Outro house ${stamp}`, slug: `outro-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
    mp.work = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, template: 'cinematic_reveal', aspect: '9:16', duration: 20, title: `Outro reel ${stamp}` }], who.a)).data.id;
    // 작품 없는 프로젝트 (사진만) · 한도 길이 프로젝트 · 이미지 프로젝트
    const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/outro-${stamp}.png`, mime: 'image/png', bytes: 70, width: 1, height: 1 }).returning();
    const photos = async (title: string, durationS: number, extra: Record<string, unknown> = {}) => {
      const [x] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title, aspect: '9:16', durationS, template: 'cinematic_reveal', sourceKind: 'photos', ...extra }).returning();
      await db.insert(t.mediaProjectAssets).values({ projectId: x!.id, kind: 'image', name: 'beach.png', mediaId: m!.id, bytes: 70, status: 'ready', meta: { uploaded: true } });
      return x!.id;
    };
    mp.photos = await photos('Beach day', 10);
    mp.long = await photos('Long one', LENGTH_CONFIG.maxTotalSeconds);
    mp.image = await photos('Still beach', 3, { kind: 'image', mode: 'quick', template: 'blank' });
    // 브랜드 프리셋(로고 있음)을 쓴 프로젝트
    const b = await form('media-brands', 'createMediaBrand', [{ name: 'Launch', data: { colors: ['#f2c94c'], font: 'wanted-sans', titleWeight: 700, bodyWeight: 500, align: 'left', handle: '@maker', outro: null } }, 'FORM'], [['logo', new File([PNG], 'logo.png', { type: 'image/png' })]], who.a);
    mp.branded = (await form('media-projects', 'createMediaProject', [{ source: 'photos', aspect: '9:16', duration: 10, title: 'Branded', brandId: b.id }, 'FORM'], [['files', new File([PNG], 'first.png', { type: 'image/png' })]], who.a)).id;
  });

  it('on: the card is added to the frozen snapshot and settings.v2.outro is kept; the project itself is not changed', async () => {
    const before = (await saved(mp.work)).snapshot;
    const r = await start(who.a, { mediaProjectId: mp.work, outro: { lefa: true, logo: false } });
    expect(r).toMatchObject({ ok: true, settings: { v2: { frames: 690, seconds: 23, outro: { lefa: true, logo: false, seconds: 3 } } } });
    const s = r.snapshot as Snap;
    expect(hasCard(s)).toBe(true); expect(s.durationFrames).toBe(690);
    expect(clip(s, 'outro-title')!.text!.content).toBe(`Outro house ${stamp}`); // 연결된 작품명
    expect(clip(s, 'outro-by')!.text!.content).toBe(`Designed by @${handle}`);
    // 작업 줄에 얼린 스냅샷 · 프로젝트는 그대로
    expect(hasCard((await row(r.jobId)).snapshot as Snap)).toBe(true);
    expect((await saved(mp.work)).snapshot).toEqual(before);
    // 내 데이터 내려받기(data-export)의 내보내기 줄과 같은 식: 엔딩 설정도 들어간다
    const [ex] = await db.execute(o.sql`select settings->'v2'->'outro' as outro from media_jobs where id = ${r.jobId}`) as unknown as { outro: { lefa: boolean; logo: boolean; seconds: number } }[];
    expect(ex!.outro).toEqual({ lefa: true, logo: false, seconds: 3 });
    await done(who.a, r);
  });

  it('off (or not sent): no card, the body length as it is', async () => {
    const off = await start(who.a, { mediaProjectId: mp.work, outro: { lefa: false, logo: false } });
    expect(off).toMatchObject({ ok: true, settings: { v2: { frames: 600, seconds: 20, outro: { lefa: false, logo: false, seconds: 0 } } } });
    expect(hasCard(off.snapshot)).toBe(false); await done(who.a, off);
    const none = await start(who.a, { mediaProjectId: mp.work });
    expect(none.settings.v2.outro).toBeUndefined(); expect(hasCard(none.snapshot)).toBe(false); expect(none.snapshot.durationFrames).toBe(600);
    await done(who.a, none);
  });

  it('a project with no work (photos only) uses the project name as the title', async () => {
    const r = await start(who.a, { mediaProjectId: mp.photos, aspect: '1:1', outro: { lefa: true, logo: false } });
    expect(r).toMatchObject({ ok: true, settings: { v2: { outro: { lefa: true } } } });
    expect(clip(r.snapshot, 'outro-title')!.text!.content).toBe('Beach day');
    expect(clip(r.snapshot, 'outro-by')!.text!.content).toBe(`Designed by @${handle}`);
    await done(who.a, r);
  });

  it('refuses images, carousels, malformed options, my logo without the ending, and a logo the project does not have', async () => {
    expect(await start(who.a, { mediaProjectId: mp.photos, kind: 'image', format: 'png', aspect: '1:1', outro: { lefa: true, logo: false } })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, { mediaProjectId: mp.photos, kind: 'image', format: 'png', aspect: '4:5', carousel: true, outro: { lefa: true, logo: false } })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, { mediaProjectId: mp.image, kind: 'image', format: 'png', aspect: '4:5', outro: { lefa: true, logo: false } })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, { mediaProjectId: mp.image, outro: { lefa: true, logo: false } })).toMatchObject({ code: 'bad_input' });
    for (const bad of [true, 'yes', null, {}, { lefa: 'x', logo: false }, { lefa: true }, { lefa: true, logo: 1 }, { lefa: false, logo: true }]) {
      expect(await start(who.a, { mediaProjectId: mp.work, outro: bad }), JSON.stringify(bad)).toMatchObject({ code: 'bad_input' });
    }
    expect(await start(who.a, { mediaProjectId: mp.work, outro: { lefa: true, logo: true } })).toMatchObject({ code: 'bad_input' }); // 브랜드 로고가 없다
    expect(await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.mediaProjectId, mp.image))).toHaveLength(0);
  });

  it('the ending needs room: a video at the length limit can’t take it (turn it off to export), the limit is not a server error', async () => {
    const r = await start(who.a, { mediaProjectId: mp.long, outro: { lefa: true, logo: false } });
    expect(r).toMatchObject({ code: 'bad_input', error: expect.stringContaining('too long for the ending') });
    const off = await start(who.a, { mediaProjectId: mp.long, outro: { lefa: false, logo: false } });
    expect(off).toMatchObject({ ok: true, settings: { v2: { frames: LENGTH_CONFIG.maxTotalSeconds * 30 } } }); await done(who.a, off);
  });

  it('my logo: used only when the project has a brand logo, and it is in the card', async () => {
    const r = await start(who.a, { mediaProjectId: mp.branded, outro: { lefa: true, logo: true } });
    expect(r).toMatchObject({ ok: true, settings: { v2: { outro: { lefa: true, logo: true, seconds: 3 } } } });
    const s = r.snapshot as Snap; const logo = clip(s, 'outro-logo')!;
    expect(logo.assetId).toBe(s.brand!.logoAssetId); expect(s.assets.some((a) => a.id === logo.assetId)).toBe(true);
    await done(who.a, r);
    const without = await start(who.a, { mediaProjectId: mp.branded, outro: { lefa: true, logo: false } });
    expect(clip(without.snapshot, 'outro-logo')).toBeUndefined(); await done(who.a, without);
  });

  it('Try again keeps the frozen card (not added twice) and the same options; someone else’s project is 404', async () => {
    const r = await start(who.a, { mediaProjectId: mp.work, outro: { lefa: true, logo: false } });
    expect(await jobs.failJob(who.a.id, r.token, 'This device ran out of memory while saving the file. Stopped at frame 412 of 690.')).toEqual({ ok: true });
    const again = (await rpc('media-export', 'retryExport', [r.jobId, '720p'], who.a)).data;
    expect(again).toMatchObject({ ok: true, settings: { smaller: true, v2: { frames: 690, outro: { lefa: true, logo: false, seconds: 3 } } } });
    expect((again.snapshot as Snap).scenes.filter((x) => x.id === 'scene-outro')).toHaveLength(1);
    expect((again.snapshot as Snap).durationFrames).toBe(690);
    await done(who.a, again);
    expect(await start(who.b, { mediaProjectId: mp.work, outro: { lefa: true, logo: false } })).toMatchObject({ code: 'not_found' });
    expect(await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.b.id))).toHaveLength(0);
  });
});
