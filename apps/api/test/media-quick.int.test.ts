// Media Lab v2 · Quick Create 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/load/studio-media-project-quick · /api/rpc/media-project-save):
// 처음 열면 템플릿에서 만든 스냅샷(내 작품 이름 · 내 이름 · 모델 파일 id) · 저장(revision) · 템플릿 바꾸기를 저장하고 다시 열면 그대로 ·
// 오래된 revision은 덮어쓰지 않고 지금 것을 돌려준다 · 이름 바꾸기가 끼어도 충돌 판단은 내용으로 · 남의 프로젝트 404 · 잘못된 스냅샷 거절 · 복제본 · 플래그가 꺼지면 404
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afterSave, setWork } from '../src/lib/media-quick';
import { CAS_CONFIG } from '../src/lib/media-cinematic-assembly-config';
import { applyTemplate, commit, createHistory, type ProjectSnapshot } from '../src/lib/media-scene';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab v2 quick create', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = ''; let revId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-quick?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/quick` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const loadEdit = async (id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-edit?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/edit` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  // Quick의 열기 · 저장 · 충돌을 보는 파일이라 템플릿을 Cinematic Showcase로 고정한다 (모델이 있는 작품의 기본 Cinematic Assembly는 길이를 모델이 정한다 — 기본값은 아래 한 테스트와 media-projects.int가 본다)
  const create = async (as: Who, template = 'cinematic_reveal') => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: 'Quick reel', ...(template ? { template } : {}) }], as)).data as { id: string };
  const save = (id: string, s: unknown, rev: number, as: Who = who.a) => rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, rev], as);

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mq-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mq-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MQ ${name}`, handle: `mq_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Steam Elephant ${stamp}`, slug: `mq-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 812, capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id; revId = r!.id;
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  describe('flag on', () => {
    beforeAll(() => { process.env.MEDIA_LAB_V2 = '1'; });

    it('opens a new project with a snapshot built from its template, my work and my name', async () => {
      const { id } = await create(who.a);
      const d = (await load(id, who.a)).data;
      const s = d.snapshot as ProjectSnapshot;
      expect(d.revision).toBe(1);
      expect(s.templateSlug).toBe('cinematic-reveal');
      expect(s.scenes.map((x) => x.name)).toEqual(['Opening', 'Build', 'Reveal']);
      expect(s.work).toMatchObject({ title: `Steam Elephant ${stamp}`, creator: 'MQ a', partCount: 812 });
      expect(s.aspect).toBe('9:16'); expect(s.durationFrames).toBe(20 * s.fps);
      // 모델 장면은 프로젝트의 모델 파일(행 id)을 가리키고, 미리보기는 그 버전을 받는다
      const modelId = s.scenes[0]!.assetRefs[0]!;
      expect(d.files[modelId]).toMatchObject({ kind: 'model', revisionId: revId });
      // 단계 정보가 있는 모델은 조립 순서를 단계대로
      expect(s.scenes[1]!.animationTracks[0]!.order).toBe('build-step');
    });

    it('a project made without a template from a work with a 3D model opens as Cinematic Assembly (Hook · Assembly · Reveal, length decided by the model)', async () => {
      const { id } = await create(who.a, '');
      const s = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      expect(s.templateSlug).toBe('cinematic-assembly');
      expect(s.scenes.map((x) => x.name)).toEqual(['Hook', 'Assembly', 'Reveal']);
      expect(s.work).toMatchObject({ title: `Steam Elephant ${stamp}`, creator: 'MQ a', partCount: 812 });
    });

    it('the one editor (/edit, D5 Template · Fine-tune) reads the same snapshot, files and style hints as Quick, plus the top bar state; others get 404', async () => {
      const { id } = await create(who.a);
      const q = (await load(id, who.a)).data; const e = (await loadEdit(id, who.a)).data;
      expect(e.snapshot).toEqual(q.snapshot);
      expect((e.snapshot as ProjectSnapshot).work.creator).toBe('MQ a'); // 처음 열면 내 이름 (Template 모드의 글자)
      expect(e.files).toEqual(q.files); expect(e.styleHints).toEqual(q.styleHints); expect(e.revision).toBe(q.revision);
      expect(e.state).toBeTruthy(); expect(Array.isArray(e.brands)).toBe(true);
      expect((await loadEdit(id, who.b)).notFound).toBe(true);
    });

    it('saves edits with the revision, keeps a template switch with my text, and reopens the saved state', async () => {
      const { id } = await create(who.a);
      let d = (await load(id, who.a)).data;
      let s = d.snapshot as ProjectSnapshot;
      const edited = setWork(s, { title: 'My own title' }); if (!edited.ok) throw new Error('setWork');
      let r = await save(id, edited.snapshot, d.revision);
      expect(r.data).toEqual({ ok: true, revision: 2 });
      const switched = applyTemplate(edited.snapshot, 'cinematic-assembly', 'keep-content').snapshot;
      r = await save(id, switched, 2);
      expect(r.data).toEqual({ ok: true, revision: 3 });
      d = (await load(id, who.a)).data; s = d.snapshot;
      expect(d.revision).toBe(3);
      expect(s.templateSlug).toBe('cinematic-assembly');
      expect(s.work.title).toBe('My own title');
      expect(s.scenes.map((x) => x.name)).toEqual(['Hook', 'Assembly', 'Reveal']);
      expect(s.scenes[0]!.environment.background).toBe(CAS_CONFIG.background);
      // 개요의 revision도 같이 오른다 (이름 바꾸기와 같은 열)
      expect((await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!.revision).toBe(3);
    });

    it('does not overwrite a newer save: returns the latest revision and snapshot instead', async () => {
      const { id } = await create(who.a);
      const d = (await load(id, who.a)).data; const s0 = d.snapshot as ProjectSnapshot;
      const other = setWork(s0, { title: 'From another tab' }); if (!other.ok) throw new Error('setWork');
      expect((await save(id, other.snapshot, 1)).data).toMatchObject({ ok: true, revision: 2 });
      const mine = setWork(s0, { title: 'From this tab' }); if (!mine.ok) throw new Error('setWork');
      const r = (await save(id, mine.snapshot, 1)).data;
      expect(r).toMatchObject({ ok: false, code: 'conflict', current: { revision: 2 } });
      expect(r.current.snapshot.work.title).toBe('From another tab');
      expect((await load(id, who.a)).data.snapshot.work.title).toBe('From another tab');
      // 화면의 판단: 내용이 다르니 충돌 (덮어쓰지 않는다)
      const h = commit(createHistory(s0, 1), mine.snapshot);
      expect(afterSave(h, mine.snapshot, r).state).toBe('conflict');
    });

    it('a rename in between bumps the revision; the content is the same so the screen takes the new revision', async () => {
      const { id } = await create(who.a);
      const d = (await load(id, who.a)).data; const s0 = d.snapshot as ProjectSnapshot;
      const first = setWork(s0, { title: 'Saved once' }); if (!first.ok) throw new Error('setWork');
      expect((await save(id, first.snapshot, 1)).data).toMatchObject({ ok: true, revision: 2 });
      expect((await rpc('media-projects', 'renameMediaProject', [id, 'Renamed', 2], who.a)).data).toMatchObject({ ok: true, revision: 3 });
      // 이 화면은 그대로 2를 들고 같은 내용을 다시 보낸다 (예: 되돌렸다가 다시 하기)
      const h = commit(createHistory(s0, 2), first.snapshot);
      const r = (await save(id, first.snapshot, 2)).data;
      expect(r).toMatchObject({ ok: false, code: 'conflict', current: { revision: 3 } });
      const next = afterSave(h, first.snapshot, r);
      expect(next.state).toBe('saved'); expect(next.history.baseRevision).toBe(3);
    });

    it('refuses broken snapshots and other people’s projects', async () => {
      const { id } = await create(who.a);
      const s = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      expect((await save(id, { ...s, scenes: [] }, 1)).data).toMatchObject({ ok: false, code: 'invalid' });
      expect((await save(id, { ...s, durationFrames: 99999 }, 1)).data).toMatchObject({ ok: false, code: 'invalid' });
      expect((await save(id, s, 1, who.b)).data).toEqual({ ok: false, code: 'not_found' });
      expect((await load(id, who.b)).notFound).toBe(true);
      expect((await save('not-a-uuid', s, 1)).data).toEqual({ ok: false, code: 'not_found' });
      expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, 1], null)).data).toEqual({ ok: false, code: 'not_found' });
      expect((await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]).toMatchObject({ revision: 1, snapshot: null });
    });

    it('“Copy the project first” makes a copy with the current snapshot and leaves the original alone', async () => {
      const { id } = await create(who.a);
      const s = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const edited = setWork(s, { title: 'Before the switch' }); if (!edited.ok) throw new Error('setWork');
      const r = (await rpc('media-project-save', 'saveMediaProjectAsCopy', [id, edited.snapshot], who.a)).data;
      expect(r).toMatchObject({ ok: true });
      const copy = (await load(r.id, who.a)).data;
      expect(copy.snapshot.work.title).toBe('Before the switch');
      const modelId = copy.snapshot.scenes[0].assetRefs[0];
      expect(copy.files[modelId]).toMatchObject({ kind: 'model', revisionId: revId }); // 복제본의 파일을 가리킨다
      expect((await load(id, who.a)).data).toMatchObject({ revision: 1, snapshot: { work: { title: `Steam Elephant ${stamp}` } } });
      expect((await rpc('media-project-save', 'saveMediaProjectAsCopy', [id, edited.snapshot], who.b)).data).toEqual({ ok: false, code: 'not_found' });
    });
  });

  describe('flag off', () => {
    it('the screen and the save action are gone', async () => {
      vi.stubEnv('MEDIA_LAB_V2', '1');
      const { id } = await create(who.a);
      const s = (await load(id, who.a)).data.snapshot;
      vi.stubEnv('MEDIA_LAB_V2', '');
      expect((await load(id, who.a)).notFound).toBe(true);
      const r = await save(id, s, 1);
      expect(r.status).toBe(404);
    });
  });
});
