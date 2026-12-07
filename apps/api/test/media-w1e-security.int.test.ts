// Media Lab v2 보안 · 개인정보 (PRD 5 · 7, W1-E): 실제 웹 경로(/api/rpc · /api/load · /files)로
// 1) 남의 프로젝트 · 작업은 모든 화면 · 모든 액션에서 404/not_found이고 아무것도 바뀌지 않는다
// 2) id 자리에 uuid가 아닌 값(문자열 · 숫자 · 객체 · 아주 긴 값 · SQL 조각)이 와도 500이 아니라 "없다"
// 3) 올리기: 확장자 · MIME을 믿지 않고 파일 머리로 (HTML · SVG · 실행 파일 · 서로 바뀐 형식), 크기 · 개수 한도, 파일 이름의 제어 문자
// 4) 이름 · 실패 사유의 NUL 같은 제어 문자는 저장 오류(500)가 아니라 지워서 받는다 · HTML은 글자 그대로 (화면이 이스케이프)
// 5) 내보내기 멱등: 동시에 여러 번 시작 · Try again · 끝 알림 → 정확히 하나
// 6) 계정 삭제: 프로젝트 · 파일 목록 · 올린 사진 · 동영상과 그 파일 · 작업 연결이 남지 않는다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
// uuid가 아닌 id들 (경로 · SQL 조각 · 빈 값 · 대문자 · 아주 긴 값 · 다른 타입)
const BAD_IDS: unknown[] = ['not-a-uuid', "' or '1'='1", '../../etc/passwd', '00000000-0000-4000-8000-00000000000g', '', 'A'.repeat(5000), 42, null, { id: 1 }, ['x']];
const BAD_PARAMS = ['not-a-uuid', "' or '1'='1", '..%2F..%2Fetc', '00000000-0000-4000-8000-00000000000g', 'A'.repeat(2000)];

