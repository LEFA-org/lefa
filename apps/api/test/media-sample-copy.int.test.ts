// 샘플 모델 직접 촬영 (D30 · Try a sample — lefa_test DB, 실제 웹 경로 /api/rpc/photo-results · /api/load):
// adoptSample(샘플만 · 사람 × 샘플 하나 · 파일은 복사하지 않고 같은 위치를 가리킨다 · Studio 목록에 안 나온다) · 촬영 대상(다른 숨은 작품은 아니다 · 남의 것은 404)
// · 원작자 표기(CC BY)가 이미지 프로젝트까지 이어진다 (rebuild = 모델 행의 sample · backdrop = 장면에 안 쓰는 creditOnly 모델 행 · 다시 촬영하면 바뀐 방식에 맞게) · 플래그 꺼짐 404
// · 촬영 결과가 남은 복사본은 프로젝트를 지워도 남는다 · 내려받기에 샘플 파일을 담지 않는다 · 계정을 지우면 복사본도 함께 지워지고 샘플은 그대로
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHOTO_CONFIG, SHOT_SNAPSHOT_VERSION, type ShotSnapshot } from '../src/lib/photo';
import { MEDIA_CONFIG } from '../src/lib/media-config';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const CREDIT = 'Model: Orion Pobursky · CC BY 2.0'; // 제목 "Voltron"

const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (type: string, data: Buffer) => { const t = Buffer.concat([Buffer.from(type, 'ascii'), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
const png = (w: number, h: number, alpha = false, tint = 0) => {
  const bpp = alpha ? 4 : 3; const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * bpp, (tint % 250) + 1)]);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(row)), chunk('IEND', Buffer.alloc(0))]);
};
const snap = (revisionId: string, transparent = false): ShotSnapshot => ({
  v: SHOT_SNAPSHOT_VERSION, renderer: PHOTO_CONFIG.rendererVersion,
  model: { space: 'model-mm-y-up', revisionId, frontYawDeg: 20, bounds: { min: [-176, 0, -246.1], max: [136, 210.7, -3.6] } },
  camera: { position: [300, 200, 400], target: [0, 100, -100], rollDeg: 0, projection: { kind: 'perspective', fovDeg: 40 } },
  lens: 'standard', frame: { aspect: '4:5', ratio: 0.8 }, quality: 'default',
  look: { environment: 'bright_studio', solid: null, brightness: 1, azimuthDeg: 35, shadow: true, transparent },
  material: 'realistic', focus: { partId: null }, effect: { kind: 'none' },
});

