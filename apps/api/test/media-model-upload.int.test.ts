// Media Lab · 모델 파일로 새 프로젝트 (Upload a model) · 개요의 "Add a 3D model" 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc · /api/load):
// 파일 확인(확장자 · 크기 · 파일 머리) · 숨은 비공개 초안 작품(origin media_lab)의 첫 버전 + 변환 작업 · 주인만 · 어느 목록에도 없다(Studio · 대시보드 · 포트폴리오 ·
// 글쓰기 · 가져오기 · 미디어 마법사 · 프로필 · Explore · 검색 · sitemap · Litor) · 공개할 수 없다 · 지우면 (마지막 프로젝트일 때) 작품 · 파일 · 작업도 ·
// 변환 대기 한도 · 올리기 횟수 한도 · 프로젝트 수 한도 · 사진 프로젝트에 모델 더하기 · 내 데이터 내려받기 · 계정 삭제
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAAAJRU5ErkJggg==', 'base64');
const LDR = Buffer.from('0 FILE car.ldr\n0 Car\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n');

describe.skipIf(!url)('Media Lab: start a project from a model file', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string; handle: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${stamp % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, files?: Record<string, File>) => {
    let res: Response;
    if (files) {
      const body = new FormData(); body.set('__args', wire.encode([...args, { __form: 0 }]));
      for (const [k, f] of Object.entries(files)) body.append(`__0:${k}`, f);
      res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } });
    } else res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const input = { source: 'upload', purpose: 'showcase', aspect: '9:16', duration: 20, title: 'Car reel' };
  const upload = (as: Who, file: File | null, extra: Record<string, unknown> = {}) => rpc('media-projects', 'createMediaProject', [{ ...input, ...extra }], as, file ? { model: file } : {});
  const ldr = (name = 'car.ldr', bytes: Buffer = LDR) => new File([new Uint8Array(bytes)], name, { type: 'application/octet-stream' });
  const hiddenOf = async (userId: string) => db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, userId), o.eq(t.projects.origin, 'media_lab')));
  const workOf = async (mediaProjectId: string) => {
    const [r] = await db.execute(o.sql`select rv.project_id, rv.id as revision_id from media_projects mp join revisions rv on rv.id = mp.model_revision_id where mp.id = ${mediaProjectId}`) as unknown as { project_id: string; revision_id: string }[];
    return r!;
  };
  const ready = async (revisionId: string, workId: string, parts = 61) => {
    await db.update(t.revisions).set({ status: 'ready', packageKey: `packages/${workId}/1`, partCount: parts, progress: { stage: 'publish', pct: 100, at: new Date().toISOString() },
      capabilities: { view3d: true, partSelection: true, poses: false, steps: true }, unmatched: { undrawn: 0, undrawnIds: [], skipped: [] } }).where(o.eq(t.revisions.id, revisionId));
    await db.update(t.projects).set({ currentRevisionId: revisionId }).where(o.eq(t.projects.id, workId));
  };
  const clearHits = (u: Who) => db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload:${u.id}`));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mup-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mup-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      const handle = `mup_${name}_${stamp}`.slice(0, 30);
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MUP ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
    // a의 보통 작품 하나 (공개) — 목록에 그것만 보여야 한다
    await db.insert(t.projects).values({ ownerId: who.a.id, title: `MUP visible ${stamp}`, slug: `mup-visible-${stamp}`, status: 'published', visibility: 'public', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS });
  });

  it('checks the file before anything is stored: type, size and the file head, in plain words', async () => {
    const cfg = await import('../src/lib/media-project-config');
    expect(await upload(who.a, null)).toEqual({ error: 'Choose a model file.', code: 'BAD_INPUT' });
    expect(await upload(who.a, ldr('car.stl'))).toEqual({ error: cfg.MODEL_TYPE_ERROR, code: 'BAD_INPUT' });
    expect(await upload(who.a, ldr('car.litor'))).toEqual({ error: cfg.MODEL_TYPE_ERROR, code: 'BAD_INPUT' });
    expect(await upload(who.a, ldr('big.ldr', Buffer.alloc(cfg.MODEL_MAX_BYTES + 1, 0x30)))).toEqual({ error: cfg.MODEL_SIZE_ERROR, code: 'BAD_INPUT' });
    expect(await upload(who.a, ldr('car.io', LDR))).toEqual({ error: cfg.MODEL_CONTENT_ERROR, code: 'INVALID_FORMAT' });
    expect(await upload(who.a, ldr('photo.ldr', PNG))).toEqual({ error: cfg.MODEL_CONTENT_ERROR, code: 'INVALID_FORMAT' });
    expect(await upload(who.a, ldr(), { title: ' ' })).toMatchObject({ code: 'BAD_INPUT' });
    expect(await upload(null as never, ldr())).toMatchObject({ code: 'NOT_FOUND' }); // 로그인하지 않으면
    expect(await hiddenOf(who.a.id)).toHaveLength(0);
    expect(await db.select().from(t.rateHits).where(o.eq(t.rateHits.key, `upload:${who.a.id}`))).toHaveLength(0); // 안 받은 파일은 올리기 횟수에 세지 않는다
  });

  describe('a model uploaded for a project', () => {
    let id: string; let workId: string; let revisionId: string;
    beforeAll(async () => {
      const r = await upload(who.a, ldr('My Car v2.ldr'));
      expect(r).toMatchObject({ ok: true, warnings: [] });
      id = r.id; ({ project_id: workId, revision_id: revisionId } = await workOf(id));
    });

    it('becomes the first version of a private draft work that only the owner has, with a conversion job', async () => {
      const [mp] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id));
      expect(mp).toMatchObject({ ownerId: who.a.id, sourceKind: 'upload', workId: null, modelRevisionId: revisionId, visibility: 'private', title: 'Car reel' });
      const [w] = await db.select().from(t.projects).where(o.eq(t.projects.id, workId));
      expect(w).toMatchObject({ ownerId: who.a.id, origin: 'media_lab', status: 'draft', visibility: 'private', title: 'My Car v2', publishedAt: null });
      const [rv] = await db.select().from(t.revisions).where(o.eq(t.revisions.id, revisionId));
      expect(rv).toMatchObject({ number: 1, status: 'uploaded', source: 'web_upload', sourceFileName: 'My Car v2.ldr' });
      expect(readFileSync(storage.storagePath(rv!.sourceFileKey), 'utf8')).toBe(LDR.toString());
      const jobs = await db.select().from(t.jobs).where(o.sql`${t.jobs.kind} = 'convert_revision' and ${t.jobs.payload}->>'revisionId' = ${revisionId}`);
      expect(jobs).toHaveLength(1); expect(jobs[0]!.payload).toMatchObject({ makeCurrent: true });
      // 같은 upload:<사람> 한도를 쓴다
      expect((await db.select().from(t.rateHits).where(o.eq(t.rateHits.key, `upload:${who.a.id}`))).length).toBe(1);
    });

    it('the file check shows waiting, then the real stage and percent, then the model facts', async () => {
      const check = async () => (await load('studio-media-project-check', `/studio/media/projects/${id}/check`, { id }, who.a)).data;
      // 한 단계뿐인 LDraw — 올릴 때 센 단계는 "없음" (편집기 D5: 변환 전에 Assembly Preview를 잠근다)
      expect((await check()).project.model).toMatchObject({ state: 'converting', stage: 'waiting', uploaded: true, fileName: 'My Car v2.ldr', title: 'My Car v2', parts: null, steps: null, stepsEarly: false, stepCountEarly: 1 });
      await db.update(t.revisions).set({ status: 'converting', progress: { stage: 'convert', pct: 62, at: new Date().toISOString() } }).where(o.eq(t.revisions.id, revisionId));
      expect((await check()).project.model).toMatchObject({ state: 'converting', stage: 'convert', pct: 62 });
      await ready(revisionId, workId);
      const c = await check();
      expect(c.project.model).toMatchObject({ state: 'ready', stage: null, parts: 61, steps: true, uploaded: true });
      expect(c.facts).toEqual({ size: null, steps: null }); // 패키지 파일이 없으면 지어내지 않는다
      // Quick Create는 파일 행의 처음 상태('pending')가 아니라 버전의 지금 상태를 본다
      const q = (await load('studio-media-project-quick', `/studio/media/projects/${id}/quick`, { id }, who.a)).data;
      expect(Object.values(q.files)).toContainEqual(expect.objectContaining({ kind: 'model', revisionId }));
      // 다른 사람에게는 없다
      expect((await load('studio-media-project-check', `/studio/media/projects/${id}/check`, { id }, who.b)).notFound).toBe(true);
    });

    it('the hidden work is in none of the owner’s lists or counts, and nowhere public', async () => {
      const as = who.a; const hide = (d: unknown) => expect(JSON.stringify(d)).not.toContain(workId);
      const studio = await import('../src/lib/queries/studio');
      const before = await studio.studioStats(as.id);
      expect(before.projects).toBe(1); expect(before.draft_projects).toBe(0);
      for (const [name, path, params, sp] of [
        ['studio-projects', '/studio/projects', {}, {}], ['studio', '/studio', {}, {}], ['studio-portfolio', '/studio/portfolio', {}, {}], ['studio-post-new', '/studio/posts/new', {}, {}],
        ['studio-import-new', '/studio/import/new', {}, {}], ['studio-media-new', '/studio/media/new', {}, {}], ['studio-media-project', `/studio/media/projects/${id}`, { id }, {}],
        ['library', '/library', {}, {}], ['explore', '/explore', {}, {}], ['search', '/search', {}, { q: 'My Car v2' }], ['profile', `/@${as.handle}`, { handle: as.handle }, {}],
        ['settings', '/settings/help', { section: 'help' }, { tab: 'feedback' }],
      ] as [string, string, Record<string, string>, Record<string, string>][]) {
        const r = await load(name, path, params, as, sp);
        expect(r.data, `${name} did not load`).toBeTruthy(); hide(r.data);
      }
      hide(await studio.currentConversion(as.id)); hide(await studio.continueWorking(as.id)); hide(await studio.projectsForPosts(as.id));
      hide(await (await import('../src/lib/media-jobs')).mediaWorks(as.id));
      hide(await (await import('../src/lib/media-projects')).wizardWorks(as.id));
      hide(await (await import('../src/lib/queries/parts')).canBuild(as.id));
      hide(await (await import('../src/lib/queries/projects')).galleryProjects(as.id, { ownerId: as.id }));
      hide(await (await import('../src/lib/queries/projects')).galleryProjects(who.b.id, { ownerId: as.id }));
      expect((await (await import('../src/lib/getting-started')).gettingStarted(as.id)).steps.find((s) => s.key === 'model')).toMatchObject({ done: false });
      // Litor는 그 작품을 모른다 (목록에 없고, id로 열어도 404와 같다)
      const litor = await import('../src/routes/litor/shape');
      hide(await litor.listProjects(as.id));
      expect(await litor.projectOf(as.id, workId)).toBeNull(); expect(await litor.ownProject(as.id, workId)).toBeNull();
      expect(await (await import('../src/routes/litor/owned')).ownedProject(as.id, workId)).toBeNull();
      // 공개된 곳: sitemap · 작품 화면(남에게)
      expect(await (await web('/sitemap.xml', null)).text()).not.toContain(workId);
      expect((await load('project', `/projects/${workId}`, { id: workId }, who.b)).notFound).toBe(true);
    });

    it('can never be published', async () => {
      const r = await rpc('studio', 'setProjectStatus', [workId, 'published', true, 'public'], who.a);
      expect(r).toEqual({ error: 'This model was uploaded for a Media Lab video and can’t be published. To share it, add it to a new work in Studio.' });
      await expect(db.update(t.projects).set({ status: 'published', publishedAt: new Date() }).where(o.eq(t.projects.id, workId))).rejects.toThrow();
      expect((await db.select().from(t.projects).where(o.eq(t.projects.id, workId)))[0]).toMatchObject({ status: 'draft', publishedAt: null });
    });

    it('deleting the last project that uses it removes the hidden work, its versions, jobs and files; a copy keeps it alive', async () => {
      const [rv] = await db.select().from(t.revisions).where(o.eq(t.revisions.id, revisionId));
      const copy = await rpc('media-projects', 'duplicateMediaProject', [id], who.a);
      expect(copy).toMatchObject({ ok: true });
      expect(await rpc('media-projects', 'deleteMediaProject', [id], who.a)).toEqual({ ok: true });
      expect(await db.select().from(t.projects).where(o.eq(t.projects.id, workId))).toHaveLength(1);
      expect(existsSync(storage.storagePath(rv!.sourceFileKey))).toBe(true);
      expect(await rpc('media-projects', 'deleteMediaProject', [copy.id], who.a)).toEqual({ ok: true });
      expect(await db.select().from(t.projects).where(o.eq(t.projects.id, workId))).toHaveLength(0);
      expect(await db.select().from(t.revisions).where(o.eq(t.revisions.id, revisionId))).toHaveLength(0);
      expect(await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${revisionId} and ${t.jobs.status} = 'queued'`)).toHaveLength(0);
      expect(existsSync(storage.storagePath(`sources/${workId}`))).toBe(false);
      // 보통 작품은 그대로
      expect((await db.select().from(t.projects).where(o.eq(t.projects.ownerId, who.a.id))).map((p) => p.title)).toEqual([`MUP visible ${stamp}`]);
    });
  });

  it('build steps are counted from the uploaded LDraw before conversion (real STEP lines only) and the converter’s answer wins once ready (editor D5)', async () => {
    const part = '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat';
    const stepped = Buffer.from(`0 Tower\n0 // build it step by step\n${part}\n0 STEP\n${part}\n0 STEP\n`);
    const r = await upload(who.a, ldr('Tower.ldr', stepped));
    expect(r).toMatchObject({ ok: true });
    const { project_id: work, revision_id: rev } = await workOf(r.id);
    const [row] = await db.select().from(t.revisions).where(o.eq(t.revisions.id, rev));
    expect(row!.capabilities).toEqual({ stepsEarly: true, stepCountEarly: 2 });
    const edit = async () => (await load('studio-media-project-edit', `/studio/media/projects/${r.id}/edit`, { id: r.id }, who.a)).data;
    expect((await edit()).project.model).toMatchObject({ state: 'converting', steps: null, stepsEarly: true, stepCountEarly: 2 });
    // 처음 모습: 변환 중이지만 단계를 알아서 실제 단계로 조립 · 변환 중 표시
    const first = (await edit()).snapshot;
    expect(first.direction?.builtWhileConverting).toBe(true);
    await ready(rev, work);
    expect((await edit()).project.model).toMatchObject({ state: 'ready', steps: true });
    expect(await rpc('media-projects', 'deleteMediaProject', [r.id], who.a)).toEqual({ ok: true });
    await clearHits(who.a);
  });

  it('a project from my own work never deletes that work', async () => {
    const [w] = await db.insert(t.projects).values({ ownerId: who.b.id, title: 'Real work', slug: `mup-real-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: w!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${w!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready', packageKey: `packages/${w!.id}/1` }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, w!.id));
    const p = await rpc('media-projects', 'createMediaProject', [{ ...input, source: 'work', workId: w!.id }], who.b);
    expect(await rpc('media-projects', 'deleteMediaProject', [p.id], who.b)).toEqual({ ok: true });
    expect(await db.select().from(t.projects).where(o.eq(t.projects.id, w!.id))).toHaveLength(1);
  });

  it('limits: two Media Lab models getting ready at once, the shared upload count, and the project cap leave nothing behind', async () => {
    const { UPLOADS_BUSY } = await import('../src/lib/media-projects');
    const { LIMITS, SLOW_DOWN } = await import('../src/lib/limits');
    const { PROJECTS_MAX } = await import('../src/lib/media-project-config');
    await clearHits(who.b);
    const one = await upload(who.b, ldr('one.ldr')); const two = await upload(who.b, ldr('two.mpd'));
    expect(one).toMatchObject({ ok: true }); expect(two).toMatchObject({ ok: true });
    expect(await upload(who.b, ldr('three.ldr'))).toEqual({ error: UPLOADS_BUSY, code: 'LIMIT' });
    expect(await hiddenOf(who.b.id)).toHaveLength(2);
    // 하나가 준비되면 다시 올릴 수 있다
    const w1 = await workOf(one.id); await ready(w1.revision_id, w1.project_id);
    const three = await upload(who.b, ldr('three.ldr')); expect(three).toMatchObject({ ok: true });
    for (const p of [one, two, three]) expect(await rpc('media-projects', 'deleteMediaProject', [p.id], who.b)).toEqual({ ok: true });
    expect(await hiddenOf(who.b.id)).toHaveLength(0);
    // 한 시간 올리기 횟수 (모델 버전 · 사진과 같은 upload:<사람>)
    const [max] = LIMITS.uploadsPerUser;
    await db.insert(t.rateHits).values(Array.from({ length: max }, () => ({ key: `upload:${who.b.id}` })));
    expect(await upload(who.b, ldr())).toEqual({ error: SLOW_DOWN, code: 'RATE_LIMITED' });
    expect(await hiddenOf(who.b.id)).toHaveLength(0);
    await clearHits(who.b);
    // 프로젝트 수 한도
    await db.insert(t.mediaProjects).values(Array.from({ length: PROJECTS_MAX }, (_, i) => ({ ownerId: who.b.id, title: `Filler ${i}`, aspect: '9:16' as const, durationS: 20, template: 'cinematic_reveal', sourceKind: 'photos' as const })));
    expect(await upload(who.b, ldr())).toMatchObject({ code: 'LIMIT' });
    expect(await hiddenOf(who.b.id)).toHaveLength(0);
    await db.delete(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.b.id));
  });

  it('“Add a 3D model” on a photos-only project: same checks, keeps the scene’s file list, refuses a second model and stale pages', async () => {
    await clearHits(who.a);
    const p = await rpc('media-projects', 'createMediaProject', [{ ...input, source: 'photos' }], who.a, { files: new File([PNG], 'desk.png', { type: 'image/png' }) });
    expect(p).toMatchObject({ ok: true });
    const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, p.id));
    const [photo] = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, p.id));
    await db.update(t.mediaProjects).set({ snapshot: { assets: [{ id: photo!.id, kind: 'image' }] } }).where(o.eq(t.mediaProjects.id, p.id)); // 편집기에서 저장한 프로젝트
    const add = (rev: number, f: File) => rpc('media-projects', 'addMediaProjectModel', [p.id, rev], who.a, { model: f });
    expect(await add(row!.revision, ldr('car.io', LDR))).toMatchObject({ code: 'INVALID_FORMAT' });
    expect(await add(row!.revision + 5, ldr())).toMatchObject({ code: 'REVISION_CONFLICT', revision: row!.revision });
    expect(await hiddenOf(who.a.id)).toHaveLength(0);
    expect(await rpc('media-projects', 'addMediaProjectModel', [p.id, row!.revision], who.b, { model: ldr() })).toMatchObject({ code: 'NOT_FOUND' });
    const r = await add(row!.revision, ldr('Tower.mpd'));
    expect(r).toEqual({ ok: true, revision: row!.revision + 1 });
    const [after] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, p.id));
    const model = (await db.select().from(t.mediaProjectAssets).where(o.and(o.eq(t.mediaProjectAssets.projectId, p.id), o.eq(t.mediaProjectAssets.kind, 'model'))))[0]!;
    expect(after!.modelRevisionId).toBe(model.revisionId);
    expect((after!.snapshot as { assets: unknown[] }).assets).toEqual([{ id: model.id, kind: 'model' }, { id: photo!.id, kind: 'image' }]);
    const ov = (await load('studio-media-project', `/studio/media/projects/${p.id}`, { id: p.id }, who.a)).data.project;
    expect(ov).toMatchObject({ source: 'photos', hasModel: true, uploadedModel: true, model: { state: 'converting', uploaded: true, title: 'Tower' } });
    expect(await add(r.revision, ldr())).toEqual({ error: 'This project already has a 3D model.', code: 'BAD_INPUT' });
    expect(await hiddenOf(who.a.id)).toHaveLength(1);
    expect(await rpc('media-projects', 'deleteMediaProject', [p.id], who.a)).toEqual({ ok: true });
    expect(await hiddenOf(who.a.id)).toHaveLength(0);
  });

  it('the data download names the hidden works as Media Lab uploads; account deletion removes them', async () => {
    await clearHits(who.gone);
    const p = await upload(who.gone, ldr('Ship.ldr'));
    const { project_id: workId } = await workOf(p.id);
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.gone.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.gone.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.projects).toEqual([]);
    expect(data.mediaLabUploads).toEqual([expect.objectContaining({ id: workId, title: 'Ship', versions: [expect.objectContaining({ number: 1 })] })]);
    const file = data.mediaLabUploads[0].versions[0].file as string;
    expect(file.startsWith('media-lab-uploads/')).toBe(true); expect(strFromU8(files[file]!)).toBe(LDR.toString());
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.projects).where(o.eq(t.projects.id, workId))).toHaveLength(0);
    expect(existsSync(storage.storagePath(`sources/${workId}`))).toBe(false);
  });
});
