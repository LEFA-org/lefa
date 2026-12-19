// Photo Mode → Media Lab 이미지 (D30 · 0067 — lefa_test DB, 실제 웹 경로 /api/rpc/photo-results · /api/load):
// createImageProject(멱등 · 주인만 · 검증 · 한도 · rebuild/backdrop 판정 · 모델 버전 바뀜 · 접근 불가) · replaceProjectPhoto(글자 보존 · 같은 작품만) · 사진 지우기 IN_USE · 로더 photoSource · 계정 삭제 · 내려받기 · 플래그 꺼짐 404
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHOTO_CONFIG, SHOT_SNAPSHOT_VERSION, type ShotSnapshot } from '../src/lib/photo';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (type: string, data: Buffer) => { const t = Buffer.concat([Buffer.from(type, 'ascii'), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
/** 헤더가 w × h인 PNG (서버는 그림을 디코딩하지 않고 파일 머리만 읽으므로 데이터는 한 줄이면 된다 — 큰 크기도 가볍다). tint가 다르면 바이트가 다르다 */
const png = (w = 2048, h = 1152, alpha = false, tint = 0) => {
  const bpp = alpha ? 4 : 3; const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * bpp, (tint % 250) + 1)]);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(row)), chunk('IEND', Buffer.alloc(0))]);
};

type SnapOpts = { transparent?: boolean; material?: 'realistic' | 'clean'; ortho?: boolean; aspect?: '4:5' | '1:1' | '16:9' | 'current'; ratio?: number; pos?: [number, number, number] };
const snap = (revisionId: string, o: SnapOpts = {}): ShotSnapshot => ({
  v: SHOT_SNAPSHOT_VERSION, renderer: PHOTO_CONFIG.rendererVersion,
  model: { space: 'model-mm-y-up', revisionId, frontYawDeg: 20, bounds: { min: [-176, 0, -246.1], max: [136, 210.7, -3.6] } },
  camera: { position: o.pos ?? [300, 200, 400], target: [0, 100, -100], rollDeg: 0, projection: o.ortho ? { kind: 'orthographic', height: 300 } : { kind: 'perspective', fovDeg: 40 } },
  lens: 'standard', frame: { aspect: o.aspect ?? '4:5', ratio: o.ratio ?? (o.aspect === '1:1' ? 1 : o.aspect === '16:9' ? 16 / 9 : 0.8) }, quality: 'default',
  look: { environment: 'bright_studio', solid: null, brightness: 1, azimuthDeg: 35, shadow: true, transparent: !!o.transparent },
  material: o.material ?? 'realistic', focus: { partId: null }, effect: { kind: 'none' },
});
const sizeOf = (aspect: string, ratio: number): [number, number] => (aspect === '4:5' ? [1638, 2048] : aspect === '1:1' ? [2048, 2048] : aspect === '16:9' ? [2048, 1152] : [2048, Math.round(2048 / ratio)]);

