// 선택형 3D 스토리의 서버 쪽 (통합 — lefa_test DB, 실제 웹 경로): 게시 때 고정 · 게시 지문 · 버전 비교 ·
// 방문자 응답의 허용 목록 (PRD R19: 캡처만 공개면 새 칸에 버전 · 부품 · 카메라가 없고 비공개 장면은 글도 썸네일도 안 나간다) ·
// 장면 캡처 업로드와 정리 · 저장 때 확인 · '@point' 감상 · 블록 0개
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { putPoint, withBlocks } from '../src/lib/story-space';
import type { StoryDoc } from '../src/lib/story-config';
import { STORY_SPACE_LIMITS } from '../src/lib/story-space-config';
import { point, step } from './fixtures/story-space';

const url = process.env.DATABASE_URL_TEST;
/* eslint-disable @typescript-eslint/no-explicit-any */

function png(width: number, height: number, extra = 0, text = ''): Buffer {
  const chunk = (type: string, data: Buffer) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1'); return Buffer.concat([head, data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...(text ? [chunk('tEXt', Buffer.from(text, 'latin1'))] : []), chunk('IDAT', Buffer.alloc(1 + extra)), chunk('IEND', Buffer.alloc(0))]);
}

const VIEW = { position: [11.5, 22.5, 33.5] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40, roll: 0, ortho: null };
const PARTS = ['9001', '9002'];

