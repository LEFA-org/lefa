// 작업실 공개본 분리 통합 테스트 (CREATOR_SPACE_ENABLED, 웹이 부르는 액션 · 로더 그대로):
// 게시 중 수정은 방문자 응답(작품 · 탐색 · 검색 · OG)을 바꾸지 않는다 · 게시하면 반영 · 게시 해제는 접기 · 끈 동안의 수정이 초안을 이긴다 ·
// 게시 중 첫 모델은 비공개로 남는다 · 남의 것은 404 · 플래그가 꺼지면 액션이 없다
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

describe.skipIf(!url)('studio drafts: the public copy stays until publishing', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let pipeline: typeof import('@lefa/pipeline');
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
  const formRpc = async (as: Who, fn: string, id: string, fields: Record<string, string | File>, withState = true) => {
    const body = new FormData(); body.set('__args', wire.encode(withState ? [id, null, { __form: 0 }] : [id, { __form: 0 }]));
    for (const [k, v] of Object.entries(fields)) body.set(`__0:${k}`, v);
    return wire.decode<Env>(await (await web(`/api/rpc/studio/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text());
  };
  const load = async (name: string, params: Record<string, string>, as: Who | null, path: string, sp: Record<string, string> = {}) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify(params), __path: path })}`, as)).text());
  const editor = async (id: string) => (await load('studio-project', { id }, who.a, `/studio/projects/${id}`)).data;
  const row = async (id: string) => (await db.select().from(t.projects).where(o.eq(t.projects.id, id)))[0]!;
  const draft = async (id: string) => (await db.select().from(t.projectDrafts).where(o.eq(t.projectDrafts.projectId, id)))[0];
  const save = (id: string, changes: Record<string, { from: unknown; to: unknown }>, as: Who = who.a) => rpc(as, 'work-draft', 'saveWorkDraft', [id, changes, 'overview']);
  const state = async (id: string) => (await load('studio-project-publish', { id }, who.a, `/studio/projects/${id}/publish`)).data.state;
  /** 방문자가 보는 것: 작품 화면 · 탐색 · 검색 · OG 카드 */
  const visitor = async (id: string, q: string) => {
    const page = (await load('project', { id }, null, `/projects/${id}`)).data;
    const explore = JSON.stringify((await load('explore', {}, null, '/explore', { view: 'gallery', sort: 'recent' })).data);
    const search = await (await web(`/api/search?q=${encodeURIComponent(q)}`, null)).text();
    const og = createHash('sha256').update(Buffer.from(await (await web(`/og/projects/${id}.png`, null)).arrayBuffer())).digest('hex');
    return { p: page.project ?? page.p, explore, search, og };
  };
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
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); pipeline = await import('@lefa/pipeline');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `draft-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, handle: `draft${name}${stamp}`.slice(0, 24), displayName: `Draft ${name}` });
      const token = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 86_400_000) });
      who[name] = { id: u!.id, cookie: token };
    }
  });
  afterAll(() => { if (flag === undefined) off(); else process.env.CREATOR_SPACE_ENABLED = flag; rmSync(dir, { recursive: true, force: true }); });

  it('keeps visitors on the published copy while the owner edits, then shows the edit after publishing', async () => {
    on();
    const title = `Elephant${stamp}`;
    const { id } = await work(who.a, title);
    const before = await visitor(id, title);
    expect(before.p.title).toBe(title);
    expect(before.explore).toContain(title);
    const updated = (await row(id)).updatedAt;

    const r = (await save(id, { title: { from: title, to: `Mammoth${stamp} ` }, description: { from: 'first words', to: 'second words' } })).data;
    expect(r).toMatchObject({ ok: true, changed: ['title', 'description'], applied: [], values: { title: `Mammoth${stamp}` } });
    expect((await row(id)).title).toBe(title);
    expect((await row(id)).updatedAt).toEqual(updated);
    // 편집 화면의 옛 저장 단추(updateProject)도 같은 곳에 쓴다
    expect((await formRpc(who.a, 'updateProject', id, { title: `Mammoth${stamp}`, description: 'third words', allowComments: 'on', allow3dComments: 'on', allowBuilds: 'on' })).data).toMatchObject({ ok: true });
    expect((await row(id)).description).toBe('first words');
    const mine = await editor(id);
    expect(mine.p).toMatchObject({ title: `Mammoth${stamp}`, description: 'third words' });
    expect(mine.work.changed).toEqual(['title', 'description']);
    const after = await visitor(id, title);
    expect(after.p).toMatchObject({ title, description: 'first words' });
    expect(after.explore).toContain(title);
    expect(after.explore).not.toContain('Mammoth');
    expect(after.search).toBe(before.search);
    expect(after.og).toBe(before.og);

    const s = await state(id);
    expect(s.changes).toMatchObject([{ kind: 'text', key: 'title' }, { kind: 'text', key: 'description' }]);
    expect((await rpc(who.a, 'work-draft', 'publishWork', [id, { stamp: 'old', visibility: 'public' }])).data).toMatchObject({ code: 'CONFLICT' });
    expect((await row(id)).title).toBe(title);
    expect((await rpc(who.a, 'work-draft', 'publishWork', [id, { stamp: s.stamp, visibility: 'public' }])).data).toMatchObject({ ok: true });
    const live = await visitor(id, `Mammoth${stamp}`);
    expect(live.p).toMatchObject({ title: `Mammoth${stamp}`, description: 'third words' });
    expect(live.explore).toContain(`Mammoth${stamp}`);
    expect(live.og).not.toBe(before.og);
    expect(await draft(id)).toBeUndefined();
    expect((await row(id)).contentPublishedAt).not.toBeNull();
    const [log] = await db.select().from(t.auditLog).where(o.and(o.eq(t.auditLog.targetId, id), o.eq(t.auditLog.action, 'project.status')));
    expect(JSON.stringify(log!.data)).toContain('first words');
  });

  it('publishes drafts through Publish changes, and discards them with the photo changes', async () => {
    on();
    const { id } = await work(who.a, `Discard${stamp}`);
    await save(id, { description: { from: 'first words', to: 'dropped' } });
    expect((await rpc(who.a, 'studio', 'discardProjectChanges', [id])).data).toMatchObject({ ok: true });
    expect(await draft(id)).toBeUndefined();
    await save(id, { description: { from: 'first words', to: 'kept' } });
    expect((await rpc(who.a, 'studio', 'publishProjectChanges', [id])).data).toMatchObject({ ok: true });
    expect(await row(id)).toMatchObject({ description: 'kept' });
    expect(await draft(id)).toBeUndefined();
  });

  it('reports a conflict per field and writes nothing', async () => {
    on();
    const { id } = await work(who.a, `Tabs${stamp}`);
    await save(id, { description: { from: 'first words', to: 'tab one' } });
    const r = (await save(id, { description: { from: 'first words', to: 'tab two' }, category: { from: '', to: 'Creatures' } })).data;
    expect(r).toMatchObject({ code: 'CONFLICT', fields: [{ key: 'description', mine: 'tab two', theirs: 'tab one' }] });
    expect((await draft(id))!.patch).toEqual({ description: 'tab one' });
    expect((await save(id, { category: { from: '', to: 'Creatures' } })).data).toMatchObject({ ok: true });
    expect((await save(id, { title: { from: `Tabs${stamp}`, to: '  ' } })).data).toMatchObject({ code: 'BAD_INPUT', field: 'title' });
  });

  it('applies narrower permissions at once and holds wider ones', async () => {
    on();
    const { id } = await work(who.a, `Perm${stamp}`);
    const r = (await save(id, { 'permissions.viewModel': { from: 'everyone', to: 'nobody' }, 'permissions.allowDownloads': { from: false, to: true } })).data;
    expect(r).toMatchObject({ ok: true, applied: ['permissions.viewModel'], changed: ['permissions.allowDownloads'] });
    expect((await row(id)).permissions).toMatchObject({ viewModel: 'nobody', allowDownloads: false });
  });

  it('folds the draft into the work when it is unpublished, and writes straight to it afterwards', async () => {
    on();
    const { id } = await work(who.a, `Close${stamp}`);
    await save(id, { description: { from: 'first words', to: 'folded' } });
    expect((await rpc(who.a, 'studio', 'setProjectStatus', [id, 'draft'])).data).toMatchObject({ ok: true });
    expect(await row(id)).toMatchObject({ status: 'draft', description: 'folded' });
    expect(await draft(id)).toBeUndefined();
    expect((await save(id, { description: { from: 'folded', to: 'direct' } })).data).toMatchObject({ ok: true, changed: [] });
    expect((await row(id)).description).toBe('direct');

    const other = (await work(who.a, `Close2${stamp}`)).id;
    await save(other, { description: { from: 'first words', to: 'folded too' } });
    expect((await rpc(who.a, 'work-draft', 'unpublishWork', [other])).data).toMatchObject({ ok: true });
    expect(await row(other)).toMatchObject({ status: 'draft', description: 'folded too' });
  });

  it('drops a draft key that was overtaken by an edit made while the flag was off', async () => {
    on();
    const { id } = await work(who.a, `Flag${stamp}`);
    await save(id, { description: { from: 'first words', to: 'draft text' }, category: { from: '', to: 'Creatures' } });
    off();
    expect((await formRpc(who.a, 'updateProject', id, { title: `Flag${stamp}`, description: 'edited while off', allowComments: 'on' })).data).toMatchObject({ ok: true });
    expect((await row(id)).description).toBe('edited while off');
    expect((await editor(id)).p.description).toBe('edited while off');
    expect((await editor(id)).work).toBeUndefined();
    on();
    const mine = await editor(id);
    expect(mine.p.description).toBe('edited while off');
    // 플래그 끈 저장은 category도 ''로 보냈지만 공개값은 그대로 '' — 그 칸의 초안은 남는다
    expect(mine.work.changed).toEqual(['category']);
    await rpc(who.a, 'studio', 'publishProjectChanges', [id]);
    expect(await row(id)).toMatchObject({ description: 'edited while off', category: 'Creatures' });
  });

  it('keeps the first model of a published work private until the owner publishes', async () => {
    on();
    const { id } = await work(who.a, `Model${stamp}`);
    const up = await formRpc(who.a, 'uploadModel', id, { model: new File(['0 FILE a.ldr\n'], 'a.ldr'), makeCurrent: 'on' });
    expect(up.data).toMatchObject({ ok: true });
    const [rv] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, id));
    const [job] = await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${rv!.id}`);
    expect(job!.payload).toMatchObject({ makeCurrent: false, sync: true });
    expect((await draft(id))!.patch).toEqual({ currentRevisionId: rv!.id });
    // 변환 전에 게시하면 모델은 아직 바뀌지 않는다
    expect((await rpc(who.a, 'work-draft', 'publishWork', [id, { stamp: (await state(id)).stamp, visibility: 'public' }])).data).toEqual({ ok: true, revision: 'waiting' });
    expect((await pipeline.convertRevision(db, rv!.id, job!.payload as { makeCurrent: boolean; sync: boolean })).ok).toBe(true);
    expect((await row(id)).currentRevisionId).toBeNull();
    const seen = (await load('project', { id }, null, `/projects/${id}`)).data;
    expect((seen.project ?? seen.p).revisions).toEqual([]);
    const s = await state(id);
    expect(s.changes).toMatchObject([{ kind: 'version' }]);
    expect((await rpc(who.a, 'work-draft', 'publishWork', [id, { stamp: s.stamp, visibility: 'public' }])).data).toEqual({ ok: true, revision: 'switched' });
    expect((await row(id)).currentRevisionId).toBe(rv!.id);
    expect(await draft(id)).toBeUndefined();
  });

  it('holds "make current" in the draft on a published work, and forgets a cancelled version', async () => {
    on();
    const { id } = await work(who.a, `Pick${stamp}`);
    const version = async (number: number) => (await db.insert(t.revisions).values({ projectId: id, number, source: 'web_upload', sourceFileKey: `sources/${id}/${number}.ldr`, sourceFileName: 'a.ldr', status: 'ready', publishedAt: new Date() }).returning())[0]!.id;
    const one = await version(1); const two = await version(2);
    await db.update(t.projects).set({ currentRevisionId: one }).where(o.eq(t.projects.id, id));
    expect((await rpc(who.a, 'studio', 'makeCurrent', [two])).data).toMatchObject({ ok: true });
    expect((await row(id)).currentRevisionId).toBe(one);
    expect((await draft(id))!.patch).toEqual({ currentRevisionId: two });
    expect((await rpc(who.a, 'studio', 'makeCurrent', [one])).data).toMatchObject({ ok: true });
    expect(await draft(id)).toBeUndefined();
    await db.update(t.revisions).set({ status: 'failed' }).where(o.eq(t.revisions.id, two));
    await db.insert(t.projectDrafts).values({ projectId: id, patch: { currentRevisionId: two }, base: { currentRevisionId: one } });
    expect((await rpc(who.a, 'studio', 'cancelUpload', [two])).data).toMatchObject({ ok: true });
    expect(await draft(id)).toBeUndefined();
  });

  it('waits for the work row before dropping a cancelled version from the draft', async () => {
    on();
    const { dropDraftRevision } = await import('../src/lib/work-draft');
    const { id } = await work(who.a, `Locked${stamp}`);
    const gone = randomUUID();
    await db.insert(t.projectDrafts).values({ projectId: id, patch: { currentRevisionId: gone }, base: { currentRevisionId: null } });
    let dropping!: Promise<void>;
    await db.transaction(async (tx) => {
      await tx.execute(o.sql`select 1 from projects where id = ${id} for update`);
      dropping = dropDraftRevision(id, gone);
      await new Promise((r) => setTimeout(r, 300));
      // 그사이 다른 저장(작품 줄을 잠근 쪽)이 초안에 글을 더한다
      await tx.update(t.projectDrafts).set({ patch: { currentRevisionId: gone, title: 'Typed meanwhile' }, base: { currentRevisionId: null, title: `Locked${stamp}` } }).where(o.eq(t.projectDrafts.projectId, id));
    });
    await dropping;
    expect((await draft(id))?.patch).toEqual({ title: 'Typed meanwhile' });
  });

  it('copies the text and photos into a new private draft', async () => {
    on();
    const { id, mediaId } = await work(who.a, `Copy${stamp}`);
    await save(id, { description: { from: 'first words', to: 'draft words' }, 'permissions.allowDownloads': { from: false, to: true } });
    const r = (await rpc(who.a, 'work-draft', 'copyWork', [id, { title: { from: `Copy${stamp}`, to: `Copy mine ${stamp}` } }])).data;
    expect(r.ok).toBe(true);
    const made = await row(r.id);
    expect(made).toMatchObject({ status: 'draft', title: `Copy mine ${stamp}`, description: 'draft words', coverMediaId: mediaId, currentRevisionId: null });
    expect(made.permissions).toEqual(t.DEFAULT_PERMISSIONS);
    expect((await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, r.id))).map((m) => m.mediaId)).toEqual([mediaId]);
    expect((await row(id)).title).toBe(`Copy${stamp}`);
  });

  it('treats other people’s works as missing', async () => {
    on();
    const { id } = await work(who.a, `Mine${stamp}`);
    expect((await save(id, { description: { from: 'first words', to: 'theirs' } }, who.b)).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.b, 'work-draft', 'publishWork', [id, { stamp: 'x', visibility: 'public' }])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.b, 'work-draft', 'unpublishWork', [id])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.b, 'work-draft', 'copyWork', [id])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await load('studio-project-publish', { id }, who.b, `/studio/projects/${id}/publish`)).notFound).toBe(true);
    expect((await load('studio-project-journal', { id }, who.b, `/studio/projects/${id}`)).notFound).toBe(true);
    expect(await row(id)).toMatchObject({ status: 'published', description: 'first words' });
    expect(await draft(id)).toBeUndefined();
  });

  it('has no actions or screens while the flag is off', async () => {
    on();
    const { id } = await work(who.a, `Off${stamp}`);
    off();
    for (const fn of ['saveWorkDraft', 'copyWork', 'publishWork', 'unpublishWork']) expect((await rpc(who.a, 'work-draft', fn, [id, {}])).notFound, fn).toBe(true);
    expect((await load('studio-project-publish', { id }, who.a, `/studio/projects/${id}/publish`)).notFound).toBe(true);
    expect((await load('studio-project-journal', { id }, who.a, `/studio/projects/${id}`)).notFound).toBe(true);
  });

  it('keeps journal files, exports drafts and the journal, and removes them with the account', async () => {
    on();
    const { id } = await work(who.b, `Journal${stamp}`);
    const [photo] = await db.insert(t.media).values({ ownerId: who.b.id, kind: 'image', storageKey: `media/${who.b.id}/${randomUUID()}.jpg`, mime: 'image/jpeg', width: 4, height: 3, bytes: 8 }).returning();
    await db.insert(t.journalEntries).values({ projectId: id, title: 'Entry', privateMemo: `MEMO${stamp}`, position: 0, mediaIds: [photo!.id] });
    await save(id, { description: { from: 'first words', to: 'unpublished words' } }, who.b);
    const derive = await import('../src/lib/media-derive');
    const [used] = await db.execute(o.sql`select ${derive.inUse(o.sql`${photo!.id}::uuid`)} as u`) as unknown as { u: boolean }[];
    expect(used!.u).toBe(true);
    const { dropUnusedLogo } = await import('../src/lib/media-brands');
    await dropUnusedLogo(who.b.id, photo!.id);
    expect((await db.select().from(t.media).where(o.eq(t.media.id, photo!.id))).length).toBe(1);

    const data = await import('../src/lib/data-export');
    const [ex] = await db.insert(t.dataExports).values({ userId: who.b.id }).returning();
    await data.buildExport(ex!.id);
    const file = (await data.exportFile(who.b.id, ex!.id))!;
    const { unzipSync, strFromU8 } = await import('fflate');
    const json = JSON.parse(strFromU8(unzipSync(await storage.readBuffer(file.key))['lefa-data.json']!));
    expect(json.projectDrafts).toMatchObject([{ project_id: id, patch: { description: 'unpublished words' } }]);
    expect(json.journalEntries).toMatchObject([{ title: 'Entry', private_memo: `MEMO${stamp}` }]);
    expect(json.journalEntries[0].files).toHaveLength(1);

    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.b.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.journalEntries).where(o.eq(t.journalEntries.projectId, id))).toEqual([]);
    expect(await draft(id)).toBeUndefined();
  });
});
