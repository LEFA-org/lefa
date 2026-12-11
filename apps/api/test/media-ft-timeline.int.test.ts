// Fine-tune 타임라인 조작 (슬라이스 A) 저장 통합 테스트 (lefa_test DB, 실제 웹 경로): 마커 · 줄 잠금 · 숨김이 스냅샷에 실려 저장되고 다시 열리고,
// 규칙에 어긋난 마커는 invalid, 남의 프로젝트는 not_found (로더도 404), 예전 스냅샷(마커 없음)도 그대로 열린다. 계정 데이터 내려받기(lefa-data.json)에도 마커가 그대로 있다.
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { SCENE_LIMITS, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';
import { addMarker, markersOf, setTrackFlags } from '../src/lib/media-scene/timeline-ops';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('Fine-tune timeline: markers, lock and hide are saved with the project', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let ex: typeof import('../src/lib/data-export'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-edit?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/edit` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const save = (id: string, s: unknown, base: number, as: Who = who.a) => rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, base], as);
  const create = async (as: Who) => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: 'Reel' }], as)).data as { id: string };
  const row = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const take = <T extends { ok: boolean }>(r: T): ProjectSnapshot => { if (!r.ok) throw new Error('op failed'); return (r as unknown as { snapshot: ProjectSnapshot }).snapshot; };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-ftt-')); process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); ex = await import('../src/lib/data-export'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `ftt-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `FTT ${name}`, handle: `ftt_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `FTT ${stamp}`, slug: `ftt-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 42, capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });

  it('an old project without markers opens as it was, then saves markers, a hidden track and a locked track, and opens with them', async () => {
    const { id } = await create(who.a);
    const first = await load(id, who.a);
    const snap = first.data.snapshot as ProjectSnapshot;
    expect(snap.markers).toBeUndefined(); expect(validateSnapshot(snap).ok).toBe(true);
    const trackId = snap.tracks[0]!.id; const other = snap.tracks[1]!.id;
    let edited = take(addMarker(take(addMarker(snap, 120, 'Reveal')), 30));
    edited = take(setTrackFlags(edited, trackId, { hidden: true })); edited = take(setTrackFlags(edited, other, { locked: true }));
    expect((await save(id, edited, 1)).data).toEqual({ ok: true, revision: 2 });
    const back = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
    expect(markersOf(back)).toEqual([{ frame: 30 }, { frame: 120, name: 'Reveal' }]);
    expect(back.tracks.find((x) => x.id === trackId)).toMatchObject({ hidden: true, locked: false });
    expect(back.tracks.find((x) => x.id === other)).toMatchObject({ hidden: false, locked: true });
    expect((await row(id)).snapshot).toMatchObject({ markers: [{ frame: 30 }, { frame: 120, name: 'Reveal' }] });
    // 마커를 모두 지우면 필드가 사라진 채 저장된다 (예전 스냅샷과 같은 모양)
    const cleared = { ...back }; delete cleared.markers;
    expect((await save(id, cleared, 2)).data).toEqual({ ok: true, revision: 3 });
    expect((await load(id, who.a)).data.snapshot.markers).toBeUndefined();
  });

  it('rejects markers that break the rules (nothing is saved) and accepts the limit', async () => {
    const { id } = await create(who.a);
    const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
    const bad: unknown[] = [
      [{ frame: -1 }], [{ frame: 1.5 }], [{ frame: 'x' }], [{ frame: 1, name: 5 }], [{ frame: 1, name: 'x'.repeat(SCENE_LIMITS.markerNameMax + 1) }], 'nope', [5],
      Array.from({ length: SCENE_LIMITS.maxMarkers + 1 }, (_, i) => ({ frame: i })),
    ];
    for (const markers of bad) {
      const r = (await save(id, { ...snap, markers }, 1)).data;
      expect(r, JSON.stringify(markers).slice(0, 60)).toMatchObject({ ok: false, code: 'invalid' });
    }
    expect((await row(id)).revision).toBe(1);
    const full = Array.from({ length: SCENE_LIMITS.maxMarkers }, (_, i) => ({ frame: i * 5 }));
    expect((await save(id, { ...snap, markers: full }, 1)).data).toEqual({ ok: true, revision: 2 });
  });

  it('another account gets not_found when it saves or opens the project; the owner’s markers stay', async () => {
    const { id } = await create(who.a);
    const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
    const withMarker = take(addMarker(snap, 60));
    expect((await save(id, withMarker, 1, who.b)).data).toEqual({ ok: false, code: 'not_found' });
    expect((await load(id, who.b)).notFound).toBe(true);
    expect((await row(id)).snapshot).toBeNull();
    expect((await save(id, withMarker, 1)).data).toEqual({ ok: true, revision: 2 });
  });

  it('the account data download keeps the markers (the whole snapshot is in lefa-data.json)', async () => {
    const { id } = await create(who.a);
    const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
    const marked = take(addMarker(take(addMarker(snap, 45, 'Intro')), 200));
    expect((await save(id, marked, 1)).data).toEqual({ ok: true, revision: 2 });
    const e = await ex.requestExport(who.a.id);
    await ex.buildExport(e.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.a.id}/${e.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    const mine = data.mediaProjects.find((m: { id: string }) => m.id === id);
    expect(mine.snapshot.markers).toEqual([{ frame: 45, name: 'Intro' }, { frame: 200 }]);
  });
});
