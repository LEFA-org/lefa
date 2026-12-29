// 영상 프리셋 통합 테스트 (웹이 부르는 액션 · 로더 그대로): 내 작품만, 남의 것은 404, 일지의 비공개 메모 · 본문은 영상에 안 들어가고, 원본은 안 바뀌고,
// 이야기는 자막을 다 확인해야 내보내며, 프로젝트 한도를 지키고, MEDIA_LAB_V2가 꺼지면 없다
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)('video presets', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let film: typeof import('../src/lib/media-scene/film'); let jobs: typeof import('../src/lib/media-export-jobs');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who: Record<'a' | 'b', Who> = {} as never;
  const flag = process.env.MEDIA_LAB_V2; const dir = mkdtempSync(join(tmpdir(), 'lefa-film-'));
  let work = ''; let bare = '';
  let hidden = '';

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const create = async (input: unknown, as: Who | null = who.a) => wire.decode<Env>(await (await web('/api/rpc/media-film/createMediaFilm', as, { method: 'POST', body: wire.encode([input]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data;
  const load = async (name: string, params: Record<string, string>, as: Who, path: string, sp: Record<string, string> = {}) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text());
  const snapshotOf = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!.snapshot as never as import('../src/lib/media-scene').ProjectSnapshot;

  beforeAll(async () => {
    process.env.STORAGE_DIR = join(dir, 'storage'); process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); film = await import('../src/lib/media-scene/film'); jobs = await import('../src/lib/media-export-jobs');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `film-${name}-${stamp}@t.local`, passwordHash: 'x', emailVerifiedAt: new Date() }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `film${name}${stamp}`.slice(0, 24), displayName: `Film ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
    const photo = async () => (await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/${randomUUID()}.jpg`, mime: 'image/jpeg', width: 40, height: 30, bytes: 100 }).returning())[0]!.id;
    const project = async (title: string) => (await db.insert(t.projects).values({ ownerId: who.a.id, slug: `${title.toLowerCase()}-${stamp}`, title, permissions: {} as never }).returning())[0]!.id;
    work = await project('Elephant'); bare = await project('Bare');
    const cover = await photo(); const second = await photo(); const unpublished = await photo(); hidden = unpublished;
    await db.insert(t.projectMedia).values([{ projectId: work, mediaId: cover, position: 0 }, { projectId: work, mediaId: second, position: 1 }]);
    await db.update(t.projects).set({ coverMediaId: cover }).where(o.eq(t.projects.id, work));
    await db.insert(t.journalEntries).values([
      { projectId: work, title: 'Legs', madeOn: '2026-08-02', body: 'BODY-ONLY', privateMemo: 'SECRET-MEMO', excerptText: 'The gear slipped.', mediaIds: [unpublished, cover], excerptMediaIds: [cover], position: 0, selected: true },
      { projectId: work, title: 'Trunk', madeOn: '2026-08-16', body: 'BODY-ONLY', privateMemo: 'SECRET-MEMO', mediaIds: [second], excerptMediaIds: [second], position: 1, selected: true },
      { projectId: work, title: 'Not picked', madeOn: '2026-08-20', body: 'BODY-ONLY', privateMemo: 'SECRET-MEMO', excerptText: 'UNPICKED', mediaIds: [second], excerptMediaIds: [second], position: 2 },
    ]);
  });
  afterAll(async () => {
    if (who.a) await db.delete(t.users).where(o.inArray(t.users.id, [who.a.id, who.b.id]));
    if (flag === undefined) delete process.env.MEDIA_LAB_V2; else process.env.MEDIA_LAB_V2 = flag;
    rmSync(dir, { recursive: true, force: true });
  });

  it('only my own work: others get not found, and unknown presets or missing material are refused', async () => {
    expect(await create({ workId: work, preset: 'exhibition-film' }, who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await create({ workId: work, preset: 'exhibition-film' }, null)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await create({ workId: work, preset: 'nope' })).toMatchObject({ code: 'BAD_INPUT' });
    expect(await create({ workId: bare, preset: 'story-cinematic' })).toMatchObject({ code: 'BAD_INPUT' });
    expect(await create({ workId: bare, preset: 'build-documentary' })).toMatchObject({ code: 'BAD_INPUT' });
    expect((await load('studio-media-film-new', {}, who.b, '/studio/media/new/film', { work })).notFound).toBe(true);
    expect((await load('studio-media-film-new', {}, who.a, '/studio/media/new/film', { work })).data.chosen.cards['build-documentary']).toEqual({ ready: true, count: 2 });
  });

  it('documentary uses excerpts and dates, never the private memo or body, and leaves the journal alone', async () => {
    const r = await create({ workId: work, preset: 'build-documentary', locale: 'ko' });
    expect(r.ok).toBe(true);
    const s = await snapshotOf(r.id);
    expect(film.filmParts(s).map((p) => p.caption)).toEqual(['The gear slipped.', 'Trunk']);
    expect(JSON.stringify(s)).not.toMatch(/SECRET-MEMO|BODY-ONLY|UNPICKED|Not picked/);
    const [kept] = await db.select().from(t.media).where(o.eq(t.media.id, hidden));
    expect(JSON.stringify(s)).not.toContain(kept!.storageKey); // 고른 기록이라도 공개 사진으로 안 고른 것은 안 들어간다
    expect(s.film!.dates!['entry-1']).toEqual({ source: '2026-08-02', value: '2026-08-02' });
    const journal = await db.select().from(t.journalEntries).where(o.eq(t.journalEntries.projectId, work));
    expect(journal.map((j) => j.version)).toEqual([1, 1, 1]);
    const page = await load('studio-media-film', { id: r.id }, who.a, `/studio/media/projects/${r.id}/film`);
    expect(page.data.snapshot.templateSlug).toBe('build-documentary');
    expect((await load('studio-media-film', { id: r.id }, who.b, `/studio/media/projects/${r.id}/film`)).notFound).toBe(true);
  });

  it('with no entry picked, nothing from the journal is used', async () => {
    const picked = o.and(o.eq(t.journalEntries.projectId, work), o.eq(t.journalEntries.selected, true));
    const ids = (await db.select({ id: t.journalEntries.id }).from(t.journalEntries).where(picked)).map((j) => j.id);
    await db.update(t.journalEntries).set({ selected: false }).where(o.inArray(t.journalEntries.id, ids));
    expect(await create({ workId: work, preset: 'build-documentary' })).toMatchObject({ code: 'BAD_INPUT', error: 'Choose journal entries with photos first.' });
    await db.update(t.journalEntries).set({ selected: true }).where(o.inArray(t.journalEntries.id, ids));
  });

  it('a story film can’t be exported until every caption is checked', async () => {
    const r = await create({ workId: work, preset: 'story-cinematic' });
    const start = () => jobs.startProjectExport(who.a.id, { mediaProjectId: r.id, kind: 'video', format: 'mp4', aspect: '9:16', quality: '720p', fps: 24, frame: null } as never);
    expect(await start()).toMatchObject({ error: 'Check all the captions before you export.' });
  });

  it('keeps the project limit', async () => {
    const { PROJECTS_MAX } = await import('../src/lib/media-project-config');
    const have = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.a.id))).length;
    await db.insert(t.mediaProjects).values(Array.from({ length: PROJECTS_MAX - have }, (_, i) => ({ ownerId: who.a.id, title: `fill ${i}`, aspect: '9:16' as const, durationS: 10, template: 'blank', sourceKind: 'work' as const, workId: work })));
    expect(await create({ workId: work, preset: 'exhibition-film' })).toMatchObject({ code: 'LIMIT' });
  });

  it('is gone when MEDIA_LAB_V2 is off', async () => {
    process.env.MEDIA_LAB_V2 = '';
    expect((await web('/api/rpc/media-film/createMediaFilm', who.a, { method: 'POST', body: wire.encode([{ workId: work, preset: 'exhibition-film' }]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).status).toBe(404);
    expect((await load('studio-media-film-new', {}, who.a, '/studio/media/new/film')).notFound).toBe(true);
    process.env.MEDIA_LAB_V2 = '1';
  });
});
