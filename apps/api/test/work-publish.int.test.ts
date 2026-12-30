// 게시 확인 (S04, CREATOR_SPACE_ENABLED): stamp가 다르면 아무것도 안 바뀐다 · 전시 구성 사진이 없으면 글도 안 바뀐다 · 좁히기는 바로, 넓히기는 게시 뒤 ·
// 남의 ?preview=1은 무시 · 초안(글 · 사진 · 전시 구성)은 방문자에게 새지 않는다
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

function jpeg(mark: string): Buffer {
  const seg = (m: number, d: Buffer) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xdb, Buffer.alloc(65)), seg(0xda, Buffer.from(mark)), Buffer.from([0xff, 0xd9])]);
}

describe.skipIf(!url)('publish check: nothing changes until the owner publishes what they saw', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const flag = process.env.CREATOR_SPACE_ENABLED; const dir = mkdtempSync(join(tmpdir(), 'lefa-publish-'));

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (as: Who, mod: string, fn: string, args: unknown[]) => wire.decode<Env>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  const load = async (name: string, params: Record<string, string>, as: Who | null, path: string, sp: Record<string, string> = {}) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify(params), __path: path })}`, as)).text());
  const check = async (id: string) => (await load('studio-project-publish', { id }, who.a, `/studio/projects/${id}/publish`)).data;
  const view = async (id: string, as: Who | null, sp: Record<string, string> = {}) => (await load('project', { id }, as, `/projects/${id}`, sp)).data;
  const row = async (id: string) => (await db.select().from(t.projects).where(o.eq(t.projects.id, id)))[0]!;
  const save = (id: string, changes: Record<string, { from: unknown; to: unknown }>) => rpc(who.a, 'work-draft', 'saveWorkDraft', [id, changes, 'publish']);
  const publish = async (id: string, st: string, visibility = 'public') => (await rpc(who.a, 'work-draft', 'publishWork', [id, { stamp: st, visibility }])).data;
  const photo = async (as: Who, mark: string) => {
    const key = `media/${as.id}/${randomUUID()}.jpg`; const bytes = jpeg(mark);
    await storage.put(key, bytes);
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 40, height: 30, bytes: bytes.length }).returning();
    return { id: m!.id, key };
  };
  const work = async (title: string, over: Partial<typeof import('@lefa/db')['projects']['$inferInsert']> = {}) => {
    const m = await photo(who.a, title);
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, slug: randomUUID(), title, description: 'first words', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date(), rights: { by: who.a.id, at: new Date().toISOString(), via: 'studio' },
      coverMediaId: m.id, publishedCoverMediaId: m.id, ...over }).returning();
    await db.insert(t.projectMedia).values({ projectId: p!.id, mediaId: m.id, position: 0 });
    if (p!.status === 'published') await db.insert(t.projectMediaPublished).values({ projectId: p!.id, mediaId: m.id, position: 0 });
    return { id: p!.id, media: m };
  };
  const story = (id: string, text: string, mediaId: string | null = null) => rpc(who.a, 'stories', 'saveStory', [id, {
    blocks: [{ id: randomUUID(), type: 'detail', hidden: false, data: { title: '', text, points: [{ id: randomUUID(), title: 'Trunk', description: 'curls', alt: '', mediaId, focus: null }] } }],
  }, 0]);

  beforeAll(async () => {
    process.env.STORAGE_DIR = join(dir, 'storage');
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `publish-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `pub${name}${stamp}`.slice(0, 24), displayName: `Publish ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
  });
  afterAll(() => { if (flag === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = flag; rmSync(dir, { recursive: true, force: true }); });

  it('changes nothing when the stamp the owner saw is stale', async () => {
    const { id } = await work(`Stale${stamp}`);
    await save(id, { title: { from: `Stale${stamp}`, to: 'Seen title' } });
    await story(id, 'draft words');
    const seen = (await check(id)).state;
    expect(seen.changes.map((c: { kind: string }) => c.kind)).toEqual(['text', 'story']);
    await save(id, { description: { from: 'first words', to: 'typed after the check' } });
    const before = await row(id);
    const r = await publish(id, seen.stamp, 'unlisted');
    expect(r.code).toBe('CONFLICT');
    const after = await row(id);
    expect([after.title, after.description, after.visibility, after.contentPublishedAt]).toEqual([before.title, before.description, before.visibility, before.contentPublishedAt]);
    expect((await view(id, null)).story).toBeUndefined();
    expect((await check(id)).state.changes).toHaveLength(3);
  });

  it('keeps the text unpublished when a story photo is gone', async () => {
    const { id } = await work(`Atomic${stamp}`);
    const extra = await photo(who.a, 'scene');
    await story(id, 'with a photo', extra.id);
    await save(id, { title: { from: `Atomic${stamp}`, to: 'Never shown' } });
    const seen = (await check(id)).state;
    await storage.remove(extra.key);
    const r = await publish(id, seen.stamp);
    expect('ok' in r).toBe(false);
    expect((await row(id)).title).toBe(`Atomic${stamp}`);
    expect((await view(id, null)).p.title).toBe(`Atomic${stamp}`);
  });

  it('applies narrower permissions at once and wider ones only after publishing', async () => {
    const { id } = await work(`Perm${stamp}`);
    await save(id, { 'permissions.viewModel': { from: 'everyone', to: 'nobody' }, 'permissions.sourceFile': { from: 'not_shared', to: 'everyone' } });
    expect((await row(id)).permissions).toMatchObject({ viewModel: 'nobody', sourceFile: 'not_shared' });
    expect((await view(id, null)).p.permissions.sourceFile).toBe('not_shared');
    expect((await view(id, who.a, { preview: '1' })).p.permissions.sourceFile).toBe('everyone');
    const seen = (await check(id)).state;
    expect(await publish(id, seen.stamp)).toMatchObject({ ok: true });
    expect((await row(id)).permissions).toMatchObject({ viewModel: 'nobody', sourceFile: 'everyone' });
  });

  it('turns the 3D view back on for the same people it was on for (PRD R19)', async () => {
    // 게시 확인의 '3D로 돌려 보기' 스위치가 보내는 것 그대로
    const flip = async (id: string, on: boolean) => {
      const d = await check(id);
      expect((await save(id, { 'permissions.viewModel': { from: d.state.values['permissions.viewModel'], to: on ? d.page.viewModelOn ?? 'everyone' : 'nobody' } })).data).toMatchObject({ ok: true });
    };
    const effective = async (id: string) => (await check(id)).state.values['permissions.viewModel'];
    for (const [who3d, status] of [['followers', 'published'], ['followers', 'draft'], ['everyone', 'published']] as const) {
      const { id } = await work(`Spin-${who3d}-${status}-${stamp}`, { permissions: { ...t.DEFAULT_PERMISSIONS, viewModel: who3d }, ...(status === 'draft' ? { status, publishedAt: null, publishedCoverMediaId: null } : {}) });
      for (let n = 0; n < 2; n++) {
        await flip(id, false);
        expect((await row(id)).permissions!.viewModel).toBe('nobody');
        await flip(id, true);
        expect(await effective(id)).toBe(who3d);
      }
      if (status === 'draft') { expect((await row(id)).permissions!.viewModel).toBe(who3d); continue; }
      // 게시 중: 다시 켠 것은 넓히는 것이라 교체할 때 반영된다. 끄기 전 값은 방문자에게 보내지 않는다
      expect((await row(id)).permissions!.viewModel).toBe('nobody');
      expect((await view(id, null)).p.permissions).not.toHaveProperty('viewModelBefore');
      expect(await publish(id, (await check(id)).state.stamp)).toMatchObject({ ok: true });
      expect((await row(id)).permissions!.viewModel).toBe(who3d);
    }
  });

  it('shows the draft only to the owner who asks for a preview', async () => {
    const { id } = await work(`Preview${stamp}`);
    const added = await photo(who.a, 'draft-photo');
    await db.insert(t.projectMedia).values({ projectId: id, mediaId: added.id, position: 1 });
    await db.update(t.projects).set({ coverMediaId: added.id }).where(o.eq(t.projects.id, id));
    await save(id, { title: { from: `Preview${stamp}`, to: 'SECRET-TITLE' }, designReference: { from: false, to: true }, designDiffNote: { from: '', to: 'SECRET-NOTE' } });
    await story(id, 'SECRET-STORY');
    const plain = await view(id, null);
    for (const [as, sp] of [[null, { preview: '1' }], [who.b, { preview: '1' }], [who.a, {}]] as const) {
      const d = await view(id, as, { ...sp });
      const text = JSON.stringify(d);
      expect(text).not.toContain('SECRET');
      expect(text).not.toContain(added.key);
      expect(d.preview).toBeUndefined();
      expect(d.designReference).toBeUndefined();
    }
    expect(JSON.stringify(await view(id, null, { preview: '1' }))).toBe(JSON.stringify(plain));
    const mine = await view(id, who.a, { preview: '1' });
    expect(mine).toMatchObject({ preview: true, designReference: true, viewerId: null });
    expect(mine.p).toMatchObject({ title: 'SECRET-TITLE', isOwner: false, listed: false });
    expect(mine.p.cover.url).toContain(added.key);
    expect(JSON.stringify(mine.story)).toContain('SECRET-STORY');
    expect(mine.story.designDiffNote).toBe('SECRET-NOTE');
    expect((await load('studio-project-publish', { id }, who.b, `/studio/projects/${id}/publish`)).notFound).toBe(true);
    // 게시하면 방문자에게 배지와 함께
    expect(await publish(id, (await check(id)).state.stamp)).toMatchObject({ ok: true });
    const after = await view(id, null);
    expect(after).toMatchObject({ designReference: true });
    expect(after.p.title).toBe('SECRET-TITLE');
    expect(after.p.cover.url).toContain(added.key);
  });

  it('refuses a stale tab after the audience or the published state changed elsewhere', async () => {
    const { id } = await work(`Audience${stamp}`);
    await save(id, { title: { from: `Audience${stamp}`, to: 'Next title' } });
    const open = (await check(id)).state;
    await rpc(who.a, 'studio', 'setProjectVisibility', [id, 'unlisted']);
    expect((await publish(id, open.stamp, 'public')).code).toBe('CONFLICT');
    expect(await row(id)).toMatchObject({ visibility: 'unlisted', title: `Audience${stamp}` });
    const again = (await check(id)).state;
    expect((await rpc(who.a, 'work-draft', 'unpublishWork', [id])).data).toMatchObject({ ok: true });
    expect((await publish(id, again.stamp, 'unlisted')).code).toBe('CONFLICT');
    expect((await row(id)).status).toBe('draft');
  });

  it('takes the published story down with the work, so publishing again elsewhere can’t bring an old one back', async () => {
    const shown = async (id: string) => (await db.select().from(t.workStories).where(o.eq(t.workStories.workId, id)))[0]!;
    for (const [mod, fn, args] of [['work-draft', 'unpublishWork', []], ['studio', 'setProjectStatus', ['draft']], ['studio', 'setProjectStatus', ['archived']]] as const) {
      const { id } = await work(`Down${fn}${args.join('')}${stamp}`);
      const extra = await photo(who.a, `down-${fn}${args.join('')}`);
      // 위치 정보(EXIF)가 있는 사진은 게시용 사본이 생긴다 — 내릴 때 사본도 지운다
      const exif = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x0c]), Buffer.from('Exif\0\0GPSpos'.slice(0, 10)), jpeg('down').subarray(2)]);
      await storage.put(extra.key, exif);
      await story(id, 'old words', extra.id);
      expect(await publish(id, (await check(id)).state.stamp)).toMatchObject({ ok: true });
      const copies = (await shown(id)).publishedMediaIds;
      expect(copies).toHaveLength(1);
      expect(copies[0]).not.toBe(extra.id);
      expect((await rpc(who.a, mod, fn, [id, ...args])).data).toMatchObject({ ok: true });
      expect(await shown(id)).toMatchObject({ published: null, publishedMediaIds: [], publishedAt: null });
      expect((await db.select().from(t.media).where(o.eq(t.media.id, copies[0]!)))).toHaveLength(0);
      expect((await db.select().from(t.media).where(o.eq(t.media.id, extra.id)))).toHaveLength(1);
    }
  });

  it('publishes for the first time and unpublishes', async () => {
    const { id } = await work(`First${stamp}`, { status: 'draft', publishedAt: null, publishedCoverMediaId: null, rights: null });
    const first = await check(id);
    expect(first.state).toMatchObject({ needsRights: true, problems: [], changes: [] });
    expect((await publish(id, first.state.stamp)).code).toBe('BAD_INPUT');
    expect((await row(id)).status).toBe('draft');
    expect((await rpc(who.a, 'work-draft', 'publishWork', [id, { stamp: first.state.stamp, visibility: 'public', rights: true }])).data).toMatchObject({ ok: true });
    expect((await view(id, null)).p.title).toBe(`First${stamp}`);
    expect((await rpc(who.a, 'work-draft', 'unpublishWork', [id])).data).toMatchObject({ ok: true });
    expect((await load('project', { id }, null, `/projects/${id}`)).notFound).toBe(true);
    expect((await load('project', { id }, null, `/projects/${id}`, { preview: '1' })).notFound).toBe(true);
  });
});
