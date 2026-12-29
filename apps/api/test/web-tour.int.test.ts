// 웹 투어 게시 통합 테스트 (Media Lab v3.1 R05 · S02 · V01). 작업의 viewpoints는 DB에 직접 심는다 (편집 UI · 스냅샷 검증은 따로).
// 게시 전에는 아무것도 없다 · 게시 후 비로그인 응답에 원본 · 비공개 메모 · 원본 주소가 없다 · 게시 해제하면 사라진다 · 남의 것은 404 · 작업을 고쳐도 게시본은 그대로 ·
// 작업 · 작품 삭제 · 계정 삭제 · 데이터 내려받기 · 한도 · 플래그
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

/** 위치 정보(EXIF) 조각이 든 작은 JPEG */
function jpeg(mark: string): Buffer {
  const seg = (m: number, d: Buffer) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, Buffer.from(`Exif\0\0MM\0*\0\0\0\x08\0\0GPS-HOME-${mark}`, 'latin1')), seg(0xdb, Buffer.alloc(65)), seg(0xda, Buffer.from(mark)), Buffer.from([0xff, 0xd9])]);
}

describe.skipIf(!url)('web tours', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let config: typeof import('../src/lib/web-tour-config');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Env = { data?: any; notFound?: boolean; redirect?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (as: Who | null, fn: string, args: unknown[], mod = 'web-tours') => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<Env>(await res.text());
  };
  const load = async (name: string, path: string, id: string, as: Who | null) =>
    wire.decode<Env>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: path })}`, as)).text());
  const page = async (workId: string, as: Who | null = null) => (await load('project', `/projects/${workId}`, workId, as)).data;
  const studio = async (workId: string, as: Who = who.a) => (await load('studio-web-tour', `/studio/projects/${workId}/tour`, workId, as)).data;

  const work = async (as: Who, status: 'published' | 'draft' = 'published') => {
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, slug: randomUUID(), title: 'Lighthouse', permissions: t.DEFAULT_PERMISSIONS, status, publishedAt: status === 'published' ? new Date() : null }).returning();
    return p!.id;
  };
  const photo = async (as: Who, mark: string) => {
    const key = `media/${as.id}/${randomUUID()}.jpg`; const bytes = jpeg(mark);
    await storage.put(key, bytes);
    const [m] = await db.insert(t.media).values({ ownerId: as.id, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 40, height: 30, bytes: bytes.length }).returning();
    return { id: m!.id, key };
  };
  const point = (id: string, fileId: string, title: string, cx = 0.3) => ({ id, title, description: `about ${title}`, source: { kind: 'photo', fileId, cx, cy: 0.4, zoom: 2 }, origin: { pointId: 'ORIGIN-SECRET', hash: 'h' } });
  /** 사진 하나를 담은 작업 + 포인트 두 개 (snapshot은 직접) */
  const project = async (as: Who, o2: { points?: boolean; workId?: string } = {}) => {
    const source = await photo(as, 'one');
    const [mp] = await db.insert(t.mediaProjects).values({ ownerId: as.id, title: 'SECRET-PROJECT-TITLE', template: 'blank', sourceKind: 'photos', workId: o2.workId ?? null }).returning();
    const [asset] = await db.insert(t.mediaProjectAssets).values({ projectId: mp!.id, kind: 'image', name: 'SECRET-file-name.jpg', mediaId: source.id, status: 'ready' }).returning();
    const viewpoints = o2.points === false ? [] : [point('p1', asset!.id, 'Broken window'), point('p2', asset!.id, 'Lamp', 0.8)];
    await setSnapshot(mp!.id, viewpoints);
    return { id: mp!.id, source, asset: asset!.id };
  };
  const setSnapshot = (id: string, viewpoints: unknown[]) => db.update(t.mediaProjects).set({ snapshot: { note: 'SECRET-PRIVATE-NOTE', viewpoints } }).where(o.eq(t.mediaProjects.id, id));
  const row = async (workId: string) => (await db.select().from(t.webTours).where(o.eq(t.webTours.workId, workId)))[0];
  const keyOf = async (mediaId: string) => (await db.select().from(t.media).where(o.eq(t.media.id, mediaId)))[0]?.storageKey;
  /** 연결하고 미리보기 그대로 게시 */
  const publish = async (workId: string, mpId: string) => {
    expect((await rpc(who.a, 'linkTour', [mpId, workId])).data).toMatchObject({ ok: true });
    const d = await studio(workId);
    expect((await rpc(who.a, 'publishTour', [d.tour.id, d.draft.hash])).data).toEqual({ ok: true });
    return d.tour.id as string;
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-tour-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); config = await import('../src/lib/web-tour-config');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `wt-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `WT ${name}`, handle: `wt_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });
  afterEach(() => { vi.unstubAllEnvs(); process.env.MEDIA_LAB_V2 = '1'; });

  it('counts linking and publishing anonymously — kind, material, format; no account, project or text', async () => {
    const w = await work(who.a); const mp = await project(who.a);
    const rows = async () => (await db.select().from(t.analyticsEvents).where(o.inArray(t.analyticsEvents.kind, ['format_copied', 'publish_confirmed']))).filter((r) => r.format === 'web-tour');
    const before = (await rows()).length;
    await publish(w, mp.id);
    const made = (await rows()).slice(before);
    expect(made.map((r) => r.kind).sort()).toEqual(['format_copied', 'publish_confirmed']);
    for (const r of made) expect(r).toMatchObject({ material: 'photos', ownerId: null, targetId: null, detail: null });
  });

  it('does not publish inappropriate words in a title or description', async () => {
    const w = await work(who.a); const mp = await project(who.a);
    await setSnapshot(mp.id, [point('p1', mp.asset, 'Broken window'), { ...point('p2', mp.asset, 'Lamp'), description: 'fuck this' }]);
    expect((await rpc(who.a, 'linkTour', [mp.id, w])).data).toMatchObject({ ok: true });
    const d = await studio(w);
    expect((await rpc(who.a, 'publishTour', [d.tour.id, d.draft.hash])).data).toMatchObject({ code: 'BAD_INPUT', error: expect.any(String) });
    expect((await row(w))!.status).toBe('draft');
    expect(await page(w)).not.toHaveProperty('tour.points');
  });

  it('publishes the alt text of a viewpoint with the tour', async () => {
    const w = await work(who.a); const mp = await project(who.a);
    await setSnapshot(mp.id, [{ ...point('p1', mp.asset, 'Broken window'), alt: 'A cracked blue window' }, point('p2', mp.asset, 'Lamp', 0.8)]);
    await publish(w, mp.id);
    const points = (await page(w)).tour.points;
    expect(points[0]).toMatchObject({ alt: 'A cracked blue window' });
    expect(points[1]).not.toHaveProperty('alt');
  });

  it('refuses with a reason: no viewpoints, no work, someone else’s project or work', async () => {
    const mine = await work(who.a); const theirs = await work(who.b);
    const empty = await project(who.a, { points: false }); const full = await project(who.a); const other = await project(who.b);
    expect((await rpc(who.a, 'linkTour', [empty.id, mine])).data).toMatchObject({ code: 'BAD_INPUT', error: expect.stringContaining('no viewpoints') });
    expect((await rpc(who.a, 'linkTour', [full.id, null])).data).toMatchObject({ code: 'NO_WORK' });
    expect((await rpc(who.a, 'linkTour', [other.id, mine])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.a, 'linkTour', [full.id, theirs])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.a, 'linkTour', ['nope', mine])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect(await row(mine)).toBeUndefined();
    expect((await load('studio-web-tour', `/studio/projects/${mine}/tour`, mine, who.a)).notFound).toBe(true); // 이은 투어가 없다
    // 작업 화면의 칸: 이유 한 줄
    const panel = (await load('studio-media-project', `/studio/media/projects/${empty.id}`, empty.id, who.a)).data;
    expect(panel.tour).toMatchObject({ points: 0, problem: expect.stringContaining('no viewpoints'), tours: [] });
    // 작업에 연결한 작품이 있으면 그것으로
    const linked = await project(who.a, { workId: mine });
    expect((await rpc(who.a, 'linkTour', [linked.id, null])).data).toEqual({ ok: true, workId: mine });
    expect((await load('studio-web-tour', `/studio/projects/${mine}/tour`, mine, who.b)).notFound).toBe(true);
  });

  it('shows nothing before publishing; after it, only stripped copies and the chosen words', async () => {
    const workId = await work(who.a); const mp = await project(who.a);
    await rpc(who.a, 'linkTour', [mp.id, workId]);
    expect(await page(workId)).not.toHaveProperty('tour');
    expect((await row(workId))!.mediaIds).toEqual([]);
    expect((await web(`/files/${mp.source.key}`, null)).status).toBe(404);

    const d = await studio(workId);
    expect(d).toMatchObject({ tour: { status: 'draft' }, published: null, differs: false, problem: null });
    expect(d.draft.view.points.map((p: { title: string }) => p.title)).toEqual(['Broken window', 'Lamp']);
    expect((await rpc(who.a, 'publishTour', [d.tour.id, 'stale'])).data).toMatchObject({ code: 'CHANGED' });
    expect((await rpc(who.b, 'publishTour', [d.tour.id, d.draft.hash])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect(await page(workId)).not.toHaveProperty('tour');
    expect((await rpc(who.a, 'publishTour', [d.tour.id, d.draft.hash])).data).toEqual({ ok: true });

    const seen = await page(workId);
    expect(seen.tour.points).toEqual([
      { id: 'p1', title: 'Broken window', description: 'about Broken window', image: 0, focus: { cx: 0.3, cy: 0.4, zoom: 2 } },
      { id: 'p2', title: 'Lamp', description: 'about Lamp', image: 0, focus: { cx: 0.8, cy: 0.4, zoom: 2 } },
    ]);
    const text = JSON.stringify(seen);
    for (const secret of ['SECRET', mp.source.key, mp.source.id, mp.id, mp.asset]) expect(text).not.toContain(secret);
    expect(seen.tour.images).toHaveLength(1);
    const file = await web(seen.tour.images[0].url, null);
    expect(file.status).toBe(200);
    expect(file.headers.get('cache-control')).toBe('public, no-cache');
    const bytes = Buffer.from(await file.arrayBuffer()).toString('latin1');
    expect(bytes).not.toContain('GPS-HOME');
    expect(bytes).toContain('one');
    expect((await web(`/files/${mp.source.key}`, null)).status).toBe(404); // 원본은 그대로 비공개

    // 두 번 눌러도 사본은 하나
    const before = (await row(workId))!.mediaIds;
    expect((await rpc(who.a, 'publishTour', [d.tour.id, d.draft.hash])).data).toEqual({ ok: true });
    expect((await row(workId))!.mediaIds).toEqual(before);
  });

  it('keeps the published version while the project changes, replaces it only on request, and unpublishes', async () => {
    const workId = await work(who.a); const mp = await project(who.a);
    const tourId = await publish(workId, mp.id);
    const first = (await page(workId)).tour; const firstId = (await row(workId))!.mediaIds[0]!; const firstKey = (await keyOf(firstId))!;

    const second = await photo(who.a, 'two'); // 3D 캡처처럼 내 이미지
    await setSnapshot(mp.id, [
      { id: 'p3', title: 'Door', description: '', source: { kind: 'model', modelRevisionId: randomUUID(), partIds: ['SECRET-PART'], yawDeg: 0, pitchDeg: 0, distance: 1, captureFileId: second.id } },
      point('p1', mp.asset, 'Window, repaired'),
    ]);
    expect((await page(workId)).tour).toEqual(first);
    const d = await studio(workId);
    expect(d.differs).toBe(true);
    expect(d.diff).toEqual({ added: [{ id: 'p3', title: 'Door' }], removed: [{ id: 'p2', title: 'Lamp' }], changed: [{ id: 'p1', title: 'Window, repaired', name: true, text: true, photo: false, position: false }], reordered: false });
    expect((await load('studio-media-project', `/studio/media/projects/${mp.id}`, mp.id, who.a)).data.tour.tours).toEqual([{ workId, workTitle: 'Lighthouse', status: 'published', differs: true }]);

    expect((await rpc(who.a, 'publishTour', [tourId, d.draft.hash])).data).toEqual({ ok: true });
    const next = (await page(workId)).tour;
    expect(next.points.map((p: { title: string; focus: unknown }) => [p.title, !!p.focus])).toEqual([['Door', false], ['Window, repaired', true]]);
    expect(JSON.stringify(next)).not.toContain('SECRET');
    expect(await storage.exists(firstKey)).toBeNull();
    expect(await keyOf(firstId)).toBeUndefined();

    const keys = await Promise.all((await row(workId))!.mediaIds.map(keyOf));
    expect((await rpc(who.b, 'unpublishTour', [tourId])).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await rpc(who.a, 'unpublishTour', [tourId])).data).toEqual({ ok: true });
    expect(await page(workId)).not.toHaveProperty('tour');
    expect(await row(workId)).toMatchObject({ status: 'unpublished', published: null, mediaIds: [] });
    for (const k of keys) { expect((await web(`/files/${k}`, null)).status).toBe(404); expect(await storage.exists(k!)).toBeNull(); }
  });

  it('blocks publishing when a photo or capture is missing, and limits how often it can publish', async () => {
    const workId = await work(who.a); const mp = await project(who.a);
    await rpc(who.a, 'linkTour', [mp.id, workId]);
    const theirs = await photo(who.b, 'theirs');
    await setSnapshot(mp.id, [point('p1', theirs.id, 'Not mine')]);
    let d = await studio(workId);
    expect(d).toMatchObject({ draft: null, problem: expect.stringContaining('photo is missing') });
    expect((await rpc(who.a, 'publishTour', [d.tour.id, 'x'])).data).toMatchObject({ code: 'BAD_INPUT' });
    await setSnapshot(mp.id, [{ id: 'm', title: '', description: '', source: { kind: 'model', captureFileId: null } }]);
    expect((await studio(workId)).problem).toContain('no captured view');

    await setSnapshot(mp.id, [point('p1', mp.asset, 'ok')]);
    d = await studio(workId);
    await db.insert(t.rateHits).values(Array.from({ length: config.TOUR_PUBLISH_LIMIT[0] }, () => ({ key: `web-tour-publish:${who.a.id}` })));
    expect((await rpc(who.a, 'publishTour', [d.tour.id, d.draft.hash])).data).toMatchObject({ code: 'RATE_LIMITED' });
    expect(await page(workId)).not.toHaveProperty('tour');
    await db.delete(t.rateHits).where(o.eq(t.rateHits.key, `web-tour-publish:${who.a.id}`));
  });

  it('on a private work only the owner sees it; deleting the project keeps the tour, deleting the work removes the copies', async () => {
    const workId = await work(who.a, 'draft'); const mp = await project(who.a);
    await publish(workId, mp.id);
    const key = (await keyOf((await row(workId))!.mediaIds[0]!))!;
    expect((await web(`/files/${key}`, null)).status).toBe(404);
    expect((await load('project', `/projects/${workId}`, workId, null)).notFound).toBe(true);
    expect((await web(`/files/${key}`, who.a)).status).toBe(200);

    await db.delete(t.mediaProjects).where(o.eq(t.mediaProjects.id, mp.id));
    expect((await page(workId, who.a)).tour.points).toHaveLength(2);
    expect(await studio(workId)).toMatchObject({ problem: expect.stringContaining('was deleted'), draft: null, tour: { status: 'published', source: null } });

    await rpc(who.a, 'deleteProject', [workId], 'studio');
    expect(await row(workId)).toBeUndefined();
    expect(await storage.exists(key)).toBeNull();
  });

  it('is gone with MEDIA_LAB_V2 off', async () => {
    const workId = await work(who.a); const mp = await project(who.a);
    const tourId = await publish(workId, mp.id);
    const key = (await keyOf((await row(workId))!.mediaIds[0]!))!;
    vi.stubEnv('MEDIA_LAB_V2', '0');
    expect(await page(workId)).not.toHaveProperty('tour');
    expect((await web(`/files/${key}`, null)).status).toBe(404);
    expect((await load('studio-web-tour', `/studio/projects/${workId}/tour`, workId, who.a)).notFound).toBe(true);
    expect((await rpc(who.a, 'unpublishTour', [tourId])).notFound).toBe(true);
  });

  it('is in the data export and removed with the account', async () => {
    const workId = await work(who.a); const mp = await project(who.a);
    await publish(workId, mp.id);
    const key = (await keyOf((await row(workId))!.mediaIds[0]!))!;
    const exp = await import('../src/lib/data-export');
    const [e] = await db.insert(t.dataExports).values({ userId: who.a.id }).returning();
    await exp.buildExport(e!.id);
    const [done] = await db.select().from(t.dataExports).where(o.eq(t.dataExports.id, e!.id));
    const zip = unzipSync(new Uint8Array(await storage.readBuffer(done!.storageKey!)));
    const data = JSON.parse(strFromU8(zip['lefa-data.json']!));
    const mine = data.webTours.find((w: { work_id: string }) => w.work_id === workId);
    expect(mine).toMatchObject({ status: 'published', work_title: 'Lighthouse', points: [{ title: 'Broken window' }, { title: 'Lamp' }] });
    expect(zip[mine.points[0].photo]).toBeDefined();

    const { deleteAccount } = await import('../src/lib/account-delete');
    expect((await deleteAccount(who.a.id)).ok).toBe(true);
    expect(await db.select().from(t.webTours).where(o.eq(t.webTours.ownerId, who.a.id))).toEqual([]);
    expect(await storage.exists(key)).toBeNull();
  });
});
