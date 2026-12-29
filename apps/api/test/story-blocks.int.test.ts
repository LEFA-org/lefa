// 전시 구성의 투어 블록 · 설계와 실물 (시안 6-2 · 6-3): 모양 · 한도, 숨긴 투어는 작품 화면에 되살리지 않는다, 블록이 없으면 예전처럼, 편집 화면의 투어 정보는 주인만
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseStory, storyTexts, visibleStory, type StoryDoc } from '../src/lib/story-config';

const url = process.env.DATABASE_URL_TEST;
const tour = (over: object = {}, hidden = false) => ({ id: 'tourblock', type: 'tour', hidden, data: { title: '', ...over } });
const words = { id: 'words', type: 'statement', hidden: false, data: { title: '', text: 'hello' } };
const ok = (blocks: unknown[]): StoryDoc => { const p = parseStory({ blocks }); if (!p.ok) throw new Error(p.error); return p.story; };

describe('story blocks: tour and design/real', () => {
  it('keeps one tour block with at least one tour', () => {
    expect(ok([tour()]).blocks[0]!.data).toEqual({ title: '', web: true, model: true, first: 'web' });
    expect(ok([tour({ web: false, model: true, first: '3d' })]).blocks[0]!.data).toMatchObject({ web: false, model: true, first: '3d' });
    expect(ok([tour({ web: false, model: false, first: 'x' })]).blocks[0]!.data).toMatchObject({ web: true, model: true, first: 'web' });
    expect(parseStory({ blocks: [tour(), { ...tour(), id: 'again' }] })).toEqual({ ok: false, error: 'Only one tour block can be added.' });
  });
  it('keeps framing and text for each side within 200 characters', () => {
    const block = (data: object) => ({ id: 'c', type: 'compare', hidden: false, data });
    const d = ok([block({ beforeMediaId: null, beforeFocus: { cx: 2, cy: 0.5, zoom: 1 }, afterFocus: { cx: 0.5, cy: 0.5, zoom: 1 }, beforeText: 'a'.repeat(200), afterText: 'after' })]).blocks[0]!.data;
    expect(d.beforeFocus).toEqual({ cx: 1, cy: 0.5, zoom: 1 }); // 배율 1이어도 가운데는 옮길 수 있다
    expect(d.afterFocus).toBeNull();
    expect(storyTexts(ok([block({ beforeText: 'one', afterText: 'two' })]))).toEqual(['one', 'two']);
    expect(parseStory({ blocks: [block({ afterText: 'a'.repeat(201) })] }).ok).toBe(false);
  });
  it('remembers a hidden tour block only when there is one', () => {
    expect(visibleStory(ok([words, tour({}, true)]))).toMatchObject({ tourHidden: true, blocks: [{ id: 'words' }] });
    expect(visibleStory(ok([words, tour()])).tourHidden).toBeUndefined();
    expect(visibleStory(ok([words])).tourHidden).toBeUndefined();
    expect(parseStory(visibleStory(ok([tour({}, true)])))).toEqual({ ok: true, story: { blocks: [], tourHidden: true } });
  });
});

describe.skipIf(!url)('story tour block on the work page', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const req = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (as: Who, fn: string, args: unknown[]) => wire.decode<Env>(await (await req(`/api/rpc/stories/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  const load = async (name: string, id: string, as: Who | null) => wire.decode<Env>(await (await req(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/projects/${id}` })}`, as)).text());
  const workWithTour = async (as: Who) => {
    const id = (await db.insert(t.projects).values({ ownerId: as.id, slug: randomUUID(), title: 'Elephant', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date() }).returning())[0]!.id;
    const key = `media/${as.id}/${randomUUID()}.jpg`; await storage.put(key, Buffer.from('tour'));
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: key, mime: 'image/jpeg', bytes: 4 }).returning();
    await db.insert(t.webTours).values({ ownerId: as.id, workId: id, status: 'published', publishedAt: new Date(), published: { hash: 'h', images: [{ source: m!.id, media: m!.id }], points: [{ id: 'p1', title: 'Trunk', description: '', image: 0, focus: null }] }, mediaIds: [m!.id] });
    return id;
  };
  const publish = async (as: Who, id: string, blocks: unknown[], version: number) => {
    const saved = (await rpc(as, 'saveStory', [id, { blocks }, version])).data;
    expect(saved).toMatchObject({ ok: true });
    expect((await rpc(as, 'publishStory', [id, saved.version])).data).toEqual({ ok: true });
    return saved.version as number;
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-story-blocks-'));
    process.env.CREATOR_SPACE_ENABLED = '1'; process.env.MEDIA_LAB_V2 = '1';
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `blocks-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `blocks${name}${stamp}`.slice(0, 24), displayName: `Blocks ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
  });

  it('leaves the tour under the story without a block, moves it into the block, and hides it with the block', async () => {
    const id = await workWithTour(who.a);
    const page = async () => (await load('project', id, null)).data;
    let v = await publish(who.a, id, [words], 0);
    expect((await page()).tour.points).toHaveLength(1);
    expect((await page()).story.tourHidden).toBeUndefined();
    v = await publish(who.a, id, [tour(), words], v);
    expect((await page()).story.blocks.map((b: { type: string }) => b.type)).toEqual(['tour', 'statement']);
    expect((await page()).tour.points).toHaveLength(1);
    v = await publish(who.a, id, [tour({}, true), words], v);
    expect((await page()).tour).toBeUndefined();
    expect((await page()).story.blocks.map((b: { type: string }) => b.type)).toEqual(['statement']);
    // 숨긴 투어 블록만 있으면 예전 화면 그대로, 투어만 없다
    await publish(who.a, id, [tour({}, true)], v);
    expect((await page()).story).toBeUndefined();
    expect((await page()).tour).toBeUndefined();
    // 게시를 내리면 투어는 예전 자리로
    expect((await rpc(who.a, 'unpublishStory', [id])).data).toEqual({ ok: true });
    expect((await page()).tour.points).toHaveLength(1);
  });

  it('gives the editor the tour facts for the owner only', async () => {
    const id = await workWithTour(who.a);
    expect((await load('studio-project-story', id, who.a)).data.tour).toMatchObject({ web: { view: { points: [{ id: 'p1' }] } }, model: null, editable: false });
    expect((await load('studio-project-story', id, who.b)).notFound).toBe(true);
  });

  it('does not add a second tour block when saving a conflicting tab as copies', async () => {
    const id = await workWithTour(who.a);
    await rpc(who.a, 'saveStory', [id, { blocks: [tour()] }, 0]);
    expect((await rpc(who.a, 'saveStoryCopies', [id, { blocks: [{ ...tour(), id: 'copy' }, { ...words, id: 'w2' }] }])).data).toMatchObject({ ok: true });
    expect((await load('studio-project-story', id, who.a)).data.draft.blocks.map((b: { id: string }) => b.id)).toEqual(['tourblock', 'w2']);
  });
});
