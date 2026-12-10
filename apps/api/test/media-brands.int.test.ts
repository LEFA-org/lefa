// 브랜드 프리셋 통합 테스트 (ML-105 · API-12 — lefa_test DB, 실제 웹 경로 /api/rpc/media-brands · /api/load): 만들기 · 고치기 · 지우기는 주인만,
// 한 사람에 BRAND_LIMITS.perUser개, 로고는 프로젝트 파일과 같은 확인(확장자 · MIME · 파일 머리), 새 프로젝트의 "Use brand" · 편집기의 붙이기 ·
// 로고 파일 정리(프리셋 · 프로젝트가 쓰는 동안 남는다) · 데이터 내려받기 · 계정 지우기
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = readFileSync(new URL('./fixtures/media/still-4x5.png', import.meta.url));

describe.skipIf(!url)('media lab v2 · brand presets', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  let scene: typeof import('../src/lib/media-scene'); let brand: typeof import('../src/lib/media-scene/brand');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who) =>
    (await decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }))).data;
  /** 폼과 함께 (웹의 rpc와 같은 모양 — 'FORM' 자리에 폼) */
  const form = async (mod: string, fn: string, args: unknown[], fields: [string, File | string][], as: Who) => {
    const body = new FormData(); const at = args.findIndex((a) => a === 'FORM');
    body.set('__args', wire.encode(args.map((a) => (a === 'FORM' ? { __form: at } : a))));
    for (const [k, v] of fields) body.append(`__${at}:${k}`, v);
    return (await decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const load = async (name: string, as: Who, params: Record<string, string> = {}, path = '/studio/media/brands') =>
    (await decode(await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as))).data;
  const png = (name = 'logo.png') => new File([PNG], name, { type: 'image/png' });
  const data = (o: Record<string, unknown> = {}) => ({ colors: ['#f2c94c', '#7cc4f2'], font: 'wanted-sans', titleWeight: 700, bodyWeight: 500, align: 'left', handle: '@maker', outro: 'Instructions on Lefa', ...o });
  const create = (as: Who, name: string, logo?: File, d = data()) =>
    logo ? form('media-brands', 'createMediaBrand', [{ name, data: d }, 'FORM'], [['logo', logo]], as) : rpc('media-brands', 'createMediaBrand', [{ name, data: d }], as);
  const clearHits = (u: Who) => db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload:${u.id}`));
  const mediaRow = async (id: string) => (await db.select().from(t.media).where(o.eq(t.media.id, id)))[0];
  const presetRow = async (id: string) => (await db.select().from(t.brandPresets).where(o.eq(t.brandPresets.id, id)))[0];
  const newProject = (as: Who, extra: Record<string, unknown> = {}, fields: [string, File | string][] = []) =>
    form('media-projects', 'createMediaProject', [{ source: 'photos', purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Brand test', ...extra }, 'FORM'], [['files', png('first.png')], ...fields], as);

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-brand-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    scene = await import('../src/lib/media-scene'); brand = await import('../src/lib/media-scene/brand');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `brand-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Brand ${name}`, handle: `brand_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('creates, lists, edits and deletes presets — only the owner, with cleaned data', async () => {
    const r = await create(who.a, '  Yellow  studio ', png());
    expect(r).toMatchObject({ ok: true });
    const page = await load('studio-media-brands', who.a);
    expect(page.limit).toBe(5);
    const mine = page.presets.find((p: { id: string }) => p.id === r.id);
    expect(mine).toMatchObject({ name: 'Yellow studio', data: data(), logo: { url: expect.stringContaining('/files/') } });
    expect((await load('studio-media-brands', who.b)).presets.some((p: { id: string }) => p.id === r.id)).toBe(false);
    // 남의 것은 없는 것과 같다
    expect(await rpc('media-brands', 'updateMediaBrand', [r.id, { name: 'Mine now', data: data() }], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-brands', 'deleteMediaBrand', [r.id], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-brands', 'deleteMediaBrand', ['not-a-uuid'], who.a)).toMatchObject({ code: 'NOT_FOUND' });
    expect((await presetRow(r.id))!.name).toBe('Yellow studio');
    // 고치기: 이름 · 내용, 로고 빼기 → 쓰지 않는 로고 파일은 지운다
    const logo = (await presetRow(r.id))!.logoMediaId!;
    const key = (await mediaRow(logo))!.storageKey;
    expect(await rpc('media-brands', 'updateMediaBrand', [r.id, { name: 'Blue', data: data({ colors: ['#7CC4F2'], handle: '', outro: null }), logo: 'remove' }], who.a)).toEqual({ ok: true });
    expect(await presetRow(r.id)).toMatchObject({ name: 'Blue', logoMediaId: null, data: { colors: ['#7cc4f2'], handle: null, outro: null } });
    expect(await mediaRow(logo)).toBeUndefined(); expect(existsSync(storage.storagePath(key))).toBe(false);
    // 화면이 고를 수 없는 값은 받지 않는다
    expect(await rpc('media-brands', 'updateMediaBrand', [r.id, { name: '', data: data() }], who.a)).toMatchObject({ code: 'BAD_INPUT', field: 'name' });
    expect(await rpc('media-brands', 'updateMediaBrand', [r.id, { name: 'X', data: data({ font: 'Papyrus' }) }], who.a)).toMatchObject({ code: 'BAD_INPUT', field: 'font' });
    expect(await rpc('media-brands', 'createMediaBrand', [{ name: 'Four colours', data: data({ colors: ['#000000', '#111111', '#222222', '#333333'] }) }], who.a)).toMatchObject({ code: 'BAD_INPUT', field: 'colors' });
    expect(await rpc('media-brands', 'deleteMediaBrand', [r.id], who.a)).toEqual({ ok: true });
    expect(await presetRow(r.id)).toBeUndefined();
    expect(await rpc('media-brands', 'createMediaBrand', [{ name: 'Signed out', data: data() }], { id: '', cookie: 'nope' })).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('checks logos like project files: name, type and the file’s own header', async () => {
    await clearHits(who.a);
    expect(await create(who.a, 'Fake', new File([Buffer.from('not a png')], 'logo.png', { type: 'image/png' }))).toMatchObject({ code: 'INVALID_FORMAT', field: 'logo' });
    expect(await create(who.a, 'Wrong kind', new File([PNG], 'logo.mp4', { type: 'video/mp4' }))).toMatchObject({ code: 'INVALID_FORMAT', field: 'logo' });
    expect(await create(who.a, 'Mislabelled', new File([PNG], 'logo.png', { type: 'text/plain' }))).toMatchObject({ code: 'INVALID_FORMAT', field: 'logo' });
    expect(await db.select().from(t.brandPresets).where(o.eq(t.brandPresets.ownerId, who.a.id))).toHaveLength(0); // 아무것도 남지 않는다
    // 새 로고로 바꾸면 옛 파일은 지운다
    const r = await create(who.a, 'Logo swap', png('one.png'));
    const first = (await presetRow(r.id))!.logoMediaId!;
    expect(await form('media-brands', 'updateMediaBrand', [r.id, { name: 'Logo swap', data: data() }, 'FORM'], [['logo', png('two.png')]], who.a)).toEqual({ ok: true });
    const second = (await presetRow(r.id))!.logoMediaId!;
    expect(second).not.toBe(first); expect(await mediaRow(first)).toBeUndefined(); expect(await mediaRow(second)).toBeDefined();
    await rpc('media-brands', 'deleteMediaBrand', [r.id], who.a);
    expect(await mediaRow(second)).toBeUndefined();
  });

  it('keeps at most five presets a person, even when asked at the same time', async () => {
    const made = await Promise.all(Array.from({ length: 7 }, (_, i) => create(who.b, `Preset ${i}`)));
    expect(made.filter((m) => m.ok)).toHaveLength(5);
    expect(made.filter((m) => m.code === 'LIMIT')).toHaveLength(2);
    expect(made.find((m) => m.code === 'LIMIT').error).toBe('You can keep up to {n} brand presets. Delete one to add another.');
    expect(await create(who.b, 'Sixth')).toMatchObject({ code: 'LIMIT' });
    await clearHits(who.b);
    expect(await create(who.b, 'Sixth with logo', png())).toMatchObject({ code: 'LIMIT' }); // 로고를 받기 전에 막는다
    expect(await db.select().from(t.media).where(o.eq(t.media.ownerId, who.b.id))).toHaveLength(0); // 로고 파일을 남기지 않는다
    for (const m of made.filter((x) => x.ok)) await rpc('media-brands', 'deleteMediaBrand', [m.id], who.b);
  });

  it('a new project with “Use brand” starts branded, with the preset’s logo as its logo — only my presets', async () => {
    await clearHits(who.a);
    const b = await create(who.a, 'Launch', png('brand-logo.png'));
    expect(await newProject(who.b, { brandId: b.id })).toMatchObject({ code: 'NOT_FOUND' }); // 남의 프리셋
    expect(await newProject(who.a, { brandId: 'nope' })).toMatchObject({ code: 'BAD_INPUT' });
    const p = await newProject(who.a, { brandId: b.id });
    expect(p).toMatchObject({ ok: true });
    const ed = await load('studio-media-project-edit', who.a, { id: p.id }, `/studio/media/projects/${p.id}/edit`);
    const logoAsset = ed.project.assets.find((a: { role: string | null }) => a.role === 'logo');
    expect(logoAsset).toMatchObject({ kind: 'image', status: 'ready', name: 'Launch logo' });
    expect(ed.brands.map((x: { id: string }) => x.id)).toContain(b.id);
    const s = ed.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(s.brand).toMatchObject({ presetId: b.id, name: 'Launch', logoAssetId: logoAsset.id });
    expect(s.tracks.find((x) => x.id === brand.BRAND_TRACKS.logo)!.clips[0]!.assetId).toBe(logoAsset.id);
    expect(s.tracks.find((x) => x.id === 'track-text-cta')!.clips[0]!.text!.content).toBe('Instructions on Lefa'); // 엔딩 문구 줄에 채운다
    expect(scene.validateSnapshot(s).ok).toBe(true);
    // 처음 모습을 그대로 저장할 수 있다 (로고 파일이 이 프로젝트의 것)
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, s, ed.revision], who.a)).toMatchObject({ ok: true });
    // 복제본도 같은 브랜드 (로고 파일 id는 새 것)
    const copy = await rpc('media-projects', 'duplicateMediaProject', [p.id], who.a);
    const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, copy.id));
    const copyLogo = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, copy.id))).find((a) => (a.meta as { role?: string }).role === 'logo')!;
    expect((row!.snapshot as { brand: { logoAssetId: string } }).brand.logoAssetId).toBe(copyLogo.id);
    // 직접 고른 로고가 있으면 그것이 프로젝트 로고 (브랜드 로고는 더하지 않는다)
    const own = await newProject(who.a, { brandId: b.id }, [['logo', png('mine.png')]]);
    const ownEd = await load('studio-media-project-edit', who.a, { id: own.id }, `/studio/media/projects/${own.id}/edit`);
    expect(ownEd.project.assets.filter((a: { role: string | null }) => a.role === 'logo').map((a: { name: string }) => a.name)).toEqual(['mine.png']);
    expect(ownEd.snapshot.brand.logoAssetId).toBeNull();
    // 프리셋을 지워도 그 프로젝트의 로고는 남고, 프로젝트를 다 지우면 함께 지워진다
    const logoMedia = (await presetRow(b.id))!.logoMediaId!;
    expect(await rpc('media-brands', 'deleteMediaBrand', [b.id], who.a)).toEqual({ ok: true });
    expect(await mediaRow(logoMedia)).toBeDefined();
    expect((await load('studio-media-project-edit', who.a, { id: p.id }, `/studio/media/projects/${p.id}/edit`)).snapshot.brand.name).toBe('Launch');
    for (const id of [p.id, copy.id, own.id]) expect(await rpc('media-projects', 'deleteMediaProject', [id], who.a)).toEqual({ ok: true });
    expect(await mediaRow(logoMedia)).toBeUndefined();
  });

  it('“Apply brand” attaches the logo once to my project, and deleting a project keeps a logo a preset still uses', async () => {
    await clearHits(who.a);
    const b = await create(who.a, 'Apply me', png());
    const p = await newProject(who.a);
    const first = await rpc('media-brands', 'attachMediaBrand', [p.id, b.id], who.a);
    expect(first).toMatchObject({ ok: true, brand: { presetId: b.id, name: 'Apply me', data: data(), logoAssetId: expect.any(String) } });
    const again = await rpc('media-brands', 'attachMediaBrand', [p.id, b.id], who.a);
    expect(again.brand.logoAssetId).toBe(first.brand.logoAssetId);
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, p.id));
    expect(rows.filter((a) => a.mediaId === (first.brand && rows.find((x) => x.id === first.brand.logoAssetId)!.mediaId))).toHaveLength(1);
    expect(rows.find((x) => x.id === first.brand.logoAssetId)!.meta).toMatchObject({ role: 'logo', from: 'brand' });
    // 주인만 (남의 프로젝트 · 남의 프리셋)
    expect(await rpc('media-brands', 'attachMediaBrand', [p.id, b.id], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    const other = await newProject(who.b);
    expect(await rpc('media-brands', 'attachMediaBrand', [other.id, b.id], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-brands', 'attachMediaBrand', [other.id, b.id], who.a)).toMatchObject({ code: 'NOT_FOUND' });
    // 편집기가 입힌 스냅샷을 저장할 수 있다
    const ed = await load('studio-media-project-edit', who.a, { id: p.id }, `/studio/media/projects/${p.id}/edit`);
    const r = brand.applyBrand(ed.snapshot, first.brand, 'unchanged');
    expect(r.ok).toBe(true);
    if (r.ok) expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [p.id, r.snapshot, ed.revision], who.a)).toMatchObject({ ok: true });
    // 프로젝트를 지워도 프리셋의 로고는 남는다
    const logoMedia = (await presetRow(b.id))!.logoMediaId!;
    expect(await rpc('media-projects', 'deleteMediaProject', [p.id], who.a)).toEqual({ ok: true });
    expect(await mediaRow(logoMedia)).toBeDefined();
    await rpc('media-brands', 'deleteMediaBrand', [b.id], who.a);
    expect(await mediaRow(logoMedia)).toBeUndefined();
    await rpc('media-projects', 'deleteMediaProject', [other.id], who.b);
  });

  it('the data download has the presets and their logos; account deletion removes them', async () => {
    await clearHits(who.gone);
    const b = await create(who.gone, 'Gone brand', png());
    const p = await newProject(who.gone, { brandId: b.id });
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.gone.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.gone.id}/${req.id}.zip`))));
    const out = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(out.brandPresets).toEqual([expect.objectContaining({ id: b.id, name: 'Gone brand', data: data(), logo: expect.stringMatching(/^media-lab-brands\/Gone_brand-[0-9a-f]{8}\/logo\.png$/) })]);
    expect(files[out.brandPresets[0].logo]!.length).toBeGreaterThan(0);
    expect(out.mediaProjects.find((m: { id: string }) => m.id === p.id).brand).toMatchObject({ name: 'Gone brand' });
    expect(strFromU8(files['README.txt']!)).toContain('media-lab-brands/');
    const logoMedia = (await presetRow(b.id))!.logoMediaId!;
    const key = (await mediaRow(logoMedia))!.storageKey;
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.brandPresets).where(o.eq(t.brandPresets.ownerId, who.gone.id))).toHaveLength(0);
    expect(await mediaRow(logoMedia)).toBeUndefined(); expect(existsSync(storage.storagePath(key))).toBe(false);
  });
});
