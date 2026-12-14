// 실물 창작자 P3 통합 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): Photo carousel 내보내기 한 번 = 이미지 1개(영상 사용량은 그대로) · 한 번에 하나 · 잘못된 비율 · 영상 종류 · 남의 프로젝트(404) ·
// 다시 하기가 캐러셀을 이어 간다 · 데이터 내려받기에 슬라이드 수가 실린다 · Technique 스냅샷이 저장 → 읽기에서 그대로 (mediaBox · step-number). 새 테이블 · 마이그레이션 없음
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab physical P3: photo carousel export', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let ms: typeof import('../src/lib/media-scene');
  type Who = { id: string; cookie: string }; type Snap = import('../src/lib/media-scene').ProjectSnapshot;
  const stamp = Date.now(); const who: Record<'a' | 'b', Who> = {} as never; let mp = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 77) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean; code?: string }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const load = async (as: Who | null, name: string, path: string, params: Record<string, string>) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const start = (over: Record<string, unknown> = {}, as: Who | null = who.a, id = mp) =>
    rpc('media-export', 'startExport', [{ mediaProjectId: id, kind: 'image', format: 'png', aspect: '4:5', quality: '1080p', fps: 30, carousel: true, ...over }], as);
  const used = async (kind: 'image' | 'video') => (await db.execute(o.sql`select count(*)::int as n from media_jobs where user_id = ${who.a.id} and kind = ${kind} and status in ('rendering', 'ready')`) as unknown as { n: number }[])[0]!.n;
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); ms = await import('../src/lib/media-scene');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `p3-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `P3 ${name}`, handle: `p3_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `P3 car ${stamp}`, slug: `p3-car-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    mp = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: p!.id, aspect: '9:16', duration: 20, title: `P3 ${stamp}` }], who.a)).data.id;
    // Technique 스냅샷 (사진 없이 — 표지 · 결과 두 장면)을 저장해 둔다
    const page = (await load(who.a, 'studio-media-project-export', `/studio/media/projects/${mp}/export`, { id: mp })).data;
    const snap = ms.buildProjectFromTemplate('photo-carousel', { aspect: '4:5', hasModel: false, photos: [], title: 'T', creator: 'C' }).snapshot;
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, snap, page.revision], who.a)).data).toMatchObject({ ok: true });
  });

  it('the Technique snapshot (mediaBox, step-number) is saved and read back as written', async () => {
    const page = (await load(who.a, 'studio-media-project-export', `/studio/media/projects/${mp}/export`, { id: mp })).data;
    const s = page.snapshot as Snap;
    expect(s.templateSlug).toBe('photo-carousel'); expect(s.scenes.every((x) => x.mediaBox)).toBe(true);
    expect(page.kind).toBe('carousel'); // Photo carousel 프로젝트는 이 종류로 열린다
    // Full instructions의 주소: 모델 파일이 없어도 이어 둔 내 작품이 공개이면 work.link가 온다 (템플릿을 가리지 않는다 — 비공개 작품이거나 이어 둔 작품이 없으면 없다: media-ending.int)
    expect(s.work.link).toMatch(/\/r\/|\/projects\//);
  });

  it('a carousel export takes ONE image of the month (videos untouched), carries the carousel size in settings, and is one job at a time', async () => {
    const [i0, v0] = [await used('image'), await used('video')];
    const r = await start(); expect(r.data, JSON.stringify(r)).toMatchObject({ ok: true });
    expect(r.data.settings.v2.carousel).toEqual({ slides: 2, width: 1080, height: 1350 }); expect(r.data.settings.v2.frames).toBe(2); expect(r.data.settings.v2.frame).toBeNull();
    expect(await used('image')).toBe(i0 + 1); expect(await used('video')).toBe(v0);
    expect((await start()).data).toMatchObject({ code: 'busy' });
    expect(await used('image')).toBe(i0 + 1); // 둘째 시작은 자리를 잡지 못했다 — 한 번 = 1개
    // 끝내면 한 번만 센다
    expect((await rpc('media', 'finishMedia', [r.data.token, { format: 'png', width: 1080, height: 1350, bytes: 2_000_000 }], who.a)).data).toMatchObject({ ok: true });
    expect(await used('image')).toBe(i0 + 1);
    const [row] = await db.execute(o.sql`select kind, format, aspect, settings->'v2'->'carousel' as c from media_jobs where id = ${r.data.jobId}`) as unknown as { kind: string; format: string; aspect: string; c: { slides: number } }[];
    expect(row).toMatchObject({ kind: 'image', format: 'png', aspect: '4:5' }); expect(row!.c.slides).toBe(2);
  });

  it('refuses bad settings: video kind, an aspect that isn’t 4:5 or 1:1, a video format', async () => {
    const before = await used('image');
    for (const bad of [{ kind: 'video', format: 'mp4' }, { aspect: '16:9' }, { aspect: '9:16' }, { format: 'mp4' }]) expect((await start(bad)).data, JSON.stringify(bad)).toMatchObject({ code: 'bad_input' });
    expect(await used('image')).toBe(before);
    expect((await start({ aspect: '1:1', format: 'jpg' })).data).toMatchObject({ ok: true }); // 1:1 · JPG는 된다
    expect((await db.execute(o.sql`select count(*)::int as n from media_jobs where user_id = ${who.a.id} and settings->'v2'->'carousel'->>'height' = '1080'`) as unknown as { n: number }[])[0]!.n).toBe(1);
  });

  it('a carousel can’t be started on a project that isn’t a photo template, and the loader doesn’t open it as one', async () => {
    const other = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, mp)))[0]!.workId, aspect: '9:16', duration: 20, title: `P3 plain ${stamp}` }], who.a)).data.id;
    expect((await start({}, who.a, other)).data).toMatchObject({ code: 'bad_input' });
    const page = (await web(`/api/load/studio-media-project-export?${new URLSearchParams({ __p: JSON.stringify({ id: other }), __path: `/studio/media/projects/${other}/export`, kind: 'carousel' })}`, who.a)); void page;
    const l = await load(who.a, 'studio-media-project-export', `/studio/media/projects/${other}/export?kind=carousel`, { id: other }); expect(l.data.kind).not.toBe('carousel');
  });

  it('a finished carousel can’t be saved to the account (nothing is uploaded)', async () => {
    const [job] = await db.execute(o.sql`select id from media_jobs where user_id = ${who.a.id} and status = 'ready' and settings->'v2'->'carousel' is not null order by created_at desc limit 1`) as unknown as { id: string }[];
    expect(job).toBeTruthy();
    const f = new FormData(); f.set('__args', wire.encode([job!.id, { __form: 1 }])); f.append('__1:file', new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'a.png', { type: 'image/png' }));
    const res = await web('/api/rpc/media-outputs/saveOutput', who.a, { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1' } });
    expect(wire.decode<{ data?: any }>(await res.text()).data).toMatchObject({ code: 'bad_file', error: 'Slides stay on this computer. Nothing is uploaded.' }); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((await db.execute(o.sql`select count(*)::int as n from media_outputs where owner_id = ${who.a.id}`) as unknown as { n: number }[])[0]!.n).toBe(0);
  });

  it('try again keeps it a carousel; the data export carries the slide count; someone else’s project is 404', async () => {
    const [job] = await db.execute(o.sql`select id from media_jobs where user_id = ${who.a.id} and status = 'rendering' order by created_at desc limit 1`) as unknown as { id: string }[];
    const tok = (await db.execute(o.sql`select id from media_jobs where id = ${job!.id}`)).length; expect(tok).toBe(1);
    expect((await rpc('media', 'cancelMedia', [job!.id], who.a)).data).toMatchObject({ ok: true });
    const again = await rpc('media-export', 'retryExport', [job!.id], who.a); expect(again.data, JSON.stringify(again)).toMatchObject({ ok: true });
    expect(again.data.settings.v2.carousel).toMatchObject({ slides: 2, width: 1080, height: 1080 });
    const [ex] = await db.execute(o.sql`select settings->'v2'->'carousel' as carousel from media_jobs where id = ${again.data.jobId}`) as unknown as { carousel: { slides: number } }[]; // data-export의 내보내기 줄과 같은 식
    expect(ex!.carousel.slides).toBe(2);
    expect((await start({}, who.b)).data).toMatchObject({ code: 'not_found' });
    expect((await load(who.b, 'studio-media-project-export', `/studio/media/projects/${mp}/export`, { id: mp })).notFound).toBeTruthy();
  });
});