describe.skipIf(!url)('photo mode · image project from a shot', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let del: typeof import('../src/lib/account-delete'); let ex: typeof import('../src/lib/data-export');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  let seq = 0; const rid = () => `req-${stamp}-${++seq}-${randomBytes(3).toString('hex')}`;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 37) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who) => decode(await web(`/api/rpc/photo-results/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }));
  const loadEdit = async (id: string, as: Who) => decode(await web(`/api/load/studio-media-project-edit?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/edit` })}`, as));
  const save = async (as: Who, work: string, rev: string, o2: SnapOpts = {}) => {
    const s = snap(rev, o2); const [w, h] = sizeOf(s.frame.aspect, s.frame.ratio);
    const body = new FormData();
    body.set('__args', wire.encode([work, { requestId: rid(), revisionId: rev, snapshot: s, source: 'manual' }, { __form: 2 }]));
    body.append('__2:file', new File([new Uint8Array(png(w, h, !!o2.transparent, ++seq))], 'photo.png', { type: 'image/png' }));
    return (await decode(await web('/api/rpc/photo-results/savePhotoResult', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const makeWork = async (as: Who, extra: Record<string, unknown> = {}) => {
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, title: `Image ${seq}`, slug: `pml-${stamp}-${++seq}`, permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: 'none' }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    return { id: p!.id, rev: r!.id };
  };
  const newRevision = async (work: string, number: number) => {
    const [r] = await db.insert(t.revisions).values({ projectId: work, number, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: 'none' }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, work));
    return r!.id;
  };
  const create = async (as: Who, resultId: string, requestId = rid()) => (await rpc('createImageProject', [{ resultId, requestId }], as)).data;
  const proj = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const assets = async (id: string) => await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id));
  const events = async (user: string) => (await db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.ownerId, user), o.inArray(t.analyticsEvents.kind, ['photo_to_medialab', 'photo_reshoot_from_editor'])))).map((e) => e.kind);
  const clearHits = () => db.delete(t.rateHits).where(o.or(o.sql`${t.rateHits.key} like 'photo-%'`, o.sql`${t.rateHits.key} like 'media-%'`));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-photo-ml-')); process.env.PHOTO_MODE = '1'; process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); del = await import('../src/lib/account-delete'); ex = await import('../src/lib/data-export');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `pml-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Pml ${name}`, handle: `pml_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('rebuilds a reproducible shot as an image project of that work, pinned to the shot (idempotent by requestId)', async () => {
    await clearHits();
    const w = await makeWork(who.a); const s = await save(who.a, w.id, w.rev);
    const requestId = rid();
    const r = await create(who.a, s.result.id, requestId);
    expect(r).toMatchObject({ ok: true, mode: 'rebuild', replayed: false }); expect(r.reason).toBeUndefined();
    const p = await proj(r.projectId);
    expect(p).toMatchObject({ ownerId: who.a.id, kind: 'image', mode: 'quick', sourceKind: 'work', workId: w.id, aspect: '4:5', photoResultId: s.result.id, photoMode: 'rebuild', photoReason: null, photoRequestId: requestId, modelRevisionId: w.rev });
    const a = await assets(r.projectId);
    expect(a).toHaveLength(1); expect(a[0]).toMatchObject({ kind: 'model', revisionId: w.rev, status: 'ready' });
    const sn = p.snapshot as unknown as { scenes: { kind: string; assetRefs: string[]; cameraTrack: { keyframes: { value: unknown }[] } }[] };
    expect(sn.scenes).toHaveLength(1); expect(sn.scenes[0]).toMatchObject({ kind: 'model', assetRefs: [a[0]!.id] });
    expect(sn.scenes[0]!.cameraTrack.keyframes[0]!.value).toMatchObject({ position: [300, 200, 400], target: [0, 100, -100], fov: 40 });
    expect(await create(who.a, s.result.id, requestId)).toMatchObject({ ok: true, projectId: r.projectId, mode: 'rebuild', replayed: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.photoResultId, s.result.id))).toHaveLength(1);
    const s2 = await save(who.a, w.id, w.rev);
    expect(await create(who.a, s2.result.id, requestId)).toMatchObject({ code: 'BAD_INPUT' });
    expect((await create(who.a, s.result.id)).projectId).not.toBe(r.projectId);
    expect(await events(who.a.id)).toContain('photo_to_medialab');
  });

  it('only the owner can open a shot in Media; bad input is refused', async () => {
    await clearHits();
    const w = await makeWork(who.a); const s = await save(who.a, w.id, w.rev);
    expect(await create(who.b, s.result.id)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('createImageProject', [{ resultId: s.result.id, requestId: rid() }], { id: '', cookie: 'nope' })).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await create(who.a, crypto.randomUUID())).toMatchObject({ code: 'NOT_FOUND' });
    expect(await create(who.a, 'nope')).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('createImageProject', [{ resultId: s.result.id, requestId: 'x' }], who.a)).toMatchObject({ data: { code: 'BAD_INPUT', field: 'requestId' } });
    expect(await rpc('createImageProject', [null], who.a)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.photoResultId, s.result.id))).toHaveLength(0);
  });

  it('falls back to the photo as a backdrop, with the reason', async () => {
    await clearHits();
    const w = await makeWork(who.a); const old = await save(who.a, w.id, w.rev); await newRevision(w.id, 2);
    const changed = await create(who.a, old.result.id);
    expect(changed).toMatchObject({ ok: true, mode: 'backdrop', reason: 'model_changed' });
    const cp = await proj(changed.projectId); const ca = await assets(changed.projectId);
    expect(cp).toMatchObject({ photoMode: 'backdrop', photoReason: 'model_changed', modelRevisionId: null, aspect: '4:5' });
    expect(ca).toHaveLength(1); expect(ca[0]).toMatchObject({ kind: 'image', mediaId: old.result.mediaId }); // 사진 파일을 복사하지 않고 같은 파일을 가리킨다
    expect((cp.snapshot as unknown as { scenes: { kind: string }[] }).scenes[0]!.kind).toBe('media');
    const w2 = await makeWork(who.a); const s2 = await save(who.a, w2.id, w2.rev);
    await db.update(t.revisions).set({ status: 'failed' }).where(o.eq(t.revisions.id, w2.rev));
    expect(await create(who.a, s2.result.id)).toMatchObject({ ok: true, mode: 'backdrop', reason: 'unavailable' });
    const w3 = await makeWork(who.a);
    for (const o3 of [{ ortho: true }, { material: 'clean' as const }, { transparent: true }, { aspect: 'current' as const, ratio: 1.3 }]) {
      const s3 = await save(who.a, w3.id, w3.rev, o3);
      expect(await create(who.a, s3.result.id)).toMatchObject({ ok: true, mode: 'backdrop', reason: 'not_reproducible' });
    }
    const sq = await save(who.a, w3.id, w3.rev, { aspect: 'current', ratio: 1 });
    const sqp = await create(who.a, sq.result.id);
    expect(sqp).toMatchObject({ mode: 'rebuild' }); expect(await proj(sqp.projectId)).toMatchObject({ aspect: '1:1' });
  });

  it('refuses at the project limit', async () => {
    await clearHits();
    const w = await makeWork(who.b); const s = await save(who.b, w.id, w.rev);
    const cfg = await import('../src/lib/media-project-config');
    const have = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.b.id))).length;
    await db.insert(t.mediaProjects).values(Array.from({ length: cfg.PROJECTS_MAX - have }, (_, i) => ({ ownerId: who.b.id, title: `fill ${i}`, aspect: '4:5' as const, durationS: 5, template: 'blank', sourceKind: 'photos' as const, kind: 'image' as const })));
    expect(await create(who.b, s.result.id)).toMatchObject({ code: 'LIMIT' });
    await db.delete(t.mediaProjects).where(o.and(o.eq(t.mediaProjects.ownerId, who.b.id), o.like(t.mediaProjects.title, 'fill %')));
    expect(await create(who.b, s.result.id)).toMatchObject({ ok: true });
  });

  it('keeps the photo (IN_USE) while an image project uses it, then lets it go with the project', async () => {
    await clearHits();
    const w = await makeWork(who.a); const s = await save(who.a, w.id, w.rev);
    const p = await create(who.a, s.result.id);
    expect(await rpc('deletePhotoResult', [s.result.id], who.a)).toMatchObject({ data: { code: 'IN_USE', usedIn: { imageProject: true, cover: false, gallery: false } } });
    expect(await db.select().from(t.photoResults).where(o.eq(t.photoResults.id, s.result.id))).toHaveLength(1);
    await db.delete(t.mediaProjects).where(o.eq(t.mediaProjects.id, p.projectId));
    expect(await rpc('deletePhotoResult', [s.result.id], who.a)).toMatchObject({ data: { ok: true } });
  });

  it('shows photoSource in the editor data, only to the owner', async () => {
    await clearHits();
    const w = await makeWork(who.a); const s = await save(who.a, w.id, w.rev);
    const p = await create(who.a, s.result.id);
    const d = (await loadEdit(p.projectId, who.a)).data;
    expect(d.photoSource).toMatchObject({ resultId: s.result.id, mode: 'rebuild', reason: null, modelVersion: 1, modelVersionNow: 1, workId: w.id });
    expect(d.photoSource.thumbUrl).toMatch(/^\/files\//);
    await newRevision(w.id, 2);
    expect((await loadEdit(p.projectId, who.a)).data.photoSource).toMatchObject({ modelVersion: 1, modelVersionNow: 2 });
    expect((await loadEdit(p.projectId, who.b)).notFound).toBe(true);
    const [plain] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'plain', aspect: '4:5', durationS: 5, template: 'blank', sourceKind: 'photos', kind: 'image' }).returning();
    expect((await loadEdit(plain!.id, who.a)).data?.photoSource ?? null).toBeNull();
  });

  it('replaces the photo from the editor: text stays, only the shot changes; only the owner, only the same work', async () => {
    await clearHits();
    const w = await makeWork(who.a); const s1 = await save(who.a, w.id, w.rev); const s2 = await save(who.a, w.id, w.rev, { pos: [-300, 150, 350] });
    const p = await create(who.a, s1.result.id);
    const snap1 = (await proj(p.projectId)).snapshot as unknown as { tracks: unknown[]; scenes: { id: string }[]; durationFrames: number };
    const text = { id: 'tx1', type: 'text', locked: false, startFrame: 0, durationFrames: snap1.durationFrames, inFrame: 0, outFrame: snap1.durationFrames, targetIds: [], opacity: 1, fadeInFrames: 0, fadeOutFrames: 0, box: { x: 0.1, y: 0.1, w: 0.5, h: 0.1 }, text: { binding: 'custom', content: 'Hello' }, textStyle: null, assetId: null, shape: null, audioGain: 1, muted: false };
    const withText = { ...snap1, tracks: [{ id: 'tk1', type: 'text', name: 'Text', clips: [text], muted: false, hidden: false, locked: false, zIndex: 1 }] };
    await db.update(t.mediaProjects).set({ snapshot: withText as never, revision: 5 }).where(o.eq(t.mediaProjects.id, p.projectId));
    expect(await rpc('replaceProjectPhoto', [{ projectId: p.projectId, resultId: s2.result.id }], who.b)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    const other = await makeWork(who.a); const so = await save(who.a, other.id, other.rev);
    expect(await rpc('replaceProjectPhoto', [{ projectId: p.projectId, resultId: so.result.id }], who.a)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await rpc('replaceProjectPhoto', [{ projectId: crypto.randomUUID(), resultId: s2.result.id }], who.a)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await rpc('replaceProjectPhoto', [{ projectId: p.projectId, resultId: 'nope' }], who.a)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    const r = (await rpc('replaceProjectPhoto', [{ projectId: p.projectId, resultId: s2.result.id }], who.a)).data;
    expect(r).toMatchObject({ ok: true, mode: 'rebuild', replayed: false, revision: 6 });
    const after = await proj(p.projectId);
    expect(after).toMatchObject({ photoResultId: s2.result.id, photoMode: 'rebuild', revision: 6 });
    const sn = after.snapshot as unknown as { tracks: unknown[]; scenes: { id: string; cameraTrack: { keyframes: { value: unknown }[] } }[] };
    expect(sn.tracks).toEqual(withText.tracks);
    expect(sn.scenes[0]!.id).toBe(snap1.scenes[0]!.id);
    expect(sn.scenes[0]!.cameraTrack.keyframes[0]!.value).toMatchObject({ position: [-300, 150, 350] });
    expect(await assets(p.projectId)).toHaveLength(1);
    expect(await rpc('replaceProjectPhoto', [{ projectId: p.projectId, resultId: s2.result.id }], who.a)).toMatchObject({ data: { ok: true, replayed: true, revision: 6 } });
    expect(await rpc('deletePhotoResult', [s2.result.id], who.a)).toMatchObject({ data: { code: 'IN_USE' } });
    // 첫 사진은 이제 어느 프로젝트도 쓰지 않는다
    expect(await rpc('deletePhotoResult', [s1.result.id], who.a)).toMatchObject({ data: { ok: true } });
    expect(await events(who.a.id)).toContain('photo_reshoot_from_editor');
  });

  it('is 404 when Photo Mode or Media Lab v2 is off', async () => {
    const w = await makeWork(who.a); const s = await save(who.a, w.id, w.rev);
    const call = (fn: string, args: unknown[]) => web(`/api/rpc/photo-results/${fn}`, who.a, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    try {
      process.env.MEDIA_LAB_V2 = '0';
      expect((await decode(await call('createImageProject', [{ resultId: s.result.id, requestId: rid() }]))).notFound).toBe(true);
      expect((await decode(await call('replaceProjectPhoto', [{ projectId: crypto.randomUUID(), resultId: s.result.id }]))).notFound).toBe(true);
      process.env.MEDIA_LAB_V2 = '1'; process.env.PHOTO_MODE = '0';
      expect((await call('createImageProject', [{ resultId: s.result.id, requestId: rid() }])).status).toBe(404);
    } finally { process.env.PHOTO_MODE = '1'; process.env.MEDIA_LAB_V2 = '1'; }
    await clearHits();
    expect((await decode(await call('createImageProject', [{ resultId: s.result.id, requestId: rid() }]))).data).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.photoResultId, s.result.id))).toHaveLength(1); // 꺼진 동안엔 만들어지지 않았다
  });

  it('does not take the two Media Lab link events from the browser (server-only)', async () => {
    const w = await makeWork(who.a);
    for (const kind of ['photo_to_medialab', 'photo_reshoot_from_editor']) {
      const res = await web('/api/events', who.a, { method: 'POST', body: JSON.stringify({ kind, target: { kind: 'project', id: w.id } }), headers: { 'content-type': 'application/json' } });
      expect(res.status).toBe(400);
    }
    expect((await db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.targetId, w.id), o.eq(t.analyticsEvents.kind, 'photo_to_medialab')))).length).toBe(0);
  });

  it('puts the link in the data download and removes it with the account', async () => {
    await clearHits();
    const w = await makeWork(who.gone); const s = await save(who.gone, w.id, w.rev);
    const p = await create(who.gone, s.result.id);
    const e = await ex.requestExport(who.gone.id); await ex.buildExport(e.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.gone.id}/${e.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaProjects.find((m: { id: string }) => m.id === p.projectId)).toMatchObject({ photo_result_id: s.result.id, photo_mode: 'rebuild', photo_reason: null });
    expect(data.photoActivity.map((x: { kind: string }) => x.kind)).toContain('photo_to_medialab');
    expect(strFromU8(files['README.txt']!)).toContain('photo_result_id');
    expect(await del.deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.gone.id))).toHaveLength(0);
    expect(await events(who.gone.id)).toEqual([]);
  });
});
