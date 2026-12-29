// 작업실 작품 편집 화면의 로더 (S02): "바뀐 내용 N개" · 게시본 날짜 · 작품 구성의 수는 주인에게만, 플래그가 꺼지면 지금 응답 그대로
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

describe.skipIf(!url)('studio work editor loader', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const flag = process.env.CREATOR_SPACE_ENABLED; const dir = mkdtempSync(join(tmpdir(), 'lefa-draft-'));
  const on = () => { process.env.CREATOR_SPACE_ENABLED = '1'; };
  const off = () => { delete process.env.CREATOR_SPACE_ENABLED; };

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (as: Who, mod: string, fn: string, args: unknown[]) => wire.decode<Env>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  const load = async (name: string, params: Record<string, string>, as: Who | null, path: string, sp: Record<string, string> = {}) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify(params), __path: path })}`, as)).text());
  const editor = async (id: string) => (await load('studio-project', { id }, who.a, `/studio/projects/${id}`)).data;
  const row = async (id: string) => (await db.select().from(t.projects).where(o.eq(t.projects.id, id)))[0]!;
  const draft = async (id: string) => (await db.select().from(t.projectDrafts).where(o.eq(t.projectDrafts.projectId, id)))[0];
  const save = (id: string, changes: Record<string, { from: unknown; to: unknown }>, as: Who = who.a) => rpc(as, 'work-draft', 'saveWorkDraft', [id, changes, 'overview']);
  const work = async (as: Who, title: string, over: Partial<typeof import('@lefa/db')['projects']['$inferInsert']> = {}) => {
    const key = `media/${as.id}/${randomUUID()}.jpg`; const bytes = jpeg(title);
    await storage.put(key, bytes);
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 40, height: 30, bytes: bytes.length }).returning();
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, slug: randomUUID(), title, description: 'first words', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date(), rights: { by: as.id, at: new Date().toISOString(), via: 'studio' },
      coverMediaId: m!.id, publishedCoverMediaId: m!.id, ...over }).returning();
    await db.insert(t.projectMedia).values({ projectId: p!.id, mediaId: m!.id, position: 0 });
    await db.insert(t.projectMediaPublished).values({ projectId: p!.id, mediaId: m!.id, position: 0 });
    return { id: p!.id, mediaId: m!.id };
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = join(dir, 'storage');
    useFakePack(dir);
    on();
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `draft-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `draft${name}${stamp}`.slice(0, 24), displayName: `Draft ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
  });
  afterAll(() => { if (flag === undefined) off(); else process.env.CREATOR_SPACE_ENABLED = flag; rmSync(dir, { recursive: true, force: true }); });

  it('counts unpublished changes and the pieces of a work for its owner only', async () => {
    const w = await work(who.a, `Editor ${stamp}`);
    await db.insert(t.journalEntries).values([{ projectId: w.id, title: 'one', position: 0 }, { projectId: w.id, title: 'two', position: 1 }]);
    await db.insert(t.workStories).values({ workId: w.id, version: 1, draft: { blocks: [{ id: 'b1', type: 'detail', hidden: false, data: { points: [{ id: 'p1', title: 'x', description: '', alt: '', mediaId: null, focus: null }] } }] } });

    let page = await editor(w.id);
    expect(page.publishInfo.changes).toBe(1); // 새 전시 구성
    expect(page.publishInfo.contentPublishedAt).toBeTruthy();
    expect(page.composition).toEqual({ blocks: 1, scenes: 1, storyChanged: true, journal: 2, journalPublic: 0 });

    await save(w.id, { title: { from: `Editor ${stamp}`, to: 'Renamed' }, designReference: { from: false, to: true } });
    page = await editor(w.id);
    expect(page.publishInfo.changes).toBe(3);
    expect(page.p.title).toBe('Renamed');
    expect(page.workMeta.designReference).toBe(true);
    expect((await row(w.id)).title).toBe(`Editor ${stamp}`);

    expect((await load('studio-project', { id: w.id }, who.b, `/studio/projects/${w.id}`)).notFound).toBe(true);
    off();
    page = await editor(w.id);
    expect(page.publishInfo).toBeUndefined();
    expect(page.composition).toBeUndefined();
    expect(page.work).toBeUndefined();
    on();
  });
});
