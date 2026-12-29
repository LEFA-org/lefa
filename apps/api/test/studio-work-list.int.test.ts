// 작업실 작품 목록 S01 (CREATOR_SPACE_ENABLED, 웹이 부르는 로더 그대로): 탭 · "수정 중" 개수(게시 확인과 같은 값) · 방문자에게 보이는 것 · 마지막 작업 · 이어서 작업 · 남의 작품 · 플래그 꺼짐
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { useFakePack } from './fake-pack';

const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)('studio work list (S01)', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  // 다른 테스트의 탐색 · 검색에 섞이지 않는 이름
  const N = (n: string) => `${n} wl${stamp}`;
  const who: Record<'a' | 'b', Who> = {} as never;
  const flag = process.env.CREATOR_SPACE_ENABLED; const dir = mkdtempSync(join(tmpdir(), 'lefa-wlist-'));

  const web = (path: string, as: Who, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (as: Who, mod: string, fn: string, args: unknown[]) => wire.decode<Env>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  const load = async (name: string, as: Who, path: string, sp: Record<string, string> = {}, params: Record<string, string> = {}) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify(params), __path: path })}`, as)).text()).data;
  const list = (sp: Record<string, string> = {}, as: Who = who.a) => load('studio-projects', as, '/studio/projects', sp);
  const titles = (rows: { title: string }[]) => rows.map((r) => r.title).sort();

  const photo = async (as: Who) => {
    const key = `media/${as.id}/${randomUUID()}.jpg`;
    await storage.put(key, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 40, height: 30, bytes: 4 }).returning();
    return m!.id;
  };
  const work = async (as: Who, title: string, over: Partial<typeof import('@lefa/db')['projects']['$inferInsert']> = {}, cover = true) => {
    const m = await photo(as);
    const published = (over.status ?? 'published') === 'published';
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, slug: randomUUID(), title, permissions: t.DEFAULT_PERMISSIONS, status: 'published', ...(published ? { publishedAt: new Date(), publishedCoverMediaId: cover ? m : null } : {}), coverMediaId: cover ? m : null, ...over }).returning();
    await db.insert(t.projectMedia).values({ projectId: p!.id, mediaId: m, position: 0 });
    if (published) await db.insert(t.projectMediaPublished).values({ projectId: p!.id, mediaId: m, position: 0 });
    return p!.id;
  };
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    process.env.STORAGE_DIR = join(dir, 'storage');
    useFakePack(dir);
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `wlist-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `wlist${name}${stamp}`.slice(0, 24), displayName: `List ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
    ids.edited = await work(who.a, N('Elephant'));
    ids.same = await work(who.a, N('Dragon'));
    ids.link = await work(who.a, N('Truck'), { visibility: 'unlisted' });
    ids.draft = await work(who.a, N('Rover'), { status: 'draft' }, false);
    ids.secret = await work(who.a, N('Scout'), { status: 'private' });
    ids.old = await work(who.a, N('Chess'), { status: 'archived' });
    await work(who.b, N('Not mine'));
  });
  afterAll(() => { if (flag === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = flag; rmSync(dir, { recursive: true, force: true }); });

  it('shows the old list when the switch is off', async () => {
    delete process.env.CREATOR_SPACE_ENABLED;
    const d = await list();
    process.env.CREATOR_SPACE_ENABLED = '1';
    expect(d.space).toBe(false);
    expect(d.counts).toEqual({ all: 6, draft: 1, published: 3, private: 1, archived: 1 });
    expect(d.list[0]).not.toHaveProperty('visitor');
  });

  it('says what visitors see, and counts the same changes as the publish check', async () => {
    const save = await rpc(who.a, 'work-draft', 'saveWorkDraft', [ids.edited, { title: { from: N('Elephant'), to: N('Mammoth') } }, 'overview']);
    expect(save.data).toMatchObject({ ok: true });
    // 사진 한 장 더(아직 게시 전) + 게시한 적 없는 전시 구성
    await db.insert(t.projectMedia).values({ projectId: ids.edited!, mediaId: await photo(who.a), position: 1 });
    await db.insert(t.workStories).values({ workId: ids.edited!, version: 1, draft: { blocks: [{ id: 'b1', type: 'statement', hidden: false, data: { text: 'Why I built it' } }] } as never });

    const d = await list();
    expect(d.space).toBe(true);
    const by = Object.fromEntries(d.list.map((w: { id: string }) => [w.id, w]));
    expect(by[ids.edited!]).toMatchObject({ title: N('Mammoth'), visitor: 'older', changes: 3, last: { area: 'story' } });
    expect(by[ids.same!]).toMatchObject({ visitor: 'same', changes: 0 });
    expect(by[ids.link!]).toMatchObject({ visitor: 'link', linkOnly: true, changes: 0 });
    expect(by[ids.draft!]).toMatchObject({ visitor: 'private', cover: null, photos: 1, changes: 0 });
    expect(by[ids.draft!].firstPhoto).toBeTruthy();
    expect(by[ids.secret!]).toMatchObject({ visitor: 'private' });
    expect(by[ids.old!]).toMatchObject({ visitor: 'private', last: { area: 'archive' } });
    for (const id of [ids.edited!, ids.same!, ids.link!]) {
      const state = (await load('studio-project-publish', who.a, `/studio/projects/${id}/publish`, {}, { id })).state;
      expect(by[id].changes).toBe(state.changes.length);
    }

    expect(d.counts).toEqual({ all: 6, draft: 2, published: 3, editing: 1, archived: 1 });
    expect(titles((await list({ status: 'draft' })).list)).toEqual([N('Rover'), N('Scout')]);
    expect(titles((await list({ status: 'private' })).list)).toEqual([N('Rover'), N('Scout')]);
    expect(titles((await list({ status: 'published' })).list)).toEqual([N('Dragon'), N('Mammoth'), N('Truck')]);
    expect(titles((await list({ status: 'editing' })).list)).toEqual([N('Mammoth')]);
    // 이어서 작업: 게시하지 않았거나 고치는 중인 것만, 거를 때는 없다
    expect(titles(d.resume)).toEqual([N('Mammoth'), N('Rover'), N('Scout')]);
    expect((await list({ status: 'draft' })).resume).toEqual([]);
    expect((await list({ q: N('Mammoth').toLowerCase() })).resume).toEqual([]);
    expect(titles((await list({ q: N('Mammoth').toLowerCase() })).list)).toEqual([N('Mammoth')]);
    expect(titles((await list({}, who.b)).list)).toEqual([N('Not mine')]);
  });

  it('matches a published story against its stripped photo copies', async () => {
    const state = (await load('studio-project-publish', who.a, '/x', {}, { id: ids.edited! })).state;
    await db.update(t.projects).set({ rights: { by: who.a.id, at: new Date().toISOString(), via: 'studio' } }).where(o.eq(t.projects.id, ids.edited!));
    expect((await rpc(who.a, 'work-draft', 'publishWork', [ids.edited, { stamp: state.stamp, visibility: 'public' }])).data).toMatchObject({ ok: true });
    const d = await list();
    const edited = d.list.find((w: { id: string }) => w.id === ids.edited);
    expect(edited).toMatchObject({ visitor: 'same', changes: 0, last: { area: 'publish' } });
    expect(d.counts.editing).toBe(0);
  });
});
