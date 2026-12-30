// 공개 승인 (lefa_test DB): 승인한 것만 · 철회는 바로 · 사진만 승인하면 모델 없음 · 비공개 값 없음 · 남의 사진 거절 · OBT/RELEASE에서도 승인 범위 유지
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

function jpeg(mark: string): Buffer {
  const seg = (m: number, d: Buffer) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, Buffer.from(`Exif\0\0MM\0*\0\0\0\x08\0\0GPS-HOME-${mark}`, 'latin1')), seg(0xdb, Buffer.alloc(65)), seg(0xda, Buffer.from(mark)), Buffer.from([0xff, 0xd9])]);
}
function glb(): Buffer {
  let json = JSON.stringify({ asset: { version: '2.0' }, scenes: [{ name: 'SECRET-SCENE' }], nodes: [{ name: 'SECRET-3001.dat' }], meshes: [] });
  json = json.padEnd(Math.ceil(json.length / 4) * 4, ' ');
  const out = Buffer.alloc(20 + json.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(json.length, 12); out.writeUInt32LE(0x4e4f534a, 16); out.write(json, 20);
  return out;
}

describe.skipIf(!url)('publication approval', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let phase: typeof import('../src/lib/service-phase');
  let pub: typeof import('../src/lib/publication');
  type Who = { id: string; email: string; cookie: string; handle: string };
  const stamp = Date.now(); let seq = 0;
  let staff: Who;
  const people: string[] = [];

  const person = async (extra: Partial<typeof t.users.$inferInsert> = {}): Promise<Who> => {
    const n = ++seq; const email = `pub-${stamp}-${n}@t.local`; const handle = `pub${n}_${stamp}`.slice(0, 30);
    const [u] = await db.insert(t.users).values({ email, passwordHash: 'x', emailVerifiedAt: new Date(), ...extra }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, handle, displayName: `Maker ${n}`, bio: 'I build animals' });
    const token = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    people.push(u!.id);
    return { id: u!.id, email, handle, cookie: token };
  };
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); headers.set('x-lefa-site', 'main'); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { redirect: 'manual', ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean; redirect?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const decode = async (res: Response) => wire.decode<Env>(await res.text());
  const rpc = async (as: Who | null, mod: string, fn: string, args: unknown[]) => decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }));
  const load = async (name: string, params: Record<string, string>, as: Who | null, path = '/x') => decode(await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as));
  const page = (id: string, as: Who | null = null) => load('project', { id }, as, `/projects/${id}`);
  const status = async (path: string, as: Who | null = null) => (await web(path, as)).status;
  const bytes = async (path: string) => Buffer.from(await (await web(path, null)).arrayBuffer());
  const sitemap = async () => (await bytes('/sitemap.xml')).toString();

  const env = (value: string) => {
    vi.stubEnv('SERVICE_PHASE', value); vi.stubEnv('APP_URL', 'http://localhost:3000'); vi.stubEnv('BETA_URL', 'http://beta.localhost:3000');
    phase.resetPhaseSync();
  };
  const reset = async () => {
    await db.delete(t.servicePhaseLog);
    await db.execute(o.sql`update projects set public_hold = false where public_hold`);
    await db.execute(o.sql`update profiles set public_hold = false where public_hold`);
    phase.resetPhaseSync();
  };

  const photo = async (as: Who, mark: string) => {
    const key = `media/${as.id}/${randomUUID()}.jpg`; const data = jpeg(mark);
    await storage.put(key, data);
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 40, height: 30, bytes: data.length }).returning();
    return m!.id;
  };
  /** 게시한 작품: 공개 사진 둘 + 준비된 3D. 패키지에는 새 나가면 안 되는 값(SECRET)을 넣는다 */
  const work = async (as: Who) => {
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, slug: randomUUID(), title: 'Approved elephant', description: 'Approved words', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date() }).returning();
    const id = p!.id;
    const photos = [await photo(as, 'first'), await photo(as, 'second')];
    await db.execute(o.sql`insert into project_media_published (project_id, media_id, position) values (${id}, ${photos[0]}, 0), (${id}, ${photos[1]}, 1)`);
    const pkg = `packages/${randomUUID()}`;
    await storage.put(`${pkg}/manifest.json`, Buffer.from(JSON.stringify({ model: { name: 'SECRET-MODEL', source_name: 'SECRET-file.litor', source_hash: 'SECRET-HASH' }, files: [{ path: 'model.glb' }, { path: 'revision.json' }] })));
    await storage.put(`${pkg}/parts.json`, Buffer.from(JSON.stringify({ parts: [{ designation: 'SECRET-3001.dat', name: 'SECRET brick', category: 'SECRET' }], colors: [{ code: 4, name: 'SECRET red', rgb: '#f00', alpha: 1 }], instances: [] })));
    await storage.put(`${pkg}/model.glb`, glb());
    const [rv] = await db.insert(t.revisions).values({ projectId: id, number: 1, source: 'litor', sourceFileKey: 'SECRET-key', sourceFileName: 'SECRET-file.litor', status: 'ready', packageKey: pkg, partCount: 1, publishedAt: new Date() }).returning();
    await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, id));
    return { id, photos };
  };
  const AGREE = { snsUse: false, coPost: false, viewerCopy: true };
  const pick = (photos: string[], more: object = {}) => ({ authorName: true, photos, video: null, story: false, viewer: false, ...more });
  const submit = async (as: Who, id: string, selection: object, consent: object = AGREE) => (await rpc(as, 'publication', 'submit', [id, selection, consent])).data;
  const approve = async (pubId: string) => expect((await rpc(staff, 'publication-review', 'approve', [pubId])).data).toEqual({ ok: true });
  const published = async (as: Who, id: string, selection: object, consent: object = AGREE) => {
    const r = await submit(as, id, selection, consent);
    expect(r).toMatchObject({ ok: true });
    await approve(r.id);
    return r.id as string;
  };
  const rowOf = async (id: string) => (await db.select().from(t.publications).where(o.eq(t.publications.id, id)))[0]!;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-publication-'));
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); phase = await import('../src/lib/service-phase'); pub = await import('../src/lib/publication');
    await reset();
    staff = await person({ role: 'staff' });
  });
  beforeEach(async () => { await reset(); });
  afterEach(() => { vi.unstubAllEnvs(); });
  afterAll(async () => {
    await reset();
    // 승인본을 남기면 다음 테스트 파일의 랜딩 · sitemap에 섞인다
    if (people.length) await db.delete(t.publications).where(o.inArray(t.publications.ownerId, people));
  });

  it('shows only the approved snapshot, never later edits, drafts or private values', async () => {
    const a = await person(); const w = await work(a);
    env('CBT');
    expect((await page(w.id)).notFound).toBe(true);
    env('RELEASE'); await reset();
    const sent = await submit(a, w.id, pick([w.photos[0]!], { viewer: true }));
    env('CBT');
    expect((await page(w.id)).notFound).toBe(true); // 검토 대기
    expect(await status(`/api/public/files/${sent.id}/model/manifest.json`)).toBe(404);
    env('RELEASE'); await reset();
    await approve(sent.id);
    await db.update(t.projects).set({ title: 'UNAPPROVED title', description: 'UNAPPROVED words' }).where(o.eq(t.projects.id, w.id));
    env('CBT');
    const view = (await page(w.id)).data.publication;
    expect(view).toMatchObject({ title: 'Approved elephant', description: 'Approved words', story: null, video: null });
    expect(view.images).toHaveLength(1);
    expect(view.viewer.base).toBe(`/api/public/files/${sent.id}/model`);

    const image = await bytes(view.images[0].url);
    expect(image.length).toBeGreaterThan(0);
    expect(image.toString('latin1')).not.toContain('GPS-HOME');
    expect(await status(`/api/public/files/${sent.id}/${w.photos[1]}`)).toBe(404); // 고르지 않은 사진
    expect(await status(`/api/public/files/${sent.id}/${w.photos[0]}`)).toBe(404); // 원본(위치 정보 있음)

    const manifest = JSON.parse((await bytes(`${view.viewer.base}/manifest.json`)).toString());
    expect(manifest.model).toEqual({ name: '', source_name: '', source_hash: '' });
    const out = JSON.stringify(view) + JSON.stringify(manifest) + (await bytes(`${view.viewer.base}/parts.json`)).toString() + (await bytes(`${view.viewer.base}/model.glb`)).toString('latin1');
    expect(out).not.toMatch(/SECRET|UNAPPROVED|@t\.local/);
    expect(await status(`${view.viewer.base}/revision.json`)).toBe(404);
    expect((await bytes(`/og/projects/${w.id}.png`)).equals(await bytes('/og/default.png'))).toBe(false);
    expect(await sitemap()).toContain(w.id);
  });

  it('rejects photos that are not mine or not in the published gallery, and other people', async () => {
    const a = await person(); const b = await person(); const w = await work(a); const theirs = await work(b);
    expect(await submit(a, w.id, pick([theirs.photos[0]!]))).toMatchObject({ code: 'BAD_INPUT' });
    expect(await submit(a, w.id, pick([await photo(a, 'not-in-gallery')]))).toMatchObject({ code: 'BAD_INPUT' });
    expect(await submit(b, w.id, pick([theirs.photos[0]!]))).toMatchObject({ code: 'NOT_FOUND' });
    expect(await submit(a, w.id, pick(w.photos, { viewer: true }), { viewerCopy: false })).toMatchObject({ code: 'BAD_INPUT' });
    expect((await load('studio-project-public', { id: w.id }, b)).notFound).toBe(true);
    const mine = (await load('studio-project-public', { id: w.id }, a)).data;
    expect(mine.available.photos).toHaveLength(2);
    expect(mine.preview.images).toHaveLength(2);
    const sent = await submit(a, w.id, pick(w.photos));
    expect(await submit(a, w.id, pick(w.photos))).toMatchObject({ code: 'PENDING_EXISTS' });
    expect((await rpc(b, 'publication', 'cancel', [sent.id])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(a, 'publication-review', 'approve', [sent.id])).notFound).toBe(true);
    expect((await load('ops-publications', {}, a)).notFound).toBe(true);
    expect((await load('ops-publication', { id: sent.id }, a)).notFound).toBe(true);
    const queue = (await load('ops-publications', {}, staff)).data;
    expect(queue.pending.map((x: { id: string }) => x.id)).toContain(sent.id);
    expect(JSON.stringify(queue)).not.toContain(a.email);
    expect((await load('ops-publication', { id: sent.id }, staff)).data.preview.images).toHaveLength(2);
    expect((await rpc(staff, 'publication-review', 'reject', [sent.id, ''])).data).toMatchObject({ code: 'BAD_INPUT' });
    expect((await rpc(staff, 'publication-review', 'reject', [sent.id, 'Blurry'])).data).toEqual({ ok: true });
    env('CBT');
    expect((await page(w.id)).notFound).toBe(true);
  });

  it('keeps the approved 3D files from people either side has blocked', async () => {
    const a = await person(); const visitor = await person(); const w = await work(a);
    const id = await published(a, w.id, pick([w.photos[0]!], { viewer: true }));
    const file = `/api/public/files/${id}/model/model.glb`;
    expect(await status(file, visitor)).toBe(200);
    await db.insert(t.blocks).values({ blockerId: a.id, blockedId: visitor.id });
    expect(await status(file, visitor)).toBe(404);
    expect(await status(file)).toBe(200);
  });

  it('lets an owner whose access was taken back still cancel and withdraw, and nothing more', async () => {
    const a = await person(); const w = await work(a); const other = await person();
    const live = await published(a, w.id, pick([w.photos[0]!]));
    const waiting = (await submit(a, w.id, pick([w.photos[1]!]))).id as string;
    env('CBT'); // 참여 권한이 없는 주인
    const status403 = async (fn: string, args: unknown[]) => (await web(`/api/rpc/publication/${fn}`, a, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).status;
    expect(await status403('submit', [w.id, pick([w.photos[0]!]), AGREE])).toBe(403);
    expect((await rpc(other, 'publication', 'withdraw', [live])).data).toMatchObject({ code: 'NOT_FOUND' }); // 남의 것은 없는 것
    expect((await rpc(a, 'publication', 'narrow', [live, ['author']])).data).toEqual({ ok: true }); // 좁히기도 거두기다
    expect((await rpc(a, 'publication', 'cancel', [waiting])).data).toEqual({ ok: true });
    expect((await rpc(a, 'publication', 'withdraw', [live])).data).toEqual({ ok: true });
    expect((await rowOf(live)).status).toBe('withdrawn');
  });

  it('keeps the hold on what an operator took down, for a work and for a profile', async () => {
    const a = await person(); const w = await work(a);
    const work1 = await published(a, w.id, pick([w.photos[0]!]));
    const sent = (await rpc(a, 'publication', 'submitCreator', [{ bio: true, links: false, avatar: false }, AGREE])).data;
    await approve(sent.id);
    env('OBT');
    for (const id of [work1, sent.id as string]) expect((await rpc(staff, 'publication-review', 'takeDown', [id, 'Not allowed'])).data).toEqual({ ok: true });
    const held = { error: expect.stringContaining('operator took this down') };
    expect((await rpc(a, 'publication', 'releaseHold', [w.id])).data).toMatchObject(held);
    expect((await rpc(a, 'publication', 'releaseProfileHold', [])).data).toMatchObject(held);
    expect((await db.select({ h: t.projects.publicHold }).from(t.projects).where(o.eq(t.projects.id, w.id)))[0]!.h).toBe(true);
    expect((await db.select({ h: t.profiles.publicHold }).from(t.profiles).where(o.eq(t.profiles.userId, a.id)))[0]!.h).toBe(true);
    // 주인이 스스로 거둔 것은 스스로 풀 수 있다
    const b = await person(); const own = await work(b);
    const mine = await published(b, own.id, pick([own.photos[0]!]));
    expect((await rpc(b, 'publication', 'withdraw', [mine])).data).toEqual({ ok: true });
    expect((await rpc(b, 'publication', 'releaseHold', [own.id])).data).toEqual({ ok: true });
  });

  it('refuses the model when only photos are approved', async () => {
    const a = await person(); const w = await work(a);
    const id = await published(a, w.id, pick(w.photos));
    env('CBT');
    expect((await page(w.id)).data.publication.viewer).toBeNull();
    for (const name of ['manifest.json', 'model.glb', 'parts.json']) expect(await status(`/api/public/files/${id}/model/${name}`)).toBe(404);
  });

  it('removes a withdrawn work from the page, landing, gallery, sitemap, card and files at once', async () => {
    const a = await person(); const w = await work(a);
    const id = await published(a, w.id, pick([w.photos[0]!], { viewer: true }));
    const gallery = await rpc(a, 'publication', 'submitCreator', [{ bio: true, links: false, avatar: false }, AGREE]);
    await approve(gallery.data.id);
    env('CBT');
    const image = (await page(w.id)).data.publication.images[0].url as string;
    const profile = () => load('profile', { handle: a.handle }, null, `/@${a.handle}`);
    const works = async () => (await profile()).data.publicCreator.works.map((x: { title: string }) => x.title);
    expect(await works()).toEqual(['Approved elephant']);
    expect(JSON.stringify((await profile()).data)).not.toContain(a.email);
    expect((await pub.publicFeatured()).some((c) => c.image === image)).toBe(true);
    expect(await sitemap()).toContain(w.id);

    env('RELEASE'); await reset();
    expect((await rpc(a, 'publication', 'withdraw', [id])).data).toEqual({ ok: true });
    env('CBT');
    expect((await page(w.id)).notFound).toBe(true);
    expect(await works()).toEqual([]);
    expect((await pub.publicFeatured()).some((c) => c.image === image)).toBe(false);
    expect(await sitemap()).not.toContain(w.id);
    expect(await status(image)).toBe(404);
    expect(await status(`/api/public/files/${id}/model/model.glb`)).toBe(404);
    expect((await bytes(`/og/projects/${w.id}.png`)).equals(await bytes('/og/default.png'))).toBe(true);
  });

  it('drops a work made private or deleted, and a held gallery without approval', async () => {
    const a = await person(); const w = await work(a);
    const id = await published(a, w.id, pick([w.photos[0]!]));
    env('CBT');
    const image = (await page(w.id)).data.publication.images[0].url as string;
    await db.update(t.projects).set({ visibility: 'private' }).where(o.eq(t.projects.id, w.id));
    expect((await page(w.id)).notFound).toBe(true);
    expect(await status(image)).toBe(404);
    expect(await sitemap()).not.toContain(w.id);
    expect((await rowOf(id)).status).toBe('approved');

    await db.update(t.profiles).set({ publicHold: true }).where(o.eq(t.profiles.userId, a.id));
    env('OBT');
    expect((await load('profile', { handle: a.handle }, null)).notFound).toBe(true);
    expect((await bytes(`/og/u/${a.handle}.png`)).equals(await bytes('/og/default.png'))).toBe(true);
    expect(await sitemap()).not.toContain(a.handle);
  });

  it('keeps the approved scope after the open beta until the owner releases the hold', async () => {
    const a = await person(); const w = await work(a);
    env('CBT');
    expect((await page(w.id)).notFound).toBe(true); // CBT 진입 기록
    env('RELEASE');
    const id = await published(a, w.id, pick([w.photos[0]!]));
    await db.update(t.projects).set({ title: 'UNAPPROVED title' }).where(o.eq(t.projects.id, w.id));
    env('CBT');
    expect((await rpc(a, 'publication', 'releaseHold', [w.id])).data?.ok).not.toBe(true);
    env('OBT');
    expect((await load('studio-project-story', { id: w.id }, a)).data.work.audience).toBe('private'); // 보류 중
    for (const next of ['OBT', 'RELEASE']) {
      env(next);
      const seen = (await page(w.id)).data;
      expect(seen.publication, next).toMatchObject({ title: 'Approved elephant' });
      expect(JSON.stringify(seen)).not.toContain('UNAPPROVED');
      expect((await page(w.id, a)).data.p.title).toBe('UNAPPROVED title'); // 주인은 지금 화면
    }
    expect((await rpc(a, 'publication', 'releaseHold', [w.id])).data).toEqual({ ok: true });
    expect((await page(w.id)).data.p.title).toBe('UNAPPROVED title');
    // 철회하면 다시 보류한다: 승인본이 없으니 남에게는 없다
    expect((await rpc(a, 'publication', 'withdraw', [id])).data).toEqual({ ok: true });
    expect((await page(w.id)).notFound).toBe(true);
    expect(await sitemap()).not.toContain(w.id);
  });

  it('keeps approved story photos when the story is published again', async () => {
    const a = await person(); const w = await work(a); const shot = await photo(a, 'story-shot');
    const blocks = (mediaId: string) => ({ blocks: [{ id: 'd', type: 'detail', hidden: false, data: { title: '', points: [{ id: 'p', title: 'Trunk', description: '', alt: '', mediaId, focus: null }] } }] });
    expect((await rpc(a, 'stories', 'saveStory', [w.id, blocks(shot), 0])).data).toMatchObject({ ok: true });
    expect((await rpc(a, 'stories', 'publishStory', [w.id, 1])).data).toEqual({ ok: true });
    const id = await published(a, w.id, pick([], { story: true }));
    const [kept] = (await rowOf(id)).mediaIds;
    expect((await rpc(a, 'stories', 'saveStory', [w.id, { blocks: [{ id: 's', type: 'statement', hidden: false, data: { title: '', text: 'New words' } }] }, 1])).data).toMatchObject({ ok: true });
    expect((await rpc(a, 'stories', 'publishStory', [w.id, 2])).data).toEqual({ ok: true });
    env('CBT');
    expect(await status(`/api/public/files/${id}/${kept}`)).toBe(200);
    expect(JSON.stringify((await page(w.id)).data)).not.toContain('New words');
  });

  /** 사진 둘 · 동영상 · 사진이 든 스토리 · 3D · 작가명 · SNS 동의를 모두 켠 승인본 */
  const fullWork = async (as: Who) => {
    const w = await work(as);
    const key = `media/${as.id}/${randomUUID()}.mp4`;
    await storage.put(key, Buffer.from('video'));
    const [v] = await db.insert(t.media).values({ ownerId: as.id, kind: 'video', storageKey: key, mime: 'video/mp4', width: 40, height: 30, bytes: 5 }).returning();
    await db.execute(o.sql`insert into project_media_published (project_id, media_id, position) values (${w.id}, ${v!.id}, 2)`);
    const shot = await photo(as, 'story-shot');
    const story = { blocks: [{ id: 'd', type: 'detail', hidden: false, data: { title: '', points: [{ id: 'p', title: 'Trunk', description: '', alt: '', mediaId: shot, focus: null }] } }] };
    expect((await rpc(as, 'stories', 'saveStory', [w.id, story, 0])).data).toMatchObject({ ok: true });
    expect((await rpc(as, 'stories', 'publishStory', [w.id, 1])).data).toEqual({ ok: true });
    return { ...w, video: v!.id, all: pick(w.photos, { video: v!.id, story: true, viewer: true }) };
  };
  const narrow = async (as: Who | null, pubId: string, off: unknown) => (await rpc(as, 'publication', 'narrow', [pubId, off])).data;
  const holdOf = async (id: string) => (await db.select({ h: t.projects.publicHold }).from(t.projects).where(o.eq(t.projects.id, id)))[0]!.h;

  it('takes items off the approved version at once, without another review', async () => {
    const a = await person(); const other = await person(); const w = await fullWork(a);
    const id = await published(a, w.id, w.all, { snsUse: true, coPost: true, viewerCopy: true });
    env('CBT');
    const before = (await page(w.id)).data.publication;
    const [cover, second] = before.images.map((i: { url: string }) => i.url) as [string, string];
    const video = before.video.url as string;
    const storyFile = Object.values(before.story.files as Record<string, { id: string; url: string }>).find((f) => !cover.endsWith(f.id) && !second.endsWith(f.id) && !video.endsWith(f.id))!.url;
    for (const url of [cover, second, video, storyFile, `${before.viewer.base}/model.glb`]) expect(await status(url), url).toBe(200);
    const card = await bytes(`/og/projects/${w.id}.png`);

    // 남의 것 · 모르는 항목 · 작품 자체는 못 끈다
    expect(await narrow(other, id, ['viewer'])).toMatchObject({ code: 'NOT_FOUND' });
    expect((await web('/api/rpc/publication/narrow', null, { method: 'POST', body: wire.encode([id, ['viewer']]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).status).toBe(401);
    for (const off of [['work'], ['title'], [], 'viewer']) expect(await narrow(a, id, off)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await status(`${before.viewer.base}/model.glb`)).toBe(200);

    expect(await narrow(a, id, ['viewer'])).toEqual({ ok: true });
    for (const name of ['manifest.json', 'model.glb', 'parts.json']) expect(await status(`${before.viewer.base}/${name}`)).toBe(404);
    expect((await page(w.id)).data.publication.viewer).toBeNull();
    expect((await rowOf(id))).toMatchObject({ status: 'approved', revisionId: null, selection: { viewer: false }, consent: { viewerCopy: false }, externalActionAt: null });

    expect(await narrow(a, id, ['media'])).toEqual({ ok: true });
    let seen = (await page(w.id)).data.publication;
    expect(seen.video).toBeNull();
    expect(seen.images.map((i: { url: string }) => i.url)).toEqual([cover]); // 대표 이미지는 작품에 붙어 있다
    expect([await status(second), await status(video), await status(cover), await status(storyFile)]).toEqual([404, 404, 200, 200]);

    expect(await narrow(a, id, ['story'])).toEqual({ ok: true });
    expect((await page(w.id)).data.publication.story).toBeNull();
    expect(await status(storyFile)).toBe(404);

    expect((await pub.cardsOf(a.id)).map((c) => c.id)).toContain(w.id);
    expect(await narrow(a, id, ['author'])).toEqual({ ok: true });
    expect((await page(w.id)).data.publication.author).toBeNull();
    expect((await pub.cardsOf(a.id)).map((c) => c.id)).not.toContain(w.id); // 전시관에서도 빠진다
    expect((await bytes(`/og/projects/${w.id}.png`)).equals(card)).toBe(false);
    expect(await sitemap()).toContain(w.id); // 작품 자체는 그대로 공개다

    expect(await narrow(a, id, ['snsUse', 'coPost'])).toEqual({ ok: true });
    const row = await rowOf(id);
    expect(row.consent).toMatchObject({ snsUse: false, coPost: false });
    expect(row.externalActionAt).not.toBeNull(); // 밖에 올렸을 수 있으니 운영자 목록에

    const log = await db.execute(o.sql`select data->>'items' as items from audit_log where action = 'publication.narrow' and target_id = ${id} order by created_at`) as unknown as { items: string }[];
    expect([...log].map((l) => l.items)).toEqual(['viewer', 'media', 'story', 'author', 'snsUse,coPost']);
    expect(await holdOf(w.id)).toBe(false); // CBT 안에서는 보류를 걸지 않는다
    env('RELEASE'); // 작업 · 운영자 화면 (CBT의 main에서는 beta로 옮겨 간다)
    expect((await load('studio-project-public', { id: w.id }, a)).data).toMatchObject({ changed: false, next: null, version: 1 }); // 끈 것은 "수정본"이 아니다
    expect((await load('ops-publications', {}, staff)).data.external.map((x: { id: string }) => x.id)).toContain(id);
  });

  it('narrows the revision waiting for review too, and only a new review turns an item back on', async () => {
    const a = await person(); const w = await fullWork(a);
    const id = await published(a, w.id, pick(w.photos, { viewer: true }));
    const waiting = (await submit(a, w.id, w.all)).id as string;
    expect(await narrow(a, waiting, ['viewer'])).toEqual({ ok: true }); // 어느 쪽 id로 불러도 그 작품의 승인본 · 대기본 둘 다
    expect(await narrow(a, id, ['author'])).toEqual({ ok: true });
    for (const pubId of [id, waiting]) expect((await rowOf(pubId)).snapshot).toMatchObject({ viewer: null, author: null });
    await approve(waiting);
    env('CBT');
    expect((await page(w.id)).data.publication).toMatchObject({ viewer: null, author: null });

    // 다시 켜기 = 다시 검토. 승인 전에는 안 보인다
    env('RELEASE'); await reset();
    const again = (await submit(a, w.id, w.all)).id as string;
    env('CBT');
    expect((await page(w.id)).data.publication).toMatchObject({ viewer: null, author: null });
    expect(await status(`/api/public/files/${again}/model/model.glb`)).toBe(404);
    env('RELEASE'); await reset();
    await approve(again);
    env('CBT');
    expect((await page(w.id)).data.publication.viewer).not.toBeNull();

    // 검토 대기만 있는 작품은 끌 것이 없다 (취소하고 다시 보낸다)
    env('RELEASE'); await reset();
    const b = await person(); const fresh = await work(b);
    const first = (await submit(b, fresh.id, pick([fresh.photos[0]!]))).id as string;
    expect(await narrow(b, first, ['author'])).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('holds a work narrowed after the closed beta, so the item is gone from the public page', async () => {
    const a = await person(); const w = await work(a);
    const id = await published(a, w.id, pick([w.photos[0]!], { viewer: true }), { snsUse: true, viewerCopy: true });
    env('OBT');
    expect(await narrow(a, id, ['snsUse'])).toEqual({ ok: true });
    expect(await holdOf(w.id)).toBe(false); // 보이는 것이 안 바뀌면 보류하지 않는다
    expect(await narrow(a, id, ['viewer'])).toEqual({ ok: true });
    expect(await holdOf(w.id)).toBe(true);
    expect((await page(w.id)).data.publication).toMatchObject({ viewer: null });

    // 되돌리기 CBT에서 끈 것도 나올 때 보류한다
    expect((await rpc(a, 'publication', 'releaseHold', [w.id])).data).toEqual({ ok: true });
    await reset();
    env('CBT'); await page(w.id); env('RELEASE'); await page(w.id); // 첫 CBT
    await db.execute(o.sql`update projects set public_hold = false where id = ${w.id}`);
    await db.execute(o.sql`update publications set submitted_at = submitted_at - interval '1 day', reviewed_at = reviewed_at - interval '1 day' where id = ${id}`);
    env('CBT'); await page(w.id);
    expect(await narrow(a, id, ['author'])).toEqual({ ok: true });
    env('RELEASE'); await page(w.id);
    expect(await holdOf(w.id)).toBe(true);
  });

  it('includes approvals in the data export and removes them with the account', async () => {
    const a = await person(); const w = await work(a);
    const id = await published(a, w.id, pick([w.photos[0]!]), { snsUse: true, viewerCopy: true });
    const { requestExport, buildExport, exportFile } = await import('../src/lib/data-export');
    const e = await requestExport(a.id); await buildExport(e.id);
    const { unzipSync, strFromU8 } = await import('fflate');
    const data = JSON.parse(strFromU8(unzipSync(await storage.readBuffer((await exportFile(a.id, e.id))!.key))['lefa-data.json']!));
    expect(data.publications).toMatchObject([{ target_id: w.id, status: 'approved' }]);
    expect(data.publications[0].files).toHaveLength(1);
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(a.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.publications).where(o.eq(t.publications.ownerId, a.id))).toEqual([]);
    const audit = await db.execute(o.sql`select 1 from audit_log where action = 'publication.external_action' and target_id = ${id}`);
    expect(audit.length).toBe(1);
    env('CBT');
    expect((await page(w.id)).notFound).toBe(true);
  });

  it('tells the owner what visitors see and what changed since, and previews only for the owner', async () => {
    const a = await person(); const other = await person(); const w = await work(a);
    const settings = async () => (await load('studio-project-public', { id: w.id }, a)).data;
    const approval = async () => (await load('studio-project-publish', { id: w.id }, a)).data.approval;
    const preview = async (as: Who, show: string) => (await decode(await web(`/api/load/project?${new URLSearchParams({ __p: JSON.stringify({ id: w.id }), __path: `/projects/${w.id}`, preview: 'public', show })}`, as))).data;
    expect(await approval()).toBeNull(); // 게이트도 공개 기록도 없으면 옛 화면 그대로
    expect(await settings()).toMatchObject({ approved: null, live: null, changed: false, next: null, version: 0 });

    await published(a, w.id, pick([w.photos[0]!], { authorName: false }));
    expect(await approval()).toMatchObject({ approved: true, pending: false, held: false, reveals: null });
    expect(await settings()).toMatchObject({ changed: false, next: null, version: 1, live: { title: 'Approved elephant', author: null } });
    expect((await pub.cardsOf(a.id)).map((c) => c.id)).not.toContain(w.id); // 작가명을 끈 작품은 전시관에 묶지 않는다
    await db.update(t.projects).set({ title: 'Edited elephant' }).where(o.eq(t.projects.id, w.id));
    expect(await settings()).toMatchObject({ changed: true, version: 1, live: { title: 'Approved elephant' }, next: { title: 'Edited elephant' } });

    const mine = await preview(a, 'author');
    expect(mine).toMatchObject({ ownerPreview: true, publication: { title: 'Edited elephant', viewer: null } });
    expect(mine.publication.author.name).toMatch(/^Maker /);
    expect((await preview(a, '')).publication.author).toBeNull();
    expect((await preview(other, 'author')).ownerPreview).toBeUndefined();

    await published(a, w.id, pick(w.photos));
    expect(await settings()).toMatchObject({ changed: false, version: 2 });
    expect((await pub.cardsOf(a.id)).map((c) => c.id)).toContain(w.id);
  });
});
