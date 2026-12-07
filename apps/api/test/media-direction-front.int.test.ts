// "Which side is the front?" (영상 연출 3.1-3): Quick Create · 편집기 Camera 패널의 네 면 → direction.frontYawDeg.
// 순수: 네 면 ↔ 각도 · 고르지 않음 = 앞 · 되돌리기 한 단계 · 시작(hero) 각도가 돈다 · 키프레임을 고친 장면은 그대로.
// 통합(lefa_test DB, 실제 웹 경로): 저장 · 다시 열기 · 잘못된 값은 invalid · 남의 것은 not_found · 데이터 내려받기에 들어 있다 · 계정 삭제가 지운다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { FRONT_SIDES, FRONT_YAW, frontSideOf, setFrontSide } from '../src/lib/media-quick';
import { DEFAULT_BOUNDS, buildProjectFromTemplate, commit, createHistory, evaluate, redo, undo, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const showcase = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', durationS: 10, hasModel: true, title: 'Car' }).snapshot;
/** 첫 프레임 카메라의 방위각 (도, camera.ts와 같은 방향: 0 = +Z, 90 = +X) */
const startAzimuth = (s: ProjectSnapshot) => {
  const cam = evaluate(s, 0, { models: { model: { bounds: DEFAULT_BOUNDS, instances: [] } } })!.camera!;
  return (Math.atan2(cam.position[0] - cam.target[0], cam.position[2] - cam.target[2]) * 180) / Math.PI;
};
const turn = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

describe('front side (pure)', () => {
  it('maps the four sides to yaw and back; not chosen reads as the front', () => {
    const s = showcase();
    expect(s.direction).toBeUndefined();
    expect(frontSideOf(s)).toBe('front');
    expect(FRONT_YAW).toEqual({ front: 0, right: 90, back: 180, left: -90 });
    for (const side of FRONT_SIDES) {
      const x = must(setFrontSide(s, side));
      expect(frontSideOf(x)).toBe(side);
      expect(validateSnapshot(x).ok).toBe(true);
    }
    expect(frontSideOf({ ...s, direction: { frontYawDeg: -180 } })).toBe('back');
    expect(frontSideOf({ ...s, direction: { frontYawDeg: null } })).toBe('front');
    expect(frontSideOf({ ...s, direction: { frontYawDeg: 45 } })).toBeNull();
  });

  it('turns the start angle of a preset camera by the chosen side; edited keyframes stay', () => {
    const s = showcase();
    const a0 = startAzimuth(s);
    expect(Math.abs(turn(startAzimuth(must(setFrontSide(s, 'right'))), a0 + 90))).toBeLessThan(0.5);
    expect(Math.abs(turn(startAzimuth(must(setFrontSide(s, 'back'))), a0 + 180))).toBeLessThan(0.5);
    expect(Math.abs(turn(startAzimuth(must(setFrontSide(s, 'left'))), a0 - 90))).toBeLessThan(0.5);
    // 첫 장면 키프레임을 고쳤다면 정면을 바꿔도 카메라는 그대로
    const first = s.scenes[0]!; const pose = evaluate(s, 0, { models: { model: { bounds: DEFAULT_BOUNDS, instances: [] } } })!.camera!;
    const keyed: ProjectSnapshot = { ...s, scenes: s.scenes.map((sc) => (sc.id !== first.id ? sc : { ...sc, cameraTrack: { ...sc.cameraTrack, keyframes: [{ targetId: 'camera', property: 'pose', frame: 0, value: { position: pose.position, target: pose.target, fov: pose.fov }, easing: 'linear' }] } })) };
    expect(Math.abs(turn(startAzimuth(must(setFrontSide(keyed, 'back'))), startAzimuth(keyed)))).toBeLessThan(0.01);
  });

  it('is one undo step; picking the side already chosen changes nothing', () => {
    let h = createHistory(showcase(), 1);
    h = commit(h, must(setFrontSide(h.present, 'right')));
    h = commit(h, must(setFrontSide(h.present, 'back')));
    expect(frontSideOf(h.present)).toBe('back');
    h = undo(h); expect(frontSideOf(h.present)).toBe('right');
    h = undo(h); expect(frontSideOf(h.present)).toBe('front');
    h = redo(h); expect(frontSideOf(h.present)).toBe('right');
    expect(must(setFrontSide(h.present, 'right'))).toBe(h.present);
  });
});

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('front side is saved with the project', () => {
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
  const create = async (as: Who) => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Front' }], as)) as { id: string };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-front-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `front-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Front ${name}`, handle: `front_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Front ${stamp}`, slug: `front-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 42, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });

  it('the owner saves a front side; Quick Create and the editor load it; bad values and other people are refused', async () => {
    const { id } = await create(who.a);
    const first = (await load('studio-media-project-quick', id, who.a)).data.snapshot as ProjectSnapshot;
    expect(frontSideOf(first)).toBe('front');
    const right = must(setFrontSide(first, 'right'));
    expect(await save(id, right, 1)).toEqual({ ok: true, revision: 2 });
    expect((await load('studio-media-project-quick', id, who.a)).data.snapshot.direction).toEqual({ frontYawDeg: 90 });
    expect((await load('studio-media-project-edit', id, who.a)).data.snapshot.direction).toEqual({ frontYawDeg: 90 });
    for (const bad of [{ frontYawDeg: 999 }, { frontYawDeg: 'left' }]) expect(await save(id, { ...right, direction: bad }, 2)).toMatchObject({ ok: false, code: 'invalid' });
    expect(await save(id, must(setFrontSide(right, 'back')), 2, who.b)).toMatchObject({ ok: false, code: 'not_found' });
    expect((await load('studio-media-project-quick', id, who.b)).notFound).toBe(true);
    expect((await load('studio-media-project-edit', id, who.a)).data.snapshot.direction).toEqual({ frontYawDeg: 90 });
  });

  it('the data download carries the front side inside the project snapshot; account deletion removes the project', async () => {
    const { id } = await create(who.a);
    const snap = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    expect(await save(id, must(setFrontSide(snap, 'left')), 1)).toEqual({ ok: true, revision: 2 });
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.a.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.a.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaProjects.find((x: { id: string }) => x.id === id).snapshot.direction).toEqual({ frontYawDeg: -90 });
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.a.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id))).toHaveLength(0);
  });
});
