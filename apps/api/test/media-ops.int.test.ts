// Ops › Media (IA-22 · N-13 · S-1) 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc):
// staff만(회원 · 로그인 안 함은 Ops › Funnel과 같은 notFound) · 거르기 · 작업 취소 / 끊김 표시(상태 전환 · 두 번 해도 한 번 · 끝난 것은 건드리지 않음 · audit_log) ·
// 모델 변환 취소(창작자의 Cancel · staff — 기다리는 큐 줄은 failed, 도는 워커는 멈추고 패키지를 남기지 않는다) · 장면 · 글자 · 이름 · 파일이 새지 않는다 · 사용량
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const LDR = Buffer.from('0 FILE car.ldr\n0 Car\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n');
const SECRET = { title: `SECRET-TITLE-${Date.now()}`, text: `SECRET-SCENE-TEXT-${Date.now()}`, file: `secret-file-${Date.now()}.png` };

describe.skipIf(!url)('Ops › Media', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let pipe: typeof import('@lefa/pipeline'); let ops: typeof import('../src/lib/media-ops'); let mj: typeof import('../src/lib/media-jobs');
  type Who = { id: string; cookie: string; handle: string; email: string };
  const stamp = Date.now();
  const who: Record<'staff' | 'a' | 'b', Who> = {} as never;
  const bin = process.env.LITOR_PACK_BIN;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${stamp % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const loadRaw = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text();
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await loadRaw(name, path, params, as, sp)); // eslint-disable-line @typescript-eslint/no-explicit-any
  const jobsOf = async (sp: Record<string, string>) => (await load('ops-media', '/ops/media', {}, who.staff, sp)).data.jobs.rows as { id: string; status: string; stuck: boolean; code: string | null }[];
  const rpcRaw = async (mod: string, fn: string, args: unknown[], as: Who | null, files?: Record<string, File>) => {
    let res: Response;
    if (files) {
      const body = new FormData(); body.set('__args', wire.encode([...args, { __form: 0 }]));
      for (const [k, f] of Object.entries(files)) body.append(`__0:${k}`, f);
      res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } });
    } else res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, files?: Record<string, File>) => (await rpcRaw(mod, fn, args, as, files)).data;
  const job = async (userId: string, v: Partial<typeof import('@lefa/db')['mediaJobs']['$inferInsert']> = {}) => {
    const [j] = await db.insert(t.mediaJobs).values({ userId, kind: 'video', format: 'mp4', aspect: '9:16', tokenHash: randomBytes(16).toString('hex'), ...v }).returning();
    return j!;
  };
  const statusOf = async (id: string) => (await db.select({ s: t.mediaJobs.status }).from(t.mediaJobs).where(o.eq(t.mediaJobs.id, id)))[0]!.s;
  const audits = async (targetId: string) => db.select().from(t.auditLog).where(o.eq(t.auditLog.targetId, targetId));
  const ago = (ms: number) => new Date(Date.now() - ms);
  const ldr = () => new File([new Uint8Array(LDR)], 'car.ldr', { type: 'application/octet-stream' });
  const upload = async (as: Who) => {
    await db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload:${as.id}`));
    const r = await rpc('media-projects', 'createMediaProject', [{ source: 'upload', aspect: '9:16', duration: 20, title: 'Car reel' }], as, { model: ldr() });
    expect(r).toMatchObject({ ok: true });
    const [m] = await db.execute(o.sql`select rv.id as revision_id, rv.project_id as work_id, rv.number from media_projects mp join revisions rv on rv.id = mp.model_revision_id where mp.id = ${r.id}`) as unknown as { revision_id: string; work_id: string; number: number }[];
    return { projectId: r.id as string, ...m! };
  };
  const revOf = async (id: string) => (await db.select().from(t.revisions).where(o.eq(t.revisions.id, id)))[0]!;
  const queueOf = async (revisionId: string) => db.select().from(t.jobs).where(o.and(o.eq(t.jobs.kind, 'convert_revision'), o.sql`${t.jobs.payload}->>'revisionId' = ${revisionId}`));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mops-'));
    process.env.MEDIA_LAB_V2 = '1';
    // 30초 동안 아무것도 하지 않는 "변환기" (pipeline의 cancel 테스트와 같은 방법) — 변환 중에 취소할 틈을 만든다
    const dir = mkdtempSync(join(tmpdir(), 'lefa-slow-pack-')); const slow = join(dir, 'litor-pack');
    writeFileSync(slow, '#!/bin/sh\nsleep 30\n'); chmodSync(slow, 0o755); process.env.LITOR_PACK_BIN = slow;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); pipe = await import('@lefa/pipeline'); ops = await import('../src/lib/media-ops'); mj = await import('../src/lib/media-jobs');
    for (const name of ['staff', 'a', 'b'] as const) {
      const email = `mops-${name}-${stamp}@t.local`;
      const [u] = await db.insert(t.users).values({ email, passwordHash: 'x', role: name === 'staff' ? 'staff' : 'member' }).returning();
      const handle = `mops_${name}_${stamp}`.slice(0, 30);
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MOPS ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle, email };
    }
  });
  afterAll(() => { if (bin === undefined) delete process.env.LITOR_PACK_BIN; else process.env.LITOR_PACK_BIN = bin; });

  it('is staff only: members and signed-out people get the same notFound as Ops › Funnel, for every view, the job page and every action', async () => {
    const j = await job(who.a.id);
    for (const as of [null, who.a]) {
      for (const view of ['jobs', 'projects', 'uploads', 'usage']) expect(await load('ops-media', '/ops/media', {}, as, { view })).toMatchObject({ notFound: true });
      expect(await load('ops-media-job', `/ops/media/jobs/${j.id}`, { id: j.id }, as)).toMatchObject({ notFound: true });
      expect(await load('ops-funnel', '/ops/funnel', {}, as)).toMatchObject({ notFound: true });
      for (const fn of ['cancelMediaJob', 'interruptMediaJob', 'cancelMediaConversion']) expect(await rpcRaw('ops-media', fn, [j.id], as)).toMatchObject({ notFound: true });
    }
    expect(await statusOf(j.id)).toBe('rendering'); // 회원의 요청은 아무것도 바꾸지 않았다
    expect((await load('ops-media', '/ops/media', {}, who.staff)).data).toMatchObject({ view: 'jobs' });
    expect((await load('ops-media-job', `/ops/media/jobs/${j.id}`, { id: j.id }, who.staff)).data.job).toMatchObject({ id: j.id, handle: who.a.handle, status: 'rendering', device: null });
    expect(await load('ops-media-job', '/ops/media/jobs/x', { id: 'not-a-uuid' }, who.staff)).toMatchObject({ notFound: true });
    await db.update(t.mediaJobs).set({ status: 'cancelled' }).where(o.eq(t.mediaJobs.id, j.id));
  });

  it('filters jobs by status (stuck = no check-in for a while), error code, kind, period and handle', async () => {
    const live = await job(who.b.id, { heartbeatAt: new Date() });
    const stuck = await job(who.b.id, { heartbeatAt: ago(10 * 60_000), createdAt: ago(11 * 60_000) });
    const oom = await job(who.b.id, { status: 'failed', error: 'RENDER_OOM: The video stopped. Stopped at frame 41 of 600.', finishedAt: new Date() });
    const odd = await job(who.b.id, { status: 'failed', error: 'Something nobody expected', finishedAt: new Date() });
    const img = await job(who.b.id, { kind: 'image', format: 'png', status: 'ready', finishedAt: new Date(), createdAt: ago(5000) });
    const old = await job(who.b.id, { status: 'ready', createdAt: ago(40 * 86_400_000), finishedAt: ago(40 * 86_400_000) });
    const q = `@${who.b.handle}`;
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
    expect(ids(await jobsOf({ q }))).toEqual([live.id, stuck.id, oom.id, odd.id, img.id].sort()); // 기본 30일
    expect(ids(await jobsOf({ q, days: 'all' }))).toContain(old.id);
    expect(ids(await jobsOf({ q, status: 'stuck' }))).toEqual([stuck.id]);
    expect(ids(await jobsOf({ q, status: 'rendering' }))).toEqual([live.id]);
    expect(await jobsOf({ q, code: 'RENDER_OOM' })).toEqual([expect.objectContaining({ id: oom.id, code: 'RENDER_OOM', status: 'failed' })]);
    expect(ids(await jobsOf({ q, code: 'UNKNOWN' }))).toEqual([odd.id]);
    expect(ids(await jobsOf({ q, kind: 'image' }))).toEqual([img.id]);
    expect(await jobsOf({ q: '@nobody-here-xyz' })).toEqual([]);
    expect(await jobsOf({ q: 'not a handle!' })).toEqual([]); // 모양이 틀린 찾기는 아무것도 찾지 않는다 (전체를 돌려주지 않는다)
    expect((await jobsOf({ q, status: 'bogus', code: 'bogus' })).length).toBe(5); // 모르는 값은 거르지 않는다
    for (const j of [live, stuck]) await db.update(t.mediaJobs).set({ status: 'cancelled' }).where(o.eq(t.mediaJobs.id, j.id));
  });

  it('cancels a rendering job and marks a stuck one interrupted: once, idempotent, never a finished job, each change in the audit log', async () => {
    const live = await job(who.a.id, { progress: 40 });
    const stuck = await job(who.a.id, { heartbeatAt: ago(10 * 60_000) });
    const done = await job(who.a.id, { status: 'ready', finishedAt: new Date() });
    const failed = await job(who.a.id, { status: 'failed', finishedAt: new Date() });
    // 취소 → cancelled (한 번만 기록), 두 번째는 바뀐 것 없이 성공
    expect(await rpc('ops-media', 'cancelMediaJob', [live.id], who.staff)).toEqual({ ok: true, changed: true, status: 'cancelled' });
    expect(await rpc('ops-media', 'cancelMediaJob', [live.id], who.staff)).toEqual({ ok: true, changed: false, status: 'cancelled' });
    expect(await statusOf(live.id)).toBe('cancelled');
    const [a1, ...rest] = await audits(live.id);
    expect(rest).toEqual([]);
    expect(a1).toMatchObject({ actorId: who.staff.id, action: 'media.job.cancel', targetKind: 'media_job', data: { user: who.a.id, kind: 'video', progress: 40, stuck: false } });
    // 그 브라우저의 다음 소식은 "더 이상 만들지 않는다" (gone) — 실행기가 멈춘다 · 한도에도 세지 않는다
    const [row] = await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, live.id));
    expect(row!.finishedAt).not.toBeNull();
    // 이미 취소된 것을 끊김으로 · 끝난 것을 취소 · 끊김 → 건드리지 않는다
    expect(await rpc('ops-media', 'interruptMediaJob', [live.id], who.staff)).toMatchObject({ code: 'finished' });
    for (const id of [done.id, failed.id]) {
      expect(await rpc('ops-media', 'cancelMediaJob', [id], who.staff)).toMatchObject({ code: 'finished' });
      expect(await rpc('ops-media', 'interruptMediaJob', [id], who.staff)).toMatchObject({ code: 'finished' });
      expect(await audits(id)).toEqual([]);
    }
    expect([await statusOf(done.id), await statusOf(failed.id)]).toEqual(['ready', 'failed']);
    // 멈춘 것 → interrupted (stuck: true로 기록), 두 번째는 그대로
    expect(await rpc('ops-media', 'interruptMediaJob', [stuck.id], who.staff)).toEqual({ ok: true, changed: true, status: 'interrupted' });
    expect(await rpc('ops-media', 'interruptMediaJob', [stuck.id], who.staff)).toEqual({ ok: true, changed: false, status: 'interrupted' });
    expect((await audits(stuck.id)).map((x) => [x.action, x.data])).toEqual([['media.job.interrupt', { user: who.a.id, kind: 'video', progress: 0, stuck: true }]]);
    // 없는 것 · 모양이 틀린 id
    expect(await rpc('ops-media', 'cancelMediaJob', [crypto.randomUUID()], who.staff)).toMatchObject({ code: 'not_found' });
    expect(await rpc('ops-media', 'interruptMediaJob', ['x'], who.staff)).toMatchObject({ code: 'not_found' });
    // Ops › Audit log의 Media Lab 묶음에 보인다
    const log = (await load('ops-audit', '/ops/audit', {}, who.staff, { action: 'media' })).data.entries as { action: string; targetId: string }[];
    expect(log.filter((e) => e.targetId === live.id || e.targetId === stuck.id).map((e) => e.action).sort()).toEqual(['media.job.cancel', 'media.job.interrupt']);
  });

  it('the creator’s tab learns about a staff cancel at its next check-in, and the cancelled job doesn’t count toward the limit', async () => {
    const start = await mj.reserveJob(who.b.id, { projectId: null, revisionId: null, kind: 'image', format: 'png', aspect: '1:1', settings: {}, mediaProjectId: null });
    if (!('ok' in start)) throw new Error(start.error);
    const before = await mj.usedThisMonth(who.b.id, 'image');
    expect(await mj.heartbeat(who.b.id, start.token, 30)).toEqual({ ok: true });
    expect(await rpc('ops-media', 'cancelMediaJob', [start.jobId], who.staff)).toMatchObject({ ok: true, changed: true });
    expect(await mj.heartbeat(who.b.id, start.token, 60)).toMatchObject({ code: 'gone' });
    expect(await mj.finishJob(who.b.id, start.token, { format: 'png', width: 10, height: 10, bytes: 100 })).toMatchObject({ code: 'gone' });
    expect(await mj.usedThisMonth(who.b.id, 'image')).toBe(before - 1);
  });

  it('job and project views show ids, states, sizes and counts — never the scene, text, names, files or email', async () => {
    const snapshot = { version: 1, title: SECRET.text, scenes: [{ id: 's1', texts: [{ text: SECRET.text }] }] };
    const [mp] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: SECRET.title, sourceKind: 'photos', snapshot }).returning();
    await db.insert(t.mediaProjectAssets).values([
      { projectId: mp!.id, kind: 'image', name: SECRET.file, bytes: 2_500_000, status: 'ready', meta: { uploaded: true } },
      { projectId: mp!.id, kind: 'audio', name: `${SECRET.file}.mp3`, bytes: 500_000, status: 'pending' },
    ]);
    const j = await job(who.a.id, { mediaProjectId: mp!.id, status: 'failed', error: 'GPU_UNAVAILABLE: context lost', finishedAt: new Date(), width: 1080, height: 1920,
      settings: { background: 'studio_dark', text: { title: true, byline: false, position: 'top' }, speed: 'medium', clockwise: true, smaller: false, camera: null, v2: { quality: '1080p', fps: 30, frames: 600, seconds: 20, projectRevision: 3, frame: null } } });
    const raw = await loadRaw('ops-media-job', `/ops/media/jobs/${j.id}`, { id: j.id }, who.staff);
    const d = wire.decode<{ data: { job: Awaited<ReturnType<typeof ops.opsMediaJob>> } }>(raw).data.job!;
    expect(d).toMatchObject({ code: 'GPU_UNAVAILABLE', error: 'GPU_UNAVAILABLE: context lost', v2: true, settings: { quality: '1080p', fps: 30, seconds: 20, frames: 600, projectRevision: 3, title: true, byline: false } });
    expect(d.project).toMatchObject({ id: mp!.id, status: 'draft', hasSnapshot: true, jobs: 1, model: null });
    expect(d.project!.files).toEqual([{ kind: 'audio', n: 1, bytes: 500_000, pending: 1, failed: 0 }, { kind: 'image', n: 1, bytes: 2_500_000, pending: 0, failed: 0 }]);
    const projects = await loadRaw('ops-media', '/ops/media', {}, who.staff, { view: 'projects', q: who.a.handle });
    expect(wire.decode<{ data: any }>(projects).data.projects.rows).toContainEqual(expect.objectContaining({ id: mp!.id, files: 2, bytes: 3_000_000, jobs: 1, handle: who.a.handle })); // eslint-disable-line @typescript-eslint/no-explicit-any
    const jobs = await loadRaw('ops-media', '/ops/media', {}, who.staff, { q: who.a.handle });
    for (const out of [raw, projects, jobs]) for (const secret of [SECRET.title, SECRET.text, SECRET.file, who.a.email, 'MOPS a']) expect(out).not.toContain(secret);
  });

  it('a creator cancels their waiting upload: the version is cancelled, the queue row is taken off, the worker then does nothing and leaves no package', async () => {
    const up = await upload(who.a);
    expect((await revOf(up.revision_id)).status).toBe('uploaded');
    expect((await queueOf(up.revision_id)).map((j) => j.status)).toEqual(['queued']);
    expect(await rpc('media-projects', 'cancelMediaProjectConversion', [up.projectId], who.b)).toMatchObject({ code: 'NOT_FOUND' }); // 남의 것
    expect(await rpc('media-projects', 'cancelMediaProjectConversion', [up.projectId], null)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-projects', 'cancelMediaProjectConversion', [up.projectId], who.a)).toEqual({ ok: true, changed: true });
    expect(await rpc('media-projects', 'cancelMediaProjectConversion', [up.projectId], who.a)).toEqual({ ok: true, changed: false }); // 두 번 눌러도
    expect(await revOf(up.revision_id)).toMatchObject({ status: 'failed', failure: { step: 'cancelled' }, packageKey: null });
    expect((await queueOf(up.revision_id)).map((j) => [j.status, j.error])).toEqual([['failed', 'cancelled']]);
    // 그 사이 워커가 그 버전을 집었어도 (다른 경로로 큐에 다시 들어갔어도) 변환하지 않는다
    expect(await pipe.convertRevision(db, up.revision_id)).toMatchObject({ ok: false, failure: { step: 'cancelled' } });
    expect(await pipe.list(`packages/${up.work_id}/${up.revision_id}/`)).toEqual([]); // 패키지 폴더가 남지 않았다
    // 파일 확인 화면은 취소된 파일로 읽는다 (실패와 다른 말)
    const check = (await load('studio-media-project-check', `/studio/media/projects/${up.projectId}/check`, { id: up.projectId }, who.a)).data;
    expect(check.project.model).toMatchObject({ state: 'failed', uploaded: true, failureStep: 'cancelled' });
    // Ops › Media 올리기 목록 · 상태 거르기
    const rows = (await load('ops-media', '/ops/media', {}, who.staff, { view: 'uploads', status: 'cancelled', q: who.a.handle })).data.uploads.rows;
    expect(rows).toEqual([expect.objectContaining({ revisionId: up.revision_id, state: 'cancelled', queue: 'failed', mediaProjectId: up.projectId })]);
    // 사진만 있는 프로젝트(올린 모델 없음)는 멈출 것이 없다
    const [ph] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'Photos', sourceKind: 'photos' }).returning();
    expect(await rpc('media-projects', 'cancelMediaProjectConversion', [ph!.id], who.a)).toMatchObject({ code: 'BAD_INPUT' });
  });

  it('staff cancel a conversion while the worker runs it: the converter stops within seconds, nothing is written, it is logged; ready ones and Studio versions are left alone', async () => {
    const up = await upload(who.b);
    const started = Date.now();
    const run = pipe.convertRevision(db, up.revision_id, { makeCurrent: true });
    for (let i = 0; i < 40 && (await revOf(up.revision_id)).status !== 'converting'; i++) await new Promise((r) => setTimeout(r, 50));
    expect((await revOf(up.revision_id)).status).toBe('converting');
    expect((await load('ops-media', '/ops/media', {}, who.staff, { view: 'uploads', status: 'converting', q: who.b.handle })).data.uploads.rows.map((r: { revisionId: string }) => r.revisionId)).toEqual([up.revision_id]);
    expect(await rpc('ops-media', 'cancelMediaConversion', [up.revision_id], who.staff)).toEqual({ ok: true, changed: true, status: 'cancelled' });
    expect(await rpc('ops-media', 'cancelMediaConversion', [up.revision_id], who.staff)).toEqual({ ok: true, changed: false, status: 'cancelled' });
    const r = await run;
    expect(Date.now() - started).toBeLessThan(10_000); // 30초짜리 변환기를 기다리지 않았다
    expect(r).toMatchObject({ ok: false, failure: { step: 'cancelled' } });
    expect(await revOf(up.revision_id)).toMatchObject({ status: 'failed', failure: { step: 'cancelled' }, packageKey: null });
    expect(await pipe.list(`packages/${up.work_id}/${up.revision_id}/`)).toEqual([]); // 패키지 폴더가 남지 않았다
    expect((await audits(up.revision_id)).map((x) => [x.actorId, x.action, x.targetKind, x.data])).toEqual([[who.staff.id, 'media.conversion.cancel', 'revision', { user: who.b.id, was: 'converting' }]]);
    // 다 된 것 · Studio 작품의 버전 · 없는 것
    await db.update(t.revisions).set({ status: 'ready', failure: null }).where(o.eq(t.revisions.id, up.revision_id));
    expect(await rpc('ops-media', 'cancelMediaConversion', [up.revision_id], who.staff)).toMatchObject({ code: 'not_converting' });
    const [studio] = await db.insert(t.projects).values({ ownerId: who.b.id, title: 'Studio work', slug: `mops-studio-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [srv] = await db.insert(t.revisions).values({ projectId: studio!.id, number: 1, source: 'web_upload', sourceFileKey: 'sources/x/y.ldr', sourceFileName: 'y.ldr' }).returning();
    expect(await rpc('ops-media', 'cancelMediaConversion', [srv!.id], who.staff)).toMatchObject({ code: 'not_found' });
    expect((await revOf(srv!.id)).status).toBe('uploaded');
    expect(await rpc('ops-media', 'cancelMediaConversion', ['nope'], who.staff)).toMatchObject({ code: 'not_found' });
  }, 20_000);

  it('usage: jobs per day, failures by code, render time, free-limit accounts, conversions and storage per account (handles only)', async () => {
    const before = await ops.opsMediaUsage(7);
    // c: 이번 달 무료 영상 한도를 다 쓴 계정 (FREE_LIMITS) — 혜택이 있는 계정은 세지 않는다
    const { FREE_LIMITS } = await import('../src/lib/founding-config');
    const [c] = await db.insert(t.users).values({ email: `mops-c-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: c!.id, displayName: 'MOPS c', handle: `mops_c_${stamp}`.slice(0, 30) });
    for (let i = 0; i < FREE_LIMITS.media_video_monthly.limit; i++) await job(c!.id, { status: 'ready', createdAt: ago(20_000), finishedAt: ago(10_000) });
    await job(c!.id, { status: 'failed', error: 'UNSUPPORTED_CODEC: no encoder', finishedAt: new Date() });
    const [g] = await db.insert(t.users).values({ email: `mops-g-${stamp}@t.local`, passwordHash: 'x' }).returning();
    for (let i = 0; i < FREE_LIMITS.media_video_monthly.limit; i++) await job(g!.id, { status: 'ready', finishedAt: new Date() });
    await db.insert(t.entitlements).values({ userId: g!.id, kind: 'media_video_monthly', source: 'grant', limit: 50, period: 'month', note: 'test' });
    const huge = 9_000_000_000_000 + Date.now(); // 앞선 실행이 남긴 줄보다 늘 크게 — 맨 위에 온다
    const [big] = await db.insert(t.mediaProjects).values({ ownerId: c!.id, title: 'Big', sourceKind: 'photos' }).returning();
    await db.insert(t.mediaProjectAssets).values({ projectId: big!.id, kind: 'video', name: 'v.mp4', bytes: huge, status: 'ready' });
    const u = (await load('ops-media', '/ops/media', {}, who.staff, { view: 'usage', days: '7' })).data.usage as Awaited<ReturnType<typeof ops.opsMediaUsage>>;
    expect(u.days).toBe(7);
    expect(u.perDay).toHaveLength(7);
    expect(u.perDay.at(-1)!.day).toBe(new Date().toISOString().slice(0, 10));
    expect(u.jobs.total - before.jobs.total).toBe(FREE_LIMITS.media_video_monthly.limit * 2 + 1);
    expect(u.freeLimit.videos.accounts - before.freeLimit.videos.accounts).toBe(1);
    expect(u.freeLimit.videos.limit).toBe(FREE_LIMITS.media_video_monthly.limit);
    expect(u.failures.find((f) => f.code === 'UNSUPPORTED_CODEC')!.n - (before.failures.find((f) => f.code === 'UNSUPPORTED_CODEC')?.n ?? 0)).toBe(1);
    expect(u.render.video.n).toBeGreaterThan(0);
    expect(u.render.video.avgMs).toBeGreaterThan(0);
    expect(u.conversions.cancelled).toBeGreaterThanOrEqual(1); // 앞의 두 테스트가 취소한 올리기 (하나는 ready로 바꿨다)
    expect(u.storage.top[0]).toEqual({ handle: `mops_c_${stamp}`.slice(0, 30), bytes: huge, files: 1, projects: 1 });
    expect(u.storage.top.length).toBeLessThanOrEqual(10);
    expect(u.projects.total).toBeGreaterThanOrEqual(u.projects.owners);
    expect(JSON.stringify(u)).not.toContain('@t.local');
    expect((await load('ops-media', '/ops/media', {}, who.staff, { view: 'usage', days: '13' })).data.usage.days).toBe(30); // 모르는 기간은 30일
  });
});
