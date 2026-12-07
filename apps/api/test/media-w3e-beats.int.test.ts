// ML-109 비트 저장 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-beats · /api/load): 주인만 · 이 프로젝트의 음원만 · 모양 검증 ·
// 지우기 · revision은 그대로 · 편집기 로더가 비트를 싣는다 · 복제본이 따라간다 · 데이터 내려받기 · 계정 삭제
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { wav } from './audio-fixture';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const BEATS = { v: 1, bpm: 120, beats: [0.25, 0.75, 1.25, 1.75], analysedSeconds: 2, fileSeconds: 2 };

describe.skipIf(!url)('media lab v2 beat markers', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const setBeats = (id: string, assetId: string, beats: unknown, as: Who | null = who.a) => rpc('media-beats', 'setMediaAudioBeats', [id, assetId, beats], as);
  /** 사진 하나 + 음원 하나로 새 프로젝트 */
  const newProject = async (as: Who) => {
    const body = new FormData();
    body.set('__args', wire.encode([{ source: 'photos', purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Beat reel' }, { __form: 1 }]));
    body.append('__1:files', new File([PNG], 'p.png', { type: 'image/png' })); body.append('__1:durations', '');
    body.append('__1:files', new File([wav(2)], 'clicks.wav', { type: 'audio/wav' })); body.append('__1:durations', '');
    const r = wire.decode<{ data: any }>(await (await web('/api/rpc/media-projects/createMediaProject', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(r).toMatchObject({ ok: true });
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, r.id)).orderBy(t.mediaProjectAssets.position);
    return { id: r.id as string, audio: rows.find((x) => x.kind === 'audio')!, image: rows.find((x) => x.kind === 'image')! };
  };
  const metaOf = async (assetId: string) => (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.id, assetId)))[0]?.meta as Record<string, unknown> | undefined;
  const revisionOf = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!.revision;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-beats-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `beat-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Beat ${name}`, handle: `beat_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('the owner saves beats on a music file; the editor loads them; the project revision does not move; null clears them', async () => {
    const p = await newProject(who.a);
    const rev = await revisionOf(p.id);
    expect(await setBeats(p.id, p.audio.id, BEATS)).toEqual({ ok: true, beats: BEATS });
    expect(await metaOf(p.audio.id)).toMatchObject({ uploaded: true, beats: BEATS });
    expect(await revisionOf(p.id)).toBe(rev);
    const ed = await load('studio-media-project-edit', `/studio/media/projects/${p.id}/edit`, { id: p.id }, who.a);
    expect(ed.data.project.assets.find((x: { id: string }) => x.id === p.audio.id)).toMatchObject({ kind: 'audio', beats: BEATS });
    expect(ed.data.project.assets.find((x: { id: string }) => x.id === p.image.id).beats).toBeUndefined();
    // 다시 찾으면 덮어쓴다, null이면 지운다 (다른 meta는 그대로)
    const again = { ...BEATS, bpm: 121.5 };
    expect(await setBeats(p.id, p.audio.id, again)).toEqual({ ok: true, beats: again });
    expect((await metaOf(p.audio.id))!.beats).toEqual(again);
    expect(await setBeats(p.id, p.audio.id, null)).toEqual({ ok: true, beats: null });
    const m = await metaOf(p.audio.id); expect(m!.beats).toBeUndefined(); expect(m!.uploaded).toBe(true);
  });

  it('refuses other people, other files, photos, bad ids and bad shapes without changing anything', async () => {
    const p = await newProject(who.a); const q = await newProject(who.b);
    const gone = { error: 'That file wasn’t found.', code: 'NOT_FOUND' };
    expect(await setBeats(p.id, p.audio.id, BEATS, who.b)).toEqual(gone);
    expect(await setBeats(p.id, p.audio.id, BEATS, null)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await setBeats(p.id, q.audio.id, BEATS)).toEqual(gone); // 남의 프로젝트 음원을 내 프로젝트 id로
    expect(await setBeats(p.id, p.image.id, BEATS)).toEqual(gone);
    expect(await setBeats('nope', p.audio.id, BEATS)).toEqual(gone);
    expect(await setBeats(p.id, 'nope', BEATS)).toEqual(gone);
    for (const bad of [{ ...BEATS, beats: [1, 0.5] }, { ...BEATS, bpm: 1000 }, { ...BEATS, junk: 'x' }, 'beats', { ...BEATS, beats: Array.from({ length: 5000 }, (_, i) => i * 0.001) }]) {
      expect(await setBeats(p.id, p.audio.id, bad)).toMatchObject({ code: 'BAD_INPUT' });
    }
    expect((await metaOf(p.audio.id))!.beats).toBeUndefined();
    expect((await metaOf(q.audio.id))!.beats).toBeUndefined();
  });

  it('a copy keeps the beats; the data download lists them; account deletion removes them with the project', async () => {
    const p = await newProject(who.gone);
    await setBeats(p.id, p.audio.id, BEATS, who.gone);
    const copy = await rpc('media-projects', 'duplicateMediaProject', [p.id], who.gone);
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, copy.id));
    expect((rows.find((x) => x.kind === 'audio')!.meta as Record<string, unknown>).beats).toEqual(BEATS);
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.gone.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.gone.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    const mine = data.mediaProjects.find((x: { id: string }) => x.id === p.id);
    expect(mine.files).toContainEqual(expect.objectContaining({ kind: 'audio', name: 'clicks.wav', beats: BEATS }));
    expect(mine.files.find((f: { kind: string }) => f.kind === 'image').beats).toBeNull();
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjectAssets).where(o.inArray(t.mediaProjectAssets.projectId, [p.id, copy.id]))).toHaveLength(0);
  });
});
