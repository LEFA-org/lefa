// Media Lab 퍼널 이벤트 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc · /api/events · /api/load):
// 서버가 남기는 것 — 만들기 · 템플릿(만들 때와 바꿔 저장할 때) · 파일 더하기 · 보관 · 렌더 요청/성공/실패(작업 id · 기기 묶음 · 코드) ·
// 브라우저가 보내는 것 — 열기(하루 한 번) · 들어온 곳 · 미리보기 · 다시 열기(만든 날이 오늘보다 앞일 때만) · 남의 것 · 로그인 없음은 세지 않는다 ·
// 남기지 못해도 액션은 그대로 · Ops › Funnel의 Media Lab 집계(먼 과거 2003년의 기간) · staff만
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const PNG = readFileSync(new URL('./fixtures/media/still-4x5.png', import.meta.url));

describe.skipIf(!url)('media lab funnel events', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let an: typeof import('../src/lib/analytics'); let mf: typeof import('../src/lib/media-funnel'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'staff', Who> = {} as never;
  let workId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}, ua = UA) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', ua); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, ua = UA) =>
    (await decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }, ua))).data;
  const form = async (fn: string, args: unknown[], fields: [string, File | string][], as: Who) => {
    const body = new FormData(); const at = args.findIndex((a) => a === 'FORM');
    body.set('__args', wire.encode(args.map((a) => (a === 'FORM' ? { __form: at } : a))));
    for (const [k, v] of fields) body.append(`__${at}:${k}`, v);
    return (await decode(await web(`/api/rpc/media-projects/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const post = (body: unknown, as: Who | null) => web('/api/events', as, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    decode(await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as));
  const create = async (as: Who, title: string) =>
    (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title }], as)) as { ok: true; id: string };
  const events = (u: Who, kind?: string) => db.select().from(t.analyticsEvents)
    .where(o.and(o.eq(t.analyticsEvents.ownerId, u.id), kind ? o.eq(t.analyticsEvents.kind, kind as never) : undefined)).orderBy(t.analyticsEvents.id);
  const kinds = async (u: Who, since: number) => (await events(u)).filter((e) => e.id > since).map((e) => [e.kind, e.detail]);
  const last = async (u: Who) => (await events(u)).at(-1)?.id ?? 0;
  /** 익명 제작 흐름 이벤트 (0074) — 계정이 없어 번호로만 자른다 */
  const flowSince = async (since: number) => (await db.select().from(t.analyticsEvents)
    .where(o.and(o.gt(t.analyticsEvents.id, since), o.inArray(t.analyticsEvents.kind, [...t.MEDIA_FLOW_EVENT_KINDS]))).orderBy(t.analyticsEvents.id));
  const lastId = async () => Number((await db.select({ id: o.max(t.analyticsEvents.id) }).from(t.analyticsEvents))[0]?.id ?? 0);
  const exportImage = (as: Who, id: string, ua = UA) => rpc('media-export', 'startExport', [{ mediaProjectId: id, kind: 'image', format: 'png', aspect: '9:16', quality: '1080p', fps: 30 }], as, ua);

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mev-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); an = await import('../src/lib/analytics'); mf = await import('../src/lib/media-funnel'); limits = await import('../src/lib/limits');
    for (const name of ['a', 'b', 'staff'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mev-${name}-${stamp}@t.local`, passwordHash: 'x', role: name === 'staff' ? 'staff' : 'member' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MEV ${name}`, handle: `mev_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MEV work ${stamp}`, slug: `mev-work-${stamp}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 40, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
    await limits.resetLimits('events:');
  });
  afterEach(() => { vi.restoreAllMocks(); });

  describe('recorded by the server', () => {
    it('creating a project records created, its template and the files it brought in — for the owner, with the project as the target', async () => {
      const since = await last(who.a);
      const p = await create(who.a, 'Funnel reel');
      expect(p).toMatchObject({ ok: true });
      expect(await kinds(who.a, since)).toEqual([['media_project_created', 'work'], ['template_applied', 'cinematic_reveal'], ['asset_imported', 'model']]);
      for (const e of (await events(who.a)).filter((x) => x.id > since)) expect(e).toMatchObject({ targetKind: 'media_project', targetId: p.id, ownerId: who.a.id, client: null, linkId: null });
    });

    it('a photos project records each kind of file once, and adding files or a logo later records them too', async () => {
      const since = await last(who.a);
      const r = await form('createMediaProject', [{ source: 'photos', template: 'blank', aspect: '9:16', duration: 10, title: 'Photos' }, 'FORM'], [['files', new File([PNG], 'a.png', { type: 'image/png' })], ['files', new File([PNG], 'b.png', { type: 'image/png' })]], who.a);
      expect(r).toMatchObject({ ok: true });
      expect(await kinds(who.a, since)).toEqual([['media_project_created', 'photos'], ['asset_imported', 'image']]); // Blank는 템플릿이 아니다
      const mid = await last(who.a);
      expect(await form('addMediaProjectAssets', [r.id, 'FORM'], [['files', new File([PNG], 'c.png', { type: 'image/png' })]], who.a)).toMatchObject({ ok: true });
      expect(await form('addMediaProjectAssets', [r.id, 'FORM'], [['files', new File([PNG], 'logo.png', { type: 'image/png' })], ['role', 'logo']], who.a)).toMatchObject({ ok: true });
      expect(await kinds(who.a, mid)).toEqual([['asset_imported', 'image'], ['asset_imported', 'logo']]);
      // 안 되는 파일만 보낸 것은 더한 것이 없다 — 세지 않는다
      const after = await last(who.a);
      expect(await form('addMediaProjectAssets', [r.id, 'FORM'], [['files', new File([Buffer.from('nope')], 'fake.png', { type: 'image/png' })]], who.a)).toMatchObject({ code: 'INVALID_FORMAT' });
      expect(await kinds(who.a, after)).toEqual([]);
    });

    it('saving records template_applied only when the template changed, not on every autosave', async () => {
      const p = await create(who.a, 'Template switch');
      const ed = (await load('studio-media-project-edit', `/studio/media/projects/${p.id}/edit`, { id: p.id }, who.a)).data;
      const { applyTemplate } = await import('../src/lib/media-scene');
      const since = await last(who.a);
      expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, ed.snapshot, ed.revision], who.a)).toMatchObject({ ok: true, revision: 2 });
      expect(await kinds(who.a, since)).toEqual([]); // 같은 템플릿 그대로
      const switched = applyTemplate(ed.snapshot, 'hero-reveal', 'keep-content').snapshot;
      expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, switched, 2], who.a)).toMatchObject({ ok: true, revision: 3 });
      expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, switched, 3], who.a)).toMatchObject({ ok: true, revision: 4 });
      expect(await kinds(who.a, since)).toEqual([['template_applied', 'hero_reveal']]);
      // 충돌한 저장(옛 revision)은 바뀐 것이 없다
      expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, ed.snapshot, 2], who.a)).toMatchObject({ ok: false, code: 'conflict' });
      expect(await kinds(who.a, since)).toHaveLength(1);
    });

    it('archiving records media_project_archived; restoring and someone else’s project do not', async () => {
      const p = await create(who.a, 'To archive');
      const since = await last(who.a);
      expect(await rpc('media-project-status', 'archiveMediaProject', [p.id, true], who.a)).toEqual({ ok: true });
      expect(await rpc('media-project-status', 'archiveMediaProject', [p.id, false], who.a)).toEqual({ ok: true });
      expect(await rpc('media-project-status', 'archiveMediaProject', [p.id, true], who.b)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await kinds(who.a, since)).toEqual([['media_project_archived', null]]);
      expect(await kinds(who.b, 0)).toEqual([]);
    });

    it('an export records requested on start, succeeded on finish and failed with a grouped code — with the job id and a coarse device class', async () => {
      const p = await create(who.a, 'Export');
      const since = await last(who.a);
      const flowFrom = await lastId();
      const s = await exportImage(who.a, p.id);
      expect(s).toMatchObject({ ok: true });
      expect(await rpc('media', 'finishMedia', [s.token, { format: 'png', width: 1080, height: 1920, bytes: 1000 }], who.a)).toEqual({ ok: true });
      const f = await exportImage(who.a, p.id, PHONE);
      expect(await rpc('media', 'failMedia', [f.token, 'UNSUPPORTED_CODEC: This browser can’t make videos. /Users/me/secret.mp4'], who.a, PHONE)).toEqual({ ok: true });
      const got = (await events(who.a)).filter((e) => e.id > since);
      expect(got.map((e) => [e.kind, e.detail, e.linkId, e.client])).toEqual([
        ['render_requested', 'png', s.jobId, 'desktop-safari'], ['render_succeeded', 'png', s.jobId, 'desktop-safari'],
        ['render_requested', 'png', f.jobId, 'phone-safari'], ['render_failed', 'unsupported_codec', f.jobId, 'phone-safari'],
      ]);
      for (const e of got) expect(e).toMatchObject({ targetKind: 'media_project', targetId: p.id });
      expect(JSON.stringify(got)).not.toMatch(/secret|Mozilla|iPhone/); // 사유 원문 · 브라우저 정보 원문은 남지 않는다
      // 두 번째 끝 알림 · 남의 토큰은 아무것도 남기지 않는다
      const after = await last(who.a);
      expect(await rpc('media', 'finishMedia', [s.token, { format: 'png', width: 1080, height: 1920, bytes: 1000 }], who.a)).toMatchObject({ code: 'gone' });
      expect(await rpc('media', 'failMedia', [f.token, 'again'], who.a)).toMatchObject({ code: 'gone' });
      expect(await kinds(who.a, after)).toEqual([]);
      // 0074: 끝남 · 실패는 계정 없이 자료 종류 · 형식 · 걸린 시간 · 코드만. 영상 작업에서 뽑은 정지 화면은 사진
      const flow = await flowSince(flowFrom);
      expect(flow.map((e) => [e.kind, e.material, e.format, e.detail])).toEqual([['export_finished', 'work', 'photo', null], ['export_failed', 'work', 'photo', 'unsupported_codec']]);
      for (const e of flow) { expect(e).toMatchObject({ ownerId: null, targetId: null, linkId: null }); expect(e.elapsedMs).toBeGreaterThanOrEqual(0); }
    });

    it('a failure to record never fails the action', async () => {
      const since = await last(who.a);
      vi.spyOn(db, 'insert').mockImplementation(() => { throw new Error('analytics is down'); });
      const p = await create(who.a, 'Still works');
      expect(p).toMatchObject({ ok: true });
      expect(await rpc('media-project-status', 'archiveMediaProject', [p.id, true], who.a)).toEqual({ ok: true });
      expect(await rpc('media-project-status', 'archiveMediaProject', [p.id, false], who.a)).toEqual({ ok: true });
      const s = await exportImage(who.a, p.id);
      expect(s).toMatchObject({ ok: true });
      expect(await rpc('media', 'finishMedia', [s.token, { format: 'png', width: 1080, height: 1920, bytes: 1000 }], who.a)).toEqual({ ok: true });
      expect((await post({ kind: 'media_opened' }, who.a)).status).toBe(204);
      vi.restoreAllMocks();
      expect(await kinds(who.a, since)).toEqual([]); // 아무것도 남지 않았지만 모두 성공
      expect((await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, s.jobId)))[0]!.status).toBe('ready');
    });
  });

  describe('sent by the browser (POST /api/events)', () => {
    it('choosing material and reaching the first preview are counted without an account or text', async () => {
      const p = await create(who.a, 'Secret title');
      const from = await lastId();
      expect((await post({ kind: 'assets_selected', detail: 'photos' }, who.a)).status).toBe(204);
      expect((await post({ kind: 'assets_selected', detail: 'holiday.jpg' }, who.a)).status).toBe(400);
      expect((await post({ kind: 'preview_ready', target: { kind: 'media_project', id: p.id }, elapsed: 4200 }, who.a)).status).toBe(204);
      // 남의 작업 · 로그인 없음 · 브라우저가 말하는 영상 내보내기는 세지 않는다
      expect((await post({ kind: 'preview_ready', target: { kind: 'media_project', id: p.id }, elapsed: 1 }, who.b)).status).toBe(204);
      expect((await post({ kind: 'assets_selected', detail: 'work' }, null)).status).toBe(204);
      expect((await post({ kind: 'export_finished', target: { kind: 'media_project', id: p.id }, elapsed: 1 }, who.a)).status).toBe(204);
      const flow = await flowSince(from);
      expect(flow.map((e) => [e.kind, e.material, e.format, e.elapsedMs])).toEqual([['assets_selected', 'photos', null, null], ['preview_ready', 'work', 'video', 4200]]);
      for (const e of flow) expect(e).toMatchObject({ ownerId: null, targetId: null, detail: null });
      expect(JSON.stringify(flow)).not.toMatch(/Secret title|holiday/);
    });

    it('opening Media Lab counts once a day per person, and only when signed in', async () => {
      const since = await last(who.b);
      expect((await post({ kind: 'media_opened' }, null)).status).toBe(204);
      expect((await post({ kind: 'media_opened' }, who.b)).status).toBe(204);
      expect((await post({ kind: 'media_opened' }, who.b)).status).toBe(204);
      expect(await kinds(who.b, since)).toEqual([['media_opened', null]]);
    });

    it('an entry click carries where it came from; anything else there is a bad request', async () => {
      const since = await last(who.a);
      for (const detail of ['work_page', 'work_editor', 'hub', 'hub']) expect((await post({ kind: 'media_entry_clicked', detail }, who.a)).status).toBe(204);
      expect((await post({ kind: 'media_entry_clicked', detail: 'newsletter' }, who.a)).status).toBe(400);
      expect((await post({ kind: 'media_entry_clicked' }, who.a)).status).toBe(400);
      expect(await kinds(who.a, since)).toEqual([['media_entry_clicked', 'work_page'], ['media_entry_clicked', 'work_editor'], ['media_entry_clicked', 'hub'], ['media_entry_clicked', 'hub']]);
    });

    it('preview played counts only for my own project, once a day, with the device class', async () => {
      const p = await create(who.a, 'Preview');
      const since = await last(who.a);
      const play = (as: Who | null, id = p.id) => post({ kind: 'preview_played', target: { kind: 'media_project', id } }, as);
      expect((await play(who.a)).status).toBe(204); expect((await play(who.a)).status).toBe(204);
      expect((await play(who.b)).status).toBe(204); // 남의 프로젝트 — 받은 척
      expect((await play(null)).status).toBe(204);
      expect((await play(who.a, '00000000-0000-4000-8000-000000000000')).status).toBe(204);
      expect((await post({ kind: 'preview_played', target: { kind: 'project', id: workId } }, who.a)).status).toBe(400);
      const got = (await events(who.a)).filter((e) => e.id > since);
      expect(got.map((e) => [e.kind, e.targetKind, e.targetId, e.client])).toEqual([['preview_played', 'media_project', p.id, 'desktop-safari']]);
      expect(await kinds(who.b, 0)).not.toContainEqual(['preview_played', null]);
    });

    it('reopening counts only a project made on an earlier day (UTC)', async () => {
      const today = await create(who.a, 'Made today');
      const old = await create(who.a, 'Made last week');
      await db.update(t.mediaProjects).set({ createdAt: new Date(Date.now() - 7 * 86_400_000) }).where(o.eq(t.mediaProjects.id, old.id));
      const since = await last(who.a);
      const reopen = (id: string, as: Who = who.a) => post({ kind: 'project_reopened', target: { kind: 'media_project', id } }, as);
      for (const id of [today.id, old.id, old.id]) expect((await reopen(id)).status).toBe(204);
      expect((await reopen(old.id, who.b)).status).toBe(204);
      expect((await events(who.a)).filter((e) => e.id > since).map((e) => [e.kind, e.targetId])).toEqual([['project_reopened', old.id]]);
    });

    it('server-recorded kinds can’t be sent by the browser', async () => {
      for (const kind of ['media_project_created', 'render_succeeded', 'render_failed', 'asset_imported', 'template_applied', 'media_project_archived', 'media_rendered']) {
        expect((await post({ kind, target: { kind: 'media_project', id: workId } }, who.a)).status, kind).toBe(400);
      }
    });
  });

  describe('Ops › Funnel · Media Lab', () => {
    // 지금 기간 = 2003-03-02 ~ 03-31, 앞 기간 = 2003-01-31 ~ 03-01 (now 2003-03-31, 30일)
    const NOW = new Date('2003-03-31T12:00:00Z');
    type Ev = Partial<typeof import('@lefa/db')['analyticsEvents']['$inferInsert']>;
    let seq = 0;
    const put = (rows: Ev[]) => db.insert(t.analyticsEvents).values(rows.map((r) => ({ kind: 'media_opened' as const, day: '2003-03-10', visitor: `mev${stamp}-${seq++}`, source: 'direct', ...r })));
    const job = async (u: Who, secs: number) => (await db.insert(t.mediaJobs).values({ userId: u.id, kind: 'image', format: 'png', aspect: '9:16', status: 'ready', tokenHash: randomBytes(16).toString('hex'),
      createdAt: new Date('2003-03-10T10:00:00Z'), finishedAt: new Date(Date.parse('2003-03-10T10:00:00Z') + secs * 1000) }).returning())[0]!.id;

    beforeAll(async () => {
      await db.delete(t.analyticsEvents).where(o.and(o.gte(t.analyticsEvents.day, '2003-01-01'), o.lt(t.analyticsEvents.day, '2004-01-01')));
      const A = who.a.id, B = who.b.id, S = who.staff.id;
      const [j1, j2, j3] = [await job(who.a, 10), await job(who.a, 20), await job(who.b, 60)];
      await put([
        // a: 모든 단계 (03-10), b: 열기 · 만들기 · 파일 · 렌더 요청 (미리보기 없음) · 실패, staff: 열기만 (03-11 · 03-12 — 하루 한 번씩 두 날)
        { ownerId: A }, { ownerId: B }, { ownerId: S, day: '2003-03-11' }, { ownerId: S, day: '2003-03-12' },
        { kind: 'media_project_created', ownerId: A }, { kind: 'media_project_created', ownerId: B },
        { kind: 'asset_imported', ownerId: A, detail: 'model' }, { kind: 'asset_imported', ownerId: B, detail: 'image' },
        { kind: 'preview_played', ownerId: A },
        // 렌더: a 요청 2 · 성공 2(10초 · 20초, desktop-chrome), b 요청 2 · 성공 1(60초) · 실패 1 (phone-safari), 예전 이름 media_rendered 1 (작업 없음)
        { kind: 'render_requested', ownerId: A, client: 'desktop-chrome', linkId: j1 }, { kind: 'render_requested', ownerId: A, client: 'desktop-chrome', linkId: j2 },
        { kind: 'render_succeeded', ownerId: A, client: 'desktop-chrome', linkId: j1 }, { kind: 'render_succeeded', ownerId: A, client: 'desktop-chrome', linkId: j2 },
        { kind: 'render_requested', ownerId: B, client: 'phone-safari', linkId: j3 }, { kind: 'render_succeeded', ownerId: B, client: 'phone-safari', linkId: j3 },
        { kind: 'render_requested', ownerId: B, client: 'phone-safari' }, { kind: 'render_failed', ownerId: B, client: 'phone-safari', detail: 'render_oom' },
        { kind: 'media_rendered', ownerId: A, detail: 'mp4', day: '2003-03-20' },
        // 실패 코드: unsupported_codec 5번(이름으로 보인다) · gpu_unavailable 1번(묶인다), desktop-firefox
        ...Array.from({ length: 5 }, () => ({ kind: 'render_failed' as const, ownerId: A, client: 'desktop-firefox' as const, detail: 'unsupported_codec', day: '2003-03-25' })),
        { kind: 'render_failed', ownerId: A, client: 'desktop-firefox', detail: 'gpu_unavailable', day: '2003-03-25' },
        // 그 밖: 들어온 곳 · 다시 열기 · 보관
        { kind: 'media_entry_clicked', ownerId: A, detail: 'work_page' }, { kind: 'media_entry_clicked', ownerId: B, detail: 'hub' }, { kind: 'media_entry_clicked', ownerId: B, detail: 'hub' },
        { kind: 'project_reopened', ownerId: A, targetKind: 'media_project', targetId: crypto.randomUUID() }, { kind: 'media_project_archived', ownerId: B },
        // 앞 기간: a 열기 · 만들기, b 열기
        { ownerId: A, day: '2003-02-10' }, { kind: 'media_project_created', ownerId: A, day: '2003-02-10' }, { ownerId: B, day: '2003-02-11' },
      ]);
    });

    it('counts accounts per step, how many went on from the step before, and the drop-off', async () => {
      const f = await mf.mediaFunnel(an.periodOf(30, NOW), 'week');
      const s = Object.fromEntries(f.steps.map((x) => [x.key, x]));
      expect(f.steps.map((x) => x.key)).toEqual(['opened', 'created', 'imported', 'previewed', 'requested', 'succeeded']);
      expect(s.opened).toMatchObject({ n: 3, prev: 2, rate: null, drop: null });
      expect(s.created).toMatchObject({ n: 2, prev: 1, rate: { n: 66.7, prev: 50 }, drop: 1 });
      expect(s.imported).toMatchObject({ n: 2, prev: 0, rate: { n: 100, prev: 0 }, drop: 0 });
      expect(s.previewed).toMatchObject({ n: 1, rate: { n: 50, prev: null }, drop: 1 });
      // 렌더 요청은 b도 했지만 b는 미리보기를 하지 않았다 — 미리보기에서 이어 간 것은 a뿐
      expect(s.requested).toMatchObject({ n: 2, rate: { n: 100 }, drop: 0 });
      expect(s.succeeded).toMatchObject({ n: 2, rate: { n: 100 }, drop: 0 });
      expect(JSON.stringify(f)).not.toMatch(/NaN|Infinity/);
    });

    it('renders: success rate, median time from request to finish, and legacy media_rendered counted as a success', async () => {
      const { renders } = await mf.mediaFunnel(an.periodOf(30, NOW), 'week');
      expect(renders.requested).toEqual({ n: 4, prev: 0 });
      expect(renders.succeeded).toEqual({ n: 4, prev: 0 }); // 3 + media_rendered 1
      expect(renders.failed).toEqual({ n: 7, prev: 0 });
      expect(renders.successRate).toEqual({ n: 36.4, prev: null });
      expect(renders.medianSeconds).toEqual({ n: 20, prev: null });
    });

    it('failure codes and device classes under 5 are grouped, never named', async () => {
      const { failures, clients } = await mf.mediaFunnel(an.periodOf(30, NOW), 'week');
      expect(failures.rows).toEqual([{ code: 'UNSUPPORTED_CODEC', n: 5 }]);
      expect(failures.other).toEqual({ code: null, n: 2, count: 2 });
      // desktop-firefox 6 (실패만) — 이름으로, desktop-chrome 4 · phone-safari 4는 묶인다
      expect(clients.rows).toEqual([{ key: 'desktop-firefox', n: 6, requested: 0, succeeded: 0, failed: 6, successRate: 0, medianSeconds: null, topFailure: 'UNSUPPORTED_CODEC' }]);
      expect(clients.other).toMatchObject({ count: 2, requested: 4, succeeded: 3, failed: 1, n: 8, successRate: 75, medianSeconds: null, topFailure: null });
      expect(JSON.stringify({ failures, clients })).not.toMatch(/GPU_UNAVAILABLE|RENDER_OOM|phone-safari|desktop-chrome/);
    });

    it('per day and per week, entries, reopened accounts and archived projects', async () => {
      const byDay = (await mf.mediaFunnel(an.periodOf(30, NOW), 'day')).series;
      expect(byDay.by).toBe('day');
      expect(byDay.rows.find((r) => r.start === '2003-03-10')).toMatchObject({ opened: 2, created: 2, imported: 2, previewed: 1, requested: 2, succeeded: 2 });
      expect(byDay.rows.find((r) => r.start === '2003-03-11')).toMatchObject({ opened: 1, created: 0 });
      expect(byDay.rows.some((r) => r.start < '2003-03-02')).toBe(false); // 지금 기간만
      const byWeek = await mf.mediaFunnel(an.periodOf(30, NOW), 'week');
      expect(byWeek.series.rows.find((r) => r.start === '2003-03-10')).toMatchObject({ opened: 3, created: 2 }); // 03-10은 월요일 — 그 주에 03-11 · 03-12도
      expect(byWeek.entries).toEqual({ workPage: { n: 1, prev: 0 }, workEditor: { n: 0, prev: 0 }, hub: { n: 2, prev: 0 } });
      expect(byWeek.reopened).toEqual({ n: 1, prev: 0 }); expect(byWeek.archived).toEqual({ n: 1, prev: 0 });
      expect(byWeek.empty).toBe(false);
      const none = await mf.mediaFunnel(an.periodOf(90, new Date('1991-06-01T00:00:00Z')), 'week');
      expect(none.empty).toBe(true);
      expect(none.steps.map((x) => [x.n, x.prev])).toEqual(Array.from({ length: 6 }, () => [0, 0]));
      expect(none.renders).toMatchObject({ successRate: { n: null, prev: null }, medianSeconds: { n: null, prev: null } });
      expect(JSON.stringify(none)).not.toMatch(/NaN|Infinity/);
    });

    it('the loader is staff only and gives back totals, never accounts or visitor keys', async () => {
      expect(await load('ops-funnel', '/ops/funnel', {}, null)).toEqual({ notFound: true });
      expect(await load('ops-funnel', '/ops/funnel', {}, who.a)).toEqual({ notFound: true });
      const before = (await load('ops-funnel', '/ops/funnel', {}, who.staff, { days: '7' })).data;
      expect(before.media.series.by).toBe('day');
      expect((await load('ops-funnel', '/ops/funnel', {}, who.staff, { days: '30' })).data.media.series.by).toBe('week');
      expect((await load('ops-funnel', '/ops/funnel', {}, who.staff, { days: '30', by: 'day' })).data.media.series.by).toBe('day');
      const today = new Date().toISOString().slice(0, 10);
      await put([{ ownerId: who.staff.id, day: today, visitor: `mev${stamp}-today` }]);
      const after = (await load('ops-funnel', '/ops/funnel', {}, who.staff, { days: '7' })).data;
      const opened = (d: typeof after) => d.media.steps.find((s: { key: string }) => s.key === 'opened').n;
      expect(opened(after) - opened(before)).toBe(1);
      expect(after.steps.map((s: { key: string }) => s.key)).toEqual(['landing', 'signups', 'firstWork', 'shared']); // 사이트 퍼널은 그대로
      const json = JSON.stringify(after);
      for (const w of Object.values(who)) expect(json).not.toContain(w.id);
      expect(json).not.toMatch(new RegExp(`mev${stamp}-`));
      await db.delete(t.analyticsEvents).where(o.eq(t.analyticsEvents.visitor, `mev${stamp}-today`));
    });
  });
});