describe.skipIf(!url)('media lab v2 security and privacy (W1-E)', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let jobs: typeof import('../src/lib/media-jobs'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'c' | 'gone', Who> = {} as never;
  const A: { work: string; rev: string; project: string; photos: string; jobFailed: string; jobReady: string; tokenReady: string; fileKey: string; title: string } = {} as never;
  let bWork = ''; let bProject = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) => {
    const res = await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as);
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean; redirect?: string; error?: string }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean; error?: string }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const upload = async (as: Who, files: File[], extra: Record<string, unknown> = {}) => {
    const body = new FormData();
    body.set('__args', wire.encode([{ source: 'photos', purpose: 'showcase', aspect: '4:5', duration: 20, title: 'Uploads', ...extra }, { __form: 0 }]));
    for (const f of files) body.append('__0:files', f);
    const res = await web('/api/rpc/media-projects/createMediaProject', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } });
    return { status: res.status, ...wire.decode<{ data?: any; error?: string }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const project = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0];
  const job = async (id: string) => (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, id)))[0];
  const assetsOf = (id: string) => db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id)).orderBy(t.mediaProjectAssets.position);
  const clearUploads = (as: Who) => db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload:${as.id}`));
  const video = (size: number) => { const b = Buffer.alloc(size); b.write('ftypisom', 4, 'latin1'); return b; };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-w1e-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); jobs = await import('../src/lib/media-jobs'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b', 'c', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `w1e-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `W1E ${name}`, handle: `w1e_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const work = async (owner: Who, name: string) => {
      const [p] = await db.insert(t.projects).values({ ownerId: owner.id, title: `W1E ${name} ${stamp}`, slug: `w1e-${name}-${stamp}`, status: 'draft', visibility: 'private', permissions: t.DEFAULT_PERMISSIONS }).returning();
      const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
        packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
      await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      return { id: p!.id, rev: r!.id };
    };
    const w = await work(who.a, 'a'); A.work = w.id; A.rev = w.rev;
    bWork = (await work(who.b, 'b')).id;
    A.title = `Secret reel ${stamp}`;
    A.project = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: A.work, purpose: 'showcase', aspect: '9:16', duration: 10, title: A.title }], who.a)).data.id;
    bProject = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: bWork, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'B reel' }], who.b)).data.id;
    const up = await upload(who.a, [new File([PNG], 'desk.png', { type: 'image/png' })], { title: 'A photos' });
    A.photos = up.data.id;
    A.fileKey = (await db.select().from(t.media).innerJoin(t.mediaProjectAssets, o.eq(t.mediaProjectAssets.mediaId, t.media.id)).where(o.eq(t.mediaProjectAssets.projectId, A.photos)))[0]!.media.storageKey;
    // A의 작업 둘: 실패한 것(Try again 대상) · 다 된 것(내려받기 대상)
    const f = (await rpc('media-export', 'startExport', [{ mediaProjectId: A.project, kind: 'video', format: 'mp4', aspect: '9:16', quality: '720p', fps: 30 }], who.a)).data;
    await jobs.failJob(who.a.id, f.token, 'Stopped at frame 10 of 300.'); A.jobFailed = f.jobId;
    const r = (await rpc('media-export', 'startExport', [{ mediaProjectId: A.project, kind: 'image', format: 'png', aspect: '9:16', quality: '1080p', fps: 30 }], who.a)).data;
    await jobs.finishJob(who.a.id, r.token, { format: 'png', width: 1080, height: 1920, bytes: 999 }); A.jobReady = r.jobId; A.tokenReady = r.token;
  });

  it('another account gets 404 on every Media screen of my project and job, and the lists never mix', async () => {
    const id = A.project; const jobId = A.jobReady;
    const screens: [string, string, Record<string, string>][] = [
      ['studio-media-project', `/studio/media/projects/${id}`, { id }],
      ['studio-media-project-check', `/studio/media/projects/${id}/check`, { id }],
      ['studio-media-project-edit', `/studio/media/projects/${id}/edit`, { id }],
      ['studio-media-project-quick', `/studio/media/projects/${id}/quick`, { id }],
      ['studio-media-project-export', `/studio/media/projects/${id}/export`, { id }],
      ['studio-media-project-exports', `/studio/media/projects/${id}/exports`, { id }],
      ['studio-media-project-job', `/studio/media/projects/${id}/exports/${jobId}`, { id, jobId }],
      ['studio-media-job', `/studio/media/${jobId}`, { jobId }],
    ];
    for (const [name, path, params] of screens) {
      const mine = await load(name, path, params, who.a);
      expect([name, mine.notFound ?? false, mine.status]).toEqual([name, false, 200]);
      const theirs = await load(name, path, params, who.b);
      expect([name, theirs.notFound, JSON.stringify(theirs).includes(A.title)]).toEqual([name, true, false]);
      // 로그인하지 않으면 로그인으로 (데이터 없이)
      const out = await load(name, path, params, null);
      expect([name, out.data, typeof out.redirect]).toEqual([name, undefined, 'string']);
    }
    // 내 프로젝트 주소 + 남의 작업 id도 404
    expect((await load('studio-media-project-job', `/studio/media/projects/${bProject}/exports/${jobId}`, { id: bProject, jobId }, who.b)).notFound).toBe(true);
    // 목록: B의 내 Media에는 A의 프로젝트 · 결과가 없다
    for (const tab of ['projects', 'exports']) {
      const res = await web(`/api/load/studio-media?${new URLSearchParams({ __p: '{}', __path: '/studio/media', tab })}`, who.b);
      expect(await res.text()).not.toContain(A.title);
    }
  });

  it('another account can’t change, copy, delete, save, export, retry, cancel or finish anything of mine', async () => {
    const before = { p: await project(A.project), failed: await job(A.jobFailed), ready: await job(A.jobReady) };
    const edit = await load('studio-media-project-edit', `/studio/media/projects/${A.project}/edit`, { id: A.project }, who.a);
    const snapshot = edit.data.snapshot; const rev = edit.data.revision;
    const notFound = (r: { status: number; data?: any }) => { expect(r.status).toBe(200); return String(r.data?.code ?? '').toLowerCase(); }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const calls: [string, string, unknown[], string[]][] = [
      ['media-projects', 'renameMediaProject', [A.project, 'Hijacked', rev], ['not_found']],
      ['media-projects', 'linkMediaProjectWork', [A.project, bWork, rev], ['not_found']],
      ['media-projects', 'linkMediaProjectWork', [A.project, null, rev], ['not_found']],
      ['media-projects', 'setMediaProjectMode', [A.project, 'advanced'], ['not_found']],
      ['media-projects', 'duplicateMediaProject', [A.project], ['not_found']],
      ['media-projects', 'deleteMediaProject', [A.project], ['not_found']],
      ['media-project-save', 'saveMediaProjectSnapshot', [A.project, snapshot, rev], ['not_found']],
      ['media-project-save', 'saveMediaProjectAsCopy', [A.project, snapshot], ['not_found', 'invalid']],
      ['media-export', 'startExport', [{ mediaProjectId: A.project, kind: 'video', format: 'mp4', aspect: '9:16', quality: '720p', fps: 30 }], ['not_found']],
      ['media-export', 'retryExport', [A.jobFailed], ['not_found']],
      ['media-export', 'removeExport', [A.jobReady], ['not_found']],
      ['media', 'retryMedia', [A.jobFailed], ['not_found']],
      ['media', 'cancelMedia', [A.jobReady], ['gone', 'not_found']],
      ['media', 'mediaDownloaded', [A.jobReady], ['gone', 'not_found']],
      // 토큰을 알아도 남의 작업은 끝내거나 실패로 만들 수 없다
      ['media', 'finishMedia', [A.tokenReady, { format: 'png', width: 1, height: 1, bytes: 1 }], ['gone', 'not_found']],
      ['media', 'failMedia', [A.tokenReady, 'x'], ['gone', 'not_found']],
      ['media', 'interruptMedia', [A.tokenReady], ['gone', 'not_found']],
      ['media', 'mediaProgress', [A.tokenReady, 50], ['gone', 'not_found']],
    ];
    for (const [mod, fn, args, codes] of calls) expect([fn, codes.includes(notFound(await rpc(mod, fn, args, who.b)))]).toEqual([fn, true]);
    // A가 B의 작품을 연결할 수도 없다 (연결은 내 작품만)
    expect(notFound(await rpc('media-projects', 'linkMediaProjectWork', [A.project, bWork, rev], who.a))).toBe('not_found');
    // 아무것도 바뀌지 않았다: 이름 · revision · 스냅샷 · 작업 상태 · B의 프로젝트 수
    const after = { p: await project(A.project), failed: await job(A.jobFailed), ready: await job(A.jobReady) };
    expect(after.p).toMatchObject({ title: before.p!.title, revision: before.p!.revision, mode: before.p!.mode, workId: A.work, snapshot: before.p!.snapshot });
    expect([after.failed!.status, after.ready!.status, after.ready!.settings]).toEqual([before.failed!.status, before.ready!.status, before.ready!.settings]);
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.b.id))).toHaveLength(1);
    expect(await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.b.id))).toHaveLength(0);
    // 로그인하지 않은 사람도
    for (const [mod, fn, args] of calls) {
      const r = await rpc(mod, fn, args, null);
      expect([fn, r.status, /not_found|gone/.test(String(r.data?.code ?? '').toLowerCase())]).toEqual([fn, 200, true]);
    }
  });

  it('the files I upload to a project are served only to me, as their real type, never sniffed', async () => {
    const get = (as: Who | null) => web(`/files/${A.fileKey}`, as);
    expect((await get(who.b)).status).toBe(404);
    expect((await get(null)).status).toBe(404);
    const mine = await get(who.a);
    expect(mine.status).toBe(200);
    expect(mine.headers.get('content-type')).toBe('image/png');
    expect(mine.headers.get('x-content-type-options')).toBe('nosniff');
    expect(mine.headers.get('cache-control')).toBe('private, no-store');
    expect(A.fileKey).toMatch(new RegExp(`^media/${who.a.id}/[0-9a-f-]{36}\\.png$`)); // 저장 이름은 올린 이름이 아니다
  });

  it('ids that are not uuids are "not found" everywhere — never a server error', async () => {
    const actions: [string, string, (bad: unknown) => unknown[]][] = [
      ['media-projects', 'renameMediaProject', (x) => [x, 'Name', 1]],
      ['media-projects', 'linkMediaProjectWork', (x) => [x, null, 1]],
      ['media-projects', 'setMediaProjectMode', (x) => [x, 'quick']],
      ['media-projects', 'duplicateMediaProject', (x) => [x]],
      ['media-projects', 'deleteMediaProject', (x) => [x]],
      ['media-project-save', 'saveMediaProjectSnapshot', (x) => [x, {}, 1]],
      ['media-export', 'startExport', (x) => [{ mediaProjectId: x, kind: 'video', format: 'mp4', aspect: '9:16', quality: '720p', fps: 30 }]],
      ['media-export', 'retryExport', (x) => [x]],
      ['media-export', 'removeExport', (x) => [x]],
      ['media', 'retryMedia', (x) => [x]],
      ['media', 'cancelMedia', (x) => [x]],
      ['media', 'mediaDownloaded', (x) => [x]],
      ['media', 'finishMedia', (x) => [x, { format: 'png', width: 1, height: 1, bytes: 1 }]],
      ['media', 'failMedia', (x) => [x, 'x']],
      ['media', 'interruptMedia', (x) => [x]],
      ['media', 'mediaProgress', (x) => [x, 1]],
      ['media', 'trySample', (x) => [x, 'image']],
    ];
    for (const [mod, fn, args] of actions) for (const bad of BAD_IDS) {
      const r = await rpc(mod, fn, args(bad), who.a);
      // 500(던짐)이 아니라 data에 코드가 온다
      expect([fn, bad, r.status, typeof r.data?.code]).toEqual([fn, bad, 200, 'string']);
      expect([fn, bad, r.data?.ok === true]).toEqual([fn, bad, false]);
    }
    // 새 프로젝트의 작품 id도 (uuid가 아니면 잘못된 입력, 남의 것이면 없음)
    for (const bad of BAD_IDS) {
      const r = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: bad, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'x' }], who.a);
      expect([bad, r.status, /BAD_INPUT|NOT_FOUND/.test(r.data?.code)]).toEqual([bad, 200, true]);
    }
    const screens: [string, (x: string) => [string, Record<string, string>]][] = [
      ['studio-media-project', (x) => [`/studio/media/projects/${x}`, { id: x }]],
      ['studio-media-project-check', (x) => [`/studio/media/projects/${x}/check`, { id: x }]],
      ['studio-media-project-edit', (x) => [`/studio/media/projects/${x}/edit`, { id: x }]],
      ['studio-media-project-quick', (x) => [`/studio/media/projects/${x}/quick`, { id: x }]],
      ['studio-media-project-export', (x) => [`/studio/media/projects/${x}/export`, { id: x }]],
      ['studio-media-project-exports', (x) => [`/studio/media/projects/${x}/exports`, { id: x }]],
      ['studio-media-project-job', (x) => [`/studio/media/projects/${A.project}/exports/${x}`, { id: A.project, jobId: x }]],
      ['studio-media-project-job', (x) => [`/studio/media/projects/${x}/exports/${A.jobReady}`, { id: x, jobId: A.jobReady }]],
      ['studio-media-job', (x) => [`/studio/media/${x}`, { jobId: x }]],
    ];
    for (const [name, at] of screens) for (const bad of BAD_PARAMS) {
      const [path, params] = at(bad);
      const r = await load(name, path, params, who.a);
      expect([name, bad.slice(0, 20), r.status, r.notFound]).toEqual([name, bad.slice(0, 20), 200, true]);
    }
  });

  it('uploads are checked by their bytes, not their name or type; each bad file keeps its reason', async () => {
    await clearUploads(who.c);
    const html = Buffer.from('<!doctype html><script>alert(document.cookie)</script>');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>');
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]);
    const cases: [string, File][] = [
      ['html named .jpg', new File([html], 'photo.jpg', { type: 'image/jpeg' })],
      ['svg with a script', new File([svg], 'logo.svg', { type: 'image/svg+xml' })],
      ['svg sent as png', new File([svg], 'logo.png', { type: 'image/png' })],
      ['exe sent as mp4', new File([exe], 'clip.mp4', { type: 'video/mp4' })],
      ['png sent as video', new File([PNG], 'clip.mp4', { type: 'video/mp4' })],
      ['html sent as video', new File([html], 'clip.webm', { type: 'video/webm' })],
      ['no type at all', new File([html], 'noext', { type: '' })],
    ];
    for (const [label, f] of cases) {
      const r = await upload(who.c, [f]);
      expect([label, r.status, r.data?.code]).toEqual([label, 200, 'INVALID_FORMAT']);
    }
    expect(await db.select().from(t.media).where(o.eq(t.media.ownerId, who.c.id))).toHaveLength(0);
    // 진짜 PNG를 MP4라고 부르지 않으면 받는다: 사진은 확장자와 상관없이 머리에서 읽은 형식으로 저장된다
    await clearUploads(who.c);
    const named = await upload(who.c, [new File([PNG], 'holiday.gif', { type: 'image/gif' })]);
    expect(named.data).toMatchObject({ ok: true, warnings: [] });
    const [m] = await db.select().from(t.media).where(o.eq(t.media.ownerId, who.c.id));
    expect([m!.mime, m!.storageKey.endsWith('.png')]).toEqual(['image/png', true]);
  });

  it('size and count caps: over 20 MB photos and 100 MB videos fail with a reason; more than 20 files is refused', async () => {
    await clearUploads(who.c);
    const { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } = await import('../src/lib/media');
    const { PHOTOS_MAX } = await import('../src/lib/media-project-config');
    const bigPhoto = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES + 1 - PNG.length)]);
    const r = await upload(who.c, [new File([bigPhoto], 'huge.png', { type: 'image/png' }), new File([video(MAX_VIDEO_BYTES + 1)], 'huge.mp4', { type: 'video/mp4' }), new File([PNG], 'ok.png', { type: 'image/png' })]);
    expect(r.data).toMatchObject({ ok: true });
    expect(r.data.warnings).toEqual(['huge.png is larger than 20 MB.', 'huge.mp4 is larger than 100 MB.']);
    expect((await assetsOf(r.data.id)).map((a) => [a.name, a.status, (a.meta as { error?: string }).error ?? null])).toEqual([
      ['huge.png', 'failed', 'huge.png is larger than 20 MB.'], ['huge.mp4', 'failed', 'huge.mp4 is larger than 100 MB.'], ['ok.png', 'ready', null]]);
    const many = Array.from({ length: PHOTOS_MAX + 1 }, (_, i) => new File([PNG], `p${i}.png`, { type: 'image/png' }));
    expect((await upload(who.c, many)).data).toMatchObject({ code: 'BAD_INPUT' });
    // 한 요청은 300 MB까지 (더 크면 읽지 않고 413)
    await clearUploads(who.c);
  });

  it('file names and titles keep their text but lose control characters; HTML stays plain text', async () => {
    await clearUploads(who.c);
    const xss = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    const r = await upload(who.c, [new File([PNG], `a\u0000b\u0007${xss}.png`, { type: 'image/png' })], { title: `  ${xss}  ` });
    expect(r.data).toMatchObject({ ok: true });
    expect((await assetsOf(r.data.id))[0]!.name).toBe(`ab${xss}.png`);
    expect((await project(r.data.id))!.title).toBe(xss);
    // 화면 데이터에도 글자 그대로 (이스케이프는 React가 — 여기서 바꾸지 않는다)
    const ov = await load('studio-media-project', `/studio/media/projects/${r.data.id}`, { id: r.data.id }, who.c);
    expect([ov.data.project.title, ov.data.project.assets[0].name]).toEqual([xss, `ab${xss}.png`]);
    // 이름의 NUL · 제어 문자: 저장 오류(500)가 아니라 지우고 받는다 (만들기 · 이름 바꾸기)
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: A.work, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Nul\u0000 and\u0007 bell' }], who.a);
    expect([made.status, made.data?.ok]).toEqual([200, true]);
    expect((await project(made.data.id))!.title).toBe('Nul and bell');
    const renamed = await rpc('media-projects', 'renameMediaProject', [made.data.id, 'Again\u0000', 1], who.a);
    expect([renamed.status, renamed.data]).toEqual([200, { ok: true, revision: 2 }]);
    expect((await project(made.data.id))!.title).toBe('Again');
    expect((await rpc('media-projects', 'renameMediaProject', [made.data.id, '\u0000\u0001', 2], who.a)).data).toMatchObject({ code: 'BAD_INPUT' });
    // 장면 그래프의 글자(화면의 Text 칸)에 NUL이 와도 저장 오류(500)가 아니다 — jsonb는 \u0000을 받지 않는다
    const ed = await load('studio-media-project-edit', `/studio/media/projects/${made.data.id}/edit`, { id: made.data.id }, who.a);
    const snap = structuredClone(ed.data.snapshot);
    const clip = snap.tracks.flatMap((tr: { clips: { text: { content: string } | null }[] }) => tr.clips).find((c: { text: unknown }) => c.text);
    expect(clip).toBeTruthy(); // Showcase 템플릿에는 글자 클립이 있다
    clip.text.content = `Hi\u0000 ${xss}`;
    for (const [fn, args] of [['saveMediaProjectSnapshot', [made.data.id, snap, ed.data.revision]], ['saveMediaProjectAsCopy', [made.data.id, snap]]] as const) {
      const r = await rpc('media-project-save', fn, [...args], who.a);
      expect([fn, r.status, r.data?.code]).toEqual([fn, 200, 'invalid']);
    }
    // HTML은 글자 그대로 저장 · 다시 읽힌다
    clip.text.content = xss;
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [made.data.id, snap, ed.data.revision], who.a)).data).toMatchObject({ ok: true });
    const back = await load('studio-media-project-edit', `/studio/media/projects/${made.data.id}/edit`, { id: made.data.id }, who.a);
    const text = back.data.snapshot.tracks.flatMap((tr: { clips: { text: { content: string } | null }[] }) => tr.clips).map((c: { text: { content: string } | null }) => c.text?.content).filter(Boolean);
    expect(text).toContain(xss);
    await rpc('media-projects', 'deleteMediaProject', [made.data.id], who.a);
  });

  it('a failure reason from the browser with NUL or control characters is stored cleaned, not a server error', async () => {
    const s = (await rpc('media-export', 'startExport', [{ mediaProjectId: A.project, kind: 'image', format: 'png', aspect: '9:16', quality: '1080p', fps: 30 }], who.a)).data;
    const r = await rpc('media', 'failMedia', [s.token, 'Out of memory\u0000 at frame\u0007 3'], who.a);
    expect([r.status, r.data]).toEqual([200, { ok: true }]);
    expect((await job(s.jobId))!.error).toBe('Out of memory at frame 3');
  });

  it('exports are idempotent: parallel starts, retries and finishes let exactly one through', async () => {
    const settings = { mediaProjectId: A.project, kind: 'video', format: 'mp4', aspect: '9:16', quality: '720p', fps: 30 };
    const starts = await Promise.all(Array.from({ length: 6 }, () => rpc('media-export', 'startExport', [settings], who.a)));
    const ok = starts.filter((r) => r.data?.ok);
    expect(ok).toHaveLength(1);
    expect(starts.filter((r) => r.data?.code === 'busy')).toHaveLength(5);
    const first = ok[0]!.data;
    // 같은 토큰으로 동시에 끝내도 하나만 받는다 (사용량 · render_succeeded도 한 번)
    const used = await jobs.usedThisMonth(who.a.id, 'video');
    const rendered = () => db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.kind, 'render_succeeded'), o.eq(t.analyticsEvents.ownerId, who.a.id))).then((r) => r.length);
    const eventsBefore = await rendered();
    const fin = await Promise.all(Array.from({ length: 4 }, () => rpc('media', 'finishMedia', [first.token, { format: 'mp4', width: 720, height: 1280, bytes: 1000 }], who.a)));
    expect(fin.filter((r) => r.data?.ok)).toHaveLength(1);
    expect(await jobs.usedThisMonth(who.a.id, 'video')).toBe(used); // 만드는 동안 이미 한 자리를 세고 있었다 — 끝 알림이 여러 번 와도 그대로
    expect((await job(first.jobId))!.status).toBe('ready');
    expect(await rendered()).toBeLessThanOrEqual(eventsBefore + 1); // 끝 알림이 여러 번 와도 이벤트는 많아야 하나
    // 실패한 작업의 Try again을 여러 번 동시에 눌러도 새 작업은 하나
    const before = (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.a.id))).length;
    const retries = await Promise.all(Array.from({ length: 5 }, () => rpc('media-export', 'retryExport', [A.jobFailed], who.a)));
    expect(retries.filter((r) => r.data?.ok)).toHaveLength(1);
    expect((await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, who.a.id))).length).toBe(before + 1);
    await jobs.cancelJob(who.a.id, retries.find((r) => r.data?.ok)!.data.jobId);
    // 다 된 것 · 취소한 것을 다시 취소 · 지우기 해도 상태가 꼬이지 않는다
    expect((await rpc('media', 'cancelMedia', [first.jobId], who.a)).data).toMatchObject({ code: expect.any(String) });
    expect((await job(first.jobId))!.status).toBe('ready');
  });

  it('account deletion leaves no Media Lab project, file list, uploaded photo or video, or file on disk behind', async () => {
    const g = who.gone;
    const w = await db.insert(t.projects).values({ ownerId: g.id, title: 'Gone work', slug: `w1e-gone-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    await db.insert(t.revisions).values({ projectId: w[0]!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${w[0]!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready', packageKey: `packages/${w[0]!.id}/1` })
      .returning().then(([r]) => db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, w[0]!.id)));
    const fromWork = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: w[0]!.id, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Gone reel' }], g)).data.id;
    const photos = (await upload(g, [new File([PNG], 'me.png', { type: 'image/png' }), new File([video(4096)], 'me.mp4', { type: 'video/mp4' })], { title: 'Gone photos' })).data.id;
    const uploaded = await db.select().from(t.media).where(o.eq(t.media.ownerId, g.id));
    expect(uploaded.map((m) => m.kind).sort()).toEqual(['image', 'video']);
    for (const m of uploaded) expect(await storage.exists(m.storageKey)).not.toBeNull();
    const s = (await rpc('media-export', 'startExport', [{ mediaProjectId: photos, kind: 'image', format: 'png', aspect: '4:5', quality: '1080p', fps: 30 }], g)).data;
    await jobs.finishJob(g.id, s.token, { format: 'png', width: 1080, height: 1350, bytes: 10 });

    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(g.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, g.id))).toHaveLength(0);
    for (const id of [fromWork, photos]) expect(await assetsOf(id)).toHaveLength(0);
    expect(await db.select().from(t.media).where(o.eq(t.media.ownerId, g.id))).toHaveLength(0);
    for (const m of uploaded) expect(await storage.exists(m.storageKey)).toBeNull();
    // 작업 줄은 계정 줄과 함께 남을 수 있지만(이번 달 사용량 — 지운 계정은 쓰지 않는다) 프로젝트를 가리키지 않는다
    const left = await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, g.id));
    expect(left.every((j) => j.mediaProjectId === null)).toBe(true);
    // 지운 계정의 세션은 없다 — 화면도 액션도 로그인 전과 같다
    expect((await load('studio-media-project', `/studio/media/projects/${photos}`, { id: photos }, g)).data).toBeUndefined();
  });
});
