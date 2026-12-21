// 글자는 모델 위에 얹힌다 — 통합 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): 글자를 모델 위로 옮긴 프로젝트가 저장 → 다시 읽기 → 복제 · 복제로 저장 뒤에도
// 그 자리(Clip.moved + box) 그대로이고, 다시 읽은 스냅샷의 모델 구도가 옮기기 전과 같다 (글자를 옮겨도 모델이 줄지 않는다). 남의 프로젝트는 읽을 수도 고칠 수도 없다 (404)
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab text over the model: moved text round trip', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let ms: typeof import('../src/lib/media-scene'); let mv: typeof import('../src/lib/media-scene/text-move');
  type Who = { id: string; cookie: string };
  type Snap = import('../src/lib/media-scene').ProjectSnapshot;
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let mp = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 29) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (as: Who | null, id = mp) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-export?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/export` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const title = (s: Snap) => s.tracks.flatMap((x) => x.clips).find((c) => c.text?.binding === 'title')!;
  /** 모델 장면마다 카메라 키프레임 (같으면 모델 크기 · 자리가 모든 프레임에서 같다) — 모델 상자는 가로로 긴 차 크기 */
  const BOUNDS = { min: [-40, 0, -80] as [number, number, number], max: [40, 50, 80] as [number, number, number] };
  const framing = (s: Snap) => ms.sortedScenes(s.scenes).filter((sc) => sc.kind === 'model').map((sc) => ms.sceneCameraKeys(s, sc, BOUNDS));

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); ms = await import('../src/lib/media-scene'); mv = await import('../src/lib/media-scene/text-move');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mto-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MTO ${name}`, handle: `mto_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MTO car ${stamp}`, slug: `mto-car-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    mp = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: p!.id, aspect: '9:16', duration: 20, template: 'cinematic_reveal', title: `Over ${stamp}` }], who.a)).data.id;
  });

  it('a title dragged over the model is saved as moved at that spot, and the model frames exactly as before the drag', async () => {
    let page = (await load(who.a)).data; const s0 = page.snapshot as Snap;
    const before = framing(s0); const t0 = title(s0);
    expect(t0.moved).toBeUndefined();
    // 모델 위로 (Quick · Fine-tune이 쓰는 같은 연산)
    const over = mv.moveTextTo(s0, t0.id, s0.aspect, { ...t0.box!, y: 0.35 });
    expect(over.ok).toBe(true); if (!over.ok) return;
    expect(framing(over.snapshot)).toEqual(before); // 저장 전에도 같다
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, over.snapshot, page.revision], who.a)).data).toMatchObject({ ok: true });
    page = (await load(who.a)).data; const s1 = page.snapshot as Snap;
    expect(title(s1).moved).toBe(true); expect(title(s1).box!.y).toBeCloseTo(0.35, 9);
    expect(ms.validateSnapshot(s1).ok).toBe(true);
    expect(framing(s1)).toEqual(before);
    // 글자는 모델과 실제로 겹친다 (모델은 피하지 않았다)
    const sc = ms.sortedScenes(s1.scenes).find((x) => x.kind === 'model')!;
    const mb = ms.projectBox(ms.cameraAt(ms.sceneCameraKeys(s1, sc, BOUNDS), 0)!, BOUNDS, s1.aspect)!; const tb = title(s1).box!;
    expect(tb.y).toBeGreaterThan(mb.y); expect(tb.y).toBeLessThan(mb.y + mb.h); expect(tb.y + tb.h).toBeLessThan(mb.y + mb.h);
  });

  it('survives duplicate and save-as-copy: the copy keeps the spot and frames the same', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot as Snap; const want = framing(s);
    const dup = await rpc('media-projects', 'duplicateMediaProject', [mp, ' (copy)'], who.a);
    expect(dup.data).toMatchObject({ ok: true });
    const d = (await load(who.a, dup.data.id)).data.snapshot as Snap;
    expect(title(d).moved).toBe(true); expect(title(d).box!.y).toBeCloseTo(0.35, 9); expect(framing(d)).toEqual(want);
    const asCopy = await rpc('media-project-save', 'saveMediaProjectAsCopy', [mp, s, ' (mine)'], who.a);
    expect(asCopy.data).toMatchObject({ ok: true });
    const mine = (await load(who.a, asCopy.data.id)).data.snapshot as Snap;
    expect(title(mine).moved).toBe(true); expect(framing(mine)).toEqual(want);
  });

  it('Back to its place returns the title to its slot, and the framing never changed along the way', async () => {
    let page = (await load(who.a)).data; const s = page.snapshot as Snap; const want = framing(s);
    const back = mv.resetTextPosition(s, title(s).id); expect(back.ok).toBe(true); if (!back.ok) return;
    expect(title(back.snapshot).moved).toBeUndefined(); expect(framing(back.snapshot)).toEqual(want);
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, back.snapshot, page.revision], who.a)).data).toMatchObject({ ok: true });
    page = (await load(who.a)).data;
    expect(title(page.snapshot).moved).toBeUndefined(); expect(framing(page.snapshot)).toEqual(want);
  });

  it('someone else’s project can be neither read nor saved over (404)', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot as Snap;
    const over = mv.moveTextTo(s, title(s).id, s.aspect, { ...title(s).box!, y: 0.3 }); if (!over.ok) throw new Error('move failed');
    expect((await load(who.b)).notFound).toBe(true);
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, over.snapshot, page.revision], who.b)).data).toMatchObject({ ok: false, code: 'not_found' });
  });
});
