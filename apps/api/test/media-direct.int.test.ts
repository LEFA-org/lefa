// 슬라이스 B 통합 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): 돌린 글자 · 요소(Clip.rotationDeg)가 저장 → 다시 읽기 → 복제 · 복제로 저장에서 남고, 범위 밖 각도는 -180..180으로 정규화하고,
// 숫자가 아닌 값은 버리고, 예전 스냅샷(회전 없음)은 그대로 열리고, 남의 프로젝트는 읽을 수도 고칠 수도 없다 (404)
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab direct manipulation: rotation field', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let ms: typeof import('../src/lib/media-scene');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let mp = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 23) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (as: Who | null, id = mp) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-export?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/export` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const title = (s: import('../src/lib/media-scene').ProjectSnapshot) => s.tracks.flatMap((x) => x.clips).find((c) => c.text?.binding === 'title')!;
  const patchTitle = (s: import('../src/lib/media-scene').ProjectSnapshot, p: Record<string, unknown>) => {
    const id = title(s).id; return { ...s, tracks: s.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((c) => (c.id === id ? { ...c, ...p } : c)) })) };
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); ms = await import('../src/lib/media-scene');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mdr-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MDR ${name}`, handle: `mdr_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MDR car ${stamp}`, slug: `mdr-car-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    mp = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: p!.id, aspect: '9:16', duration: 20, title: `Direct ${stamp}` }], who.a)).data.id;
  });

  it('a project made before this slice (no rotation) loads and re-saves unchanged', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(title(s)).not.toHaveProperty('rotationDeg');
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, s, page.revision], who.a)).data).toMatchObject({ ok: true });
  });

  it('a turned text survives save → reload → duplicate → save as a copy; out-of-range angles are wrapped and non-numbers dropped', async () => {
    let page = (await load(who.a)).data; let s = page.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    const saved = await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, patchTitle(s, { rotationDeg: 45 }), page.revision], who.a);
    expect(saved.data).toMatchObject({ ok: true });
    page = (await load(who.a)).data; s = page.snapshot;
    expect(title(s).rotationDeg).toBe(45);
    // 범위 밖은 -180..180으로, 숫자가 아니면 버린다 (저장이 받아 준다)
    for (const [input, want] of [[200, -160], [-540, 180], [720, undefined], ['x', undefined], [null, undefined]] as const) {
      const r = await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, patchTitle(s, { rotationDeg: input }), page.revision], who.a);
      expect(r.data, String(input)).toMatchObject({ ok: true });
      page = (await load(who.a)).data; expect(title(page.snapshot).rotationDeg, String(input)).toBe(want);
    }
    const saved2 = await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, patchTitle(page.snapshot, { rotationDeg: -30 }), page.revision], who.a);
    expect(saved2.data).toMatchObject({ ok: true });
    const dup = await rpc('media-projects', 'duplicateMediaProject', [mp, ' (copy)'], who.a);
    expect(dup.data).toMatchObject({ ok: true });
    expect(title((await load(who.a, dup.data.id)).data.snapshot).rotationDeg).toBe(-30);
    const cur = (await load(who.a)).data;
    const asCopy = await rpc('media-project-save', 'saveMediaProjectAsCopy', [mp, patchTitle(cur.snapshot, { rotationDeg: 90 }), ' (mine)'], who.a);
    expect(asCopy.data).toMatchObject({ ok: true });
    const mine = (await load(who.a, asCopy.data.id)).data.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(title(mine).rotationDeg).toBe(90); expect(ms.validateSnapshot(mine).ok).toBe(true);
  });

  it('someone else’s project can be neither read nor saved over (404)', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot;
    expect((await load(who.b)).notFound).toBe(true);
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, patchTitle(s, { rotationDeg: 10 }), page.revision], who.b)).data).toMatchObject({ ok: false, code: 'not_found' });
  });
});