describe.skipIf(!url)('3D story server', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let story: typeof import('../src/lib/story');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who = {} as Record<'me' | 'fan' | 'other', Who>;
  const flags = [process.env.CREATOR_SPACE_ENABLED, process.env.STORY_3D_ENABLED];

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const send = async (mod: string, fn: string, body: string | FormData, as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1', ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}) } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) };
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null = who.me) => (await send(mod, fn, wire.encode(args), as)).data;
  const upload = (workId: string, bytes: Buffer, as: Who | null = who.me, type = 'image/png') => {
    const body = new FormData(); body.set('__args', wire.encode([workId, { __form: 0 }])); body.set('__0:file', new File([new Uint8Array(bytes)], 'scene.png', { type }));
    return send('story-space', 'uploadSceneCapture', body, as);
  };
  const load = async (name: string, id: string, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify({ id }), __path: `/projects/${id}` })}`, as)).text()).data;
  const fileStatus = async (path: string, as: Who | null = null) => (await web(path, as)).status;

  /** 부품이 든 ready 버전 하나. parts = [id, x, color] */
  const revision = async (projectId: string, number: number, parts: [string, number, number][] = [['9001', 0, 4], ['9002', 20, 4]], over: Record<string, unknown> = {}, idSource = 'litor') => {
    const key = `packages/sp-${randomUUID()}`;
    await storage.put(`${key}/manifest.json`, JSON.stringify({ id_source: idSource }));
    await storage.put(`${key}/parts.json`, JSON.stringify({ parts: [{ designation: '3001', name: 'Brick' }], colors: [{ code: 4, name: 'Red', rgb: '#ff0000' }, { code: 1, name: 'Blue', rgb: '#0000ff' }],
      instances: parts.map(([id, x, color]) => ({ id, part: 0, color, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1] })) }));
    const [r] = await db.insert(t.revisions).values({ projectId, number, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status: 'ready', packageKey: key, capabilities: { view3d: true, partSelection: true, poses: false }, publishedAt: new Date(), ...over }).returning();
    return r!.id;
  };
  const setCurrent = (id: string, rev: string) => db.update(t.projects).set({ currentRevisionId: rev }).where(o.eq(t.projects.id, id));
  const work = async (permissions: Record<string, unknown> = {}, as: Who = who.me) => {
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, slug: randomUUID(), title: 'Elephant', permissions: { ...t.DEFAULT_PERMISSIONS, ...permissions } as never, status: 'published', publishedAt: new Date(), visibility: 'public', rights: { by: as.id, at: new Date().toISOString(), via: 'studio' } }).returning();
    const rev = await revision(p!.id, 1);
    await setCurrent(p!.id, rev);
    return { id: p!.id, rev };
  };
  const capture = async (workId: string, as: Who = who.me) => (await upload(workId, png(800, 600, Math.floor(Math.random() * 500)), as)).data.file.id as string;
  const scene = (id: string, mediaId: string | null, rev: string, over: Record<string, unknown> = {}) =>
    point(id, mediaId, { title: `Title ${id}`, description: `Desc ${id}`, alt: `Alt ${id}`, source: { revisionId: rev, partIds: PARTS }, view: VIEW, ...(mediaId ? { capture: { mediaId, revisionId: rev } } : {}), ...over });
  const block = (id: string, pointIds: string[], over: Record<string, unknown> = {}) => ({ id, type: 'scene', hidden: false, data: { title: '', text: '', points: [], pointIds }, ...over });
  /** 캡처 두 장을 올리고 p1 · p2 · 투어가 든 문서를 저장한다 */
  const seeded = async (over: Record<string, unknown> = {}, permissions: Record<string, unknown> = {}) => {
    const w = await work(permissions); const a = await capture(w.id); const b = await capture(w.id);
    const doc = { blocks: [block('scenes', ['p1', 'p2'])], points: [scene('p1', a, w.rev), scene('p2', b, w.rev)], tour: { enabled: true, start: VIEW, steps: [step('p1'), step('p2')] }, display3d: 'live', space: 1, ...over };
    expect(await rpc('stories', 'saveStory', [w.id, doc, 0])).toEqual({ ok: true, version: 1 });
    return { ...w, a, b, doc };
  };
  const row = async (id: string) => (await db.select().from(t.workStories).where(o.eq(t.workStories.workId, id)))[0]!;
  const published = async (id: string) => (await row(id)).published as any;
  const publish = async (id: string, version = 1) => expect(await rpc('stories', 'publishStory', [id, version])).toEqual({ ok: true });
  const visitor = async (id: string, as: Who | null = null, sp: Record<string, string> = {}) => (await load('project', id, as, sp)).story;
  const keyOf = async (id: string) => (await db.select().from(t.media).where(o.eq(t.media.id, id)))[0]?.storageKey;
  const age = (ids: string[], hours: number) => db.execute(o.sql`update media set created_at = now() - make_interval(hours => ${hours}) where id in (${o.sql.join(ids.map((i) => o.sql`${i}`), o.sql`, `)})`);
  /** 새 칸에 버전 · 부품 · 카메라가 하나도 없다 */
  const captureOnly = (s: any, revisions: string[]) => {
    const json = JSON.stringify([s.space, s.blocks, s.spaceComments, s.spaceScene]);
    for (const rev of revisions) expect(json).not.toContain(rev);
    expect(json).not.toMatch(/"revisionId"|"partIds"|"view"|"position"|"target"|"live"|"model"|"start"|"source"|"gate"|9001|33\.5/);
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-story-space-server-'));
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); story = await import('../src/lib/story');
    for (const name of ['me', 'fan', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `sp-srv-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `spv${name}${stamp}`.slice(0, 24), displayName: `Space ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
    await db.insert(t.follows).values({ followerId: who.fan.id, followeeId: who.me.id });
  });
  beforeEach(async () => { process.env.STORY_3D_ENABLED = '1'; await db.execute(o.sql`delete from rate_hits`); });
  afterAll(() => {
    for (const [k, v] of [['CREATOR_SPACE_ENABLED', flags[0]], ['STORY_3D_ENABLED', flags[1]]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  describe('capture upload', () => {
    it('stores a scene capture for the owner only, outside the gallery and the photo picker', async () => {
      const w = await work();
      const r = await upload(w.id, png(1600, 900, 10, 'Comment\0HOME-GPS'));
      expect(r.data).toMatchObject({ ok: true, file: { width: 1600, height: 900, video: false } });
      const [m] = await db.select().from(t.media).where(o.eq(t.media.id, r.data.file.id));
      expect(m).toMatchObject({ kind: 'snapshot', ownerId: who.me.id });
      expect(m!.storageKey).toMatch(new RegExp(`^media/${who.me.id}/scene-${w.id}-[0-9a-f-]{36}\\.png$`));
      expect(Buffer.from(await storage.readBuffer(m!.storageKey)).includes('HOME-GPS')).toBe(false); // 메타데이터는 남기지 않는다
      expect(await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, w.id))).toEqual([]);
      expect((await load('studio-project-story', w.id, who.me)).library).not.toContain(m!.id);
      expect((await upload(w.id, png(10, 10), who.other)).data).toMatchObject({ code: 'NOT_FOUND' });
      expect((await upload(w.id, png(10, 10), null)).data).toMatchObject({ code: 'NOT_FOUND' });
    });

    it('refuses a file that is too large, too wide or not a still image', async () => {
      const w = await work();
      for (const bytes of [png(1601, 10), png(10, 1601), png(10, 10, 4 * 1024 * 1024), Buffer.from('GIF89a\x0a\x00\x0a\x00\x00\x00\x00;', 'latin1'), Buffer.from('nope')])
        expect((await upload(w.id, bytes)).data).toMatchObject({ code: 'BAD_INPUT' });
      expect((await upload(w.id, png(10, 10))).data).toMatchObject({ ok: true });
    });

    it('does not exist with the flag off', async () => {
      const w = await work();
      process.env.STORY_3D_ENABLED = '';
      expect((await upload(w.id, png(10, 10))).status).toBe(404);
      expect((await send('story-space', 'checkStorySpace', wire.encode([w.id]), who.me)).status).toBe(404);
    });
  });

  describe('save', () => {
    it('accepts only a ready version of this work and a scene capture of this work', async () => {
      const w = await work(); const other = await work(); const theirs = await work({}, who.other);
      const converting = await revision(w.id, 2, undefined, { status: 'converting' });
      const good = await capture(w.id); const elsewhere = await capture(other.id); const foreign = await capture(theirs.id, who.other);
      const key = `media/${who.me.id}/${randomUUID()}.png`; await storage.put(key, png(4, 4));
      const [plain] = await db.insert(t.media).values({ ownerId: who.me.id, kind: 'image', storageKey: key, mime: 'image/png', width: 4, height: 4, bytes: 10 }).returning();
      const save = (p: unknown) => rpc('stories', 'saveStory', [w.id, { blocks: [], points: [p], space: 1 }, 0]);
      for (const rev of [other.rev, theirs.rev, converting, randomUUID()]) expect(await save(scene('p1', good, w.rev, { source: { revisionId: rev, partIds: [] } }))).toMatchObject({ code: 'BAD_INPUT' });
      for (const media of [elsewhere, foreign, plain!.id]) expect(await save(scene('p1', media, w.rev))).toMatchObject({ code: 'BAD_INPUT' });
      expect(await save(scene('p1', good, w.rev))).toEqual({ ok: true, version: 1 });
    });
  });

  describe('publish', () => {
    it('freezes the version, the gate of each scene and the capture files', async () => {
      const w = await work(); const a = await capture(w.id); const b = await capture(w.id); const c = await capture(w.id);
      const doc = { blocks: [block('scenes', ['p1', 'p2', 'secret', 'empty'])], space: 1, display3d: 'live',
        points: [scene('p1', a, w.rev), scene('p2', b, w.rev, { source: { revisionId: w.rev, partIds: ['1234'] } }), scene('secret', c, w.rev, { hidden: true }), scene('empty', null, w.rev)] };
      await rpc('stories', 'saveStory', [w.id, doc, 0]); await publish(w.id);
      const out = await published(w.id);
      expect(out.model).toEqual({ revisionId: w.rev });
      expect(out.points.map((p: any) => [p.id, p.gate, p.use])).toEqual([['p1', 'live', 'live'], ['p2', 'capture', 'live']]);
      expect(out.points[1].source).toEqual({ revisionId: w.rev, partIds: ['1234'] }); // 초안의 source는 그대로 둔다
      expect(out.blocks[0].data.pointIds).toEqual(['p1', 'p2']);
      expect([...(await row(w.id)).publishedMediaIds].sort()).toEqual([a, b].sort());
      expect(JSON.stringify((await row(w.id)).draft)).not.toMatch(/"gate"|"model"/);
    });

    it('publishes a story made of scenes only, and shows it to visitors', async () => {
      const w = await work(); const a = await capture(w.id);
      await rpc('stories', 'saveStory', [w.id, { blocks: [], points: [scene('p1', a, w.rev)], space: 1 }, 0]);
      expect((await load('studio-project-publish', w.id, who.me)).page.storyless).toBe(false);
      expect((await load('project', w.id, who.me, { preview: '1' })).story.space.points.map((p: any) => p.id)).toEqual(['p1']);
      await publish(w.id);
      const s = await visitor(w.id);
      expect(s.blocks).toEqual([]);
      expect(s.space.points.map((p: any) => p.id)).toEqual(['p1']);
      expect(s.files[a].url).toContain('/scene-');
      expect((await story.storyState(who.me.id, w.id)).state).toBe('none');
      process.env.STORY_3D_ENABLED = '';
      expect(await visitor(w.id)).toBeUndefined();
    });

    it('takes the pending version for a work publish and blocks a stale confirm screen', async () => {
      const s = await seeded();
      const second = await revision(s.id, 2, undefined, { publishedAt: null });
      const before = (await load('studio-project-publish', s.id, who.me)).state.stamp;
      expect(await rpc('work-draft', 'saveWorkDraft', [s.id, { currentRevisionId: { from: s.rev, to: second } }, '3d'])).toMatchObject({ ok: true });
      const seen = (await load('studio-project-publish', s.id, who.me)).state.stamp;
      // 확인 화면을 본 뒤 대상이 바뀌면 막는다: 대기 버전이 다시 변환 중이 되면 대상은 현재 버전이다
      await db.update(t.revisions).set({ status: 'converting' }).where(o.eq(t.revisions.id, second));
      expect(await rpc('work-draft', 'publishWork', [s.id, { stamp: seen, visibility: 'public' }])).toMatchObject({ code: 'CONFLICT' });
      await db.update(t.revisions).set({ status: 'ready' }).where(o.eq(t.revisions.id, second));
      expect(await rpc('work-draft', 'publishWork', [s.id, { stamp: before, visibility: 'public' }])).toMatchObject({ code: 'CONFLICT' });
      expect(await rpc('work-draft', 'publishWork', [s.id, { stamp: seen, visibility: 'public' }])).toMatchObject({ ok: true });
      expect((await published(s.id)).model).toEqual({ revisionId: second });
      expect((await published(s.id)).points.map((p: any) => p.gate)).toEqual(['live', 'live']);
      expect((await story.storyState(who.me.id, s.id)).state).toBe('none');
    });

    it('reports a change when the current version moves on', async () => {
      const s = await seeded(); await publish(s.id);
      const state = async () => (await story.storyState(who.me.id, s.id)).state;
      const differs = async () => (await load('studio-project-story', s.id, who.me)).differs;
      expect([await state(), await differs()]).toEqual(['none', false]);
      await setCurrent(s.id, await revision(s.id, 2));
      expect([await state(), await differs()]).toEqual(['changed', true]);
      const listed = (await load('studio-projects', s.id, who.me)).works?.find((x: any) => x.id === s.id) ?? null;
      if (listed) expect(listed.changes).toBeGreaterThan(0);
      process.env.STORY_3D_ENABLED = '';
      expect([await state(), await differs()]).toEqual(['none', false]);
    });

    it('tells the confirm screen which scenes go out as a capture or not at all', async () => {
      const w = await work({ viewModel: 'followers' }); const a = await capture(w.id); const b = await capture(w.id); const c = await capture(w.id);
      await rpc('stories', 'saveStory', [w.id, { space: 1, display3d: 'live', blocks: [block('scenes', ['p1', 'p2', 'secret', 'empty']), block('tucked', ['inside'], { hidden: true })],
        points: [scene('p1', a, w.rev), scene('p2', b, w.rev, { use: 'capture' }), scene('secret', c, w.rev, { hidden: true }), scene('empty', null, w.rev), scene('inside', a, w.rev)] }, 0]);
      const space = (await load('studio-project-publish', w.id, who.me)).page.space;
      expect(space).toMatchObject({ display3d: 'live', viewModel: 'followers', target: { revisionId: w.rev, number: 1 }, tour: 0 });
      expect(space.scenes.map((x: any) => [x.pointId, x.out, x.omitted ?? null, x.status])).toEqual([
        ['p1', 'live', null, 'ok'], ['p2', 'capture', null, 'ok'], ['secret', 'omitted', 'hidden', 'ok'], ['empty', 'omitted', 'no_capture', 'ok'], ['inside', 'omitted', 'hidden_block', 'ok'],
      ]);
      process.env.STORY_3D_ENABLED = '';
      expect((await load('studio-project-publish', w.id, who.me)).page.space).toBeUndefined();
    });
  });

  describe('visitor response (R19)', () => {
    it('sends no version, parts or camera when the story is captures only', async () => {
      const s = await seeded({ display3d: undefined }); await publish(s.id);
      const seen = await visitor(s.id);
      captureOnly(seen, [s.rev]);
      expect(seen.space).toEqual({
        points: [
          { id: 'p1', category: 'detail', title: 'Title p1', description: 'Desc p1', alt: 'Alt p1', captureId: s.a },
          { id: 'p2', category: 'detail', title: 'Title p2', description: 'Desc p2', alt: 'Alt p2', captureId: s.b },
        ],
        tour: { steps: [step('p1'), step('p2')] },
      });
      expect(Object.keys(seen.files).sort()).toEqual([s.a, s.b].sort());
      expect(await fileStatus(seen.files[s.a].url)).toBe(200);
      captureOnly((await load('project', s.id, who.me, { preview: '1' })).story, [s.rev]);
    });

    it('sends the 3D values only while the visitor may see that version', async () => {
      const s = await seeded(); await publish(s.id);
      const live = (await visitor(s.id)).space;
      expect(live.model).toEqual({ revisionId: s.rev });
      expect(live.points[0].live).toEqual({ partIds: PARTS, view: VIEW, style: { color: null, outline: true, dim: 0.6 } });
      expect(live.tour.start).toEqual(VIEW);
      // 요청 때마다 다시 본다: 팔로워 전용
      await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewModel: 'followers' } }).where(o.eq(t.projects.id, s.id));
      expect((await visitor(s.id, who.fan)).space.model).toEqual({ revisionId: s.rev });
      for (const as of [null, who.other]) captureOnly(await visitor(s.id, as), [s.rev]);
      captureOnly((await load('project', s.id, who.me, { preview: '1' })).story, [s.rev]); // 미리보기 = 로그인하지 않은 방문자
      await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewModel: 'nobody' } }).where(o.eq(t.projects.id, s.id));
      captureOnly(await visitor(s.id, who.fan), [s.rev]);
    });

    it('never sends the text or thumbnail of a private scene', async () => {
      const w = await work(); const a = await capture(w.id); const b = await capture(w.id); const c = await capture(w.id);
      await rpc('stories', 'saveStory', [w.id, { space: 1, display3d: 'live', blocks: [block('scenes', ['p1', 'secret']), block('tucked', ['inside'], { hidden: true })],
        points: [scene('p1', a, w.rev), scene('secret', b, w.rev, { hidden: true }), scene('inside', c, w.rev)], tour: { enabled: true, start: VIEW, steps: [step('p1'), step('secret')] } }, 0]);
      const hidden = [(await keyOf(b))!, (await keyOf(c))!];
      const check = (s: any) => {
        expect(s.space.points.map((p: any) => p.id)).toEqual(['p1']);
        expect(s.space.tour).toBeUndefined(); // 나가는 장면이 하나면 투어는 없다
        const json = JSON.stringify(s);
        for (const x of ['Title secret', 'Desc secret', 'Alt secret', 'Title inside', 'secret', 'inside', b, c, ...hidden]) expect(json).not.toContain(x);
      };
      check((await load('project', w.id, who.me, { preview: '1' })).story);
      await publish(w.id);
      check(await visitor(w.id));
      for (const key of hidden) expect(await fileStatus(`/files/${key}`)).toBe(404);
    });

    it('previews the draft through the same rules as publishing', async () => {
      const s = await seeded({ points: undefined, tour: undefined, blocks: [] });
      const next = { ...s.doc, points: [scene('p1', s.a, s.rev, { source: { revisionId: s.rev, partIds: ['1234'] } }), scene('p2', s.b, s.rev)], tour: undefined, blocks: [] };
      await rpc('stories', 'saveStory', [s.id, next, 1]);
      const preview = (await load('project', s.id, who.me, { preview: '1' })).story.space;
      expect(preview.points.map((p: any) => !!p.live)).toEqual([false, true]); // 없는 부품을 가리키는 장면은 캡처
      await publish(s.id, 2);
      expect((await visitor(s.id)).space).toEqual(preview);
    });

    it('keeps the response as before with the flag off, and published captures stay open', async () => {
      const s = await seeded({ blocks: [{ id: 'words', type: 'statement', hidden: false, data: { title: '', text: 'Why', pointIds: ['p1'] } }, block('only', ['p2'])] });
      await publish(s.id);
      const key = (await keyOf(s.a))!;
      process.env.STORY_3D_ENABLED = '';
      const seen = await visitor(s.id);
      expect(seen.blocks.map((b: any) => b.id)).toEqual(['words']); // 3D 장면만 있던 블록은 빈 칸으로 남기지 않는다
      expect(JSON.stringify(seen)).not.toMatch(/pointIds|spaceScene|spaceComments|"space"|scene-/);
      expect(await fileStatus(`/files/${key}`)).toBe(200);
    });
  });

  describe('thoughts on a scene', () => {
    it('keeps them under @point and only for scenes that are public', async () => {
      const w = await work(); const a = await capture(w.id); const b = await capture(w.id);
      await rpc('stories', 'saveStory', [w.id, { space: 1, blocks: [block('scenes', ['p1', 'secret'])], points: [scene('p1', a, w.rev), scene('secret', b, w.rev, { hidden: true })] }, 0]);
      await publish(w.id);
      const add = (pointId: string) => rpc('comments', 'addComment', ['project', w.id, `Nice ${pointId}`, undefined, { blockId: '@point', pointId }], who.other);
      expect(await add('secret')).toMatchObject({ ok: false, error: 'That scene is gone.' });
      expect(await add('gone')).toMatchObject({ ok: false });
      const first = await add('p1');
      expect(first).toMatchObject({ ok: true });
      expect(await rpc('comments', 'addComment', ['project', w.id, 'Thanks', first.id], who.me)).toMatchObject({ ok: true });
      const s = await visitor(w.id, null, { scene: '@point', point: 'p1' });
      expect(s.spaceScene).toEqual({ pointId: 'p1' });
      expect(s.scene).toBeNull();
      expect(s.sceneComments).toEqual([]); // 옛 화면의 장면 감상 줄에는 섞지 않는다
      expect(s.spaceComments.map((c: any) => [c.body, c.scene, c.replies.length])).toEqual([['Nice p1', { blockId: '@point', pointId: 'p1' }, 1]]);
      expect((await visitor(w.id, null, { scene: '@point', point: 'secret' })).spaceScene).toBeNull();
      expect((await load('project', w.id, null)).comments?.map((c: any) => c.body) ?? []).not.toContain('Nice p1');
      // 편집 화면: 장면마다 감상 수
      expect((await rpc('story-space', 'checkStorySpace', [w.id])).comments).toEqual({ p1: 2 });
      process.env.STORY_3D_ENABLED = '';
      expect(await add('p1')).toMatchObject({ ok: false });
    });
  });

  describe('version check', () => {
    it('reports each draft scene against the version a publish would use', async () => {
      const s = await seeded();
      const second = await revision(s.id, 2, [['9001', 40, 4]]);
      await setCurrent(s.id, second);
      await rpc('stories', 'saveStory', [s.id, { ...s.doc, points: [scene('p1', s.a, s.rev, { source: { revisionId: s.rev, partIds: ['9001'] } }), scene('p2', s.b, s.rev)] }, 1]);
      const r = await rpc('story-space', 'checkStorySpace', [s.id]);
      expect(r).toEqual({ ok: true, target: { revisionId: second, number: 2 }, comments: {}, points: [
        { pointId: 'p1', status: 'changed', captureStale: true, reason: 'moved', partIds: ['9001'] },
        { pointId: 'p2', status: 'broken', captureStale: true, reason: 'removed', partIds: ['9002'] },
      ] });
      expect(await rpc('story-space', 'checkStorySpace', [s.id], who.other)).toMatchObject({ code: 'NOT_FOUND' });
      // 패키지를 못 읽으면 모두 끊김
      await storage.remove((await db.select().from(t.revisions).where(o.eq(t.revisions.id, second)))[0]!.packageKey!);
      expect((await rpc('story-space', 'checkStorySpace', [s.id])).points.map((p: any) => [p.status, p.reason])).toEqual([['broken', 'no_model'], ['broken', 'no_model']]);
    });

    it('gives the editor the version to shoot against', async () => {
      const w = await work({ viewModel: 'followers' });
      expect((await load('studio-project-story', w.id, who.me)).space).toEqual({ target: { revisionId: w.rev, number: 1 }, viewModel: 'followers' });
      process.env.STORY_3D_ENABLED = '';
      expect((await load('studio-project-story', w.id, who.me)).space).toBeUndefined();
    });
  });

  describe('capture cleanup', () => {
    it('drops captures nothing uses after a day, and keeps the rest', async () => {
      const s = await seeded(); const stale = await capture(s.id); const fresh = await capture(s.id);
      const other = await work(); const elsewhere = await capture(other.id);
      await publish(s.id);
      // 초안에서 p2를 다시 찍어도 게시본의 옛 캡처는 남는다
      const again = await capture(s.id);
      await rpc('stories', 'saveStory', [s.id, { ...s.doc, points: [s.doc.points![0], scene('p2', again, s.rev)] }, 1]);
      await age([s.a, s.b, stale, again, elsewhere], 25);
      const staleKey = (await keyOf(stale))!;
      await publish(s.id, 2);
      expect(await keyOf(stale)).toBeUndefined();
      expect(await storage.exists(staleKey)).toBeNull();
      expect(await keyOf(s.b)).toBeUndefined(); // 게시본도 초안도 더는 쓰지 않는다
      for (const id of [s.a, again, fresh, elsewhere]) expect(await keyOf(id)).toBeDefined();
    });

    it('cleans up after a work publish and removes the captures of a deleted work', async () => {
      const s = await seeded(); const stale = await capture(s.id); await age([stale], 25);
      const state = (await load('studio-project-publish', s.id, who.me)).state;
      expect(await rpc('work-draft', 'publishWork', [s.id, { stamp: state.stamp, visibility: 'public' }])).toMatchObject({ ok: true });
      expect(await keyOf(stale)).toBeUndefined();
      const fresh = await capture(s.id); const keys = await Promise.all([s.a, s.b, fresh].map(keyOf));
      await send('studio', 'deleteProject', wire.encode([s.id]), who.me);
      for (const id of [s.a, s.b, fresh]) expect(await keyOf(id)).toBeUndefined();
      for (const key of keys) expect(await storage.exists(key!)).toBeNull();
    });
  });

  describe('capture limits', () => {
    /** 파일 없이 줄만 만든 캡처 n개 */
    const rows = async (workId: string, n: number) => (await db.insert(t.media).values(Array.from({ length: n }, () => ({
      ownerId: who.me.id, kind: 'snapshot' as const, storageKey: `media/${who.me.id}/scene-${workId}-${randomUUID()}.png`, mime: 'image/png', width: 10, height: 10, bytes: 1,
    }))).returning({ id: t.media.id })).map((m) => m.id);
    const count = async (workId: string) => (await db.execute(o.sql`select count(*)::int as n from media where storage_key like ${`media/${who.me.id}/scene-${workId}-%`}`) as unknown as { n: number }[])[0]!.n;

    it('cleans up old unused captures on upload, without a publish', async () => {
      const s = await seeded(); const stale = await capture(s.id); await age([s.a, stale], 25);
      const staleKey = (await keyOf(stale))!;
      await capture(s.id);
      expect(await keyOf(stale)).toBeUndefined();
      expect(await storage.exists(staleKey)).toBeNull();
      expect(await keyOf(s.a)).toBeDefined(); // 저장본이 쓴다
    });

    it('caps the captures of one work, and makes room once old unused ones can go', async () => {
      const w = await work(); const other = await work();
      const ids = await rows(w.id, STORY_SPACE_LIMITS.capturesPerWork);
      expect((await upload(w.id, png(10, 10))).data).toMatchObject({ code: 'BAD_INPUT', error: 'This work has too many scene images. Try again tomorrow.' });
      expect(await count(w.id)).toBe(STORY_SPACE_LIMITS.capturesPerWork);
      expect((await upload(other.id, png(10, 10))).data).toMatchObject({ ok: true });
      await age(ids, 25);
      expect((await upload(w.id, png(10, 10))).data).toMatchObject({ ok: true });
      expect(await count(w.id)).toBe(1);
    });
  });

  describe('storage errors while verifying', () => {
    const packageOf = async (rev: string) => (await db.select().from(t.revisions).where(o.eq(t.revisions.id, rev)))[0]!.packageKey!;
    /** 이 패키지를 읽을 때만 저장소가 실패한다 */
    const failing = async (key: string) => {
      const store = await storage.getStorage(); const get = store.get.bind(store);
      return vi.spyOn(store, 'get').mockImplementation(async (k, range) => { if (k.startsWith(`${key}/`)) throw new Error('storage is down'); return get(k, range); });
    };

    it('stops a publish instead of turning every scene into a capture', async () => {
      const s = await seeded();
      const state = (await load('studio-project-publish', s.id, who.me)).state;
      const spy = await failing(await packageOf(s.rev));
      const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect((await send('stories', 'publishStory', wire.encode([s.id, 1]), who.me)).status).toBe(500);
      expect((await send('work-draft', 'publishWork', wire.encode([s.id, { stamp: state.stamp, visibility: 'public' }]), who.me)).status).toBe(500);
      expect((await row(s.id)).published).toBeNull();
      spy.mockRestore(); quiet.mockRestore();
      await publish(s.id);
      expect((await published(s.id)).points.map((p: any) => p.gate)).toEqual(['live', 'live']);
    });

    it('still reads a missing or broken package as no model', async () => {
      const s = await seeded(); const key = await packageOf(s.rev);
      const reasons = async () => (await rpc('story-space', 'checkStorySpace', [s.id])).points.map((p: any) => p.reason);
      await storage.put(`${key}/parts.json`, '{ not json');
      expect(await reasons()).toEqual(['no_model', 'no_model']);
      await storage.put(`${key}/parts.json`, '{}');
      expect(await reasons()).toEqual(['no_model', 'no_model']);
      await storage.remove(key);
      expect(await reasons()).toEqual(['no_model', 'no_model']);
    });
  });

  describe('editor screens', () => {
    const page = (name: string, id: string, as: Who | null) => load(name, id, as);
    const draftOf = async (id: string) => (await row(id)).draft as unknown as StoryDoc;

    it('keeps every scene when only the block list changes, and loses them without withBlocks', async () => {
      const s = await seeded();
      const loaded = (await page('studio-project-story', s.id, who.me)).draft as StoryDoc;
      const blocks = [...loaded.blocks, { id: 'words', type: 'statement' as const, hidden: false, data: { title: '', text: 'Why', pointIds: ['p1'] } }];
      expect(await rpc('stories', 'saveStory', [s.id, { ...withBlocks(loaded, blocks), space: 1 }, 1])).toEqual({ ok: true, version: 2 });
      expect(await draftOf(s.id)).toMatchObject({ points: [{ id: 'p1' }, { id: 'p2' }], tour: { enabled: true }, display3d: 'live' });
      // 화면이 {blocks}만 남기면 space: 1 저장은 3D 칸을 지운 것으로 읽는다 — withBlocks가 있어야 하는 까닭
      const unlinked = blocks.map(({ data: { pointIds: _, ...data }, ...b }) => ({ ...b, data }));
      expect(await rpc('stories', 'saveStory', [s.id, { blocks: unlinked, space: 1 }, 2])).toEqual({ ok: true, version: 3 });
      expect((await draftOf(s.id)).points).toBeUndefined();
    });

    it('saves what the scene panel makes, and only for the owner', async () => {
      const w = await work(); const a = await capture(w.id);
      const made = putPoint({ blocks: [] }, scene('p1', a, w.rev) as never, 1600);
      if (!made.ok) throw new Error(made.error);
      const doc = { ...made.doc, space: 1 };
      expect(await rpc('stories', 'saveStory', [w.id, doc, 0], who.other)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await rpc('stories', 'saveStory', [w.id, doc, 0], null)).not.toMatchObject({ ok: true });
      expect(await rpc('stories', 'saveStory', [w.id, doc, 0])).toEqual({ ok: true, version: 1 });
      expect((await draftOf(w.id)).tour!.steps).toEqual([{ pointId: 'p1', holdMs: 8000, transitionMs: 1600 }]);
    });

    it('gives the 3D model tab the saved scenes, for the owner and with the flag only', async () => {
      const s = await seeded();
      const mine = await page('studio-project', s.id, who.me);
      expect(mine.scenes).toMatchObject({ version: 1, publishedAt: null, viewModel: 'everyone', target: { revisionId: s.rev, number: 1 } });
      expect(mine.scenes.draft.points.map((p: any) => p.id)).toEqual(['p1', 'p2']);
      expect(mine.scenes.files[s.a].url).toContain('/scene-');
      expect(await page('studio-project', s.id, who.other)).toBeUndefined();
      process.env.STORY_3D_ENABLED = '';
      expect((await page('studio-project', s.id, who.me)).scenes).toBeUndefined();
    });

    it('counts the publish page like a publish does and carries the draft only when there are scenes', async () => {
      const s = await seeded({ blocks: [block('scenes', ['p1', 'p2']), block('off', ['p1'], { hidden: true }), { id: 'words', type: 'statement', hidden: false, data: { title: '', text: 'Why' } }] });
      const before = await page('studio-project-publish', s.id, who.me);
      expect(before.page.story.after).toBe(story.publishable(await row(s.id)).blocks.length);
      expect(before.page.story.after).toBe(2);
      expect(before.page.space.scenes.map((x: any) => [x.pointId, x.out])).toEqual([['p1', 'live'], ['p2', 'live']]);
      expect(before.page.edit).toMatchObject({ version: 1, draft: { points: [{ id: 'p1' }, { id: 'p2' }] } });
      expect(before.page.edit.files[s.a].url).toContain('/scene-');
      expect(await page('studio-project-publish', s.id, who.other)).toBeUndefined();
      const plain = await work();
      await rpc('stories', 'saveStory', [plain.id, { blocks: [{ id: 'words', type: 'statement', data: { text: 'Why' } }] }, 0]);
      const without = (await page('studio-project-publish', plain.id, who.me)).page;
      expect([without.space, without.edit]).toEqual([undefined, undefined]);
      // 꺼져 있으면 옛 화면
      process.env.STORY_3D_ENABLED = '';
      const off = (await page('studio-project-publish', s.id, who.me)).page;
      expect([off.space, off.edit]).toEqual([undefined, undefined]);
    });

    it('shows where a journal entry is used before it is deleted, and the source of each excerpt', async () => {
      const w = await work();
      const made = (await rpc('journal', 'createJournalEntry', [w.id])).entry;
      const saved = (await rpc('journal', 'saveJournalEntry', [made.id, made.version, { title: 'Trunk', madeOn: '2026-06-01', body: 'Full note', excerptText: 'Short note' }])).entry;
      const impact = async (as: Who | null = who.me, id: string = made.id) => rpc('journal', 'journalImpact', [id], as);
      expect(await impact()).toEqual({ ok: true, impact: { published: 0, draft: false } });
      expect(await rpc('journal', 'addJournalToStory', [w.id, [saved.id]])).toMatchObject({ ok: true });
      expect(await impact()).toEqual({ ok: true, impact: { published: 0, draft: true } });
      expect((await load('studio-project-story', w.id, who.me)).journal).toEqual({ [made.id]: { title: 'Trunk', body: 'Full note', needsCheck: false } });
      const version = (await row(w.id)).version;
      await publish(w.id, version);
      expect(await impact()).toEqual({ ok: true, impact: { published: 1, draft: true } });
      expect(await impact(who.other)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await impact(who.me, randomUUID())).toMatchObject({ code: 'NOT_FOUND' });
      expect(await impact(who.me, 'not-an-id')).toMatchObject({ code: 'NOT_FOUND' });
      expect((await send('journal', 'journalImpact', wire.encode([made.id]), null)).data).not.toMatchObject({ ok: true });
      process.env.STORY_3D_ENABLED = '';
      expect(await impact()).toEqual({ ok: true, impact: null });
      expect((await load('studio-project-story', w.id, who.me)).journal).toBeUndefined();
    });
  });

  describe('account', () => {
    it('includes the scenes and captures in the data export and removes them with the account', async () => {
      const s = await seeded(); await publish(s.id);
      const key = (await keyOf(s.a))!;
      const ex = await import('../src/lib/data-export'); const del = await import('../src/lib/account-delete');
      const req = await ex.requestExport(who.me.id); await ex.buildExport(req.id);
      const file = (await ex.exportFile(who.me.id, req.id))!;
      const zip = await storage.readBuffer(file.key);
      expect(zip.includes(`other-files/${s.a}.png`)).toBe(true); // 장면의 글 · 부품은 workStories에, 캡처 파일은 other-files/에
      expect(await del.deleteAccount(who.me.id)).toMatchObject({ ok: true });
      expect(await storage.exists(key)).toBeNull();
    });
  });
});
