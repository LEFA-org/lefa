// Media Lab v2 · W1B 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-projects · /api/load): 만든 뒤 사진 · 영상 · 로고 더하기(확장자 · MIME · 머리 ·
// 수 한도 · 횟수 한도 · 주인만) · 빼기(영상에서 쓰면 거절, 안 쓰면 스냅샷 목록에서도 지움 · 올린 파일 정리) · 로고 정하기 · 만들 때 로고 ·
// 영상만 있는 프로젝트의 처음 모습(빈 장면이 아니다) · 다른 곳에서 뺀 파일을 목록에 둔 채 저장해도 된다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = readFileSync(new URL('./fixtures/media/still-4x5.png', import.meta.url));
const MP4 = readFileSync(new URL('./fixtures/media/turn-9x16.mp4', import.meta.url));
const WEBM = readFileSync(new URL('./fixtures/media/turn-9x16.webm', import.meta.url));

describe.skipIf(!url)('media lab v2 · assets after creation, video scenes, logo', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who) =>
    (await decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }))).data;
  /** 폼과 함께 (웹의 lib/media/upload와 같은 모양) */
  const form = async (fn: string, args: unknown[], fields: [string, File | string][], as: Who) => {
    const body = new FormData(); const at = args.findIndex((a) => a === 'FORM');
    body.set('__args', wire.encode(args.map((a) => (a === 'FORM' ? { __form: at } : a))));
    for (const [k, v] of fields) body.append(`__${at}:${k}`, v);
    return (await decode(await web(`/api/rpc/media-projects/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const add = (id: string, files: File[], as: Who = who.a, extra: [string, string][] = []) => form('addMediaProjectAssets', [id, 'FORM'], [...files.map((f) => ['files', f] as [string, File]), ...extra], as);
  const load = async (name: string, id: string, as: Who, sub = '') =>
    (await decode(await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}${sub}` })}`, as))).data;
  const png = (name = 'photo.png') => new File([PNG], name, { type: 'image/png' });
  const mp4 = (name = 'clip.mp4') => new File([MP4], name, { type: 'video/mp4' });
  const webm = (name = 'clip.webm') => new File([WEBM], name, { type: 'video/webm' });
  const blankProject = async (as: Who = who.a, template = 'blank') => {
    const r = await form('createMediaProject', [{ source: 'photos', template, aspect: '9:16', duration: 10, title: `W1B ${template}` }, 'FORM'], [['files', png('first.png')]], as);
    expect(r).toMatchObject({ ok: true }); return r.id as string;
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-w1b-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `w1b-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `W1B ${name}`, handle: `w1b_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('adds photos and videos after creation with the same checks, keeps the snapshot and revision, and only for the owner', async () => {
    const id = await blankProject();
    const before = await load('studio-media-project', id, who.a);
    const r = await add(id, [png('desk.png'), mp4('turn.mp4'), webm('turn.webm'), new File([Buffer.from('nope')], 'fake.png', { type: 'image/png' }), new File([PNG], 'wrong.mp4', { type: 'video/mp4' }), new File([MP4], 'song.mp3', { type: 'audio/mpeg' })]);
    expect(r).toMatchObject({ ok: true });
    expect(r.added.map((a: { kind: string; name: string }) => [a.kind, a.name])).toEqual([['image', 'desk.png'], ['video', 'turn.mp4'], ['video', 'turn.webm']]);
    expect(r.warnings).toHaveLength(3); // 머리가 아닌 PNG · 이름만 MP4 · 받지 않는 종류
    const after = await load('studio-media-project', id, who.a);
    expect(after.project.revision).toBe(before.project.revision);
    const video = after.project.assets.find((a: { name: string }) => a.name === 'turn.mp4');
    expect(video).toMatchObject({ kind: 'video', status: 'ready', codec: 'avc1', role: null });
    expect(video.width).toBeGreaterThan(0); expect(video.durationS).toBeGreaterThan(0);
    expect(after.project.assets.find((a: { name: string }) => a.name === 'turn.webm')).toMatchObject({ codec: expect.stringMatching(/^V_VP/) });
    // 남의 프로젝트 · 빈 폼 · 한 번에 너무 많이
    expect(await add(id, [png()], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await add(id, [])).toMatchObject({ code: 'BAD_INPUT' });
    expect(await add(id, Array.from({ length: 21 }, (_, i) => png(`p${i}.png`)))).toMatchObject({ code: 'BAD_INPUT' });
    // 위치 정보 등은 지우고 저장한다 (lib/media) — 저장된 media 행
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id));
    expect(rows.filter((x) => x.kind === 'video').every((x) => (x.meta as { uploaded?: boolean }).uploaded)).toBe(true);
  });

  it('per-project caps are checked before saving anything, and the upload rate limit is shared', async () => {
    const id = await blankProject();
    const { ASSETS_PER_PROJECT, ASSETS_FULL } = await import('../src/lib/media-project-config');
    const rows = Array.from({ length: ASSETS_PER_PROJECT.video }, (_, i) => ({ projectId: id, kind: 'video' as const, name: `v${i}`, status: 'ready' as const, position: 10 + i }));
    await db.insert(t.mediaProjectAssets).values(rows);
    const media = (await db.select().from(t.media).where(o.eq(t.media.ownerId, who.a.id))).length;
    expect(await add(id, [mp4()])).toEqual({ error: ASSETS_FULL.video, code: 'LIMIT' });
    expect((await db.select().from(t.media).where(o.eq(t.media.ownerId, who.a.id))).length).toBe(media);
    const { LIMITS, SLOW_DOWN } = await import('../src/lib/limits');
    await db.insert(t.rateHits).values(Array.from({ length: LIMITS.uploadsPerUser[0] }, () => ({ key: `upload:${who.a.id}` })));
    expect(await add(id, [png()])).toEqual({ error: SLOW_DOWN, code: 'RATE_LIMITED' });
    await db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload:${who.a.id}`));
  });

  it('a project with only videos opens with video scenes, not an empty one (blank and template)', async () => {
    for (const template of ['blank', 'cinematic_reveal']) {
      const r = await form('createMediaProject', [{ source: 'photos', template, aspect: '9:16', duration: 10, title: `Videos ${template}` }, 'FORM'], [['files', mp4('only.mp4')]], who.a);
      expect(r).toMatchObject({ ok: true });
      const ed = await load('studio-media-project-edit', r.id, who.a, '/edit');
      const videoId = ed.project.assets[0].id;
      expect(ed.snapshot.assets).toContainEqual({ id: videoId, kind: 'video' });
      expect(ed.snapshot.scenes.every((sc: { kind: string; assetRefs: string[] }) => sc.kind === 'media' && sc.assetRefs[0] === videoId)).toBe(true);
      // 내보내기 쪽도 같은 것을 보고, 코덱을 넘긴다
      const ex = await load('studio-media-project-export', r.id, who.a, '/export');
      expect(ex.assets.find((a: { id: string }) => a.id === videoId)).toMatchObject({ kind: 'video', codec: 'avc1' });
    }
  });

  it('removing: refused while the saved video uses it; an unused file leaves the list and its upload is cleaned up', async () => {
    const id = await blankProject();
    const r = await add(id, [png('extra.png'), mp4('extra.mp4')]);
    const [photo, clip] = r.added as { id: string }[];
    const ed = await load('studio-media-project-edit', id, who.a, '/edit');
    // 영상을 장면에 넣고, 사진은 목록에만 둔 채 저장
    const { setSceneSource } = await import('../src/lib/media-editor-scene');
    const used = setSceneSource(ed.snapshot, ed.snapshot.scenes[0].id, { kind: 'video', assetId: clip!.id });
    expect(used.ok).toBe(true);
    const snap = { ...(used as { snapshot: { assets: unknown[] } }).snapshot };
    // 처음 모습은 모든 사진 · 영상을 목록에 둔다 — 사진은 장면에서 쓰지 않는다
    expect(snap.assets).toContainEqual({ id: photo!.id, kind: 'image' });
    expect(JSON.stringify((snap as unknown as { scenes: unknown }).scenes)).not.toContain(photo!.id);
    const saved = await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, snap, ed.revision], who.a);
    expect(saved).toMatchObject({ ok: true });
    const inUse = await rpc('media-projects', 'removeMediaProjectAsset', [id, clip!.id], who.a);
    expect(inUse).toMatchObject({ code: 'IN_USE' });
    expect(await rpc('media-projects', 'removeMediaProjectAsset', [id, photo!.id], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    const mediaId = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.id, photo!.id)))[0]!.mediaId!;
    expect(await rpc('media-projects', 'removeMediaProjectAsset', [id, photo!.id], who.a)).toEqual({ ok: true });
    expect(await db.select().from(t.media).where(o.eq(t.media.id, mediaId))).toHaveLength(0);
    const row = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
    expect(row.revision).toBe(saved.revision); // 열린 편집기와 충돌하지 않게
    expect((row.snapshot as { assets: { id: string }[] }).assets.map((a) => a.id)).not.toContain(photo!.id);
    // 그 편집기가 예전 목록(뺀 사진이 있는 것)으로 저장해도 된다 — 쓰지 않는 것은 조용히 빠진다
    const stale = await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, snap, row.revision], who.a);
    expect(stale).toMatchObject({ ok: true });
    const again = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
    expect((again.snapshot as { assets: { id: string }[] }).assets.map((a) => a.id)).not.toContain(photo!.id);
    // 모델 · 없는 파일은 뺄 수 없다
    expect(await rpc('media-projects', 'removeMediaProjectAsset', [id, '00000000-0000-4000-8000-000000000000'], who.a)).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('logo: at creation (any source), uploaded later with role=logo, or picked from the photos — one at a time', async () => {
    const r = await form('createMediaProject', [{ source: 'photos', template: 'satisfying_build', aspect: '1:1', duration: 10, title: 'With logo' }, 'FORM'],
      [['files', mp4('clip.mp4')], ['logo', png('logo.png')]], who.a);
    expect(r).toMatchObject({ ok: true, warnings: [] });
    const ed = await load('studio-media-project-edit', r.id, who.a, '/edit');
    const logo = ed.project.assets.find((a: { role: string | null }) => a.role === 'logo');
    expect(logo).toMatchObject({ kind: 'image', name: 'logo.png' });
    // 템플릿의 로고 자리: 마지막 장면에 얹힌다, 장면은 영상
    const overlay = ed.snapshot.tracks.find((x: { type: string }) => x.type === 'overlay');
    expect(overlay.clips[0].assetId).toBe(logo.id);
    expect(ed.snapshot.scenes.flatMap((sc: { assetRefs: string[] }) => sc.assetRefs)).not.toContain(logo.id);
    // 나중에 다른 로고를 올리면 그것이 로고가 된다 (하나만)
    const up = await add(r.id, [png('logo2.png')], who.a, [['role', 'logo']]);
    expect(up).toMatchObject({ ok: true });
    expect(await add(r.id, [png('a.png'), png('b.png')], who.a, [['role', 'logo']])).toMatchObject({ code: 'BAD_INPUT' });
    expect(await add(r.id, [mp4()], who.a, [['role', 'logo']])).toMatchObject({ code: 'INVALID_FORMAT' });
    let p = await load('studio-media-project', r.id, who.a);
    expect(p.project.assets.filter((a: { role: string | null }) => a.role === 'logo').map((a: { name: string }) => a.name)).toEqual(['logo2.png']);
    // 사진 하나를 로고로 · 풀기 · 영상은 로고가 될 수 없다
    expect(await rpc('media-projects', 'setMediaProjectLogo', [r.id, logo.id], who.a)).toEqual({ ok: true });
    p = await load('studio-media-project', r.id, who.a);
    expect(p.project.assets.filter((a: { role: string | null }) => a.role === 'logo').map((a: { id: string }) => a.id)).toEqual([logo.id]);
    const clip = p.project.assets.find((a: { kind: string }) => a.kind === 'video');
    expect(await rpc('media-projects', 'setMediaProjectLogo', [r.id, clip.id], who.a)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await rpc('media-projects', 'setMediaProjectLogo', [r.id, null], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-projects', 'setMediaProjectLogo', [r.id, null], who.a)).toEqual({ ok: true });
    p = await load('studio-media-project', r.id, who.a);
    expect(p.project.assets.some((a: { role: string | null }) => a.role === 'logo')).toBe(false);
    // 로고로 쓰지 못하는 파일은 프로젝트는 만들고 이유를 알린다
    const bad = await form('createMediaProject', [{ source: 'photos', template: 'blank', aspect: '1:1', duration: 10, title: 'Bad logo' }, 'FORM'],
      [['files', png()], ['logo', new File([MP4], 'logo.mp4', { type: 'video/mp4' })]], who.a);
    expect(bad).toMatchObject({ ok: true, warnings: ['logo.mp4 isn’t a JPEG, PNG, WebP or GIF image.'] });
  });
});
