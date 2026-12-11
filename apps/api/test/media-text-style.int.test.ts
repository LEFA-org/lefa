// 슬라이스 C 통합 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): 새 글자 모양 · 움직임 필드가 저장 → 다시 읽기 → 복제 · 복제로 저장에서 그대로 남고,
// 나쁜 값은 저장이 막고, 예전 스냅샷(새 필드 없음)은 그대로 열리고, 남의 프로젝트는 읽을 수도 고칠 수도 없다 (404)
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab text style and animation snapshot fields', () => {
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
      const [u] = await db.insert(t.users).values({ email: `mts-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MTS ${name}`, handle: `mts_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MTS car ${stamp}`, slug: `mts-car-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    mp = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: p!.id, aspect: '9:16', duration: 20, title: `Text style ${stamp}` }], who.a)).data.id;
  });

  it('a project made before this slice (no new fields) loads and re-saves unchanged', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(title(s).textStyle).not.toHaveProperty('stroke'); expect(title(s)).not.toHaveProperty('textAnim');
    const saved = await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, s, page.revision], who.a);
    expect(saved.data).toMatchObject({ ok: true });
  });

  it('stroke · shadow · background · family and the In / Out / Loop animation survive save → reload → duplicate → save as a copy', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    const style = { ...title(s).textStyle!, stroke: { width: 3, color: '#e5674f' }, shadow: { color: '#000000a6', blur: 14, dx: 0, dy: 4 }, background: { color: '#ffffff', opacity: 0.94, corners: 'round' }, family: 'noto-serif' };
    const textAnim = { in: { preset: 'rise', frames: 18, dir: 'below' }, out: { preset: 'fade', frames: 9 }, loop: { preset: 'float', cycleFrames: 36 } };
    const next = patchTitle(s, { textStyle: style, textAnim, fadeInFrames: 0, fadeOutFrames: 0 });
    const saved = await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, next, page.revision], who.a);
    expect(saved.data).toMatchObject({ ok: true });
    const again = (await load(who.a)).data.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(title(again).textStyle).toMatchObject(style); expect(title(again).textAnim).toEqual(textAnim);
    // 복제 (프로젝트 목록의 Duplicate) · 충돌 때 "복제로 저장"
    const dup = await rpc('media-projects', 'duplicateMediaProject', [mp, ' (copy)'], who.a);
    expect(dup.data).toMatchObject({ ok: true });
    const copy = (await load(who.a, dup.data.id)).data.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(title(copy).textStyle).toMatchObject(style); expect(title(copy).textAnim).toEqual(textAnim);
    const asCopy = await rpc('media-project-save', 'saveMediaProjectAsCopy', [mp, next, ' (mine)'], who.a);
    expect(asCopy.data).toMatchObject({ ok: true });
    const mine = (await load(who.a, asCopy.data.id)).data.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(title(mine).textStyle).toMatchObject(style);
    expect(ms.validateSnapshot(mine).ok).toBe(true);
  });

  it('bad values are refused by the save and nothing is stored; fonts removed later still open', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    const bad = [
      patchTitle(s, { textStyle: { ...title(s).textStyle!, stroke: { width: 999, color: '#e5674f' } } }),
      patchTitle(s, { textStyle: { ...title(s).textStyle!, background: { color: 'white', opacity: 1, corners: 'round' } } }),
      patchTitle(s, { textAnim: { in: { preset: 'explode', frames: 10 } } }),
      patchTitle(s, { textAnim: { loop: { preset: 'float', cycleFrames: 0 } } }),
    ];
    for (const b of bad) expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, b, page.revision], who.a)).data).toMatchObject({ ok: false, code: 'invalid' });
    expect((await load(who.a)).data.revision).toBe(page.revision);
    const gone = patchTitle(s, { textStyle: { ...title(s).textStyle!, family: 'font-removed-later' } });
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, gone, page.revision], who.a)).data).toMatchObject({ ok: true });
  });

  it('someone else’s project can be neither read nor saved over (404)', async () => {
    const page = (await load(who.a)).data; const s = page.snapshot;
    expect((await load(who.b)).notFound).toBe(true);
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, patchTitle(s, { textAnim: { in: { preset: 'pop', frames: 5 } } }), page.revision], who.b)).data).toMatchObject({ ok: false, code: 'not_found' });
    expect((await rpc('media-projects', 'duplicateMediaProject', [mp, ' (x)'], who.b)).data).not.toMatchObject({ ok: true });
  });
});
