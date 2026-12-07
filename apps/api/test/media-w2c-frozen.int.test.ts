// Media Lab v2 · 얼린 내보내기 판 (W2-3 · API-08 · D-06, lefa_test DB, 실제 경로 /api/rpc · /api/load): 시작할 때 그릴 스냅샷을 작업 줄에 얼린다(검증 · 크기 한도 · 해시),
// Try again은 프로젝트가 바뀐 뒤에도 그 판으로, 얼린 것이 없는 예전 작업은 지금 프로젝트로. 남의 작업은 404. 목록에는 싣지 않는다.
// 예전 판(v1)으로 저장된 프로젝트는 지금 판으로 올려 얼린다. 데이터 내려받기에 들어가고, 프로젝트 · 계정을 지우면 함께 지워진다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectSnapshot } from '../src/lib/media-scene';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab v2 · frozen export snapshot', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let jobs: typeof import('../src/lib/media-jobs'); let save: typeof import('../src/lib/media-project-save');
  let xj: typeof import('../src/lib/media-export-jobs'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const start = (as: Who, mediaProjectId: string) => rpc('media-export', 'startExport', [{ mediaProjectId, kind: 'image', format: 'png', aspect: '1:1', quality: '1080p', fps: 30 }], as);
  const row = async (id: string) => (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, id)))[0]!;
  const sha = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
  /** 사진 한 장짜리 프로젝트 (작품 없음) */
  const project = async (as: Who, title: string) => {
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: `media/${as.id}/w2c-${title}-${stamp}.png`, mime: 'image/png', bytes: 70, width: 1, height: 1 }).returning();
    const [p] = await db.insert(t.mediaProjects).values({ ownerId: as.id, title, aspect: '1:1', durationS: 6, template: 'cinematic_reveal', sourceKind: 'photos' }).returning();
    await db.insert(t.mediaProjectAssets).values({ projectId: p!.id, kind: 'image', name: 'photo.png', mediaId: m!.id, bytes: 70, status: 'ready', meta: { uploaded: true } });
    return p!.id;
  };
  /** 편집기 저장과 같은 길: 지금 것을 읽어 작품 제목을 바꿔 저장 */
  const retitle = async (as: Who, id: string, title: string) => {
    const cur = (await save.loadProjectSnapshot(as.id, id))!;
    const r = await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, { ...cur.snapshot, work: { ...cur.snapshot.work, title } }, cur.revision], as);
    expect(r).toMatchObject({ ok: true });
    return r.revision as number;
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-w2c-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); jobs = await import('../src/lib/media-jobs'); save = await import('../src/lib/media-project-save');
    xj = await import('../src/lib/media-export-jobs'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `w2c-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `W2C ${name}`, handle: `w2c_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('freezes the validated snapshot into the job row and hands the same one to the tab that renders it', async () => {
    const id = await project(who.a, 'Frozen');
    const rev = await retitle(who.a, id, 'First cut');
    const r = await start(who.a, id);
    expect(r).toMatchObject({ ok: true, settings: { v2: { projectRevision: rev } } });
    const j = await row(r.jobId);
    expect(j.snapshot).toEqual(r.snapshot);
    expect((j.snapshot as ProjectSnapshot).work.title).toBe('First cut');
    expect(j.snapshotHash).toBe(sha(j.snapshot));
    expect(j.settings).not.toHaveProperty('snapshot'); // 작업 줄의 설정은 작게
    // 목록 · 작업 화면 줄에는 스냅샷을 싣지 않는다 (얼렸는지만)
    const listed = (await jobs.listJobs(who.a.id, 60, id)).find((x) => x.id === r.jobId)!;
    expect(listed.frozen).toBe(true); expect(listed).not.toHaveProperty('snapshot');
    // 작업 화면 로더: 얼린 판 · 지금 프로젝트
    const page = await load('studio-media-project-job', `/studio/media/projects/${id}/exports/${r.jobId}`, { id, jobId: r.jobId }, who.a);
    expect(page.data.frozen).toEqual(r.snapshot);
    expect(page.data.source.revision).toBe(rev);
    expect(await jobs.finishJob(who.a.id, r.token, { format: 'png', width: 1080, height: 1080, bytes: 10 })).toEqual({ ok: true });
  });

  it('Try again renders the frozen version even after the project changed, keeps its revision, and the page says so', async () => {
    const id = await project(who.a, 'Retry');
    const old = await retitle(who.a, id, 'Old title');
    const r = await start(who.a, id);
    expect(await jobs.failJob(who.a.id, r.token, 'boom')).toEqual({ ok: true });
    const now = await retitle(who.a, id, 'New title');
    expect(now).toBeGreaterThan(old);
    const again = await rpc('media-export', 'retryExport', [r.jobId], who.a);
    expect(again).toMatchObject({ ok: true, settings: { v2: { projectRevision: old } } });
    expect(again.snapshot.work.title).toBe('Old title');
    const j2 = await row(again.jobId);
    expect((j2.snapshot as ProjectSnapshot).work.title).toBe('Old title');
    expect(j2.snapshotHash).toBe((await row(r.jobId)).snapshotHash);
    // 다시 시작한 작업도 실패하면 또 그 판으로
    expect(await jobs.failJob(who.a.id, again.token, 'boom')).toEqual({ ok: true });
    const page = await load('studio-media-project-job', `/studio/media/projects/${id}/exports/${again.jobId}`, { id, jobId: again.jobId }, who.a);
    expect(page.data.frozen.work.title).toBe('Old title');
    expect(page.data.settings.projectRevision).toBe(old);
    expect(page.data.source.revision).toBe(now); // "The project has changed since then"
    // 같은 길(media-jobs retryJob — 예전 작업 목록의 Try again)도 얼린 판으로
    const third = await jobs.retryJob(who.a.id, again.jobId);
    expect(third).toMatchObject({ ok: true });
    expect(((await row((third as { jobId: string }).jobId)).snapshot as ProjectSnapshot).work.title).toBe('Old title');
    await jobs.cancelJob(who.a.id, (third as { jobId: string }).jobId);
    // 새로 시작하면 지금 판
    const fresh = await start(who.a, id);
    expect(fresh.snapshot.work.title).toBe('New title');
    await jobs.cancelJob(who.a.id, fresh.jobId);
  });

  it('old jobs without a frozen snapshot keep today’s behaviour: Try again uses the project as it is now', async () => {
    const id = await project(who.a, 'Legacy');
    await retitle(who.a, id, 'Before');
    const r = await start(who.a, id);
    await jobs.failJob(who.a.id, r.token, 'boom');
    await db.update(t.mediaJobs).set({ snapshot: null, snapshotHash: null }).where(o.eq(t.mediaJobs.id, r.jobId));
    await retitle(who.a, id, 'After');
    const page = await load('studio-media-project-job', `/studio/media/projects/${id}/exports/${r.jobId}`, { id, jobId: r.jobId }, who.a);
    expect(page.data.frozen).toBeNull();
    const again = await rpc('media-export', 'retryExport', [r.jobId], who.a);
    expect(again.snapshot.work.title).toBe('After');
    expect(((await row(again.jobId)).snapshot as ProjectSnapshot).work.title).toBe('After'); // 이제부터는 얼린다
    await jobs.cancelJob(who.a.id, again.jobId);
  });

  it('only the owner sees or retries a frozen job', async () => {
    const id = await project(who.a, 'Mine');
    const r = await start(who.a, id);
    await jobs.failJob(who.a.id, r.token, 'boom');
    expect(await rpc('media-export', 'retryExport', [r.jobId], who.b)).toMatchObject({ code: 'not_found' });
    expect(await xj.frozenSnapshot(who.b.id, r.jobId)).toBeNull();
    expect(await xj.frozenSnapshot(who.a.id, 'not-a-uuid')).toBeNull();
    expect((await load('studio-media-project-job', `/studio/media/projects/${id}/exports/${r.jobId}`, { id, jobId: r.jobId }, who.b)).notFound).toBe(true);
    expect(await xj.frozenSnapshot(who.a.id, r.jobId)).toEqual((await row(r.jobId)).snapshot);
  });

  it('a project stored in the old version is frozen in the current one; a broken or oversized one is refused before a job is made', async () => {
    const id = await project(who.a, 'Versions');
    const cur = (await save.loadProjectSnapshot(who.a.id, id))!;
    const v1 = { ...cur.snapshot, schemaVersion: 1 };
    await db.update(t.mediaProjects).set({ snapshot: v1 }).where(o.eq(t.mediaProjects.id, id));
    const loaded = (await save.loadProjectSnapshot(who.a.id, id))!;
    expect(loaded.snapshot.schemaVersion).toBe(2); expect(loaded.issues).toEqual([]);
    const r = await start(who.a, id);
    expect((await row(r.jobId)).snapshot).toEqual({ ...v1, schemaVersion: 2 });
    await jobs.cancelJob(who.a.id, r.jobId);
    // 저장하면 DB도 지금 판으로
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, v1, loaded.revision], who.a)).toMatchObject({ ok: true });
    expect(((await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!.snapshot as ProjectSnapshot).schemaVersion).toBe(2);
    // 크기 한도 (편집기 저장과 같은 EDITOR_CONFIG.maxSnapshotBytes)
    const big = { ...loaded.snapshot, work: { ...loaded.snapshot.work, title: 'x'.repeat(1_100_000) } };
    await db.update(t.mediaProjects).set({ snapshot: big }).where(o.eq(t.mediaProjects.id, id));
    const count = async () => (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.mediaProjectId, id))).length;
    const n = await count();
    expect(await start(who.a, id)).toMatchObject({ code: 'bad_input', error: 'This project is too large to export.' });
    // 규칙에 맞지 않는 것 (장면이 없다)
    await db.update(t.mediaProjects).set({ snapshot: { ...loaded.snapshot, scenes: [] } }).where(o.eq(t.mediaProjects.id, id));
    expect(await start(who.a, id)).toMatchObject({ code: 'bad_input', error: 'Something in this project can’t be exported. Open it in the editor and check it.' });
    expect(await count()).toBe(n);
    expect(xj.freezeSnapshot({ nope: true })).toMatchObject({ ok: false });
    const fz = xj.freezeSnapshot(v1);
    expect(fz.ok && fz.hash).toBe(sha({ ...v1, schemaVersion: 2 }));
  });

  it('the data download carries the frozen versions; deleting the project or the account removes them but keeps the usage rows', async () => {
    const id = await project(who.gone, 'Leaving');
    await retitle(who.gone, id, 'Private words');
    const r = await start(who.gone, id);
    await jobs.finishJob(who.gone.id, r.token, { format: 'png', width: 1080, height: 1080, bytes: 10 });
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.gone.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.gone.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    const mp = data.mediaProjects.find((x: { id: string }) => x.id === id);
    expect(mp.exports).toEqual([expect.objectContaining({ kind: 'image', status: 'ready', snapshot: expect.objectContaining({ work: expect.objectContaining({ title: 'Private words' }) }) })]);
    // 프로젝트를 지우면 그 내보내기의 얼린 판도
    const other = await project(who.gone, 'Second');
    const r2 = await start(who.gone, other);
    await jobs.finishJob(who.gone.id, r2.token, { format: 'png', width: 1080, height: 1080, bytes: 10 });
    expect(await rpc('media-projects', 'deleteMediaProject', [other], who.gone)).toEqual({ ok: true });
    expect(await row(r2.jobId)).toMatchObject({ snapshot: null, snapshotHash: null, mediaProjectId: null, status: 'ready' });
    expect((await row(r.jobId)).snapshot).not.toBeNull();
    // 계정을 지우면 남은 작업 줄의 얼린 판도
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await row(r.jobId)).toMatchObject({ snapshot: null, snapshotHash: null, status: 'ready' });
  });
});
