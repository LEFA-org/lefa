// Media Lab v2 · 음원 올리기 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-projects · /api/load · /files):
// 새 프로젝트에 사진과 함께 · 있는 프로젝트에 더하기(addMediaProjectAssets) · 확장자 · MIME · 머리 확인 · 크기 · 프로젝트당 개수 · 올리기 한도(upload:<사람>) ·
// 주인만 듣는다 · 저장(되풀이 끄기)과 자산 종류 · 지우기 · 계정 삭제가 음원 파일까지 지운다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { wav } from './audio-fixture';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const song = (name = 'song.wav', seconds = 2, type = 'audio/wav') => new File([wav(seconds)], name, { type });

describe.skipIf(!url)('media lab v2 music files', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let cfg: typeof import('../src/lib/media-project-config');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 폼을 보내는 액션 (웹 lib/api와 같은 모양: __args + __<i>:<이름>) */
  const form = async (fn: string, args: unknown[], at: number, files: File[], as: Who | null, durations?: string[]) => {
    const body = new FormData();
    body.set('__args', wire.encode(args.map((a, i) => (i === at ? { __form: at } : a))));
    files.forEach((f, i) => { body.append(`__${at}:files`, f); if (durations) body.append(`__${at}:durations`, durations[i] ?? ''); });
    return wire.decode<{ data: any }>(await (await web(`/api/rpc/media-projects/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const newPhotos = (files: File[], as: Who | null = who.a, durations?: string[]) =>
    form('createMediaProject', [{ source: 'photos', purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Desk reel' }, null], 1, files, as, durations);
  const addFiles = (id: string, files: File[], as: Who | null = who.a, durations?: string[]) => form('addMediaProjectAssets', [id, null], 1, files, as, durations);
  const mediaOf = async (ownerId: string) => db.select().from(t.media).where(o.eq(t.media.ownerId, ownerId));
  const assetsOf = async (id: string) => db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id)).orderBy(t.mediaProjectAssets.position);

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-aud-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); cfg = await import('../src/lib/media-project-config');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `aud-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Aud ${name}`, handle: `aud_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('a new project from photos can take music too: stored as audio with its length, laid under the first video', async () => {
    const r = await newPhotos([new File([PNG], 'desk.png', { type: 'image/png' }), song('theme.wav', 2)]);
    expect(r).toMatchObject({ ok: true, warnings: [] });
    const rows = await assetsOf(r.id);
    expect(rows.map((a) => [a.kind, a.name, a.status])).toEqual([['image', 'desk.png', 'ready'], ['audio', 'theme.wav', 'ready']]);
    const [m] = await db.select().from(t.media).where(o.eq(t.media.id, rows[1]!.mediaId!));
    expect(m).toMatchObject({ kind: 'audio', mime: 'audio/wav', durationS: 2, ownerId: who.a.id });
    expect(m!.storageKey).toMatch(/^media\/.+\.wav$/);
    // the overview shows the length; the first open of the editor already has the music on a track
    const ov = await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, who.a);
    expect(ov.data.project.assets[1]).toMatchObject({ kind: 'audio', name: 'theme.wav', durationS: 2, status: 'ready' });
    const ed = await load('studio-media-project-edit', `/studio/media/projects/${r.id}/edit`, { id: r.id }, who.a);
    const music = ed.data.snapshot.tracks.find((x: { type: string }) => x.type === 'audio');
    expect(music.clips[0]).toMatchObject({ assetId: rows[1]!.id, startFrame: 0, durationFrames: ed.data.snapshot.durationFrames });
    expect(ed.data.snapshot.assets).toContainEqual({ id: rows[1]!.id, kind: 'audio' });
  });

  it('music alone doesn’t make a project (no scene), and the uploaded file isn’t left behind', async () => {
    const before = (await mediaOf(who.a.id)).length;
    expect(await newPhotos([song()])).toEqual({ error: 'Add at least one photo or video.', code: 'BAD_INPUT' });
    // a photo that can’t be read + a good song: nothing to make a scene from → refused, the song is removed again
    const r = await newPhotos([new File([Buffer.from('nope')], 'fake.png', { type: 'image/png' }), song()]);
    expect(r).toMatchObject({ code: 'INVALID_FORMAT' });
    expect(await mediaOf(who.a.id)).toHaveLength(before);
  });

  it('adds music to an existing project; checks extension, MIME and file head; plain reasons; owner only', async () => {
    const p = await newPhotos([new File([PNG], 'a.png', { type: 'image/png' })]);
    const r = await addFiles(p.id, [song('loop.wav', 3)], who.a, ['3']);
    expect(r).toMatchObject({ ok: true, warnings: [] }); expect(r.added).toHaveLength(1);
    const rows = await assetsOf(p.id);
    expect(rows.map((a) => [a.kind, a.name, a.position])).toEqual([['image', 'a.png', 0], ['audio', 'loop.wav', 1]]);
    // the scene graph and its revision are untouched (an open editor keeps saving without a conflict)
    expect((await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, p.id)))[0]).toMatchObject({ revision: 1, snapshot: null });
    // an MP3 whose length only the browser knows keeps that length
    const mp3 = new File([Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200)])], 'intro.mp3', { type: 'audio/mpeg' });
    expect(await addFiles(p.id, [mp3], who.a, ['12.5'])).toMatchObject({ ok: true });
    const intro = (await assetsOf(p.id)).find((a) => a.name === 'intro.mp3')!;
    expect((await db.select().from(t.media).where(o.eq(t.media.id, intro.mediaId!)))[0]).toMatchObject({ mime: 'audio/mpeg', durationS: 12.5 });
    // refusals: head ≠ extension, MIME ≠ head, not music at all, too big, someone else’s project
    const before = (await mediaOf(who.a.id)).length;
    expect(await addFiles(p.id, [new File([wav(1)], 'fake.mp3', { type: 'audio/mpeg' })])).toEqual({ error: 'fake.mp3 isn’t an MP3, M4A, WAV or OGG music file.', code: 'INVALID_FORMAT' });
    expect(await addFiles(p.id, [song('odd.wav', 1, 'audio/ogg')])).toMatchObject({ code: 'INVALID_FORMAT' });
    expect(await addFiles(p.id, [new File([Buffer.from('%PDF-1.7 hello world')], 'notes.ogg', { type: 'audio/ogg' })])).toMatchObject({ code: 'INVALID_FORMAT' });
    expect(await addFiles(p.id, [new File([Buffer.alloc(cfg.AUDIO_MAX_BYTES + 1)], 'huge.wav', { type: 'audio/wav' })])).toEqual({ error: 'huge.wav is larger than 25 MB.', code: 'INVALID_FORMAT' });
    expect(await addFiles(p.id, [song()], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await addFiles(p.id, [song()], null)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await addFiles(p.id, [])).toMatchObject({ code: 'BAD_INPUT' });
    expect(await mediaOf(who.a.id)).toHaveLength(before);
    expect(await mediaOf(who.b.id)).toHaveLength(0);
    // a good file next to a bad one: the good one is added, the bad one comes back as a warning
    const mixed = await addFiles(p.id, [song('good.wav'), new File([Buffer.from('xx')], 'bad.wav', { type: 'audio/wav' })]);
    expect(mixed).toMatchObject({ ok: true, warnings: ['bad.wav isn’t an MP3, M4A, WAV or OGG music file.'] }); expect(mixed.added).toHaveLength(1);
  });

  it('only the owner can play the file (/files is 404 for anyone else), with the right type and byte ranges', async () => {
    const p = await newPhotos([new File([PNG], 'b.png', { type: 'image/png' }), song('mine.wav', 1)]);
    const audio = (await assetsOf(p.id)).find((a) => a.kind === 'audio')!;
    const [m] = await db.select().from(t.media).where(o.eq(t.media.id, audio.mediaId!));
    const mine = await web(`/files/${m!.storageKey}`, who.a);
    expect(mine.status).toBe(200);
    expect(mine.headers.get('content-type')).toBe('audio/wav');
    expect(mine.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await mine.arrayBuffer()).subarray(0, 4).toString()).toBe('RIFF');
    expect((await web(`/files/${m!.storageKey}`, who.a, { headers: { range: 'bytes=0-3' } })).status).toBe(206);
    expect((await web(`/files/${m!.storageKey}`, who.b)).status).toBe(404);
    expect((await web(`/files/${m!.storageKey}`, null)).status).toBe(404);
    // the overview gives the owner a URL; another account can’t even open the project
    expect((await load('studio-media-project', `/studio/media/projects/${p.id}`, { id: p.id }, who.a)).data.project.assets[1].url).toBe(`/files/${m!.storageKey}`);
    expect((await load('studio-media-project', `/studio/media/projects/${p.id}`, { id: p.id }, who.b)).notFound).toBe(true);
  });

  it(`a project holds at most AUDIO_PER_PROJECT music files; a full project refuses before storing anything`, async () => {
    const p = await newPhotos([new File([PNG], 'c.png', { type: 'image/png' })]);
    const n = cfg.AUDIO_PER_PROJECT;
    await db.insert(t.mediaProjectAssets).values(Array.from({ length: n - 1 }, (_, i) => ({ projectId: p.id, kind: 'audio' as const, name: `old-${i}.mp3`, status: 'ready' as const, position: i + 1 })));
    const before = (await mediaOf(who.a.id)).length;
    expect(await addFiles(p.id, [song('x.wav'), song('y.wav')])).toEqual({ error: cfg.AUDIO_FULL, code: 'LIMIT' });
    expect(await mediaOf(who.a.id)).toHaveLength(before);
    expect(await addFiles(p.id, [song('last.wav')])).toMatchObject({ ok: true });
    expect(await addFiles(p.id, [song('over.wav')])).toEqual({ error: cfg.AUDIO_FULL, code: 'LIMIT' });
    // photos still go in: the cap is for music only
    expect(await addFiles(p.id, [new File([PNG], 'more.png', { type: 'image/png' })])).toMatchObject({ ok: true });
    expect((await assetsOf(p.id)).filter((a) => a.kind === 'audio')).toHaveLength(n);
    // a new project can’t be created with more than that either
    expect(await newPhotos([new File([PNG], 'd.png', { type: 'image/png' }), ...Array.from({ length: n + 1 }, (_, i) => song(`s${i}.wav`, 0.2))])).toEqual({ error: cfg.AUDIO_FULL, code: 'LIMIT' });
  });

  it('shares the upload limit with every other upload (upload:<person>) — over it, nothing is stored', async () => {
    const p = await newPhotos([new File([PNG], 'e.png', { type: 'image/png' })]);
    const { LIMITS, SLOW_DOWN } = await import('../src/lib/limits');
    await db.insert(t.rateHits).values(Array.from({ length: LIMITS.uploadsPerUser[0] }, () => ({ key: `upload:${who.a.id}` })));
    const before = (await mediaOf(who.a.id)).length;
    expect(await addFiles(p.id, [song()])).toEqual({ error: SLOW_DOWN, code: 'RATE_LIMITED' });
    expect(await newPhotos([new File([PNG], 'f.png', { type: 'image/png' }), song()])).toEqual({ error: SLOW_DOWN, code: 'BAD_INPUT' });
    expect(await mediaOf(who.a.id)).toHaveLength(before);
    await db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload:${who.a.id}`));
  });

  it('saves a clip with repeat off; an audio clip must point at a music file of this project', async () => {
    const p = await newPhotos([new File([PNG], 'g.png', { type: 'image/png' }), song('bed.wav', 1)]);
    const ed = await load('studio-media-project-edit', `/studio/media/projects/${p.id}/edit`, { id: p.id }, who.a);
    const s = ed.data.snapshot; const music = s.tracks.find((x: { type: string }) => x.type === 'audio');
    music.clips[0].loop = false;
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, s, ed.data.revision], who.a)).toMatchObject({ ok: true });
    const again = await load('studio-media-project-edit', `/studio/media/projects/${p.id}/edit`, { id: p.id }, who.a);
    expect(again.data.snapshot.tracks.find((x: { type: string }) => x.type === 'audio').clips[0].loop).toBe(false);
    // the photo’s id posing as music is refused (kinds must match the project files)
    const photo = (await assetsOf(p.id)).find((a) => a.kind === 'image')!.id;
    const bad = structuredClone(again.data.snapshot);
    bad.assets = bad.assets.map((a: { id: string; kind: string }) => (a.kind === 'audio' ? { id: photo, kind: 'audio' } : a)).filter((a: { id: string; kind: string }) => !(a.id === photo && a.kind === 'image'));
    bad.tracks.find((x: { type: string }) => x.type === 'audio').clips[0].assetId = photo;
    bad.scenes = bad.scenes.map((sc: { assetRefs: string[] }) => ({ ...sc, assetRefs: [] }));
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, bad, again.data.revision], who.a)).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('deleting the project removes uploaded music (not while a copy still uses it); account deletion removes it too', async () => {
    const p = await newPhotos([new File([PNG], 'h.png', { type: 'image/png' }), song('keep.wav', 1)]);
    const audio = (await assetsOf(p.id)).find((a) => a.kind === 'audio')!;
    const [m] = await db.select().from(t.media).where(o.eq(t.media.id, audio.mediaId!));
    const copy = await rpc('media-projects', 'duplicateMediaProject', [p.id], who.a);
    await rpc('media-projects', 'deleteMediaProject', [p.id], who.a);
    expect(await storage.exists(m!.storageKey)).not.toBeNull();
    await rpc('media-projects', 'deleteMediaProject', [copy.id], who.a);
    expect(await db.select().from(t.media).where(o.eq(t.media.id, m!.id))).toHaveLength(0);
    expect(await storage.exists(m!.storageKey)).toBeNull();

    const g = await newPhotos([new File([PNG], 'i.png', { type: 'image/png' }), song('gone.wav', 1)], who.gone);
    const ga = (await assetsOf(g.id)).find((a) => a.kind === 'audio')!;
    const [gm] = await db.select().from(t.media).where(o.eq(t.media.id, ga.mediaId!));
    expect(await storage.exists(gm!.storageKey)).not.toBeNull();
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await mediaOf(who.gone.id)).toHaveLength(0);
    expect(await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, g.id))).toHaveLength(0);
    expect(await storage.exists(gm!.storageKey)).toBeNull();
  });
});
