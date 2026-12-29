// 스토리 쇼케이스 통합 테스트: 주인만 · 다른 탭 덮어쓰기 막기 · 게시 전에는 없다 · 게시본에 숨긴 것 없음 · 위치 정보 지운 사본 · 파일 공개 범위 ·
// 장면 감상은 일반 목록에 섞이지 않는다 · 초안이 쓰는 파일 보호 · 게시 해제 · 플래그
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

function jpeg(mark: string, exif = true): Buffer {
  const seg = (m: number, d: Buffer) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...(exif ? [seg(0xe1, Buffer.from(`Exif\0\0MM\0*\0\0\0\x08\0\0GPS-HOME-${mark}`, 'latin1'))] : []), seg(0xdb, Buffer.alloc(65)), seg(0xda, Buffer.from(mark)), Buffer.from([0xff, 0xd9])]);
}

describe.skipIf(!url)('story showcase', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let derive: typeof import('../src/lib/media-derive');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (as: Who | null, fn: string, args: unknown[], mod = 'stories') => wire.decode<Env>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  const load = async (name: string, id: string, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify({ id }), __path: `/projects/${id}` })}`, as)).text());
  const photo = async (as: Who, mark: string, exif = true) => {
    const key = `media/${as.id}/${randomUUID()}.jpg`; const bytes = jpeg(mark, exif);
    await storage.put(key, bytes);
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 40, height: 30, bytes: bytes.length }).returning();
    return { id: m!.id, key };
  };
  const work = async (as: Who) => (await db.insert(t.projects).values({ ownerId: as.id, slug: randomUUID(), title: 'Elephant', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date() }).returning())[0]!.id;
  const content = (a: string, b: string) => ({ blocks: [
    { id: 'words', type: 'statement', hidden: false, data: { title: '', text: 'I watched elephants' } },
    { id: 'tour', type: 'detail', hidden: false, data: { title: '', points: [{ id: 'trunk', title: 'Trunk', description: 'chain', alt: '', mediaId: a, focus: { cx: 0.2, cy: 0.5, zoom: 2 } }] } },
    { id: 'secret', type: 'technique', hidden: true, data: { title: '', text: 'HIDDEN-NOTE', points: [{ id: 'x', title: 'HIDDEN-SCENE', description: '', alt: '', mediaId: b, focus: null }] } },
  ] });
  const file = async (key: string, as: Who | null = null) => (await web(`/files/${key}`, as)).status;
  const row = async (id: string) => (await db.select().from(t.workStories).where(o.eq(t.workStories.workId, id)))[0];
  const keyOf = async (id: string) => (await db.select().from(t.media).where(o.eq(t.media.id, id)))[0]?.storageKey;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-story-'));
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); derive = await import('../src/lib/media-derive');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `story-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `story${name}${stamp}`.slice(0, 24), displayName: `Story ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
  });

  it('saves only for the owner, refuses foreign photos and stale versions', async () => {
    const id = await work(who.a); const mine = await photo(who.a, 'mine'); const theirs = await photo(who.b, 'theirs');
    expect((await rpc(who.b, 'saveStory', [id, content(theirs.id, theirs.id), 0])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.a, 'saveStory', [id, content(mine.id, theirs.id), 0])).data).toMatchObject({ code: 'BAD_INPUT' });
    expect((await rpc(who.a, 'saveStory', [id, content(mine.id, mine.id), 0])).data).toEqual({ ok: true, version: 1 });
    expect((await rpc(who.a, 'saveStory', [id, content(mine.id, mine.id), 0])).data).toMatchObject({ code: 'CONFLICT' });
    expect((await rpc(who.a, 'saveStory', [id, { blocks: [] }, 1])).data).toEqual({ ok: true, version: 2 });
    expect((await rpc(who.a, 'saveStory', [id, content(mine.id, mine.id), 1])).data).toMatchObject({ code: 'CONFLICT' });
    expect((await row(id))!.draft.blocks).toEqual([]);
    expect((await load('studio-project-story', id, who.b)).notFound).toBe(true);
    expect((await load('studio-project-story', id, who.a)).data.version).toBe(2);
  });

  it('shows nothing until published, then only visible blocks with photos without location data', async () => {
    const id = await work(who.a); const a = await photo(who.a, 'with-gps'); const b = await photo(who.a, 'hidden');
    await rpc(who.a, 'saveStory', [id, content(a.id, b.id), 0]);
    expect((await load('project', id, null)).data.story).toBeUndefined();
    expect(await file(a.key)).toBe(404); // 초안만으로는 열리지 않는다
    // 초안이 쓰는 파일은 정리 대상이 아니다
    const [used] = await db.execute(o.sql`select ${derive.inUse(o.sql`${a.id}::uuid`)} as u`) as unknown as { u: boolean }[];
    expect(used!.u).toBe(true);
    expect((await rpc(who.a, 'publishStory', [id, 9])).data).toMatchObject({ code: 'CONFLICT' });
    expect((await rpc(who.b, 'publishStory', [id, 1])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.a, 'publishStory', [id, 1])).data).toEqual({ ok: true });

    const page = (await load('project', id, null)).data;
    expect(page.story.blocks.map((x: { id: string }) => x.id)).toEqual(['words', 'tour']);
    expect(JSON.stringify(page.story)).not.toContain('HIDDEN');
    expect(JSON.stringify(page.story)).not.toContain(b.key);
    const copy = (await row(id))!.publishedMediaIds[0]!;
    expect(copy).not.toBe(a.id);
    const copyKey = (await keyOf(copy))!;
    expect((await storage.readBuffer(copyKey)).toString('latin1')).not.toContain('GPS-HOME');
    expect(await file(copyKey)).toBe(200);
    expect(await file(a.key)).toBe(404); // 원본은 열리지 않는다
    expect(await file(b.key)).toBe(404); // 숨긴 블록의 사진
    expect((await load('studio-project-story', id, who.a)).data.differs).toBe(false);

    // 비공개로 바꾸면 화면 · 파일 모두 닫힌다
    await db.update(t.projects).set({ visibility: 'private' }).where(o.eq(t.projects.id, id));
    expect((await load('project', id, null)).notFound).toBe(true);
    expect(await file(copyKey)).toBe(404);
    await db.update(t.projects).set({ visibility: 'public' }).where(o.eq(t.projects.id, id));

    // 게시 해제: 사본까지 지운다
    expect((await rpc(who.a, 'unpublishStory', [id])).data).toEqual({ ok: true });
    expect((await load('project', id, null)).data.story).toBeUndefined();
    expect(await keyOf(copy)).toBeUndefined();
    expect(await keyOf(a.id)).toBeDefined();
  });

  it('saves a conflicting tab as hidden copies without touching what the other tab saved', async () => {
    const id = await work(who.a); const mine = await photo(who.a, 'copy-mine'); const theirs = await photo(who.b, 'copy-theirs');
    await rpc(who.a, 'saveStory', [id, content(mine.id, mine.id), 0]);
    await rpc(who.a, 'saveStory', [id, content(mine.id, mine.id), 1]); // 다른 탭이 먼저 저장했다
    const before = (await row(id))!.draft.blocks;
    const copy = { blocks: [{ id: 'words-copy', type: 'statement', hidden: false, data: { title: 'Words (copy)', text: 'From the other tab' } }] };
    expect((await rpc(who.b, 'saveStoryCopies', [id, copy])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.a, 'saveStoryCopies', [id, content(theirs.id, theirs.id)])).data).toMatchObject({ code: 'BAD_INPUT' });
    expect((await rpc(who.a, 'saveStoryCopies', [id, { blocks: [before[0]] }])).data).toMatchObject({ code: 'BAD_INPUT' }); // id가 겹친다
    expect((await row(id))!.draft.blocks).toEqual(before);
    expect((await rpc(who.a, 'saveStoryCopies', [id, copy])).data).toEqual({ ok: true, version: 3 });
    const after = (await row(id))!.draft.blocks;
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.at(-1)).toMatchObject({ id: 'words-copy', hidden: true, data: { text: 'From the other tab' } });
    const many = { blocks: Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, type: 'statement', hidden: false, data: { title: '', text: 'x' } })) };
    expect((await rpc(who.a, 'saveStoryCopies', [id, many])).data).toMatchObject({ code: 'BAD_INPUT', error: 'You can’t add more blocks.' });
    expect((await row(id))!.version).toBe(3);
  });

  it('keeps scene thoughts out of the general list and only on scenes that exist', async () => {
    const id = await work(who.a); const a = await photo(who.a, 'clean', false);
    await rpc(who.a, 'saveStory', [id, content(a.id, a.id), 0]);
    await rpc(who.a, 'publishStory', [id, 1]);
    expect((await row(id))!.publishedMediaIds).toEqual([a.id]); // 지울 것이 없으면 사본을 만들지 않는다
    const say = (body: string, scene?: object, parent?: string) => rpc(who.b, 'addComment', ['project', id, body, parent, ...(scene ? [scene] : [])], 'comments');
    expect((await say('General thought')).data).toMatchObject({ ok: true });
    const first = (await say('Trunk thought', { blockId: 'tour', pointId: 'trunk' })).data;
    expect(first).toMatchObject({ ok: true });
    expect((await say('On a hidden scene', { blockId: 'secret', pointId: 'x' })).data).toMatchObject({ ok: false });
    expect((await say('A reply', undefined, first.id)).data).toMatchObject({ ok: true });

    const page = (await load('project', id, null, { scene: 'tour', point: 'trunk' })).data;
    expect(page.story.scene).toEqual({ blockId: 'tour', pointId: 'trunk' });
    expect(page.comments.map((c: { body: string }) => c.body)).toEqual(['General thought']);
    expect(page.story.sceneComments.map((c: { body: string }) => c.body)).toEqual(['Trunk thought']);
    expect(page.story.sceneComments[0].replies.map((c: { body: string }) => c.body)).toEqual(['A reply']);
    expect(page.discussion.total).toBe(1);

    // 장면을 지우고 다시 게시하면 그 감상은 어느 장면에도 붙지 않는다. 옛 주소는 전체 보기
    const next = content(a.id, a.id); next.blocks[1]!.data.points![0]!.id = 'other';
    await rpc(who.a, 'saveStory', [id, next, 1]);
    await rpc(who.a, 'publishStory', [id, 2]);
    const after = (await load('project', id, null, { scene: 'tour', point: 'trunk' })).data;
    expect(after.story.scene).toBeNull();
    expect(after.story.sceneComments).toEqual([]);
  });

  it('is gone when the creator space is off', async () => {
    const id = await work(who.a); const a = await photo(who.a, 'off', false);
    await rpc(who.a, 'saveStory', [id, content(a.id, a.id), 0]);
    await rpc(who.a, 'publishStory', [id, 1]);
    process.env.CREATOR_SPACE_ENABLED = '0';
    try {
      expect((await load('project', id, null)).data.story).toBeUndefined();
      expect((await load('studio-project-story', id, who.a)).notFound).toBe(true);
      expect((await rpc(who.a, 'saveStory', [id, { blocks: [] }, 1])).data).toBeUndefined();
      expect(await file(a.key)).toBe(404);
    } finally { process.env.CREATOR_SPACE_ENABLED = '1'; }
  });
});
