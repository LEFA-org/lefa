// Studio IA v2 사진·3D 탭 (S4) 통합 테스트 (lefa_test DB, 실제 웹 경로): 표지 바꾸기의 기대값(expectCover) · COVER_CHANGED,
// 고르기 · 순서 바꾸기는 표지를 건드리지 않는다, 표지를 빼면 다음 사진(동영상은 건너뛴다)이 표지, 남의 작품은 404 · 쓰기 거절,
// 3D 화면으로 만든 표지는 렌더 · 뜬 버전을 기록하고(이 작품 버전만) 모델 버전은 그대로
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio showcase: cover expectation, order and removal', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage = '';
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'other', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/studio/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  let project = ''; const items: string[] = []; // 사진 · 동영상 · 사진 · 렌더
  const cover = async () => (await db.select({ c: t.projects.coverMediaId }).from(t.projects).where(o.eq(t.projects.id, project)))[0]!.c;
  const setCoverTo = (id: string | null) => db.update(t.projects).set({ coverMediaId: id }).where(o.eq(t.projects.id, project));

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-showcase-')); process.env.STORAGE_DIR = storage;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['owner', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `sc-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `SC ${name}`, handle: `sc-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [pr] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Showcase ${stamp}`, slug: `sc-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = pr!.id;
    mkdirSync(join(storage, `media/${who.owner.id}`), { recursive: true });
    for (const [i, kind] of (['image', 'video', 'image', 'render'] as const).entries()) {
      const key = `media/${who.owner.id}/sc-${stamp}-${i}.${kind === 'video' ? 'mp4' : 'png'}`;
      writeFileSync(join(storage, key), 'x');
      const [m] = await db.insert(t.media).values({ ownerId: who.owner.id, kind, storageKey: key, mime: kind === 'video' ? 'video/mp4' : 'image/png', bytes: 1 }).returning();
      items.push(m!.id);
      await db.insert(t.projectMedia).values({ projectId: project, mediaId: m!.id, position: i });
    }
    await setCoverTo(items[0]!);
  });

  it('without an expectation the cover changes as before (Overview, Litor)', async () => {
    expect(await rpc('setCover', [project, items[2]], who.owner)).toMatchObject({ ok: true });
    expect(await cover()).toBe(items[2]);
  });

  it('with the cover the screen saw, the cover changes; with a stale one it answers COVER_CHANGED and writes nothing', async () => {
    await setCoverTo(items[0]!);
    expect(await rpc('setCover', [project, items[2], items[0]], who.owner)).toMatchObject({ ok: true });
    expect(await cover()).toBe(items[2]);
    // 다른 탭은 아직 items[0]이 표지라고 본다
    expect(await rpc('setCover', [project, items[3], items[0]], who.owner)).toMatchObject({ code: 'COVER_CHANGED', error: expect.any(String) });
    expect(await cover()).toBe(items[2]);
  });

  it('null means "no cover yet": it only applies while the work has no cover', async () => {
    expect(await rpc('setCover', [project, items[0], null], who.owner)).toMatchObject({ code: 'COVER_CHANGED' });
    expect(await cover()).toBe(items[2]);
    await setCoverTo(null);
    expect(await rpc('setCover', [project, items[0], null], who.owner)).toMatchObject({ ok: true });
    expect(await cover()).toBe(items[0]);
  });

  it('a video is never the cover, even with a matching expectation', async () => {
    expect(await rpc('setCover', [project, items[1], items[0]], who.owner)).toMatchObject({ error: expect.stringContaining('video') });
    expect(await cover()).toBe(items[0]);
  });

  it('opening the editor and reordering leave the cover alone', async () => {
    const before = await cover();
    const page = await load('studio-project', `/studio/projects/${project}`, { id: project }, who.owner);
    expect(page.data.draftCover.id).toBe(before);
    expect(page.data.own.map((m: { id: string; kind: string }) => [m.id, m.kind])).toEqual([[items[0], 'image'], [items[1], 'video'], [items[2], 'image'], [items[3], 'render']]);
    expect(await rpc('reorderProjectPhotos', [project, [items[3], items[2], items[1], items[0]]], who.owner)).toMatchObject({ ok: true });
    expect(await cover()).toBe(before);
  });

  it('someone else gets 404 for the editor and cannot change the cover', async () => {
    expect(await load('studio-project', `/studio/projects/${project}`, { id: project }, who.other)).toMatchObject({ notFound: true });
    const before = await cover();
    expect(await rpc('setCover', [project, items[2]], who.other)).toMatchObject({ error: 'Project not found.' });
    expect(await rpc('setCover', [project, items[2], before], who.other)).toMatchObject({ error: 'Project not found.' });
    expect(await cover()).toBe(before);
  });

  it('removing the cover makes the next still in order the cover, skipping videos (what the confirm dialog names)', async () => {
    // 순서: 렌더 · 사진(2) · 동영상 · 사진(0=표지)
    await rpc('reorderProjectPhotos', [project, [items[0], items[1], items[2], items[3]]], who.owner);
    await setCoverTo(items[0]!);
    expect(await rpc('removeProjectPhoto', [project, items[0]], who.owner)).toMatchObject({ ok: true });
    expect(await cover()).toBe(items[2]); // 다음은 동영상(items[1])이 아니라 사진
  });

  it('a picture from the 3D view is a render that records its version, and the current version stays', async () => {
    // 1×1 PNG
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const [r1] = await db.insert(t.revisions).values({ projectId: project, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'a.ldr', status: 'ready' }).returning();
    await db.update(t.projects).set({ currentRevisionId: r1!.id }).where(o.eq(t.projects.id, project));
    const [elsewhere] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Other ${stamp}`, slug: `sc-other-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [r2] = await db.insert(t.revisions).values({ projectId: elsewhere!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'b.ldr', status: 'ready' }).returning();
    const added = async () => (await db.select().from(t.media).innerJoin(t.projectMedia, o.eq(t.projectMedia.mediaId, t.media.id)).where(o.eq(t.projectMedia.projectId, project)).orderBy(o.desc(t.projectMedia.position)).limit(1))[0]!.media;

    expect(await rpc('saveSnapshot', [project, png, true, { revisionId: r1!.id }], who.owner)).toMatchObject({ ok: true });
    const shot = await added();
    expect(shot).toMatchObject({ kind: 'render', derivation: { kind: 'view', revisionId: r1!.id }, sourceMediaId: null });
    expect(await cover()).toBe(shot.id);
    // 남의 작품 버전을 대면 기록 없이 (예전 화면처럼)
    expect(await rpc('saveSnapshot', [project, png, false, { revisionId: r2!.id }], who.owner)).toMatchObject({ ok: true });
    expect(await added()).toMatchObject({ kind: 'render', derivation: null });
    expect(await cover()).toBe(shot.id);
    const [w] = await db.select({ c: t.projects.currentRevisionId }).from(t.projects).where(o.eq(t.projects.id, project));
    expect(w!.c).toBe(r1!.id);
    expect(await rpc('saveSnapshot', [project, png, true, { revisionId: r1!.id }], who.other)).toMatchObject({ error: 'Project not found.' });
  });

  it('acceptance 4: with a real photo as the cover, a new current model version leaves the cover alone', async () => {
    await setCoverTo(items[2]!);
    const [{ n }] = await db.select({ n: o.max(t.revisions.number) }).from(t.revisions).where(o.eq(t.revisions.projectId, project)) as [{ n: number }];
    const [r] = await db.insert(t.revisions).values({ projectId: project, number: n + 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'c.ldr', status: 'ready' }).returning();
    expect(await rpc('makeCurrent', [r!.id], who.owner)).toMatchObject({ ok: true });
    const [w] = await db.select({ c: t.projects.currentRevisionId, cover: t.projects.coverMediaId }).from(t.projects).where(o.eq(t.projects.id, project));
    expect(w).toEqual({ c: r!.id, cover: items[2] });
  });

  it('the cover answers a double press and odd expectations without a 500, and removing checks the cover the screen saw', async () => {
    await setCoverTo(items[2]!);
    // 두 번째 누름: 이미 그 사진이 표지면 낡은 기대값이어도 ok
    expect(await rpc('setCover', [project, items[2], items[3]], who.owner)).toMatchObject({ ok: true });
    // uuid가 아닌 기대값 · 사진 id
    expect(await rpc('setCover', [project, items[3], 'not-a-uuid'], who.owner)).toMatchObject({ code: 'COVER_CHANGED' });
    expect(await rpc('setCover', [project, 'not-a-uuid', items[2]], who.owner)).toMatchObject({ error: expect.any(String) });
    expect(await cover()).toBe(items[2]);
    // 오래된 탭은 items[3]이 표지라고 보고 items[2]를 지우려 한다 → 지우지 않는다
    expect(await rpc('removeProjectPhoto', [project, items[2], items[3]], who.owner)).toMatchObject({ code: 'COVER_CHANGED' });
    expect((await db.select().from(t.projectMedia).where(o.and(o.eq(t.projectMedia.projectId, project), o.eq(t.projectMedia.mediaId, items[2]!)))).length).toBe(1);
    expect(await cover()).toBe(items[2]);
    // 맞는 기대값이면 빼고, 다음 표지는 동영상이 아닌 다음 사진
    expect(await rpc('removeProjectPhoto', [project, items[3], items[2]], who.owner)).toMatchObject({ ok: true });
    expect(await cover()).toBe(items[2]);
  });
});
