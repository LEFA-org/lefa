// Media Lab v2 · slice 1 프로젝트 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-projects · /api/load):
// 내 작품으로 만들기(모델 버전 고정 · 작품은 그대로) · 남의 작품(공개된 것도) 거절 · 비공개 작품은 비공개로 · 두 계정의 목록이 섞이지 않음 ·
// 남의 프로젝트는 404 · 복제 · 지우기(만드는 중이면 거절, 올린 파일 정리) · 수정 충돌(REVISION_CONFLICT) · 사진으로 만들기(파일 머리 확인) · 플래그가 꺼지면 404 · 계정 삭제
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe.skipIf(!url)('media lab v2 projects', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  const work: Record<'aPublic' | 'aPrivate' | 'aDraft' | 'aConverting' | 'aPhotosOnly' | 'bPublic', string> = {} as never;
  const rev: Record<string, string> = {};
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${stamp % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/media-projects/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const create = async (as: Who, extra: Record<string, unknown>) => (await rpc('createMediaProject', [{ source: 'work', aspect: '9:16', duration: 20, title: 'Reel', ...extra }], as)).data;
  const rowOf = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0];

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mp-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mp-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MP ${name}`, handle: `mp_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (ownerId: string, name: string, o2: { status?: 'draft' | 'published'; visibility?: 'public' | 'private'; model?: 'ready' | 'converting' | null } = {}) => {
      const status = o2.status ?? 'published';
      const [p] = await db.insert(t.projects).values({ ownerId, title: `MP ${name} ${stamp}`, slug: `mp-${name}-${stamp}`, status, visibility: o2.visibility ?? 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: status === 'published' ? new Date() : null }).returning();
      const model = o2.model === undefined ? 'ready' : o2.model;
      if (model) {
        const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: model,
          packageKey: model === 'ready' ? `packages/${p!.id}/1` : null, partCount: model === 'ready' ? 61 : null, progress: model === 'converting' ? { stage: 'convert', pct: 40, at: new Date().toISOString() } : null,
          capabilities: model === 'ready' ? { view3d: true, partSelection: true, poses: false, steps: false } : null,
          unmatched: model === 'ready' ? { undrawn: 3, undrawnIds: ['1', '2', '3'], skipped: [{ designation: '970c00', count: 3 }] } : null }).returning();
        if (model === 'ready') await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
        rev[name] = r!.id;
      }
      return p!.id;
    };
    work.aPublic = await mk(who.a.id, 'a-public');
    work.aPrivate = await mk(who.a.id, 'a-private', { visibility: 'private' });
    work.aDraft = await mk(who.a.id, 'a-draft', { status: 'draft' });
    work.aConverting = await mk(who.a.id, 'a-converting', { model: 'converting' });
    work.aPhotosOnly = await mk(who.a.id, 'a-photos', { model: null });
    work.bPublic = await mk(who.b.id, 'b-public');
    // 사진 한 장이 있는 작품 (사진만)
    const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/mp-${stamp}.png`, mime: 'image/png', bytes: PNG.length, width: 1, height: 1 }).returning();
    await db.insert(t.projectMedia).values({ projectId: work.aPhotosOnly, mediaId: m!.id, position: 0 });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  describe('flag on', () => {
    beforeAll(() => { process.env.MEDIA_LAB_V2 = '1'; });

    it('makes a project from my own work: model version pinned, private, the work is not changed', async () => {
      const before = (await db.select().from(t.projects).where(o.eq(t.projects.id, work.aPublic)))[0]!;
      const r = await create(who.a, { workId: work.aPublic, title: '  Elephant ·   Reel ' });
      expect(r).toMatchObject({ ok: true, warnings: [] });
      const p = await rowOf(r.id);
      expect(p).toMatchObject({ ownerId: who.a.id, title: 'Elephant · Reel', status: 'draft', visibility: 'private', aspect: '9:16', durationS: 20, template: 'cinematic_assembly', sourceKind: 'work', workId: work.aPublic, modelRevisionId: rev['a-public'], revision: 1 }); // 모델이 있는 작품에서 템플릿을 고르지 않으면 Cinematic Assembly
      const after = (await db.select().from(t.projects).where(o.eq(t.projects.id, work.aPublic)))[0]!;
      expect(after.updatedAt).toEqual(before.updatedAt); expect(after.currentRevisionId).toBe(before.currentRevisionId);
      // 개요 · 파일 확인: 고정한 버전의 실제 상태와 경고 (그려지지 않는 부품 3개, 조립 단계 없음)
      const d = await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, who.a);
      expect(d.data.project.model).toMatchObject({ revisionId: rev['a-public'], version: 1, state: 'ready', parts: 61, steps: false, unmatched: { undrawn: 3 } });
      expect(d.data.works.map((w: { id: string }) => w.id)).toEqual(expect.arrayContaining([work.aPublic, work.aPrivate]));
      expect(d.data.works.map((w: { id: string }) => w.id)).not.toContain(work.bPublic);
    });

    it('without a chosen template: a work with a 3D model starts as Cinematic Assembly, a photos-only work stays Cinematic Showcase, and a chosen template always wins', async () => {
      const photos = await create(who.a, { workId: work.aPhotosOnly });
      expect(photos).toMatchObject({ ok: true });
      expect(await rowOf(photos.id)).toMatchObject({ template: 'cinematic_reveal', modelRevisionId: null });
      const asked = await create(who.a, { workId: work.aPublic, template: 'cinematic_reveal' });
      expect(await rowOf(asked.id)).toMatchObject({ template: 'cinematic_reveal' });
      const modelled = await create(who.a, { workId: work.aPublic });
      expect(await rowOf(modelled.id)).toMatchObject({ template: 'cinematic_assembly' });
      // 옛 클라이언트가 보내는 목적(instructions)도 Cinematic Assembly로
      const legacy = await create(who.a, { workId: work.aPublic, purpose: 'instructions' });
      expect(await rowOf(legacy.id)).toMatchObject({ template: 'cinematic_assembly' });
    });

    it('refuses a work I don’t own, even a public one', async () => {
      const r = await create(who.a, { workId: work.bPublic });
      expect(r).toMatchObject({ code: 'NOT_FOUND' });
      expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.workId, work.bPublic))).toHaveLength(0);
      // 남의 작품에 연결하는 것도 안 된다
      const mine = await create(who.a, { workId: work.aPublic });
      expect((await rpc('linkMediaProjectWork', [mine.id, work.bPublic, 1], who.a)).data).toMatchObject({ code: 'NOT_FOUND' });
      expect((await rowOf(mine.id))!.workId).toBe(work.aPublic);
    });

    it('a project from a private or draft work stays private, and nobody else can open it', async () => {
      for (const w of [work.aPrivate, work.aDraft]) {
        const r = await create(who.a, { workId: w, title: 'Secret' });
        expect((await rowOf(r.id))!.visibility).toBe('private');
        // B: 개요 · 확인 화면 모두 404 (있는지도 드러나지 않는다), 액션도 NOT_FOUND
        expect((await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, who.b)).notFound).toBe(true);
        expect((await load('studio-media-project-check', `/studio/media/projects/${r.id}/check`, { id: r.id }, who.b)).notFound).toBe(true);
        for (const [fn, args] of [['renameMediaProject', [r.id, 'Mine now', 1]], ['duplicateMediaProject', [r.id]], ['deleteMediaProject', [r.id]], ['linkMediaProjectWork', [r.id, null, 1]]] as const) {
          expect((await rpc(fn, [...args], who.b)).data).toMatchObject({ code: 'NOT_FOUND' });
        }
        const bList = await load('studio-media', '/studio/media', {}, who.b);
        expect(bList.data.projects.map((p: { id: string }) => p.id)).not.toContain(r.id);
        expect(JSON.stringify(bList.data)).not.toContain(w);
        // 로그인하지 않은 사람은 로그인으로
        expect((await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, null)).notFound).toBeUndefined();
        expect((await rowOf(r.id))!.title).toBe('Secret');
      }
    });

    it('keeps the two accounts’ lists apart; search, sort and status filter', async () => {
      const a1 = await create(who.a, { workId: work.aPublic, title: `Zebra ${stamp}` });
      const a2 = await create(who.a, { workId: work.aPublic, title: `Apple ${stamp}` });
      const b1 = await create(who.b, { workId: work.bPublic, title: `B only ${stamp}` });
      const ids = async (as: Who, sp: Record<string, string> = {}) => (await load('studio-media', '/studio/media', {}, as, sp)).data.projects.map((p: { id: string }) => p.id) as string[];
      const aIds = await ids(who.a);
      expect(aIds).toEqual(expect.arrayContaining([a1.id, a2.id])); expect(aIds).not.toContain(b1.id);
      expect(await ids(who.b)).toEqual([b1.id]);
      expect(aIds.indexOf(a2.id)).toBeLessThan(aIds.indexOf(a1.id)); // 마지막 수정 순
      expect(await ids(who.a, { q: `apple ${stamp}` })).toEqual([a2.id]);
      expect(await ids(who.a, { q: '%' })).toEqual([]); // 와일드카드는 글자 그대로
      const byName = await ids(who.a, { q: String(stamp), sort: 'name' });
      expect(byName).toEqual([a2.id, a1.id]);
      expect(await ids(who.a, { status: 'archived' })).toEqual([]);
      const d = await load('studio-media', '/studio/media', {}, who.a, { tab: 'exports' });
      expect(d.data).toMatchObject({ v2: true, tab: 'exports' }); expect(Array.isArray(d.data.jobs)).toBe(true);
    });

    it('duplicates with the same files and a new name; the copy starts at revision 1', async () => {
      const r = await create(who.a, { workId: work.aPhotosOnly, title: 'Desk photos', template: 'satisfying_build', aspect: '1:1', duration: 10 });
      const d = (await rpc('duplicateMediaProject', [r.id], who.a)).data;
      expect(d).toMatchObject({ ok: true }); expect(d.id).not.toBe(r.id);
      const c = await rowOf(d.id);
      expect(c).toMatchObject({ title: 'Desk photos (copy)', aspect: '1:1', durationS: 10, template: 'cinematic_reveal', workId: work.aPhotosOnly, revision: 1, status: 'draft' }); // 옛 slug는 쇼케이스로 (템플릿 통합 A)
      const assets = (id: string) => db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id));
      expect((await assets(d.id)).map((a) => a.mediaId)).toEqual((await assets(r.id)).map((a) => a.mediaId));
      expect((await assets(r.id))[0]).toMatchObject({ kind: 'image', status: 'ready' });
    });

    it('caps projects per person (create, duplicate, keep mine as a copy) and limits copies per hour', async () => {
      const { PROJECTS_MAX } = await import('../src/lib/media-project-config');
      const { LIMITS, resetLimits } = await import('../src/lib/limits');
      const person = async (name: string): Promise<Who> => {
        const [u] = await db.insert(t.users).values({ email: `mp-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
        await db.insert(t.profiles).values({ userId: u!.id, displayName: `MP ${name}`, handle: `mp_${name}_${stamp}`.slice(0, 30) });
        const cookie = randomBytes(24).toString('base64url');
        await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
        return { id: u!.id, cookie };
      };
      const fill = (ownerId: string, n: number) => db.insert(t.mediaProjects).values(Array.from({ length: n }, (_, i) => ({ ownerId, title: `Filler ${i}`, aspect: '9:16' as const, durationS: 20, template: 'cinematic_reveal', sourceKind: 'photos' as const })));
      const { loadProjectSnapshot } = await import('../src/lib/media-project-save');
      const keepCopy = async (id: string, as: Who) => {
        const snap = (await loadProjectSnapshot(as.id, id))!.snapshot;
        const res = await web('/api/rpc/media-project-save/saveMediaProjectAsCopy', as, { method: 'POST', body: wire.encode([id, snap]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
        return wire.decode<{ data?: any }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
      };
      // 사진 한 장이 있는 내 작품 (만들기 · 복제로 저장에 쓸 진짜 프로젝트를 만든다)
      const workOf = async (u: Who, name: string) => {
        const [w] = await db.insert(t.projects).values({ ownerId: u.id, title: `MP ${name} ${stamp}`, slug: `mp-${name}-${stamp}`, status: 'draft', visibility: 'private', permissions: t.DEFAULT_PERMISSIONS }).returning();
        const [m] = await db.insert(t.media).values({ ownerId: u.id, kind: 'image', storageKey: `media/${u.id}/${name}-${stamp}.png`, mime: 'image/png', bytes: PNG.length, width: 1, height: 1 }).returning();
        await db.insert(t.projectMedia).values({ projectId: w!.id, mediaId: m!.id, position: 0 });
        return w!.id;
      };
      const full = { error: 'You’ve reached the limit of {n} projects. Delete one to make a new one.', code: 'LIMIT' };

      // 한도 하나 앞까지 채워 둔다 → 하나는 만들어지고, 그다음부터 만들기 · 복제 · 복제로 저장이 막힌다
      const c = await person('cap');
      await fill(c.id, PROJECTS_MAX - 1);
      const cWork = await workOf(c, 'cap-work');
      const made = await create(c, { workId: cWork });
      expect(made).toMatchObject({ ok: true });
      expect(await create(c, { workId: cWork })).toEqual(full);
      expect((await rpc('duplicateMediaProject', [made.id], c)).data).toEqual(full);
      expect(await keepCopy(made.id, c)).toEqual({ ok: false, code: 'limit', error: full.error });
      const count = async (u: Who) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, u.id))).length;
      expect(await count(c)).toBe(PROJECTS_MAX);
      // 내 Media 목록도 한도만큼 (넘게 가진 사람이 있어도 — 한도 전에 만든 것)
      await fill(c.id, 1);
      const list = (await load('studio-media', '/studio/media', {}, c)).data;
      expect(list.projects).toHaveLength(PROJECTS_MAX); expect(list.total).toBe(PROJECTS_MAX + 1);
      // 둘을 지우면 다시 만들 수 있다
      for (const p of list.projects.slice(-2)) expect((await rpc('deleteMediaProject', [p.id], c)).data).toEqual({ ok: true });
      expect(await create(c, { workId: cWork })).toMatchObject({ ok: true });

      // 복제 · 복제로 저장은 한 사람이 한 시간에 LIMITS.mediaCopiesPerUser번까지 (같은 키를 함께 센다)
      const [per] = LIMITS.mediaCopiesPerUser;
      const d = await person('copies');
      const first = await create(d, { workId: await workOf(d, 'copies-work') });
      for (let i = 0; i < per - 1; i++) expect((await rpc('duplicateMediaProject', [first.id], d)).data).toMatchObject({ ok: true });
      expect(await keepCopy(first.id, d)).toMatchObject({ ok: true });
      expect((await rpc('duplicateMediaProject', [first.id], d)).data).toEqual({ error: 'You’re doing that too often — wait a little and try again.', code: 'RATE_LIMITED' });
      expect(await keepCopy(first.id, d)).toEqual({ ok: false, code: 'rate_limited', error: 'You’re doing that too often — wait a little and try again.' });
      expect(await count(d)).toBe(per + 1);
      await resetLimits(`media-copy:${d.id}`);
      expect((await rpc('duplicateMediaProject', [first.id], d)).data).toMatchObject({ ok: true });
    });

    it('rename and link check the revision: a stale one gets REVISION_CONFLICT and nothing is overwritten', async () => {
      const r = await create(who.a, { workId: work.aPublic, title: 'First' });
      expect((await rpc('renameMediaProject', [r.id, 'Second', 1], who.a)).data).toEqual({ ok: true, revision: 2 });
      const stale = (await rpc('renameMediaProject', [r.id, 'From the other tab', 1], who.a)).data;
      expect(stale).toMatchObject({ code: 'REVISION_CONFLICT', revision: 2 });
      expect(await rowOf(r.id)).toMatchObject({ title: 'Second', revision: 2 });
      expect((await rpc('linkMediaProjectWork', [r.id, null, 1], who.a)).data).toMatchObject({ code: 'REVISION_CONFLICT' });
      expect((await rpc('linkMediaProjectWork', [r.id, null, 2], who.a)).data).toEqual({ ok: true, revision: 3 });
      expect(await rowOf(r.id)).toMatchObject({ workId: null, modelRevisionId: rev['a-public'] }); // 풀어도 고정한 모델은 남는다
      expect((await rpc('renameMediaProject', [r.id, '   ', 3], who.a)).data).toMatchObject({ code: 'BAD_INPUT' });
    });

    it('deletes after confirmation, but not while an export of it is running', async () => {
      const r = await create(who.a, { workId: work.aPublic });
      const job = (await (await web('/api/rpc/media/startMedia', who.a, { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' },
        body: wire.encode([{ projectId: work.aPublic, kind: 'image', aspect: '9:16', format: 'png', settings: {}, mediaProjectId: r.id }]) })).text());
      const s = wire.decode<{ data: { ok: true; jobId: string; token: string } }>(job).data;
      expect(s).toMatchObject({ ok: true });
      const list = await load('studio-media', '/studio/media', {}, who.a);
      expect(list.data.projects.find((p: { id: string }) => p.id === r.id).running).toMatchObject({ jobId: s.jobId, progress: 0 });
      expect((await rpc('deleteMediaProject', [r.id], who.a)).data).toMatchObject({ code: 'BUSY' });
      await db.update(t.mediaJobs).set({ status: 'ready', finishedAt: new Date() }).where(o.eq(t.mediaJobs.id, s.jobId));
      const ov = await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, who.a);
      expect(ov.data.project.exports.map((e: { id: string }) => e.id)).toEqual([s.jobId]);
      expect((await rpc('deleteMediaProject', [r.id], who.a)).data).toEqual({ ok: true });
      expect(await rowOf(r.id)).toBeUndefined();
      // 작업 기록(이번 달 사용량)은 남고 프로젝트만 떨어진다, 작품은 그대로
      expect((await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, s.jobId)))[0]).toMatchObject({ mediaProjectId: null, status: 'ready' });
      expect(await db.select().from(t.projects).where(o.eq(t.projects.id, work.aPublic))).toHaveLength(1);
      // 남의 작품에 연결된 프로젝트로는 시작할 수 없다
      const other = await create(who.a, { workId: work.aDraft });
      const bad = wire.decode<{ data: { code: string } }>(await (await web('/api/rpc/media/startMedia', who.a, { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' },
        body: wire.encode([{ projectId: work.aPublic, kind: 'image', aspect: '9:16', format: 'png', settings: {}, mediaProjectId: other.id }]) })).text()).data;
      expect(bad).toMatchObject({ code: 'not_found' });
    });

    it('photos and videos: checks the real file type, keeps a failed file with its reason, cleans up uploads on delete', async () => {
      const send = async (files: File[]) => {
        const body = new FormData();
        body.set('__args', wire.encode([{ source: 'photos', aspect: '4:5', duration: 20, title: 'Desk photos' }, { __form: 0 }]));
        for (const f of files) body.append('__0:files', f);
        return wire.decode<{ data: any }>(await (await web('/api/rpc/media-projects/createMediaProject', who.a, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
      };
      const none = await send([new File([Buffer.from('not an image')], 'fake.png', { type: 'image/png' })]);
      expect(none).toMatchObject({ code: 'INVALID_FORMAT' });
      const r = await send([new File([PNG], 'desk.png', { type: 'image/png' }), new File([Buffer.from('nope')], 'clip.mp4', { type: 'video/mp4' })]);
      expect(r).toMatchObject({ ok: true }); expect(r.warnings).toHaveLength(1);
      const p = await rowOf(r.id);
      expect(p).toMatchObject({ sourceKind: 'photos', workId: null, modelRevisionId: null, visibility: 'private' });
      const ck = await load('studio-media-project-check', `/studio/media/projects/${r.id}/check`, { id: r.id }, who.a);
      expect(ck.data.project.model).toBeNull();
      expect(ck.data.project.assets.map((a: { name: string; status: string }) => [a.name, a.status])).toEqual([['desk.png', 'ready'], ['clip.mp4', 'failed']]);
      const mediaId = ck.data.project.assets[0].url ? (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, r.id)))[0]!.mediaId! : '';
      expect(ck.data.project.cover).toMatch(/\/files\/media\//);
      // 복제본이 쓰는 동안은 파일을 남기고, 마지막 프로젝트를 지우면 파일도 지운다
      const copy = (await rpc('duplicateMediaProject', [r.id], who.a)).data;
      await rpc('deleteMediaProject', [r.id], who.a);
      expect(await db.select().from(t.media).where(o.eq(t.media.id, mediaId))).toHaveLength(1);
      await rpc('deleteMediaProject', [copy.id], who.a);
      expect(await db.select().from(t.media).where(o.eq(t.media.id, mediaId))).toHaveLength(0);
      // 올리기 횟수 한도 (모델 버전 · 완성 기록 사진과 같은 upload:<사람> 한도): 다 쓰면 파일을 받지 않는다
      const { LIMITS, SLOW_DOWN } = await import('../src/lib/limits');
      const [max] = LIMITS.uploadsPerUser;
      await db.insert(t.rateHits).values(Array.from({ length: max }, () => ({ key: `upload:${who.a.id}` })));
      const before = (await db.select().from(t.media).where(o.eq(t.media.ownerId, who.a.id))).length;
      expect(await send([new File([PNG], 'again.png', { type: 'image/png' })])).toEqual({ error: SLOW_DOWN, code: 'BAD_INPUT' });
      expect(await db.select().from(t.media).where(o.eq(t.media.ownerId, who.a.id))).toHaveLength(before);
      await db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload:${who.a.id}`));
    });

    it('image projects (0065): kind is stored, an image has a fixed 3 s length and no template, a copy keeps its kind, only the owner sees it', async () => {
      const { STILL_SECONDS } = await import('../src/lib/media-project-config');
      // 종류가 없으면 video (옛 클라이언트), 모르는 종류는 거절
      const v = await create(who.a, { workId: work.aPublic });
      expect(await rowOf(v.id)).toMatchObject({ kind: 'video', durationS: 20, template: 'cinematic_assembly', mode: 'quick' });
      expect(await create(who.a, { workId: work.aPublic, kind: 'carousel' })).toMatchObject({ code: 'BAD_INPUT' });
      // 이미지: 길이를 보내지 않는다 · 보내도 쓰지 않는다 · 템플릿은 blank · 편집기는 Quick · 모델이 담긴다
      const r = await create(who.a, { workId: work.aPublic, kind: 'image', aspect: '4:5', duration: undefined, template: 'hero_reveal', title: 'Elephant · Image' });
      expect(r).toMatchObject({ ok: true });
      expect(await rowOf(r.id)).toMatchObject({ ownerId: who.a.id, kind: 'image', aspect: '4:5', durationS: STILL_SECONDS, template: 'blank', mode: 'quick', status: 'draft', visibility: 'private', modelRevisionId: rev['a-public'] });
      const withLength = await create(who.a, { workId: work.aPublic, kind: 'image', aspect: '1:1', duration: 30, title: 'Ignored length' });
      expect(await rowOf(withLength.id)).toMatchObject({ kind: 'image', durationS: STILL_SECONDS });
      // 사진만 있는 작품: 사진 한 장 (동영상 · 여러 장은 담지 않는다)
      const ph = await create(who.a, { workId: work.aPhotosOnly, kind: 'image', title: 'Desk image' });
      const assets = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, ph.id));
      expect(assets.map((a) => [a.kind, a.status])).toEqual([['image', 'ready']]);
      // 목록 카드 · 개요가 kind를 준다
      const list = await load('studio-media', '/studio/media', {}, who.a, { q: 'Elephant · Image' });
      expect(list.data.projects.map((p: { id: string; kind: string }) => [p.id, p.kind])).toEqual([[r.id, 'image']]);
      expect((await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, who.a)).data.project.kind).toBe('image');
      // 복제하면 kind도 (안 그러면 이미지 복제본이 영상이 된다)
      const d = (await rpc('duplicateMediaProject', [r.id], who.a)).data;
      expect(await rowOf(d.id)).toMatchObject({ kind: 'image', durationS: STILL_SECONDS, template: 'blank', mode: 'quick' });
      // 주인만: 남의 이미지 프로젝트는 없는 것과 같다
      expect((await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, who.b)).notFound).toBe(true);
      expect((await rpc('duplicateMediaProject', [r.id], who.b)).data).toMatchObject({ code: 'NOT_FOUND' });
      // 남의 작품으로는 이미지도 만들 수 없다
      expect(await create(who.a, { workId: work.bPublic, kind: 'image' })).toMatchObject({ code: 'NOT_FOUND' });
    });

    it('an image starts from exactly one photo: videos, music and several photos are refused, one photo works', async () => {
      const send = async (files: File[], extra: Record<string, unknown> = {}) => {
        const body = new FormData();
        body.set('__args', wire.encode([{ source: 'photos', kind: 'image', aspect: '4:5', title: 'One photo', ...extra }, { __form: 0 }]));
        for (const f of files) body.append('__0:files', f);
        return wire.decode<{ data: any }>(await (await web('/api/rpc/media-projects/createMediaProject', who.a, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
      };
      const png = (n: string) => new File([PNG], n, { type: 'image/png' });
      const before = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.a.id))).length;
      expect(await send([])).toMatchObject({ code: 'BAD_INPUT' });
      expect(await send([png('a.png'), png('b.png')])).toMatchObject({ code: 'BAD_INPUT' });
      expect(await send([png('a.png'), new File([Buffer.from('x')], 'clip.mp4', { type: 'video/mp4' })])).toMatchObject({ code: 'BAD_INPUT' });
      expect(await send([png('a.png'), new File([Buffer.from('x')], 'song.mp3', { type: 'audio/mpeg' })])).toMatchObject({ code: 'BAD_INPUT' });
      expect((await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.a.id))).length).toBe(before); // 하나도 만들지 않았다
      const ok = await send([png('desk.png')]);
      expect(ok).toMatchObject({ ok: true, warnings: [] });
      expect(await rowOf(ok.id)).toMatchObject({ kind: 'image', sourceKind: 'photos', template: 'blank', mode: 'quick' });
      expect((await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, ok.id))).map((a) => [a.kind, a.name, a.status])).toEqual([['image', 'desk.png', 'ready']]);
      // 영상으로 여러 장 · 동영상은 그대로
      expect(await send([png('a.png'), png('b.png')], { kind: 'video', duration: 10 })).toMatchObject({ ok: true });
    });

    it('a work still converting gives a converting check; refuses bad input', async () => {
      const r = await create(who.a, { workId: work.aConverting });
      const ck = await load('studio-media-project-check', `/studio/media/projects/${r.id}/check`, { id: r.id }, who.a);
      expect(ck.data.project.model).toMatchObject({ state: 'converting', pct: 40, parts: null, unmatched: null, steps: null });
      expect(await create(who.a, { workId: work.aPublic, aspect: '3:2' })).toMatchObject({ code: 'BAD_INPUT' });
      expect(await create(who.a, { workId: work.aPublic, duration: 99 })).toMatchObject({ code: 'BAD_INPUT' });
      expect(await create(who.a, { source: 'upload' })).toMatchObject({ code: 'BAD_INPUT' });
      expect(await create(who.a, { workId: 'x' })).toMatchObject({ code: 'BAD_INPUT' });
      expect((await rpc('createMediaProject', [{ source: 'work', workId: work.aPublic, aspect: '9:16', duration: 20, title: 'x' }], null)).data).toMatchObject({ code: 'NOT_FOUND' });
    });

    it('account deletion removes the projects and their file lists', async () => {
      const [w] = await db.insert(t.projects).values({ ownerId: who.gone.id, title: 'Gone', slug: `mp-gone-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
      await db.insert(t.media).values({ ownerId: who.gone.id, kind: 'image', storageKey: `media/${who.gone.id}/g-${stamp}.png`, mime: 'image/png', bytes: 1 }).returning()
        .then(([m]) => db.insert(t.projectMedia).values({ projectId: w!.id, mediaId: m!.id, position: 0 }));
      const r = await create(who.gone, { workId: w!.id });
      expect(r).toMatchObject({ ok: true });
      const { deleteAccount } = await import('../src/lib/account-delete');
      expect(await deleteAccount(who.gone.id)).toMatchObject({ ok: true });
      expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.gone.id))).toHaveLength(0);
      expect(await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, r.id))).toHaveLength(0);
    });
  });

  describe('flag off', () => {
    it('the new routes and actions 404, /studio/media and /studio/media/new stay as they were', async () => {
      vi.stubEnv('MEDIA_LAB_V2', '');
      const id = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.a.id)))[0]!.id;
      expect((await load('studio-media-project', `/studio/media/projects/${id}`, { id }, who.a)).notFound).toBe(true);
      expect((await load('studio-media-project-check', `/studio/media/projects/${id}/check`, { id }, who.a)).notFound).toBe(true);
      const r = await rpc('createMediaProject', [{ source: 'work', workId: work.aPublic, aspect: '9:16', duration: 20, title: 'x' }], who.a);
      expect(r.notFound).toBe(true); expect(r.status).toBe(404);
      const list = await load('studio-media', '/studio/media', {}, who.a);
      expect(list.data.v2).toBe(false); expect(list.data.projects).toBeUndefined();
      expect((await load('studio-media-new', '/studio/media/new', {}, who.a)).data.mode).toBe('pick');
      expect((await load('root', '/', {}, who.a)).data.mediaV2).toBe(false);
      vi.stubEnv('MEDIA_LAB_V2', '1');
      expect((await load('studio-media-new', '/studio/media/new', {}, who.a)).data.mode).toBe('wizard');
      expect((await load('root', '/', {}, who.a)).data.mediaV2).toBe(true);
    });
  });

  describe('MEDIA_LAB=0 (whole Media Lab off)', () => {
    it('every Media screen and action is a 404, the root says so, ops-media and the other flag stay', async () => {
      vi.stubEnv('MEDIA_LAB', '0'); vi.stubEnv('MEDIA_LAB_V2', '1');
      try {
        for (const [name, path] of [['tools-media', '/tools/media'], ['tools-media-try', '/tools/media/try'], ['studio-media', '/studio/media'], ['studio-media-new', '/studio/media/new']] as const) {
          expect((await load(name, path, {}, who.a)).notFound, name).toBe(true);
        }
        const r = await rpc('createMediaProject', [{ source: 'work', workId: work.aPublic, aspect: '9:16', duration: 20, title: 'x' }], who.a);
        expect(r.notFound).toBe(true); expect(r.status).toBe(404);
        expect((await rpc('startMedia', [{}], who.a)).notFound).toBe(true); // 예전 Media Lab 액션(media)도 없다
        const root = (await load('root', '/', {}, who.a)).data;
        expect(root.mediaLab).toBe(false); expect(root.mediaV2).toBe(false); // MEDIA_LAB_V2=1이어도 꺼진다
      } finally { vi.unstubAllEnvs(); vi.stubEnv('MEDIA_LAB_V2', '1'); }
      expect((await load('root', '/', {}, who.a)).data.mediaLab).toBe(true); // 기본은 켜짐
      expect((await load('studio-media', '/studio/media', {}, who.a)).notFound).toBeUndefined();
    });
  });
});
