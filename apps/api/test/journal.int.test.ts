// 제작 일지 통합 테스트 (CREATOR_SPACE_ENABLED, 웹이 부르는 액션 · 로더 그대로): 가장 중요한 것은 새지 않는 것 —
// 비공개 메모 · 본문 · 고르지 않은 기록 · 일지 사진은 방문자 응답과 파일 주소로 나가지 않는다. 그리고 주인만 · version 충돌 · Media Lab 작업을 지워도 일지 파일이 남는다
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { useFakePack } from './fake-pack';

const url = process.env.DATABASE_URL_TEST;

function jpeg(mark: string): Buffer {
  const seg = (m: number, d: Buffer) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xdb, Buffer.alloc(65)), seg(0xda, Buffer.from(mark)), Buffer.from([0xff, 0xd9])]);
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpU1gAAAABJRU5ErkJggg==', 'base64');

describe.skipIf(!url)('build journal', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const flag = process.env.CREATOR_SPACE_ENABLED; const mediaFlag = process.env.MEDIA_LAB_V2; const dir = mkdtempSync(join(tmpdir(), 'lefa-journal-'));
  let work = ''; let cover = '';

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (as: Who, mod: string, fn: string, args: unknown[]) => wire.decode<Env>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  const j = async (fn: string, args: unknown[], as: Who = who.a) => (await rpc(as, 'journal', fn, args)).data;
  const upload = async (mark: string, as: Who = who.a) => {
    const body = new FormData(); body.set('__args', wire.encode([work, { __form: 1 }])); body.set('__1:file', new File([new Uint8Array(PNG)], `${mark}.png`, { type: 'image/png' }));
    return wire.decode<Env>(await (await web('/api/rpc/journal/uploadJournalMedia', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data;
  };
  const load = async (name: string, params: Record<string, string>, as: Who | null, path: string) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text());
  const keyOf = async (id: string) => (await db.select().from(t.media).where(o.eq(t.media.id, id)))[0]?.storageKey;
  const fileStatus = async (key: string, as: Who | null) => (await web(`/files/${key}`, as)).status;

  beforeAll(async () => {
    process.env.STORAGE_DIR = join(dir, 'storage');
    useFakePack(dir);
    process.env.CREATOR_SPACE_ENABLED = '1'; process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `journal-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `jrnl${name}${stamp}`.slice(0, 24), displayName: `Journal ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
    const key = `media/${who.a.id}/${randomUUID()}.jpg`; const bytes = jpeg('cover');
    await storage.put(key, bytes);
    const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 40, height: 30, bytes: bytes.length }).returning();
    cover = m!.id;
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, slug: randomUUID(), title: 'Steam elephant', description: 'walks', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date(),
      rights: { by: who.a.id, at: new Date().toISOString(), via: 'studio' }, coverMediaId: cover, publishedCoverMediaId: cover }).returning();
    work = p!.id;
    await db.insert(t.projectMedia).values({ projectId: work, mediaId: cover, position: 0 });
    await db.insert(t.projectMediaPublished).values({ projectId: work, mediaId: cover, position: 0 });
  });
  afterAll(() => {
    for (const [k, v] of [['CREATOR_SPACE_ENABLED', flag], ['MEDIA_LAB_V2', mediaFlag]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(dir, { recursive: true, force: true });
  });

  it('keeps everything private except the chosen excerpts of the published story', async () => {
    const made: { id: string; photo: string; hidden: string }[] = [];
    for (let i = 1; i <= 5; i++) {
      const e = (await j('createJournalEntry', [work])).entry;
      const photo = (await upload(`photo${i}`)).file.id; const hidden = (await upload(`hidden${i}`)).file.id;
      const r = await j('saveJournalEntry', [e.id, e.version, { title: `TITLE-${i}`, madeOn: `2026-06-0${i}`, stage: 'change', body: `BODY-${i}-SECRET`, privateMemo: `MEMO-${i}-SECRET`, mediaIds: [photo, hidden], excerptText: `EXCERPT-${i}`, excerptMediaIds: [photo] }]);
      expect(r.ok).toBe(true);
      made.push({ id: e.id, photo, hidden });
    }
    const chosen = [made[1]!, made[3]!];
    for (const c of chosen) await j('selectJournalEntry', [c.id, true]);
    expect((await j('addJournalToStory', [work, chosen.map((c) => c.id)]))).toMatchObject({ ok: true, count: 2 });
    // 같은 기록을 다시 넣으면 바뀔 뿐 늘지 않는다
    await j('addJournalToStory', [work, chosen.map((c) => c.id)]);
    const [s] = await db.select().from(t.workStories).where(o.eq(t.workStories.workId, work));
    const draftText = JSON.stringify(s!.draft);
    expect(draftText).not.toContain('SECRET');
    expect((s!.draft as unknown as { blocks: { data: { entries: unknown[] } }[] }).blocks[0]!.data.entries).toHaveLength(2);

    // 게시 전: 방문자에게 아무것도 없다
    const before = JSON.stringify((await load('project', { id: work }, null, `/projects/${work}`)).data);
    expect(before).not.toContain('EXCERPT-2');
    expect((await rpc(who.a, 'stories', 'publishStory', [work, s!.version])).data).toMatchObject({ ok: true });

    const page = JSON.stringify((await load('project', { id: work }, null, `/projects/${work}`)).data);
    expect(page).toContain('EXCERPT-2'); expect(page).toContain('EXCERPT-4'); expect(page).toContain('TITLE-2');
    expect(page).not.toContain('SECRET');
    for (const n of [1, 3, 5]) { expect(page).not.toContain(`TITLE-${n}`); expect(page).not.toContain(`EXCERPT-${n}`); }
    const closed = [made[0]!.photo, made[2]!.photo, made[4]!.photo, ...made.map((m) => m.hidden)];
    for (const id of closed) {
      const key = (await keyOf(id))!;
      expect(page).not.toContain(key);
      expect(await fileStatus(key, null)).toBe(404);
      expect(await fileStatus(key, who.b)).toBe(404);
      expect(await fileStatus(key, who.a)).toBe(200);
    }
    for (const c of chosen) expect(await fileStatus((await keyOf(c.photo))!, null)).toBe(200);
    const explore = JSON.stringify((await load('explore', {}, null, '/explore')).data);
    const search = await (await web('/api/search?q=SECRET', null)).text();
    expect(explore + search).not.toMatch(/(BODY|MEMO)-\d-SECRET/);
  });

  it('is only for the owner of the work', async () => {
    const list = (await load('studio-project-journal', { id: work }, who.a, `/studio/projects/${work}`)).data;
    const e = list.entries[0];
    expect((await load('studio-project-journal', { id: work }, who.b, `/studio/projects/${work}`)).notFound).toBe(true);
    for (const [fn, args] of [['createJournalEntry', [work]], ['saveJournalEntry', [e.id, e.version, { title: 'x' }]], ['selectJournalEntry', [e.id, true]], ['pullJournalExcerpt', [e.id]], ['confirmJournalExcerpt', [e.id]],
      ['orderJournal', [work, [e.id]]], ['deleteJournalEntry', [e.id]], ['addJournalToStory', [work, [e.id]]]] as const) {
      expect((await j(fn, [...args], who.b)).code, fn).toBe('NOT_FOUND');
    }
    expect((await upload('other', who.b)).code).toBe('NOT_FOUND');
    // 남의 파일은 담지 못한다
    const mine = (await db.insert(t.media).values({ ownerId: who.b.id, kind: 'image', storageKey: `media/${who.b.id}/${randomUUID()}.jpg`, mime: 'image/jpeg', bytes: 1 }).returning())[0]!;
    expect((await j('saveJournalEntry', [e.id, e.version, { mediaIds: [mine.id] }])).code).toBe('BAD_INPUT');
  });

  it('saves only on the same version, marks a stale excerpt and removes the entry from the draft story', async () => {
    const list = (await load('studio-project-journal', { id: work }, who.a, `/studio/projects/${work}`)).data;
    const e = list.entries.find((x: { title: string }) => x.title === 'TITLE-2');
    expect(e).toMatchObject({ inStory: true, needsCheck: false });
    const first = await j('saveJournalEntry', [e.id, e.version, { body: 'changed body' }]);
    expect(first.entry).toMatchObject({ version: e.version + 1, needsCheck: true });
    // 같은 값을 다시 보내면 성공, 옛 version의 다른 값은 충돌
    expect((await j('saveJournalEntry', [e.id, e.version, { body: 'changed body' }])).ok).toBe(true);
    expect(await j('saveJournalEntry', [e.id, e.version, { body: 'from a stale tab' }])).toMatchObject({ code: 'CONFLICT', theirs: { body: 'changed body' } });
    expect((await j('confirmJournalExcerpt', [e.id])).entry.needsCheck).toBe(false);
    expect((await j('pullJournalExcerpt', [e.id])).entry.excerptText).toBe('changed body');
    expect((await j('deleteJournalEntry', [e.id])).ok).toBe(true);
    const [s] = await db.select().from(t.workStories).where(o.eq(t.workStories.workId, work));
    expect(JSON.stringify(s!.draft)).not.toContain(e.id);
    expect(JSON.stringify(s!.published)).toContain(e.id); // 게시한 발췌는 다음 교체까지 남는다
  });

  it('keeps journal files when a Media Lab project that used them is deleted', async () => {
    const e = (await j('createJournalEntry', [work])).entry;
    const photo = (await upload('for-video')).file.id;
    await j('saveJournalEntry', [e.id, e.version, { mediaIds: [photo] }]);
    const lib = await import('../src/lib/media-projects');
    expect((await lib.workPhotos(who.a.id, work, [photo])).map((p) => p.id)).toEqual([photo]);
    expect(await lib.workPhotos(who.b.id, work, [photo])).toEqual([]);
    const [mp] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, workId: work, title: 'from journal', kind: 'video', sourceKind: 'work' }).returning();
    await db.insert(t.mediaProjectAssets).values({ projectId: mp!.id, kind: 'image', name: '', mediaId: photo, status: 'ready', meta: { uploaded: true }, position: 0 });
    expect(await lib.deleteProject(who.a.id, mp!.id)).toMatchObject({ ok: true });
    expect(await fileStatus((await keyOf(photo))!, who.a)).toBe(200);
    // 일지에서 빼면 (다른 곳에서 안 쓰면) 지워진다
    const now = (await load('studio-project-journal', { id: work }, who.a, `/studio/projects/${work}`)).data.entries.find((x: { id: string }) => x.id === e.id);
    await j('saveJournalEntry', [e.id, now.version, { mediaIds: [] }]);
    expect(await keyOf(photo)).toBeUndefined();
  });

  it('deletes journal files with the work, and keeps one that is still used elsewhere', async () => {
    const kept = work;
    const make = async (title: string) => (await db.insert(t.projects).values({ ownerId: who.a.id, slug: randomUUID(), title, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
    const gone = await make('Going away'); const other = await make('Staying');
    work = gone;
    const e = (await j('createJournalEntry', [gone])).entry;
    const only = (await upload('only-here')).file.id; const shared = (await upload('also-elsewhere')).file.id;
    expect((await j('saveJournalEntry', [e.id, e.version, { mediaIds: [only, shared] }])).ok).toBe(true);
    work = kept;
    await db.insert(t.projectMedia).values({ projectId: other, mediaId: shared, position: 0 });
    const key = (await keyOf(only))!;
    await rpc(who.a, 'studio', 'deleteProject', [gone]);
    expect(await db.select().from(t.projects).where(o.eq(t.projects.id, gone))).toHaveLength(0);
    expect(await keyOf(only)).toBeUndefined();
    expect(await storage.exists(key)).toBeNull();
    expect(await keyOf(shared)).toBeDefined();
  });

  it('has no journal when the flag is off', async () => {
    delete process.env.CREATOR_SPACE_ENABLED;
    expect((await load('studio-project-journal', { id: work }, who.a, `/studio/projects/${work}`)).notFound).toBe(true);
    const r = await web('/api/rpc/journal/createJournalEntry', who.a, { method: 'POST', body: wire.encode([work]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    expect(wire.decode<Env>(await r.text()).data).toBeUndefined();
    process.env.CREATOR_SPACE_ENABLED = '1';
  });
});