describe.skipIf(!url)('photo mode · shoot an official sample model', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let del: typeof import('../src/lib/account-delete'); let ex: typeof import('../src/lib/data-export');
  let mp: typeof import('../src/lib/media-projects'); let exj: typeof import('../src/lib/media-export-jobs');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  let sampleId = ''; let sampleRev = ''; let sampleKeys = { source: '', pkg: '' }; let sampleOwner = ''; let plainId = ''; let privateId = ''; let seq = 0;
  const rid = () => `req-${stamp}-${++seq}-${randomBytes(3).toString('hex')}`;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 91) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who) => decode(await web(`/api/rpc/photo-results/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }));
  const loadEdit = async (id: string, as: Who) => decode(await web(`/api/load/studio-media-project-edit?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/edit` })}`, as));
  const adopt = async (as: Who, id: string) => (await rpc('adoptSample', [id], as)).data;
  const save = async (as: Who, work: string, rev: string, transparent = false) => {
    const s = snap(rev, transparent); const [w, h] = [1638, 2048];
    const body = new FormData();
    body.set('__args', wire.encode([work, { requestId: rid(), revisionId: rev, snapshot: s, source: 'manual' }, { __form: 2 }]));
    body.append('__2:file', new File([new Uint8Array(png(w, h, transparent, ++seq))], 'photo.png', { type: 'image/png' }));
    return (await decode(await web('/api/rpc/photo-results/savePhotoResult', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const create = async (as: Who, resultId: string) => (await rpc('createImageProject', [{ resultId, requestId: rid() }], as)).data;
  const assets = async (id: string) => (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id))).sort((x, y) => x.position - y.position);
  const copyOf = async (userId: string) => (await db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, userId), o.eq(t.projects.origin, 'media_lab'), o.sql`${'sample-copy:' + sampleId} = any(${t.projects.tags})`))).map((p) => p.id);
  const clearHits = () => db.delete(t.rateHits).where(o.or(o.sql`${t.rateHits.key} like 'photo-%'`, o.sql`${t.rateHits.key} like 'media-%'`));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-sample-copy-')); process.env.PHOTO_MODE = '1'; process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); del = await import('../src/lib/account-delete'); ex = await import('../src/lib/data-export');
    mp = await import('../src/lib/media-projects'); exj = await import('../src/lib/media-export-jobs');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `smc-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Smc ${name}`, handle: `smc_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    // 샘플 계정 (MEDIA_CONFIG.sample.ownerHandles) — 다른 실행이 만들어 두었으면 그것을 쓴다
    const handle = MEDIA_CONFIG.sample.ownerHandles[0]!;
    let [sp] = await db.select().from(t.profiles).where(o.eq(t.profiles.handle, handle));
    if (!sp) {
      const [u] = await db.insert(t.users).values({ email: `smc-samples-${stamp}@t.local`, passwordHash: 'x' }).returning();
      [sp] = await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Lefa Samples', handle }).returning();
    }
    sampleOwner = sp!.userId;
    const work = async (ownerId: string, name: string, title: string, o2: { status?: 'draft' | 'published'; visibility?: 'public' | 'private' } = {}) => {
      const status = o2.status ?? 'published';
      const [p] = await db.insert(t.projects).values({ ownerId, title, slug: `smc-${name}-${stamp}`, status, visibility: o2.visibility ?? 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: status === 'published' ? new Date() : null }).returning();
      const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready', packageKey: `packages/${p!.id}/1`, partCount: 61,
        capabilities: { view3d: true, partSelection: true, poses: false }, publishedAt: new Date() }).returning();
      await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      return { id: p!.id, rev: r!.id, source: r!.sourceFileKey, pkg: r!.packageKey! };
    };
    const s = await work(sampleOwner, 'sample', 'Voltron');
    sampleId = s.id; sampleRev = s.rev; sampleKeys = { source: s.source, pkg: s.pkg };
    plainId = (await work(who.b.id, 'plain', `Smc plain ${stamp}`)).id;
    privateId = (await work(sampleOwner, 'private', `Smc private ${stamp}`, { visibility: 'private' })).id;
  });

  it('adopts only a real sample, once per person and sample, pointing at the sample’s files (nothing copied)', async () => {
    for (const bad of ['nope', crypto.randomUUID(), plainId, privateId]) expect(await adopt(who.a, bad), String(bad)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('adoptSample', [sampleId], { id: '', cookie: 'nope' })).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await copyOf(who.a.id)).toEqual([]);
    const first = await adopt(who.a, sampleId);
    expect(first).toMatchObject({ ok: true, created: true });
    const again = await adopt(who.a, sampleId);
    expect(again).toMatchObject({ ok: true, created: false, workId: first.workId });
    expect(await copyOf(who.a.id)).toEqual([first.workId]);
    const [w] = await db.select().from(t.projects).where(o.eq(t.projects.id, first.workId));
    expect(w).toMatchObject({ ownerId: who.a.id, title: 'Voltron', origin: 'media_lab', status: 'draft', visibility: 'private', tags: [`sample-copy:${sampleId}`] });
    const revs = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, first.workId));
    expect(revs).toHaveLength(1);
    expect(revs[0]).toMatchObject({ number: 1, status: 'ready', sourceFileKey: sampleKeys.source, packageKey: sampleKeys.pkg, partCount: 61 }); // 같은 파일을 가리킨다
    expect(w!.currentRevisionId).toBe(revs[0]!.id);
    expect(revs[0]!.id).not.toBe(sampleRev);
    const other = await adopt(who.b, sampleId);
    expect(other.workId).not.toBe(first.workId);
    // 두 번 동시에 눌러도 하나
    const racers = await Promise.all([adopt(who.gone, sampleId), adopt(who.gone, sampleId), adopt(who.gone, sampleId)]);
    expect(new Set(racers.map((r: { workId: string }) => r.workId)).size).toBe(1); expect(await copyOf(who.gone.id)).toHaveLength(1);
  });

  it('nothing done to the copy removes the sample’s files', async () => {
    await storage.put(sampleKeys.source, '0 sample'); await storage.put(`${sampleKeys.pkg}/manifest.json`, '{}');
    const [nu] = await db.insert(t.users).values({ email: `smc-keeps-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: nu!.id, displayName: 'Smc keeps' });
    const u: Who = { id: nu!.id, cookie: randomBytes(24).toString('base64url') };
    await db.insert(t.sessions).values({ id: createHash('sha256').update(u.cookie).digest('hex'), userId: u.id, expiresAt: new Date(Date.now() + 3600_000) });
    const studio = async (fn: string, args: unknown[]) => (await decode(await web(`/api/rpc/studio/${fn}`, u, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })));
    const copy = async () => { const { workId } = await adopt(u, sampleId); const [r] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, workId)); return { workId, rev: r! }; };
    const intact = async () => expect([await storage.exists(sampleKeys.source), await storage.exists(`${sampleKeys.pkg}/manifest.json`)]).toEqual([8, 2]);

    const c = await copy();
    // 변환이 끝난 버전은 다시 변환하지도, 지우지도 않는다
    for (const fn of ['cancelUpload', 'retryRevision']) expect((await studio(fn, [c.rev.id])).data, fn).toEqual({ error: 'This version is already converted.' });
    await intact();
    // 어떤 까닭으로든 끝나지 않은 상태가 돼도, 지우는 것은 복사본의 버전 줄뿐
    for (const status of ['failed', 'uploaded', 'converting'] as const) {
      const [r] = await db.insert(t.revisions).values({ projectId: c.workId, number: 2, source: 'web_upload', status, sourceFileKey: sampleKeys.source, sourceFileName: 'x.ldr' }).returning();
      expect((await studio('cancelUpload', [r!.id])).data).toMatchObject({ ok: true });
      await intact();
    }
    await studio('deleteProject', [c.workId]);
    expect(await copyOf(u.id)).toEqual([]);
    await intact();
  });

  it('stays out of the Studio lists and the New media work picker', async () => {
    const { workId } = await adopt(who.a, sampleId);
    expect((await mp.wizardWorks(who.a.id)).map((w) => w.id)).not.toContain(workId);
    const studio = (await decode(await web('/api/load/studio-projects?' + new URLSearchParams({ __p: '{}', __path: '/studio/projects' }), who.a))).data;
    expect(JSON.stringify(studio)).not.toContain(workId);
    // 샘플 모델은 원래 작품의 공개 화면에도 영향이 없다
    expect((await db.select().from(t.projects).where(o.eq(t.projects.id, sampleId)))[0]).toMatchObject({ ownerId: sampleOwner, status: 'published', visibility: 'public' });
  });

  it('can be shot by its owner only; other hidden works (uploaded models) still can’t', async () => {
    await clearHits();
    const { workId } = await adopt(who.a, sampleId);
    const [rev] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, workId));
    const s = await save(who.a, workId, rev!.id);
    expect(s).toMatchObject({ ok: true });
    expect(await save(who.b, workId, rev!.id)).toMatchObject({ code: 'NOT_FOUND' });
    const listed = (await decode(await web('/api/load/photo-results?' + new URLSearchParams({ __p: JSON.stringify({ id: workId }), __path: `/studio/projects/${workId}` }), who.a)));
    expect(listed.notFound ?? false).toBe(false);
    // 올린 모델의 숨은 작품(표시 없음)은 촬영 대상이 아니다
    const [up] = await db.insert(t.projects).values({ ownerId: who.a.id, title: 'uploaded', slug: `smc-up-${stamp}`, status: 'draft', visibility: 'private', permissions: t.DEFAULT_PERMISSIONS, origin: 'media_lab' }).returning();
    const [ur] = await db.insert(t.revisions).values({ projectId: up!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'a.ldr', status: 'ready', packageKey: 'none' }).returning();
    expect(await save(who.a, up!.id, ur!.id)).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('keeps the original author credit on an image project from a shot of the sample: rebuild, backdrop, and when the way changes', async () => {
    await clearHits();
    const { workId } = await adopt(who.a, sampleId);
    const [rev] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, workId));
    // rebuild: 모델 행이 sample 표시를 가진다 → 프로젝트의 model.credit
    const s1 = await save(who.a, workId, rev!.id);
    const r1 = await create(who.a, s1.result.id);
    expect(r1).toMatchObject({ ok: true, mode: 'rebuild' });
    const a1 = await assets(r1.projectId);
    expect(a1).toHaveLength(1); expect(a1[0]).toMatchObject({ kind: 'model', revisionId: rev!.id, meta: { sample: true, sampleWorkId: sampleId } });
    const d1 = (await mp.getProject(who.a.id, r1.projectId))!;
    expect(d1.model).toMatchObject({ sample: true, credit: CREDIT }); expect(d1.model!.creditOnly).toBeUndefined();
    expect((await exj.exportSource(who.a.id, r1.projectId))!.assets.find((a) => a.kind === 'model')).toMatchObject({ credit: CREDIT });
    // backdrop: 장면에 모델이 없으니 쓰이지 않는 모델 행(creditOnly)이 표기를 이어 간다
    const s2 = await save(who.a, workId, rev!.id, true);
    const r2 = await create(who.a, s2.result.id);
    expect(r2).toMatchObject({ ok: true, mode: 'backdrop', reason: 'not_reproducible' });
    const a2 = await assets(r2.projectId);
    expect(a2.map((a) => a.kind)).toEqual(['image', 'model']);
    expect(a2[1]).toMatchObject({ revisionId: rev!.id, meta: { sample: true, creditOnly: true } });
    const sn2 = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, r2.projectId)))[0]!.snapshot as unknown as { scenes: { assetRefs: string[] }[] };
    expect(sn2.scenes[0]!.assetRefs).toEqual([a2[0]!.id]); // 크레딧 행은 장면이 쓰지 않는다
    const d2 = (await mp.getProject(who.a.id, r2.projectId))!;
    expect(d2.model).toMatchObject({ sample: true, credit: CREDIT, creditOnly: true });
    expect((await exj.exportSource(who.a.id, r2.projectId))!.assets.find((a) => a.kind === 'model')).toMatchObject({ credit: CREDIT, creditOnly: true });
    // 편집기 데이터: 샘플에서 찍은 사진 카드는 sampleId를 알린다 (작품에 사용 단추가 없다)
    expect((await loadEdit(r2.projectId, who.a)).data.photoSource).toMatchObject({ mode: 'backdrop', workId, sampleId });
    // 다시 촬영: backdrop → rebuild 로 바뀌면 크레딧 전용 행은 사라지고 모델 행 하나가 표기를 가진다 · rebuild → backdrop 이면 새로 생긴다
    expect(await rpc('replaceProjectPhoto', [{ projectId: r2.projectId, resultId: s1.result.id }], who.a)).toMatchObject({ data: { ok: true, mode: 'rebuild' } });
    const a3 = await assets(r2.projectId);
    expect(a3.map((a) => a.kind)).toEqual(['model']); expect(a3[0]!.meta).toMatchObject({ sample: true }); expect((a3[0]!.meta as Record<string, unknown>).creditOnly).toBeUndefined();
    expect((await mp.getProject(who.a.id, r2.projectId))!.model).toMatchObject({ credit: CREDIT });
    expect(await rpc('replaceProjectPhoto', [{ projectId: r2.projectId, resultId: s2.result.id }], who.a)).toMatchObject({ data: { ok: true, mode: 'backdrop' } });
    const a4 = await assets(r2.projectId);
    expect(a4.map((a) => a.kind).sort()).toEqual(['image', 'model']); expect(a4.find((a) => a.kind === 'model')!.meta).toMatchObject({ sample: true, creditOnly: true });
    expect((await mp.getProject(who.a.id, r2.projectId))!.model).toMatchObject({ credit: CREDIT, creditOnly: true });
    // 샘플이 아닌 작품의 backdrop에는 크레딧 행이 없다
    const [plain] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Plain ${stamp}`, slug: `smc-pl-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [pr] = await db.insert(t.revisions).values({ projectId: plain!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: 'none' }).returning();
    await db.update(t.projects).set({ currentRevisionId: pr!.id }).where(o.eq(t.projects.id, plain!.id));
    const sp = await save(who.a, plain!.id, pr!.id, true); const rp = await create(who.a, sp.result.id);
    expect((await assets(rp.projectId)).map((a) => a.kind)).toEqual(['image']); expect((await mp.getProject(who.a.id, rp.projectId))!.model).toBeNull();
  });

  it('is 404 when Photo Mode or Media Lab v2 is off, and creates nothing while off', async () => {
    const call = (id: string) => web('/api/rpc/photo-results/adoptSample', who.b, { method: 'POST', body: wire.encode([id]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    const before = (await copyOf(who.b.id)).length;
    const [fresh] = await db.insert(t.users).values({ email: `smc-fresh-${stamp}@t.local`, passwordHash: 'x' }).returning();
    try {
      process.env.MEDIA_LAB_V2 = '0';
      expect((await decode(await call(sampleId))).notFound).toBe(true);
      process.env.MEDIA_LAB_V2 = '1'; process.env.PHOTO_MODE = '0';
      expect((await call(sampleId)).status).toBe(404);
    } finally { process.env.PHOTO_MODE = '1'; process.env.MEDIA_LAB_V2 = '1'; }
    expect((await copyOf(who.b.id)).length).toBe(before);
    expect(fresh).toBeTruthy();
  });

  it('keeps the copy while shots remain (even after the image project is deleted), and the shots stay shootable', async () => {
    await clearHits();
    const { workId } = await adopt(who.b, sampleId);
    const [rev] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, workId));
    const s = await save(who.b, workId, rev!.id); const p = await create(who.b, s.result.id);
    expect(await mp.deleteProject(who.b.id, p.projectId)).toMatchObject({ ok: true });
    expect(await db.select().from(t.projects).where(o.eq(t.projects.id, workId))).toHaveLength(1);
    expect(await db.select().from(t.photoResults).where(o.eq(t.photoResults.id, s.result.id))).toHaveLength(1);
    expect(await adopt(who.b, sampleId)).toMatchObject({ workId, created: false });
  });

  it('leaves the sample’s files out of the data download, lists the shots with the sample, and removes the copy with the account (the sample stays)', async () => {
    await clearHits();
    const { workId } = await adopt(who.gone, sampleId);
    const [rev] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, workId));
    const s = await save(who.gone, workId, rev!.id); await create(who.gone, s.result.id);
    const e = await ex.requestExport(who.gone.id); await ex.buildExport(e.id);
    const files = unzipSync(await storage.read(`exports/${who.gone.id}/${e.id}.zip`));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaLabUploads.map((u: { id: string }) => u.id)).not.toContain(workId);
    expect(data.projects.map((u: { id: string }) => u.id)).not.toContain(workId);
    expect(Object.keys(files).some((f) => f.startsWith('media-lab-uploads/'))).toBe(false);
    expect(data.photoResults.find((r: { id: string }) => r.id === s.result.id)).toMatchObject({ sample_work_id: sampleId });
    expect(strFromU8(files['README.txt']!)).toContain('sample_work_id');
    expect(await del.deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.projects).where(o.eq(t.projects.ownerId, who.gone.id))).toHaveLength(0);
    expect(await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, workId))).toHaveLength(0);
    // 샘플은 그대로
    expect((await db.select().from(t.revisions).where(o.eq(t.revisions.id, sampleRev)))[0]).toMatchObject({ sourceFileKey: sampleKeys.source, packageKey: sampleKeys.pkg });
    expect(await db.select().from(t.projects).where(o.eq(t.projects.id, sampleId))).toHaveLength(1);
  });
});
