// 실물 창작자 P2 통합 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): 새 선택 필드(MediaMotion.focus · fromFit · moveFrames, MediaClip.rate)가 저장 → 다시 읽기 → 복제에서 남고,
// 범위 밖(점 좌표 · 배속 · 움직임 길이)은 거절하고, 옛 스냅샷은 그대로 열리고, 남의 프로젝트는 읽을 수도 고칠 수도 없다 (404). 새 테이블 · 새 저장은 없다 — 스냅샷 JSON의 선택 필드뿐
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab physical P2: focus points and clip speed in the snapshot', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let ms: typeof import('../src/lib/media-scene');
  type Who = { id: string; cookie: string };
  type Snap = import('../src/lib/media-scene').ProjectSnapshot;
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let mp = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 41) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (as: Who | null, id = mp) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-export?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/export` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean; code?: string }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const save = (s: Snap, revision: number, as: Who | null = who.a) => rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, s, revision], as);
  /** 사진 없이 만든 Detail Reveal (점 둘) — 사진 자산이 없어도 만들어지고 저장된다 */
  const detail = (): Snap => {
    const s = ms.buildProjectFromTemplate('detail-reveal', { aspect: '9:16', hasModel: false, photos: [], title: 'P2 Detail', creator: 'T', focus: [{ x: 0.2, y: 0.3, level: 'close' }, { x: 0.9, y: 0.8, level: 'closer' }] }).snapshot;
    return s;
  };
  const pointScenes = (s: Snap) => ms.sortedScenes(s.scenes).filter((x) => x.mediaMotion?.focus);

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); ms = await import('../src/lib/media-scene');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `p2-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `P2 ${name}`, handle: `p2_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `P2 car ${stamp}`, slug: `p2-car-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    mp = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: p!.id, aspect: '9:16', duration: 20, template: 'cinematic_reveal', title: `P2 ${stamp}` }], who.a)).data.id;
  });

  it('a project made before this slice loads and re-saves unchanged (no new fields appear)', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot as Snap;
    expect(JSON.stringify(s)).not.toMatch(/"focus"|"fromFit"|"moveFrames"|"rate"/);
    expect((await save(s, page.revision)).data).toMatchObject({ ok: true });
  });

  it('focus points, fromFit and moveFrames survive save → reload → duplicate; the points read back the same', async () => {
    let page = (await load(who.a)).data;
    const s = detail();
    expect((await save(s, page.revision)).data).toMatchObject({ ok: true });
    page = (await load(who.a)).data; const back = page.snapshot as Snap;
    expect(pointScenes(back).map((x) => x.mediaMotion!.focus!.to)).toEqual([{ x: 0.2, y: 0.3 }, { x: 0.9, y: 0.8 }]);
    expect(pointScenes(back)[0]!.mediaMotion).toMatchObject({ fromFit: true, moveFrames: 30 });
    expect(ms.detailRevealOf(back)!.points.map((p) => p.level)).toEqual(['close', 'closer']);
    const dup = await rpc('media-projects', 'duplicateMediaProject', [mp, ' (copy)'], who.a);
    expect(dup.data).toMatchObject({ ok: true });
    expect(ms.detailRevealOf((await load(who.a, dup.data.id)).data.snapshot as Snap)!.points).toHaveLength(2);
  });

  it('a credit line and a clip speed are plain fields on the snapshot (saved and read back as written)', async () => {
    let page = (await load(who.a)).data;
    const withCredit = ms.setPhotoCredit(page.snapshot as Snap, 'Credit: me'); expect(withCredit.ok).toBe(true);
    expect((await save((withCredit as { snapshot: Snap }).snapshot, page.revision)).data).toMatchObject({ ok: true });
    page = (await load(who.a)).data; expect(ms.photoCreditOf(page.snapshot as Snap)).toBe('Credit: me');
    const fin = ms.buildProjectFromTemplate('final-brick', { aspect: '9:16', hasModel: false, photos: [], title: 'T', creator: 'C' }).snapshot;
    const sc = { ...fin.scenes[0]!, mediaClip: { fit: 'fill' as const, inFrame: 0, outFrame: null, end: 'hold' as const, muted: true, rate: 4 } };
    expect((await save({ ...fin, scenes: [sc] }, page.revision)).data).toMatchObject({ ok: true });
    expect((await load(who.a)).data.snapshot.scenes[0].mediaClip.rate).toBe(4);
  });

  it('out-of-range points, speeds and move lengths are refused, and the saved project stays as it was', async () => {
    const page = (await load(who.a)).data; const cur = JSON.stringify(page.snapshot);
    const s = detail(); const [first] = pointScenes(s);
    const withMotion = (patch: Record<string, unknown>): Snap => ({ ...s, scenes: s.scenes.map((x) => (x.id === first!.id ? { ...x, mediaMotion: { ...x.mediaMotion!, ...patch } } : x)) });
    const bad: [string, Snap][] = [
      ['x > 1', withMotion({ focus: { from: { x: 0.5, y: 0.5 }, to: { x: 1.5, y: 0.5 } } })],
      ['y < 0', withMotion({ focus: { from: { x: 0.5, y: -0.2 }, to: { x: 0.5, y: 0.5 } } })],
      ['missing y', withMotion({ focus: { from: { x: 0.5 }, to: { x: 0.5, y: 0.5 } } })],
      ['fromFit not a boolean', withMotion({ fromFit: 'yes' })],
      ['moveFrames 0', withMotion({ moveFrames: 0 })],
      ['rate 0', { ...s, scenes: s.scenes.map((x, i) => (i ? x : { ...x, mediaClip: { fit: 'fill', inFrame: 0, outFrame: null, end: 'hold', muted: true, rate: 0 } })) } as Snap],
      ['rate 33', { ...s, scenes: s.scenes.map((x, i) => (i ? x : { ...x, mediaClip: { fit: 'fill', inFrame: 0, outFrame: null, end: 'hold', muted: true, rate: 33 } })) } as Snap],
    ];
    for (const [why, snap] of bad) {
      const r = await save(snap, page.revision);
      expect(r.data?.ok === true, `${why} was accepted`).toBe(false);
    }
    expect(JSON.stringify((await load(who.a)).data.snapshot)).toBe(cur);
  });

  it('someone else’s project can be neither read nor saved (404)', async () => {
    expect((await load(who.b)).notFound ?? (await load(who.b)).data === undefined).toBeTruthy();
    const r = await save(detail(), 1, who.b); expect(r.data?.ok === true).toBe(false);
    expect((await load(null)).data).toBeUndefined();
  });

  it('the data export keeps the project snapshot JSON as it is (the new fields ride along)', async () => {
    const page = (await load(who.a)).data;
    const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, mp));
    const stored = JSON.stringify(row!.snapshot);
    expect(stored).toContain('"rate":4'); expect(page.snapshot).toBeTruthy();
  });
});
