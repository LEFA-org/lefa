// 저장한 3D 장면으로 만들기 (D06) · 작품 화면의 담긴 시리즈 (R09) — 통합 (lefa_test DB, 실제 웹 경로)
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PROJECTS_MAX } from '../src/lib/media-project-config';
import { point, step } from './fixtures/story-space';

const url = process.env.DATABASE_URL_TEST;
/* eslint-disable @typescript-eslint/no-explicit-any */

function png(width: number, height: number, extra = 0, text = ''): Buffer {
  const chunk = (type: string, data: Buffer) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1'); return Buffer.concat([head, data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...(text ? [chunk('tEXt', Buffer.from(text, 'latin1'))] : []), chunk('IDAT', Buffer.alloc(1 + extra)), chunk('IEND', Buffer.alloc(0))]);
}

const VIEW = { position: [11.5, 22.5, 33.5] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40, roll: 0, ortho: null };
const FLAGS = ['CREATOR_SPACE_ENABLED', 'STORY_3D_ENABLED', 'MEDIA_LAB_V2', 'MEDIA_LAB'] as const;

describe.skipIf(!url)('make from 3D scenes, and series a work is in', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let scene: typeof import('../src/lib/media-scene');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who = {} as Record<'me' | 'other', Who>;
  const before = FLAGS.map((k) => process.env[k]);

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const send = async (mod: string, fn: string, body: string | FormData, as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1', ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}) } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) };
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null = who.me) => (await send(mod, fn, wire.encode(args), as)).data;
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify(params), __path: path })}`, as)).text()).data;
  const projectPage = (id: string, as: Who | null = null, sp: Record<string, string> = {}) => load('project', `/projects/${id}`, { id }, as, sp);

  const work = async (title = 'Elephant', visibility: 'public' | 'private' = 'public') => {
    const [p] = await db.insert(t.projects).values({ ownerId: who.me.id, slug: randomUUID(), title, permissions: t.DEFAULT_PERMISSIONS as never, status: 'published', publishedAt: new Date(), visibility, rights: { by: who.me.id, at: new Date().toISOString(), via: 'studio' } }).returning();
    const key = `packages/reuse-${randomUUID()}`;
    await storage.put(`${key}/manifest.json`, JSON.stringify({ id_source: 'litor' }));
    await storage.put(`${key}/parts.json`, JSON.stringify({ parts: [{ designation: '3001', name: 'Brick' }], colors: [{ code: 4, name: 'Red', rgb: '#ff0000' }], instances: [{ id: '9001', part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] }));
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status: 'ready', packageKey: key, capabilities: { view3d: true, partSelection: true, poses: false }, publishedAt: new Date() }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    return { id: p!.id, rev: r!.id };
  };
  const capture = async (workId: string) => {
    const body = new FormData(); body.set('__args', wire.encode([workId, { __form: 0 }])); body.set('__0:file', new File([new Uint8Array(png(800, 600, Math.floor(Math.random() * 500)))], 'scene.png', { type: 'image/png' }));
    return (await send('story-space', 'uploadSceneCapture', body, who.me)).data.file.id as string;
  };
  const scenePoint = (id: string, mediaId: string | null, rev: string, over: Record<string, unknown> = {}) =>
    point(id, mediaId, { title: `Title ${id}`, description: `Desc ${id}`, alt: `Alt ${id}`, source: { revisionId: rev, partIds: ['9001'] }, view: VIEW, ...(mediaId ? { capture: { mediaId, revisionId: rev } } : {}), ...over });
  /** p1 · p2(투어는 p2 → p1) · p3(캡처 없음, 긴 제목) */
  const seeded = async (extra: (rev: string) => unknown[] = () => []) => {
    const w = await work(); const a = await capture(w.id); const b = await capture(w.id);
    const long = 'A very long scene title that goes past thirty';
    const points = [scenePoint('p1', a, w.rev), scenePoint('p2', b, w.rev, { title: long }), scenePoint('p3', null, w.rev), ...extra(w.rev)];
    const doc = { blocks: [], points, tour: { enabled: true, start: VIEW, steps: [step('p2'), step('p1')] }, space: 1 };
    expect(await rpc('stories', 'saveStory', [w.id, doc, 0])).toEqual({ ok: true, version: 1 });
    return { ...w, a, b, long };
  };
  const input = (over: Record<string, unknown> = {}) => ({ format: 'detail', aspect: '9:16', pointIds: ['p2', 'p1'], titles: { p2: 'Trunk' }, requestId: randomUUID(), ...over });
  const made = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const assetsOf = (id: string) => db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id)).orderBy(t.mediaProjectAssets.position);
  const draftOf = async (id: string) => (await db.select().from(t.workStories).where(o.eq(t.workStories.workId, id)))[0]!.draft;
  const count = async () => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.me.id))).length;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-story-reuse-'));
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); scene = await import('../src/lib/media-scene');
    for (const name of ['me', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `reuse-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `ru${name}${stamp}`.slice(0, 24), displayName: `Reuse ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
  });
  beforeEach(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1'; process.env.STORY_3D_ENABLED = '1'; process.env.MEDIA_LAB_V2 = '1'; delete process.env.MEDIA_LAB;
    await db.execute(o.sql`delete from rate_hits`);
    await db.delete(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.me.id));
  });
  afterAll(() => { FLAGS.forEach((k, i) => { if (before[i] === undefined) delete process.env[k]; else process.env[k] = before[i]; }); });

  describe('make from scenes', () => {
    it('lists the saved scenes, tour order first, for the owner only', async () => {
      const w = await seeded();
      const r = await rpc('story-reuse', 'storyReuseScenes', [w.id]);
      expect(r.work).toEqual({ id: w.id, title: 'Elephant' });
      expect(r.scenes.map((s: any) => [s.pointId, s.inTour, !!s.image])).toEqual([['p2', true, true], ['p1', true, true], ['p3', false, false]]);
      for (const as of [who.other, null]) expect(await rpc('story-reuse', 'storyReuseScenes', [w.id], as)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await rpc('story-reuse', 'makeFromScenes', [w.id, input()], who.other)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await rpc('story-reuse', 'storyReuseScenes', ['nope'])).toMatchObject({ code: 'NOT_FOUND' });
    });

    it('makes a video copy that leaves the story alone', async () => {
      const w = await seeded(); const before = await draftOf(w.id);
      const r = await rpc('story-reuse', 'makeFromScenes', [w.id, input()]);
      expect(r).toMatchObject({ ok: true, replayed: false });
      const p = await made(r.id);
      expect(p).toMatchObject({ kind: 'video', mode: 'quick', aspect: '9:16', workId: w.id, title: 'Elephant', ownerId: who.me.id });
      const s = p.snapshot as any;
      expect(scene.validateSnapshot(s).ok).toBe(true);
      expect(s.viewpoints.map((v: any) => [v.id, v.title, v.description, v.alt, v.source.whole])).toEqual([['p2', 'Trunk', 'Desc p2', 'Alt p2', true], ['p1', 'Title p1', 'Desc p1', 'Alt p1', true]]);
      expect(s.viewpointTitleOnly).toBe(true);
      expect((await assetsOf(r.id)).map((a) => [a.mediaId, a.status, (a.meta as any).from])).toEqual([[w.b, 'ready', 'story'], [w.a, 'ready', 'story']]);
      expect(await draftOf(w.id)).toEqual(before);
    });

    it('makes a story video, card news and photos', async () => {
      const w = await seeded();
      const story = await made((await rpc('story-reuse', 'makeFromScenes', [w.id, input({ format: 'story', aspect: '16:9' })])).id);
      expect((story.snapshot as any).tracks.map((x: any) => x.id)).toContain('track-vp-sub');
      expect(story.durationS).toBeGreaterThan(5);
      const cards = await made((await rpc('story-reuse', 'makeFromScenes', [w.id, input({ format: 'cards', aspect: '4:5' })])).id);
      expect(cards).toMatchObject({ kind: 'image', mode: null, aspect: '4:5' });
      expect(cards.snapshot).toMatchObject({ viewpointFormat: 'card-news', viewpointNoWhole: true });
      const photo = await made((await rpc('story-reuse', 'makeFromScenes', [w.id, input({ format: 'photo', aspect: '1:1' })])).id);
      expect(photo).toMatchObject({ kind: 'image', aspect: '1:1' });
      expect((photo.snapshot as any).scenes[0].assetRefs).toHaveLength(2);
      expect(scene.invalidViewpointIds(photo.snapshot as any)).toEqual([]);
    });

    it('returns the same project for the same request', async () => {
      const w = await seeded(); const same = input();
      const first = await rpc('story-reuse', 'makeFromScenes', [w.id, same]);
      expect(await rpc('story-reuse', 'makeFromScenes', [w.id, same])).toEqual({ ok: true, id: first.id, replayed: true });
      expect(await count()).toBe(1);
    });

    it('refuses bad choices without making anything', async () => {
      const w = await seeded();
      const bad = async (over: Record<string, unknown>) => (await rpc('story-reuse', 'makeFromScenes', [w.id, input(over)])).error as string;
      expect(await bad({ titles: {} })).toBe('Shorten the scene titles that are too long.');
      expect(await bad({ titles: { p2: 'x'.repeat(31) } })).toBe('Shorten the scene titles that are too long.');
      expect(await bad({ pointIds: [] })).toBe('Choose at least one scene.');
      expect(await bad({ pointIds: Array.from({ length: 9 }, (_, i) => `q${i}`) })).toBe('Choose fewer scenes.');
      expect(await bad({ pointIds: ['p1', 'p1'] })).toBe('Reload the page and try again.');
      expect(await bad({ pointIds: ['p1', 'gone'] })).toBe('Reload the page and try again.');
      expect(await bad({ pointIds: ['p3'] })).toBe('A scene image is missing. Capture that scene again.');
      expect(await bad({ format: 'cards', aspect: '9:16' })).toBe('Reload the page and try again.');
      expect(await bad({ format: 'assembly' })).toBe('Reload the page and try again.');
      expect(await bad({ requestId: 'x' })).toBe('Reload the page and try again.');
      expect(await count()).toBe(0);
    });

    it('does not use a picture that is not this work’s capture', async () => {
      const w = await seeded(); const elsewhere = await seeded();
      // 저장 확인을 지나 초안에 남의 작품 캡처가 있어도 쓰지 않는다
      await db.execute(o.sql`update work_stories set draft = replace(draft::text, ${w.a}, ${elsewhere.a})::jsonb where work_id = ${w.id}`);
      expect(await rpc('story-reuse', 'makeFromScenes', [w.id, input()])).toMatchObject({ error: 'A scene image is missing. Capture that scene again.' });
      expect((await rpc('story-reuse', 'storyReuseScenes', [w.id])).scenes.find((s: any) => s.pointId === 'p1').image).toBeNull();
    });

    it('stops at the project limit', async () => {
      const w = await seeded();
      await db.insert(t.mediaProjects).values(Array.from({ length: PROJECTS_MAX }, () => ({ ownerId: who.me.id, title: 'x', aspect: '9:16' as const, durationS: 3, template: 'blank', sourceKind: 'photos' as const })));
      expect(await rpc('story-reuse', 'makeFromScenes', [w.id, input()])).toMatchObject({ code: 'LIMIT' });
    });

    it('keeps the capture while a copy uses it, after the scene is removed', async () => {
      const w = await seeded();
      expect(await rpc('story-reuse', 'makeFromScenes', [w.id, input()])).toMatchObject({ ok: true });
      expect(await rpc('stories', 'saveStory', [w.id, { blocks: [], points: [], space: 1 }, 1])).toEqual({ ok: true, version: 2 });
      await db.execute(o.sql`update media set created_at = now() - interval '48 hours' where id in (${w.a}, ${w.b})`);
      await capture(w.id); // 올릴 때 안 쓰는 캡처를 치운다
      expect(await db.select().from(t.media).where(o.inArray(t.media.id, [w.a, w.b]))).toHaveLength(2);
    });

    it('is not there when a flag is off', async () => {
      const w = await seeded();
      const reuse = async () => (await load('studio-media', '/studio/media', {}, who.me, { work: w.id }));
      expect((await reuse()).reuse).toBe(true);
      for (const [key, value] of [['STORY_3D_ENABLED', ''], ['MEDIA_LAB_V2', ''], ['CREATOR_SPACE_ENABLED', ''], ['MEDIA_LAB', '0']] as const) {
        const old = process.env[key]; process.env[key] = value;
        expect((await send('story-reuse', 'makeFromScenes', wire.encode([w.id, input()]), who.me)).notFound, key).toBe(true);
        expect((await reuse())?.reuse, key).toBeUndefined();
        if (old === undefined) delete process.env[key]; else process.env[key] = old;
      }
      expect(await count()).toBe(0);
    });
  });

  describe('series a work is in', () => {
    const series = async (title: string, visibility: 'public' | 'link' | 'private', works: string[]) => {
      const [s] = await db.insert(t.series).values({ ownerId: who.me.id, title, visibility: visibility as never }).returning();
      await db.insert(t.seriesWorks).values(works.map((projectId, position) => ({ seriesId: s!.id, projectId, position })));
      return s!.id;
    };

    it('lists public series only and counts what the visitor can open', async () => {
      const a = await work('First'); const b = await work('Second'); const c = await work('Third'); const hidden = await work('Hidden', 'private');
      const rally = await series('Rally', 'public', [a.id, hidden.id, b.id, c.id]);
      const red = await series('Red', 'public', [b.id]);
      await series('Secret', 'private', [b.id]);
      expect((await projectPage(b.id)).seriesList).toEqual([
        expect.objectContaining({ id: rally, title: 'Rally', position: 2, count: 3 }),
        expect.objectContaining({ id: red, title: 'Red', position: 1, count: 1 }),
      ]);
      expect(JSON.stringify(await projectPage(b.id))).not.toContain('Secret');
      // 시리즈에서 들어오면 이전 · 다음만
      const from = await projectPage(b.id, null, { series: rally });
      expect(from.seriesNav.series.id).toBe(rally);
      expect(from).not.toHaveProperty('seriesList');
      expect(await projectPage(b.id, null, { tab: 'parts' })).not.toHaveProperty('seriesList');
    });

    it('adds nothing for a work in no series, a private work or with creator space off', async () => {
      const alone = await work('Alone'); const mine = await work('Mine', 'private');
      await series('Private works', 'public', [mine.id]);
      expect(await projectPage(alone.id)).not.toHaveProperty('seriesList');
      expect(await projectPage(mine.id, who.me)).not.toHaveProperty('seriesList');
      const shown = await work('Shown'); await series('Shown', 'public', [shown.id]);
      expect((await projectPage(shown.id)).seriesList).toHaveLength(1);
      process.env.CREATOR_SPACE_ENABLED = '';
      expect(await projectPage(shown.id)).not.toHaveProperty('seriesList');
    });
  });
});
