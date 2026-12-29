// Media Lab v2 내보내기 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-export · /api/load):
// 프로젝트에서 시작(작품 연결 · 사진만 · 샘플처럼 작품이 없어도) — 고정한 모델 버전 · settings.v2 · 한 번에 하나 · 이번 달 한도 ·
// 변환 중인 모델은 막는다 · 다시 하기(720p로) · 목록에서 지우기(사용량은 그대로) · 남의 프로젝트는 404 · 지금 작업 화면은 v2 작업 화면으로 · 플래그가 꺼지면 404
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab v2 export', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let jobs: typeof import('../src/lib/media-jobs');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'c', Who> = {} as never;
  const mp: Record<'work' | 'photos' | 'converting' | 'image', string> = {} as never;
  let workId = ''; let revId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const start = async (as: Who, extra: Record<string, unknown>) => (await rpc('media-export', 'startExport', [{ kind: 'video', format: 'mp4', aspect: '9:16', quality: '1080p', fps: 30, ...extra }], as)).data;
  const row = async (id: string) => (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, id)))[0]!;
  const finish = (as: Who, token: string, format = 'mp4') => jobs.finishJob(as.id, token, { format, width: 1080, height: 1920, bytes: 1234 });

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); jobs = await import('../src/lib/media-jobs');
    for (const name of ['a', 'b', 'c'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mx-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MX ${name}`, handle: `mx_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const work = async (name: string, status: 'ready' | 'converting') => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MX ${name} ${stamp}`, slug: `mx-${name}-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
      const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status,
        packageKey: status === 'ready' ? `packages/${p!.id}/1` : null, partCount: status === 'ready' ? 61 : null, capabilities: status === 'ready' ? { view3d: true, partSelection: true, poses: false, steps: false } : null }).returning();
      if (status === 'ready') await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      return { id: p!.id, rev: r!.id };
    };
    const w = await work('car', 'ready'); workId = w.id; revId = w.rev;
    const conv = await work('conv', 'converting');
    // 지운 템플릿의 옛 slug로 만들어도 쇼케이스로 만들어진다 (템플릿 통합 A — 옛 "Use template" 주소)
    mp.work = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, template: 'satisfying_build', aspect: '9:16', duration: 20, title: `Car reel ${stamp}` }], who.a)).data.id;
    mp.converting = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: conv.id, aspect: '9:16', duration: 10, title: 'Converting' }], who.a)).data.id;
    // 사진만 (작품 없음): 사진 한 장
    const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/mx-${stamp}.png`, mime: 'image/png', bytes: 70, width: 1, height: 1 }).returning();
    const [p] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'Beach', aspect: '1:1', durationS: 10, template: 'cinematic_reveal', sourceKind: 'photos' }).returning();
    await db.insert(t.mediaProjectAssets).values({ projectId: p!.id, kind: 'image', name: 'beach.png', mediaId: m!.id, bytes: 70, status: 'ready', meta: { uploaded: true } });
    mp.photos = p!.id;
    // 이미지 프로젝트 (kind image · 3초 · 사진 한 장)
    const [ip] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'Still beach', aspect: '4:5', durationS: 3, template: 'blank', sourceKind: 'photos', kind: 'image', mode: 'quick' }).returning();
    await db.insert(t.mediaProjectAssets).values({ projectId: ip!.id, kind: 'image', name: 'beach.png', mediaId: m!.id, bytes: 70, status: 'ready', meta: { uploaded: true } });
    mp.image = ip!.id;
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('starts a video from a project: linked to the project, model version pinned, settings kept, one at a time', async () => {
    const r = await start(who.a, { mediaProjectId: mp.work });
    expect(r).toMatchObject({ ok: true, revisionId: revId, settings: { smaller: false, v2: { quality: '1080p', fps: 30, frames: 600, seconds: 20, projectRevision: 1, frame: null } } });
    expect(await row(r.jobId)).toMatchObject({ userId: who.a.id, mediaProjectId: mp.work, projectId: workId, revisionId: revId, kind: 'video', format: 'mp4', aspect: '9:16', status: 'rendering' });
    // 두 번째는 기다리라고 (한 번에 하나)
    const busy = await start(who.a, { mediaProjectId: mp.work, quality: '720p' });
    expect(busy).toMatchObject({ code: 'busy', active: { id: r.jobId } });
    // 끝나면 이번 달에 센다
    const used = await jobs.usedThisMonth(who.a.id, 'video');
    expect(await finish(who.a, r.token)).toEqual({ ok: true });
    expect(await jobs.usedThisMonth(who.a.id, 'video')).toBe(used);
    expect((await row(r.jobId)).status).toBe('ready');
    // 다 된 것은 다시 할 수 없다
    expect((await rpc('media-export', 'retryExport', [r.jobId], who.a)).data).toMatchObject({ code: 'bad_input' });
  });

  it('a photos-only project (no work, no model) exports a still from the last frame or the picked one', async () => {
    const a = await start(who.a, { mediaProjectId: mp.photos, kind: 'image', format: 'png', aspect: '1:1' });
    expect(a).toMatchObject({ ok: true, revisionId: null, settings: { v2: { frame: 299, frames: 300 } } });
    expect(await row(a.jobId)).toMatchObject({ projectId: null, revisionId: null, mediaProjectId: mp.photos, kind: 'image', format: 'png' });
    expect(await finish(who.a, a.token, 'png')).toEqual({ ok: true });
    const b = await start(who.a, { mediaProjectId: mp.photos, kind: 'image', format: 'jpg', aspect: '4:5', frame: 12 });
    expect(b.settings.v2.frame).toBe(12);
    await jobs.cancelJob(who.a.id, b.jobId);
  });

  it('an image project exports only a still, always from STILL_FRAME, and the screen opens as an image', async () => {
    expect(await start(who.a, { mediaProjectId: mp.image, kind: 'video', format: 'mp4', aspect: '4:5' })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, { mediaProjectId: mp.image, kind: 'image', format: 'png', aspect: '4:5', carousel: true })).toMatchObject({ code: 'bad_input' });
    // 편집기 재생 위치나 마지막 프레임을 보내도 프레임 0
    const a = await start(who.a, { mediaProjectId: mp.image, kind: 'image', format: 'png', aspect: '4:5', frame: 50 });
    expect(a).toMatchObject({ ok: true, settings: { v2: { frame: 0 } } });
    expect(await finish(who.a, a.token, 'png')).toEqual({ ok: true });
    const b = await start(who.a, { mediaProjectId: mp.image, kind: 'image', format: 'jpg', aspect: '1:1' });
    expect(b.settings.v2.frame).toBe(0);
    await jobs.cancelJob(who.a.id, b.jobId);
    const page = await load('studio-media-project-export', `/studio/media/projects/${mp.image}/export`, { id: mp.image }, who.a, { kind: 'video', frame: '77' });
    expect(page.data).toMatchObject({ kind: 'image', frame: 0, project: { kind: 'image' } });
    expect((await load('studio-media-project-export', `/studio/media/projects/${mp.image}/export`, { id: mp.image }, who.b, {})).notFound).toBe(true);
  });

  it('refuses bad settings, a model that is still converting, and another account’s project', async () => {
    expect(await start(who.a, { mediaProjectId: mp.work, fps: 25 })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, { mediaProjectId: mp.work, quality: '4k' })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, { mediaProjectId: mp.work, kind: 'image', format: 'mp4' })).toMatchObject({ code: 'bad_input' });
    expect(await start(who.a, { mediaProjectId: mp.converting })).toMatchObject({ code: 'no_model' });
    expect(await start(who.b, { mediaProjectId: mp.work })).toMatchObject({ code: 'not_found' });
    expect(await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.b.id))).toHaveLength(0);
  });

  it('a failed video tries again at 720p as a new job; Try again on the old list goes through the project', async () => {
    const r = await start(who.a, { mediaProjectId: mp.work });
    expect(await jobs.failJob(who.a.id, r.token, 'This device ran out of memory while saving the file. Stopped at frame 412 of 600.')).toEqual({ ok: true });
    const again = (await rpc('media-export', 'retryExport', [r.jobId, '720p'], who.a)).data;
    expect(again).toMatchObject({ ok: true, settings: { smaller: true, v2: { quality: '720p', fps: 30 } } });
    expect(again.jobId).not.toBe(r.jobId);
    await jobs.cancelJob(who.a.id, again.jobId);
    // 지금 Media Lab의 Try again(retryMedia)도 v2 작업이면 프로젝트에서 다시 만든다 (회전 영상이 아니다)
    const old = (await rpc('media', 'retryMedia', [again.jobId], who.a)).data;
    expect(old).toMatchObject({ ok: true });
    expect(await row(old.jobId)).toMatchObject({ mediaProjectId: mp.work, settings: expect.objectContaining({ v2: expect.objectContaining({ quality: '720p' }) }) });
    await jobs.cancelJob(who.a.id, old.jobId);
    // B는 A의 작업을 다시 할 수 없다
    expect((await rpc('media-export', 'retryExport', [r.jobId], who.b)).data).toMatchObject({ code: 'not_found' });
    // 플래그를 끈 뒤(되돌리기)에는 지금 Media Lab의 Try again이 v2 작업을 다시 만들지 않는다 (회전 영상으로 잘못 만들고 한도를 쓰지 않게)
    vi.stubEnv('MEDIA_LAB_V2', '');
    const count = (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.a.id))).length;
    expect((await rpc('media', 'retryMedia', [old.jobId], who.a)).data).toMatchObject({ code: 'not_found' });
    expect(await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.a.id))).toHaveLength(count);
    vi.unstubAllEnvs();
  });

  // PRD v3.1 R06: 걸어 둔 때의 판 · 같은 요청은 한 번 · 다시 하기는 얼린 작업의 파일을 본다
  const failIt = (token: string) => jobs.failJob(who.a.id, token, 'boom');
  const src = async (id: string) => (await (await import('../src/lib/media-export-jobs')).exportSource(who.a.id, id))!;

  it('a queued request keeps the snapshot and model version it was made with, and an identical one is not made twice', async () => {
    const before = await src(mp.work);
    const asked = structuredClone(before.snapshot); asked.scenes[0]!.name = 'as asked';
    const requested = { snapshot: asked, projectRevision: before.revision, modelRevisionId: revId };
    // 그 뒤에 모델 버전을 바꿨다
    const [r2] = await db.insert(t.revisions).values({ projectId: workId, number: 2, source: 'web_upload', sourceFileKey: `sources/${workId}/2/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${workId}/2`, partCount: 62, capabilities: { view3d: true, partSelection: true, poses: false } }).returning();
    const pinned = o.and(o.eq(t.mediaProjectAssets.projectId, mp.work), o.eq(t.mediaProjectAssets.kind, 'model'));
    await db.update(t.mediaProjectAssets).set({ revisionId: r2!.id }).where(pinned);
    try {
      const r = await start(who.a, { mediaProjectId: mp.work, requested });
      expect(r).toMatchObject({ ok: true, revisionId: revId });
      expect(r.snapshot.scenes[0].name).toBe('as asked');
      expect(await start(who.a, { mediaProjectId: mp.work, requested })).toMatchObject({ code: 'busy', same: true, active: { id: r.jobId } });
      expect((await start(who.a, { mediaProjectId: mp.work, requested, quality: '720p' })).same).toBeUndefined();
      // 다시 하기도 그때의 모델 버전
      await failIt(r.token);
      const again = (await rpc('media-export', 'retryExport', [r.jobId], who.a)).data;
      expect(again).toMatchObject({ ok: true, revisionId: revId });
      await jobs.cancelJob(who.a.id, again.jobId);
      // 남의 작품의 버전은 고를 수 없다
      const [op] = await db.insert(t.projects).values({ ownerId: who.b.id, title: 'other', slug: `mx-other-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
      const [or] = await db.insert(t.revisions).values({ projectId: op!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status: 'ready', packageKey: 'packages/x', capabilities: { view3d: true, partSelection: true, poses: false } }).returning();
      expect(await start(who.a, { mediaProjectId: mp.work, requested: { ...requested, modelRevisionId: or!.id } })).toMatchObject({ code: 'no_model' });
      expect(await start(who.a, { mediaProjectId: mp.work, requested: { snapshot: asked } })).toMatchObject({ code: 'bad_input' });
    } finally {
      await db.update(t.mediaProjectAssets).set({ revisionId: revId }).where(pinned);
      await db.delete(t.revisions).where(o.eq(t.revisions.id, r2!.id)); // 없는 패키지를 가리키는 버전 — 작품 화면이 읽지 않게
    }
  });

  it('blocks a new export and a retry when a file of the job is gone, even if the row still says ready', async () => {
    const asset = o.eq(t.mediaProjectAssets.projectId, mp.image);
    const [a] = await db.select().from(t.mediaProjectAssets).where(asset);
    const now = await src(mp.image);
    const asked = structuredClone(now.snapshot); Object.assign(asked.scenes[0]!, { kind: 'media', assetRefs: [a!.id] }); // 이 사진을 그리는 판
    const r = await start(who.a, { mediaProjectId: mp.image, kind: 'image', format: 'png', aspect: '4:5', requested: { snapshot: asked, projectRevision: now.revision, modelRevisionId: null } });
    expect(r).toMatchObject({ ok: true });
    await failIt(r.token);
    await db.update(t.mediaProjectAssets).set({ mediaId: null }).where(asset);
    try {
      expect((await src(mp.image)).assets[0]).toMatchObject({ status: 'failed', url: null });
      expect((await rpc('media-export', 'retryExport', [r.jobId], who.a)).data).toMatchObject({ code: 'bad_input' });
      // 새 출력도 그 파일을 쓰는 판이면 막는다
      expect(await start(who.a, { mediaProjectId: mp.image, kind: 'image', format: 'png', aspect: '4:5', requested: { snapshot: asked, projectRevision: now.revision, modelRevisionId: null } })).toMatchObject({ code: 'bad_input' });
    } finally { await db.update(t.mediaProjectAssets).set({ mediaId: a!.mediaId }).where(asset); }
  });

  // PRD R14: 실패한 자료만 바꿔 다시 — 얼린 판은 그대로, 그 자리에만 새 파일
  it('try again uses the new file only where one failed, and keeps the rest of the request', async () => {
    const png = async (name: string) => (await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/${name}-${stamp}.png`, mime: 'image/png', bytes: 70, width: 1, height: 1 }).returning())[0]!;
    const [p] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'Replace me', aspect: '4:5', durationS: 3, template: 'blank', sourceKind: 'photos', kind: 'image', mode: 'quick' }).returning();
    const add = async (name: string) => (await db.insert(t.mediaProjectAssets).values({ projectId: p!.id, kind: 'image', name: `${name}.png`, mediaId: (await png(name)).id, bytes: 70, status: 'ready', meta: { uploaded: true } }).returning())[0]!;
    const old = await add('old');
    const now = await src(p!.id);
    const asked = structuredClone(now.snapshot); asked.scenes[0]!.name = 'as asked'; Object.assign(asked.scenes[0]!, { kind: 'media', assetRefs: [old.id] });
    asked.assets = [{ id: old.id, kind: 'image' }];
    const r = await start(who.a, { mediaProjectId: p!.id, kind: 'image', format: 'jpg', aspect: '1:1', requested: { snapshot: asked, projectRevision: now.revision, modelRevisionId: null } });
    expect(r).toMatchObject({ ok: true });
    // 그리다가 그 파일을 못 불러왔다 (줄은 아직 ready) → 편집기에서 사진을 바꿨다
    await jobs.failJob(who.a.id, r.token, `EXPIRED_ASSET: a file in this project is no longer available. [asset:${old.id}]`);
    // 바꾸기 전의 Try again은 같은 파일 그대로
    const same = (await rpc('media-export', 'retryExport', [r.jobId], who.a)).data;
    expect(same.snapshot.scenes[0].assetRefs).toEqual([old.id]);
    await jobs.cancelJob(who.a.id, same.jobId);
    const fresh = await add('new');
    const edited = structuredClone(asked); edited.scenes[0]!.name = 'edited after'; edited.scenes[0]!.assetRefs = [fresh.id]; edited.assets = [{ id: fresh.id, kind: 'image' }];
    await db.update(t.mediaProjects).set({ snapshot: edited }).where(o.eq(t.mediaProjects.id, p!.id));
    const again = (await rpc('media-export', 'retryExport', [r.jobId], who.a)).data;
    expect(again).toMatchObject({ ok: true, settings: { v2: { projectRevision: now.revision } } });
    expect(again.snapshot.scenes[0]).toMatchObject({ name: 'as asked', assetRefs: [fresh.id] });
    expect(again.assets.map((a: { id: string }) => a.id)).toContain(fresh.id);
    expect(await row(again.jobId)).toMatchObject({ format: 'jpg', aspect: '1:1' });
    await jobs.cancelJob(who.a.id, again.jobId);
    // 옛 파일을 프로젝트에서 지워도 (실패 사유에 이름이 없어도) 새 파일로
    await db.delete(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.id, old.id));
    await db.update(t.mediaJobs).set({ error: 'boom' }).where(o.eq(t.mediaJobs.id, r.jobId));
    const gone = (await rpc('media-export', 'retryExport', [r.jobId], who.a)).data;
    expect(gone.snapshot.scenes[0].assetRefs).toEqual([fresh.id]);
    await jobs.cancelJob(who.a.id, gone.jobId);
    expect((await rpc('media-export', 'retryExport', [r.jobId], who.b)).data).toMatchObject({ code: 'not_found' });
  });

  it('a work tells what is linked to it before it is deleted, to its owner only', async () => {
    const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'render', storageKey: `media/${who.a.id}/mx-out-${stamp}.png`, mime: 'image/png', bytes: 1, outputId: crypto.randomUUID() }).returning();
    await db.insert(t.projectMediaPublished).values({ projectId: workId, mediaId: m!.id, position: 0 });
    const mine = (await rpc('studio', 'workDeleteInfo', [workId], who.a)).data;
    expect(mine.publicResults).toBe(1);
    expect(mine.projects.map((p: { id: string }) => p.id)).toContain(mp.work);
    expect(mine.projects.map((p: { id: string }) => p.id)).not.toContain(mp.photos);
    expect(mine.projects[0]).toMatchObject({ kind: 'video', status: 'draft' });
    expect((await rpc('studio', 'workDeleteInfo', [workId], who.b)).data).toEqual({ projects: [], publicResults: 0 });
  });

  it('screens: owner sees export, job and exports; others get 404; the old job page sends v2 jobs to the project', async () => {
    const id = mp.work;
    const e = await load('studio-media-project-export', `/studio/media/projects/${id}/export`, { id }, who.a, { kind: 'image', frame: '30' });
    expect(e.data).toMatchObject({ kind: 'image', frame: 30, stored: false, revision: 1, snapshot: { aspect: '9:16', fps: 30, durationFrames: 600, templateSlug: 'cinematic-reveal' } });
    expect(e.data.assets).toEqual([expect.objectContaining({ kind: 'model', revisionId: revId, status: 'ready' })]);
    expect(e.data.snapshot.assets.map((a: { id: string }) => a.id)).toEqual([e.data.assets[0].id]);
    const list = await load('studio-media-project-exports', `/studio/media/projects/${id}/exports`, { id }, who.a);
    const ready = list.data.jobs.find((j: { status: string }) => j.status === 'ready');
    expect(ready).toMatchObject({ mediaProjectId: id, mediaProjectTitle: `Car reel ${stamp}` });
    expect(list.data.jobs.every((j: { mediaProjectId: string }) => j.mediaProjectId === id)).toBe(true);
    const job = await load('studio-media-project-job', `/studio/media/projects/${id}/exports/${ready.id}`, { id, jobId: ready.id }, who.a);
    expect(job.data).toMatchObject({ job: { id: ready.id }, settings: { frames: 600 } });
    // 다른 프로젝트 주소로는 404
    expect((await load('studio-media-project-job', `/studio/media/projects/${mp.photos}/exports/${ready.id}`, { id: mp.photos, jobId: ready.id }, who.a)).notFound).toBe(true);
    expect((await load('studio-media-job', `/studio/media/${ready.id}`, { jobId: ready.id }, who.a)).redirect).toBe(`/studio/media/projects/${id}/exports/${ready.id}`);
    for (const [name, path, params] of [
      ['studio-media-project-export', `/studio/media/projects/${id}/export`, { id }], ['studio-media-project-exports', `/studio/media/projects/${id}/exports`, { id }],
      ['studio-media-project-job', `/studio/media/projects/${id}/exports/${ready.id}`, { id, jobId: ready.id }],
    ] as const) expect((await load(name, path, params, who.b)).notFound).toBe(true);
  });

  it('deleting an export hides it from the lists but it still counts this month; a running one must be canceled first', async () => {
    const r = await start(who.a, { mediaProjectId: mp.photos, kind: 'image', format: 'png', aspect: '1:1' });
    expect((await rpc('media-export', 'removeExport', [r.jobId], who.a)).data).toMatchObject({ code: 'busy' });
    expect(await finish(who.a, r.token, 'png')).toEqual({ ok: true });
    const used = await jobs.usedThisMonth(who.a.id, 'image');
    expect((await rpc('media-export', 'removeExport', [r.jobId], who.b)).data).toMatchObject({ code: 'not_found' });
    expect((await rpc('media-export', 'removeExport', [r.jobId], who.a)).data).toEqual({ ok: true });
    expect(await jobs.usedThisMonth(who.a.id, 'image')).toBe(used);
    expect((await jobs.listJobs(who.a.id)).map((j) => j.id)).not.toContain(r.jobId);
    expect((await jobs.listJobs(who.a.id, 60, mp.photos)).map((j) => j.id)).not.toContain(r.jobId);
    const ov = await load('studio-media-project', `/studio/media/projects/${mp.photos}`, { id: mp.photos }, who.a);
    expect(ov.data.project.exports.map((x: { id: string }) => x.id)).not.toContain(r.jobId);
  });

  it('the monthly limit blocks a new export (and only for that kind)', async () => {
    const { usedThisMonth } = jobs; const { mediaUsage } = await import('../src/lib/media-limits');
    const u = await mediaUsage(who.c.id, 'video');
    if (u.limit === null) return; // 한도가 없는 설정이면 볼 것이 없다
    const [p] = await db.insert(t.mediaProjects).values({ ownerId: who.c.id, title: 'C', aspect: '1:1', durationS: 10, template: 'blank', sourceKind: 'photos' }).returning();
    await db.insert(t.mediaJobs).values(Array.from({ length: u.limit }, () => ({ userId: who.c.id, kind: 'video' as const, format: 'mp4', aspect: '1:1', status: 'ready' as const, tokenHash: randomBytes(16).toString('hex'), mediaProjectId: p!.id })));
    expect(await usedThisMonth(who.c.id, 'video')).toBe(u.limit);
    expect(await start(who.c, { mediaProjectId: p!.id, aspect: '1:1' })).toMatchObject({ code: 'limit' });
  });

  it('flag off: the export screens and actions 404', async () => {
    vi.stubEnv('MEDIA_LAB_V2', '');
    const id = mp.work;
    expect((await load('studio-media-project-export', `/studio/media/projects/${id}/export`, { id }, who.a)).notFound).toBe(true);
    expect((await load('studio-media-project-exports', `/studio/media/projects/${id}/exports`, { id }, who.a)).notFound).toBe(true);
    const r = await rpc('media-export', 'startExport', [{ mediaProjectId: id, kind: 'video', format: 'mp4', aspect: '9:16', quality: '1080p', fps: 30 }], who.a);
    expect(r.status).toBe(404);
  });
});
