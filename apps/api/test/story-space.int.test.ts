// 선택형 3D 스토리의 저장 경로 (통합 — lefa_test DB, 실제 웹 경로): 어떤 저장 경로도 새 칸을 지우지 않는다 ·
// 표식 space:1이 있고 플래그가 켜져야 새 칸을 바꾼다 · 플래그가 꺼진 게시는 직전 게시본의 새 칸만 옮긴다 · 옛 문서는 그대로
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { legacyStory } from './fixtures/story-legacy';
import { point as fixturePoint, REV, spaceStory as fixtureStory, step } from './fixtures/story-space';

const url = process.env.DATABASE_URL_TEST;
/* eslint-disable @typescript-eslint/no-explicit-any */

describe.skipIf(!url)('3D story save paths', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let story: typeof import('../src/lib/story');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  let me: Who;
  const flags = [process.env.CREATOR_SPACE_ENABLED, process.env.STORY_3D_ENABLED];

  const web = (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); headers.set('cookie', `lefa_session=${me.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (fn: string, args: unknown[], mod = 'stories') => wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data;
  const load = async (name: string, id: string) => wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/projects/${id}` })}`)).text());
  /** 저장 때 확인하는 것: 버전은 그 작품의 ready 버전, 캡처 파일 이름은 scene-<workId>- */
  const revisionOf = new Map<string, string>();
  let current = '';
  const at = <T>(doc: T): T => JSON.parse(JSON.stringify(doc).replaceAll(REV, revisionOf.get(current)!)) as T;
  const point = (...args: Parameters<typeof fixturePoint>) => at(fixturePoint(...args));
  const spaceStory = (m: string) => at(fixtureStory(m));
  const image = async (workId = current) => {
    const key = `media/${me.id}/scene-${workId}-${randomUUID()}.jpg`;
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
    await storage.put(key, bytes);
    const [m] = await db.insert(t.media).values({ ownerId: me.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 4, height: 3, bytes: bytes.length }).returning();
    return m!.id;
  };
  const work = async () => {
    const id = (await db.insert(t.projects).values({ ownerId: me.id, slug: randomUUID(), title: 'Elephant', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date() }).returning())[0]!.id;
    const [r] = await db.insert(t.revisions).values({ projectId: id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status: 'ready', packageKey: `packages/none-${id}` }).returning();
    revisionOf.set(id, r!.id); current = id;
    return id;
  };
  const row = async (id: string) => (await db.select().from(t.workStories).where(o.eq(t.workStories.workId, id)))[0]!;
  const draft = async (id: string) => (await row(id)).draft as any;
  const published = async (id: string) => (await row(id)).published as any;
  /** 플래그를 켜고 표식과 함께 저장한 새 문서 */
  const seeded = async () => {
    const id = await work(); const m = await image();
    expect(await rpc('saveStory', [id, { ...spaceStory(m), space: 1 }, 0])).toEqual({ ok: true, version: 1 });
    return { id, m };
  };
  const kept = (d: any) => ({ points: d.points?.map((p: any) => p.id), steps: d.tour?.steps.map((x: any) => x.pointId), display3d: d.display3d, refs: d.blocks.map((b: any) => b.data.pointIds) });
  const ALL = { points: ['p1', 'p2'], steps: ['p1', 'p2'], display3d: 'live', refs: [['p1'], ['p1', 'p2']] };
  /** 새 칸을 모르는 화면이 보내는 모양 */
  const oldClient = (d: any) => ({ blocks: d.blocks.map((b: any) => { const { pointIds: _, ...data } = b.data; return { ...b, data }; }) });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-story-space-'));
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); story = await import('../src/lib/story');
    const [u] = await db.insert(t.users).values({ email: `story-space-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, handle: `sp3d${stamp}`.slice(0, 24), displayName: 'Space' });
    const token = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
    me = { id: u!.id, cookie: token };
  });
  beforeEach(async () => { process.env.STORY_3D_ENABLED = '1'; await db.execute(o.sql`delete from rate_hits`); });
  afterAll(() => {
    for (const [k, v] of [['CREATOR_SPACE_ENABLED', flags[0]], ['STORY_3D_ENABLED', flags[1]]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  it('saves and reads an old document as before', async () => {
    for (const flag of ['1', '']) {
      process.env.STORY_3D_ENABLED = flag;
      const id = await work(); const a = await image(); const b = await image();
      for (const [version, extra] of [[0, {}], [1, { space: 1 }]] as const) {
        expect(await rpc('saveStory', [id, { ...legacyStory(a, b), ...extra }, version])).toEqual({ ok: true, version: version + 1 });
        const saved = await draft(id);
        expect(saved).toEqual(legacyStory(a, b)); // 키가 늘지도 줄지도 않는다
        // 읽은 것은 키 순서까지 같다 (옛 파서의 출력 = 보낸 모양)
        expect(JSON.stringify((await load('studio-project-story', id)).data.draft)).toBe(JSON.stringify(legacyStory(a, b)));
      }
    }
  });

  it('keeps the new fields when the request has no marker', async () => {
    const { id } = await seeded();
    const next = oldClient(await draft(id)); next.blocks[0]!.data.text = 'edited';
    expect(await rpc('saveStory', [id, next, 1])).toEqual({ ok: true, version: 2 });
    expect(kept(await draft(id))).toEqual(ALL);
    expect((await draft(id)).blocks[0].data.text).toBe('edited');
    // 표식이 없으면 보낸 새 칸은 받지 않는다
    expect(await rpc('saveStory', [id, { ...next, points: [], tour: null }, 2])).toEqual({ ok: true, version: 3 });
    expect(kept(await draft(id))).toEqual(ALL);
  });

  it('treats a missing key as deleted when the request has the marker', async () => {
    const { id } = await seeded();
    expect(await rpc('saveStory', [id, { ...oldClient(await draft(id)), space: 1 }, 1])).toEqual({ ok: true, version: 2 });
    expect(Object.keys(await draft(id))).toEqual(['blocks']);
    expect(JSON.stringify(await draft(id))).not.toContain('pointIds');
  });

  it('never stores publish-only fields from the client, and validates the marker request strictly', async () => {
    const { id, m } = await seeded();
    const next = { ...spaceStory(m), space: 1, model: { revisionId: randomUUID() }, points: [point('p1', m, { gate: 'live' }), point('p2', m)] };
    expect(await rpc('saveStory', [id, next, 1])).toEqual({ ok: true, version: 2 });
    expect(JSON.stringify(await draft(id))).not.toMatch(/"gate"|"model"|"space"/);
    expect(await rpc('saveStory', [id, { ...next, tour: { enabled: true, start: null, steps: [step('gone')] } }, 2])).toMatchObject({ code: 'BAD_INPUT' });
    // 남의 것이거나 없는 캡처
    expect(await rpc('saveStory', [id, { ...spaceStory(randomUUID()), space: 1 }, 2])).toMatchObject({ code: 'BAD_INPUT' });
    expect((await row(id)).version).toBe(2);
  });

  it('checks the scenes of a conflict copy after filtering its links', async () => {
    const { id } = await seeded();
    const photos = Array.from({ length: 11 }, (_, i) => ({ id: `ph${i}`, title: 't', description: '', alt: '', mediaId: null, focus: null }));
    const copy = (pointIds: string[]) => ({ blocks: [{ id: 'full', type: 'scene', hidden: false, data: { title: '', text: '', points: photos, pointIds } }] });
    expect(await rpc('saveStoryCopies', [id, copy(['p1', 'p2'])])).toMatchObject({ code: 'BAD_INPUT', error: 'You can’t add more scenes.' });
    expect(await rpc('saveStoryCopies', [id, copy(['p1', 'p1', 'gone'])])).toEqual({ ok: true, version: 2 });
    expect((await draft(id)).blocks[2].data.pointIds).toEqual(['p1']);
  });

  it('keeps the new fields with the flag off, and leaves them out of the editor response', async () => {
    const { id } = await seeded();
    process.env.STORY_3D_ENABLED = '';
    expect((await load('studio-project-story', id)).data.draft).toEqual(oldClient(await draft(id)));
    expect(await rpc('saveStory', [id, { ...oldClient(await draft(id)), space: 1 }, 1])).toEqual({ ok: true, version: 2 });
    expect(kept(await draft(id))).toEqual(ALL);
  });

  it('keeps them through the conflict copy', async () => {
    const { id, m } = await seeded();
    const copy = { blocks: [{ id: 'words-copy', type: 'statement', hidden: false, data: { title: '', text: 'other tab', pointIds: ['gone', 'p2'] } }] };
    expect(await rpc('saveStoryCopies', [id, copy])).toEqual({ ok: true, version: 2 });
    expect(kept(await draft(id))).toEqual({ ...ALL, refs: [...ALL.refs, ['p2']] });
    expect((await draft(id)).points[0].capture.mediaId).toBe(m);
  });

  it('saves a conflict copy although the points it drops have lost their captures', async () => {
    const { id } = await seeded();
    const copy = { blocks: [{ id: 'words-copy', type: 'statement', hidden: false, data: { title: '', text: 'other tab', pointIds: ['p9'] } }], points: [point('p9', randomUUID())], space: 1 };
    expect(await rpc('saveStoryCopies', [id, copy])).toEqual({ ok: true, version: 2 });
    expect((await draft(id)).points.map((p: any) => p.id)).toEqual(['p1', 'p2']);
  });

  it('refuses a save without the marker that would push a block over its scenes', async () => {
    const { id } = await seeded(); // scenes 블록에 연결한 3D 장면 둘
    const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `ph${i}`, title: 't', description: '', alt: '', mediaId: null, focus: null }));
    const next = async (n: number) => { const d = oldClient(await draft(id)); d.blocks[1]!.data.points = photos(n); return d; };
    expect(await rpc('saveStory', [id, await next(11), 1])).toMatchObject({ code: 'BAD_INPUT', error: 'You can’t add more scenes.' });
    expect((await row(id)).version).toBe(1);
    expect(await rpc('saveStory', [id, await next(10), 1])).toEqual({ ok: true, version: 2 });
    // 그다음 space: 1 저장이 막히지 않는다
    expect(await rpc('saveStory', [id, { ...await draft(id), space: 1 }, 2])).toEqual({ ok: true, version: 3 });
  });

  it('keeps them when the journal adds to the story and when an entry is deleted', async () => {
    const { id } = await seeded();
    const entry = (await rpc('createJournalEntry', [id], 'journal')).entry;
    await rpc('saveJournalEntry', [entry.id, entry.version, { title: 'Day 1', excerptText: 'built' }], 'journal');
    for (const flag of ['1', '']) {
      process.env.STORY_3D_ENABLED = flag;
      expect(await rpc('addJournalToStory', [id, [entry.id]], 'journal')).toEqual({ ok: true, count: 1 });
      expect(kept(await draft(id))).toEqual({ ...ALL, refs: [...ALL.refs, undefined] });
    }
    expect(await rpc('deleteJournalEntry', [entry.id], 'journal')).toEqual({ ok: true });
    expect((await draft(id)).blocks[2].data.entries).toEqual([]);
    expect(kept(await draft(id))).toEqual({ ...ALL, refs: [...ALL.refs, undefined] });
  });

  it('does not let the start flow open over a story made of points only', async () => {
    const id = await work(); const m = await image();
    expect(await rpc('saveStory', [id, { blocks: [], points: [point('p1', m)], space: 1 }, 0])).toEqual({ ok: true, version: 1 });
    expect((await load('studio-story-start', id)).redirect).toBe(`/studio/projects/${id}/story`);
    expect((await load('project', id)).data.storyStart).toBeUndefined();
  });

  it('publishes with the flag off only the new fields that were already public', async () => {
    const { id, m } = await seeded();
    expect(await rpc('publishStory', [id, 1])).toEqual({ ok: true });
    const first = await published(id);
    expect(kept(first)).toEqual(ALL);
    expect((await row(id)).publishedMediaIds).toEqual([m]);
    // 초안에서 포인트를 늘리고 글을 고친 뒤, 플래그를 끄고 게시한다
    const next = { ...spaceStory(m), space: 1, points: [...spaceStory(m).points, point('p3', m)], tour: { enabled: true, start: null, steps: [step('p3'), step('p1')] } };
    next.blocks[0]!.data.text = 'edited'; next.blocks[1]!.data.pointIds = ['p3'];
    expect(await rpc('saveStory', [id, next, 1])).toEqual({ ok: true, version: 2 });
    process.env.STORY_3D_ENABLED = '';
    expect(await rpc('publishStory', [id, 2])).toEqual({ ok: true });
    const second = await published(id);
    expect(kept(second)).toEqual(ALL);
    expect(second.blocks[0].data.text).toBe('edited');
    expect((await row(id)).publishedMediaIds).toEqual([m]);
    expect((await story.storyState(me.id, id)).state).toBe('none'); // 다시 게시해도 바뀔 것이 없다
    // 방문자 응답에는 새 칸이 없다
    expect(JSON.stringify((await load('project', id)).data.story)).not.toMatch(/pointIds|"points":\[\{"id":"p/);
    // 직전 게시본이 없으면 초안의 새 칸은 싣지 않는다
    expect(await rpc('unpublishStory', [id])).toEqual({ ok: true });
    expect(await rpc('publishStory', [id, 2])).toEqual({ ok: true });
    expect(JSON.stringify(await published(id))).not.toMatch(/pointIds|"display3d"|"tour":/);
  });

  it('drops a carried point once its only block is hidden', async () => {
    const id = await work(); const m = await image();
    const content = { blocks: [{ id: 'a', type: 'scene', hidden: false, data: { title: '', text: 'x', pointIds: ['p1'] } }], points: [point('p1', m)], space: 1 };
    await rpc('saveStory', [id, content, 0]); await rpc('publishStory', [id, 1]);
    process.env.STORY_3D_ENABLED = '';
    await rpc('saveStory', [id, { blocks: [{ id: 'a', type: 'scene', hidden: true, data: { title: '', text: 'x' } }, { id: 'b', type: 'statement', hidden: false, data: { title: '', text: 'y' } }] }, 1]);
    expect(await rpc('publishStory', [id, 2])).toEqual({ ok: true });
    expect(Object.keys(await published(id))).not.toContain('points');
    expect((await row(id)).publishedMediaIds).toEqual([]);
  });
});
