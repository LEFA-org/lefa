// 작품 전용 랜딩의 로더 (통합 — lefa_test DB, 실제 웹 경로): 플래그 · 권한 · 비공개 장면 · 캡처만 공개 (PRD R19)
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { point, step } from './fixtures/story-space';

const url = process.env.DATABASE_URL_TEST;
/* eslint-disable @typescript-eslint/no-explicit-any */

function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1'); return Buffer.concat([head, data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', randomBytes(8)), chunk('IEND', Buffer.alloc(0))]);
}
const VIEW = { position: [11.5, 22.5, 33.5] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40, roll: 0, ortho: null };

describe.skipIf(!url)('project show page loader', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who = {} as Record<'me' | 'fan' | 'other', Who>;
  const flags = [process.env.CREATOR_SPACE_ENABLED, process.env.STORY_3D_ENABLED];

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who = who.me) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any }>(await res.text()).data;
  };
  const load = async (name: string, id: string, as: Who | null = null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify({ id }), __path: `/projects/${id}` })}`, as)).text());
  const show = async (id: string, as: Who | null = null, sp: Record<string, string> = {}) => (await load('project-show', id, as, sp)).data;

  const revision = async (projectId: string) => {
    const key = `packages/show-${randomUUID()}`;
    await storage.put(`${key}/manifest.json`, JSON.stringify({ id_source: 'litor' }));
    await storage.put(`${key}/parts.json`, JSON.stringify({ parts: [{ designation: '3001', name: 'Brick' }], colors: [{ code: 4, name: 'Red', rgb: '#ff0000' }],
      instances: [['9001', 1], ['9002', 2], ['9003', 3]].map(([id, step]) => ({ id, part: 0, color: 4, step, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] })) }));
    const [r] = await db.insert(t.revisions).values({ projectId, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status: 'ready', packageKey: key, partCount: 3, capabilities: { view3d: true, partSelection: true, poses: false }, publishedAt: new Date() }).returning();
    return r!.id;
  };
  const work = async (over: Record<string, unknown> = {}, permissions: Record<string, unknown> = {}) => {
    const [p] = await db.insert(t.projects).values({ ownerId: who.me.id, slug: randomUUID(), title: 'Elephant', permissions: { ...t.DEFAULT_PERMISSIONS, ...permissions } as never, status: 'published', publishedAt: new Date(), visibility: 'public', rights: { by: who.me.id, at: new Date().toISOString(), via: 'studio' }, ...over }).returning();
    const rev = await revision(p!.id);
    await db.update(t.projects).set({ currentRevisionId: rev }).where(o.eq(t.projects.id, p!.id));
    return { id: p!.id, rev };
  };
  const capture = async (workId: string) => {
    const body = new FormData(); body.set('__args', wire.encode([workId, { __form: 0 }])); body.set('__0:file', new File([new Uint8Array(png(800, 600))], 'scene.png', { type: 'image/png' }));
    const res = await web('/api/rpc/story-space/uploadSceneCapture', who.me, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } });
    return wire.decode<{ data?: any }>(await res.text()).data.file.id as string;
  };
  const scene = (id: string, mediaId: string, rev: string, over: Record<string, unknown> = {}) =>
    point(id, mediaId, { title: `Title ${id}`, description: `Desc ${id}`, alt: `Alt ${id}`, source: { revisionId: rev, partIds: ['9001'] }, view: VIEW, capture: { mediaId, revisionId: rev }, ...over });
  /** 장면 p1 · p2와 감춘 장면, 투어는 p2 → p1 */
  const published = async (over: Record<string, unknown> = {}, workOver: Record<string, unknown> = {}, permissions: Record<string, unknown> = {}) => {
    const w = await work(workOver, permissions); const a = await capture(w.id); const b = await capture(w.id); const c = await capture(w.id);
    const doc = { blocks: [], points: [scene('p1', a, w.rev), scene('p2', b, w.rev), scene('secret', c, w.rev, { hidden: true })],
      tour: { enabled: true, start: VIEW, steps: [step('p2'), step('p1'), step('secret')] }, display3d: 'live', space: 1, ...over };
    expect(await rpc('stories', 'saveStory', [w.id, doc, 0])).toEqual({ ok: true, version: 1 });
    expect(await rpc('stories', 'publishStory', [w.id, 1])).toEqual({ ok: true });
    return { ...w, a, b, c };
  };
  const captureOnly = (data: any, rev: string) => {
    expect(data.model).toBeNull();
    expect(data.build).toBeNull();
    const json = JSON.stringify(data);
    expect(json).not.toContain(rev);
    // 부품 번호는 따옴표까지 맞춘다: 무작위 UUID · 시각에도 9001이 들어갈 수 있다
    expect(json).not.toMatch(/"revisionId"|"partIds"|"live"|"view"|"position"|"9001"|11\.5,22\.5,33\.5/);
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-project-show-'));
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['me', 'fan', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `show-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `show${name}${stamp}`.slice(0, 24), displayName: `Show ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
    await db.insert(t.follows).values({ followerId: who.fan.id, followeeId: who.me.id });
  });
  beforeEach(async () => { process.env.CREATOR_SPACE_ENABLED = '1'; process.env.STORY_3D_ENABLED = '1'; await db.execute(o.sql`delete from rate_hits`); });
  afterAll(() => {
    for (const [k, v] of [['CREATOR_SPACE_ENABLED', flags[0]], ['STORY_3D_ENABLED', flags[1]]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  it('does not exist, and the work page has no button, unless both flags are on', async () => {
    const s = await published();
    expect((await load('project', s.id)).data.show).toBe(true);
    for (const flag of ['STORY_3D_ENABLED', 'CREATOR_SPACE_ENABLED']) {
      process.env[flag] = '';
      expect((await load('project-show', s.id, who.me)).notFound).toBe(true);
      expect(Object.keys((await load('project', s.id)).data)).not.toContain('show');
      process.env[flag] = '1';
    }
  });

  it('answers like the work page for a work the viewer cannot see', async () => {
    const s = await published({}, { visibility: 'private' });
    for (const as of [null, who.other]) expect(await load('project-show', s.id, as)).toEqual(await load('project', s.id, as));
    expect((await show(s.id, who.me)).work.title).toBe('Elephant');
    expect((await load('project-show', randomUUID())).notFound).toBe(true);
  });

  it('gives the scenes in tour order with the 3D values, and no private scene', async () => {
    const s = await published({}, { kind: 'buildable' });
    const data = await show(s.id);
    expect(data.scenes.map((x: any) => x.id)).toEqual(['p2', 'p1']);
    expect(data.scenes[0].live).toEqual({ partIds: ['9001'], view: VIEW, style: { color: null, outline: true, dim: 0.6 } });
    expect(data.scenes[0].image).toMatchObject({ width: 800, height: 600 });
    expect(data.model).toMatchObject({ revisionId: s.rev, start: VIEW });
    expect(data.build).toEqual({ total: 3, steps: [{ index: 1, count: 1 }, { index: 2, count: 2 }, { index: 3, count: 3 }] });
    expect(data.work.partCount).toBe(3);
    const json = JSON.stringify(data);
    for (const x of ['Title secret', 'Desc secret', 'Alt secret', 'secret', s.c]) expect(json).not.toContain(x);
  });

  it('shows no assembly for a showcase work or when the parts are not shared', async () => {
    const showcase = await published();
    expect((await show(showcase.id)).build).toBeNull();
    const closed = await published({}, { kind: 'buildable' }, { viewParts: 'nobody' });
    expect((await show(closed.id)).build).toBeNull();
    expect((await show(closed.id)).model).not.toBeNull();
  });

  it('sends no version, parts or camera when the story is captures only', async () => {
    const s = await published({ display3d: undefined }, { kind: 'buildable' });
    const data = await show(s.id);
    captureOnly(data, s.rev);
    expect(data.scenes.map((x: any) => [x.id, x.title, !!x.image])).toEqual([['p2', 'Title p2', true], ['p1', 'Title p1', true]]);
  });

  it('asks for the model permission on every visit', async () => {
    const s = await published();
    await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewModel: 'followers' } }).where(o.eq(t.projects.id, s.id));
    expect((await show(s.id, who.fan)).model).toMatchObject({ revisionId: s.rev });
    for (const as of [null, who.other]) captureOnly(await show(s.id, as), s.rev);
  });

  it('shows the model of a work without scenes only to those who may see it', async () => {
    const w = await work();
    const data = await show(w.id);
    expect(data.scenes).toEqual([]);
    expect(data.model).toMatchObject({ revisionId: w.rev, start: null });
    expect(data.build).toBeNull();
    const closed = await work({}, { viewModel: 'nobody' });
    expect((await show(closed.id)).model).toBeNull();
    expect(Object.keys((await load('project', closed.id)).data)).not.toContain('show');
  });

  it('keeps 3D scenes out of an approved copy, and shows a held work to others only as that copy', async () => {
    const s = await published({ blocks: [{ id: 'b1', type: 'statement', hidden: false, data: { text: 'Approved words', pointIds: ['p1'] } }] });
    const sent = await rpc('publication', 'submit', [s.id, { authorName: false, photos: [], video: null, story: true, viewer: false }, { snsUse: false, coPost: false, viewerCopy: false }]);
    const [pu] = await db.update(t.publications).set({ status: 'approved', reviewedAt: new Date() }).where(o.eq(t.publications.id, sent.id)).returning();
    expect(pu!.mediaIds).toEqual([]);
    expect(JSON.stringify(pu!.snapshot)).not.toMatch(/"(points|pointIds|tour|display3d|model)"|Title p1/);
    await db.update(t.projects).set({ publicHold: true }).where(o.eq(t.projects.id, s.id));
    const [capture] = await db.select({ key: t.media.storageKey }).from(t.media).where(o.eq(t.media.id, s.a));
    for (const as of [null, who.other]) {
      expect((await load('project-show', s.id, as)).notFound).toBe(true);
      const page = (await load('project', s.id, as)).data;
      expect(Object.keys(page)).toEqual(['publication']);
      expect(JSON.stringify(page)).not.toContain(s.rev);
      expect((await web(`/files/${capture!.key}`, as)).status).toBe(404);
      expect((await web(`/api/public/files/${pu!.id}/${s.a}`, as)).status).toBe(404);
      expect((await web(`/api/revisions/${s.rev}/files/manifest.json`, as)).status).toBe(404);
    }
    expect((await show(s.id, who.me)).work.title).toBe('Elephant');
    // 보류를 풀기 전 확인 창: 승인본에 없던 3D 장면(감춘 것 빼고)이 함께 보인다
    expect((await load('studio-project-publish', s.id, who.me)).data.approval.reveals).toMatchObject({ blocks: 1, scenes: 2 });
  });

  it('keeps the button on every tab of a work that shows captures only', async () => {
    const s = await published({}, {}, { viewModel: 'nobody' });
    for (const tab of ['overview', 'parts', 'comments']) expect((await load('project', s.id, null, { tab })).data.show, tab).toBe(true);
  });

  it('keeps following the series the visitor came from', async () => {
    const a = await work({ title: 'One' }); const b = await work({ title: 'Two' });
    const [series] = await db.insert(t.series).values({ ownerId: who.me.id, title: 'Line', visibility: 'unlisted' }).returning();
    await db.insert(t.seriesWorks).values([{ seriesId: series!.id, projectId: a.id, position: 0 }, { seriesId: series!.id, projectId: b.id, position: 1 }]);
    expect((await show(a.id, null, { series: series!.id })).next).toMatchObject({ id: b.id, series: series!.id });
  });

  it('leads to the next public work of the artist', async () => {
    const first = await work({ title: 'Older', publishedAt: new Date('2025-01-01') });
    const hidden = await work({ title: 'Hidden', visibility: 'private', publishedAt: new Date('2025-01-02') });
    const now = await work({ title: 'Newer', publishedAt: new Date('2025-01-03') });
    const data = await show(now.id);
    expect(data.next).toMatchObject({ id: first.id, title: 'Older' });
    expect(data.next.id).not.toBe(hidden.id);
    expect(data.author).toMatchObject({ id: who.me.id, displayName: 'Show me' });
  });
});
