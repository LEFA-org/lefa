// Build Story · Diorama (통합, lefa_test DB, 실제 웹 경로): Variant는 프로젝트 스냅샷(direction.motion.variant)에 저장되고 다시 열면 그대로다 ·
// 잘못된 Variant 이름 · 범위 밖 stepZoom은 invalid · 남의 것은 not_found · 데이터 내려받기에 스냅샷째 들어 있다 · 계정 삭제가 지운다 (새로 저장하는 데이터는 없다)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildProjectFromTemplate, modelInfoOf, sortedScenes, validateSnapshot, withSilhouette, type ProjectSnapshot } from '../src/lib/media-scene';
import { storyVariantOf } from '../src/lib/media-scene/build-story';

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const list = Array.from({ length: 12 * 8 }, (_, n) => ({ id: String(n), submodel: 1 + Math.floor(n / 32), color: 71, step: 1 + Math.floor(n / 8), transform: at((n % 8) * 20, Math.floor(n / 8) * 10, 0) }));
const MODEL = modelInfoOf(withSilhouette({ min: [0, 0, 0], max: [160, 120, 10] }, list), list, { submodels: [1, 2, 3].map((id) => ({ id, name: `s${id}` })) });
/** 프로젝트가 가진 모델 에셋 id로 만든 Build Story (variant 이름 그대로) */
const story = (assetId: string, variant?: string) => buildProjectFromTemplate('build-story', { aspect: '9:16', fps: 30, hasModel: true, modelAssetId: assetId, title: 'Diorama', creator: 'Me', hasBuildSteps: true, model: MODEL, ...(variant !== undefined ? { variant } : {}) }).snapshot;

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('Build Story Diorama variant is saved with the project', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 13) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/${name.endsWith('quick') ? 'quick' : 'edit'}` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const save = (id: string, s: unknown, base: number, as: Who = who.a) => rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, base], as);
  const create = async (as: Who) => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 10, title: 'Diorama' }], as)) as { id: string };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-diorama-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `dioramaint-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Diorama ${name}`, handle: `dio_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Diorama ${stamp}`, slug: `dioramaint-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 42, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });

  const assetOf = (s: ProjectSnapshot) => s.assets.find((a) => a.kind === 'model')?.id ?? 'model';

  it('the owner saves a Diorama project; Quick Create and the editor load it back with the variant; classic stores no variant', async () => {
    const { id } = await create(who.a);
    const first = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot; const asset = assetOf(first);
    const classic = story(asset); expect(classic.direction).toBeUndefined();
    expect(await save(id, classic, 1)).toEqual({ ok: true, revision: 2 });
    expect((await load('studio-media-project-edit', id, who.a)).data.snapshot.direction).toBeUndefined();
    const dio = story(asset, 'diorama'); expect(await save(id, dio, 2)).toEqual({ ok: true, revision: 3 });
    for (const page of ['studio-media-project-quick', 'studio-media-project-edit']) {
      const got = (await load(page, id, who.a)).data.snapshot as ProjectSnapshot;
      expect(got.direction).toEqual({ frontYawDeg: null, motion: { variant: 'diorama' } }); expect(storyVariantOf(got)).toBe('diorama');
      expect(got.durationFrames).toBe(dio.durationFrames); expect(got.post).toEqual(dio.post); expect(validateSnapshot(got).ok).toBe(true);
      expect(sortedScenes(got.scenes).map((x) => x.cameraTrack.options.stepZoom)).toEqual([undefined, 1, undefined]);
    }
  });

  it('a wrong variant name or an out-of-range stepZoom is refused (invalid); other people get not_found; an unknown name from another template reads as classic', async () => {
    const { id } = await create(who.a);
    const asset = assetOf((await load('studio-media-project-edit', id, who.a)).data.snapshot);
    const dio = story(asset, 'diorama'); expect(await save(id, dio, 1)).toEqual({ ok: true, revision: 2 });
    for (const bad of ['Radial View', '', 'x'.repeat(41)]) expect(await save(id, { ...dio, direction: { frontYawDeg: null, motion: { variant: bad } } }, 2)).toMatchObject({ ok: false, code: 'invalid' });
    const scenes = dio.scenes.map((x, i) => (i === 1 ? { ...x, cameraTrack: { ...x.cameraTrack, options: { ...x.cameraTrack.options, stepZoom: 5 } } } : x));
    expect(await save(id, { ...dio, scenes }, 2)).toMatchObject({ ok: false, code: 'invalid' });
    expect(await save(id, dio, 2, who.b)).toMatchObject({ ok: false, code: 'not_found' }); expect((await load('studio-media-project-edit', id, who.b)).notFound).toBe(true);
    // 저장된 쪽은 그대로 (거부한 저장이 덮어쓰지 않았다)
    expect((await load('studio-media-project-edit', id, who.a)).data.snapshot.direction).toEqual({ frontYawDeg: null, motion: { variant: 'diorama' } });
    // 다른 템플릿의 Variant 이름이 Build Story에 오면 Classic (저장하지 않는다)
    const foreign = story(asset, 'rain'); expect(foreign.direction).toBeUndefined(); expect(await save(id, foreign, 2)).toEqual({ ok: true, revision: 3 });
    expect(storyVariantOf((await load('studio-media-project-edit', id, who.a)).data.snapshot)).toBe('classic');
  });

  it('the data download carries the variant inside the project snapshot (nothing new is stored); account deletion removes the project', async () => {
    const { id } = await create(who.a);
    const asset = assetOf((await load('studio-media-project-edit', id, who.a)).data.snapshot);
    expect(await save(id, story(asset, 'diorama'), 1)).toEqual({ ok: true, revision: 2 });
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.a.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.a.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaProjects.find((x: { id: string }) => x.id === id).snapshot.direction).toEqual({ frontYawDeg: null, motion: { variant: 'diorama' } });
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.a.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id))).toHaveLength(0);
  });
});
