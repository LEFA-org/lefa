// 모델 버전 바꾸기 통합 테스트 (ML-119, lefa_test DB · 실제 웹 경로 /api/load/studio-media-project-model · /api/rpc/media-model-versions):
// 연결한 작품의 준비된 버전만 · 주인만(남의 것 404) · 샘플 · Media Lab 업로드 모델은 화면도 바꾸기도 없다 · 오래된 revision은 충돌 ·
// 바꾸면 파일 행 · 고정 버전 · 장면(없어진 부품을 가리키던 강조는 빠진다)이 한 번에, revision + 1 · Undo는 같은 파일 행과 바꾸기 전 장면 그대로
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAnimationTrack, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const parts = (ids: string[]) => ({
  colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }], parts: [{ designation: '3001', name: 'Brick 2 x 4' }],
  instances: ids.map((id, i) => ({ id, part: 0, color: 4, step: i + 1, transform: I.map((v, j) => (j === 12 ? i * 16 : v)) })),
});

describe.skipIf(!url)('media lab v2 model version switch', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let storage = ''; let work = ''; let other = ''; let v1 = ''; let v2 = ''; let v3 = ''; let otherRev = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Res = { data?: any; notFound?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const load = async (name: string, id: string, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<Res>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}` })}`, as)).text());
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<Res>(await res.text()) };
  };
  const switchTo = (id: string, rev: string, revision: number, as: Who = who.a, restore?: unknown) =>
    rpc('media-model-versions', 'switchMediaProjectModel', restore === undefined ? [id, rev, revision] : [id, rev, revision, restore], as);
  // 모델 버전 바꾸기(없어진 부품이 장면 · 하이라이트에서 빠지는 것)를 보는 파일이라 템플릿을 Cinematic Showcase로 고정한다 (모델이 있는 작품의 기본 Cinematic Assembly는 조립 박자 트랙이 부품마다 따로 있어 빠지는 목록이 다르다)
  const create = async (workId: string) => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: 'Reel', template: 'cinematic_reveal' }], who.a)).data as { id: string };
  const row = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const modelRows = async (id: string) => (await db.select().from(t.mediaProjectAssets).where(o.and(o.eq(t.mediaProjectAssets.projectId, id), o.eq(t.mediaProjectAssets.kind, 'model'))))
    .sort((x, y) => x.position - y.position);
  const revision = async (projectId: string, number: number, ids: string[] | null, status: 'ready' | 'converting' = 'ready') => {
    const key = `packages/mv-${stamp}-${projectId.slice(0, 8)}-${number}`;
    if (ids) {
      mkdirSync(join(storage, key), { recursive: true });
      writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(parts(ids)));
      writeFileSync(join(storage, key, 'manifest.json'), JSON.stringify({ model: { bounds: { min: [-8, 0, -8], max: [ids.length * 16, 9.6 * ids.length, 8] } } }));
    }
    const [r] = await db.insert(t.revisions).values({ projectId, number, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status, packageKey: status === 'ready' ? key : null,
      partCount: ids?.length ?? null, capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).returning();
    return r!.id;
  };

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-mv-')); process.env.STORAGE_DIR = storage; process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mv-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MV ${name}`, handle: `mv_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (title: string) => (await db.insert(t.projects).values({ ownerId: who.a.id, title, slug: `${title}-${stamp}`.toLowerCase().replace(/\W+/g, '-'), status: 'draft', visibility: 'private', permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
    work = await mk('MV Car'); other = await mk('MV Boat');
    v1 = await revision(work, 1, ['10', '11', '12']);
    v2 = await revision(work, 2, ['10', '11', '13', '14']); // 12가 없어지고 13 · 14가 생겼다
    v3 = await revision(work, 3, null, 'converting'); // 아직 준비 안 됨 — 목록에도 없고 고를 수도 없다
    otherRev = await revision(other, 1, ['10']);
    await db.update(t.projects).set({ currentRevisionId: v1 }).where(o.eq(t.projects.id, work));
    await db.update(t.projects).set({ currentRevisionId: otherRev }).where(o.eq(t.projects.id, other));
  });

  it('lists only ready versions of the linked work, previews what goes, and only the owner sees it', async () => {
    const { id } = await create(work);
    const page = (await load('studio-media-project-model', id, who.a)).data;
    expect(page.versions).toMatchObject({ eligible: true, work: { id: work, title: 'MV Car' }, pinned: { revisionId: v1, number: 1 } });
    expect(page.versions.versions.map((x: { number: number; pinned: boolean }) => [x.number, x.pinned])).toEqual([[2, false], [1, true]]);
    expect(page.to).toBe(v2);
    expect(page.preview).toMatchObject({ ok: true, to: { revisionId: v2, number: 2 }, report: { parts: { before: 3, after: 4, gone: 1, added: 2 }, removed: [] } });
    // 고른 버전(?to=)이 목록에 없으면 가장 새 버전으로
    expect((await load('studio-media-project-model', id, who.a, { to: otherRev })).data.to).toBe(v2);
    expect((await load('studio-media-project-model', id, who.b)).notFound).toBe(true);
    expect((await switchTo(id, v2, 1, who.b)).data).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses versions of another work, versions that are not ready and the version already in use', async () => {
    const { id } = await create(work);
    expect((await switchTo(id, otherRev, 1)).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await switchTo(id, v3, 1)).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await switchTo(id, v1, 1)).data).toMatchObject({ code: 'BAD_INPUT' });
    expect((await switchTo(id, 'not-a-uuid', 1)).data).toMatchObject({ code: 'BAD_INPUT' });
    expect((await row(id)).revision).toBe(1); // 아무것도 바뀌지 않았다
  });

  it('switches in one step: file row first, pinned version, scenes remapped with dead parts dropped, revision + 1 — and Undo puts everything back', async () => {
    const { id } = await create(work);
    const first = (await load('studio-media-project-edit', id, who.a)).data;
    const snap = first.snapshot as ProjectSnapshot;
    const oldAsset = snap.assets.find((a) => a.kind === 'model')!.id;
    const sc = snap.scenes.find((x) => x.kind === 'model')!;
    const edited: ProjectSnapshot = { ...snap, scenes: snap.scenes.map((x) => (x.id === sc.id ? { ...x, animationTracks: [
      createAnimationTrack({ id: 'hl-gone', kind: 'highlight', name: 'Highlight', durationFrames: 30, targetIds: ['12'] }),
      createAnimationTrack({ id: 'hl-keep', kind: 'highlight', name: 'Highlight', durationFrames: 30, targetIds: ['10', '12'] }),
    ] } : x)) };
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, edited, 1], who.a)).data).toEqual({ ok: true, revision: 2 });

    // 확인 화면이 미리 보이는 것과 실제로 바뀌는 것이 같다
    const preview = (await load('studio-media-project-model', id, who.a, { to: v2 })).data.preview;
    expect(preview.report.removed.map((x: { id: string; whole: boolean }) => [x.id, x.whole])).toEqual([['hl-gone', true], ['hl-keep', false]]);

    expect((await switchTo(id, v2, 1)).data).toMatchObject({ code: 'REVISION_CONFLICT', revision: 2 });
    const r = (await switchTo(id, v2, 2)).data;
    expect(r).toMatchObject({ ok: true, revision: 3, previous: { revisionId: v1 } });
    expect(r.report.removed).toEqual(preview.report.removed);
    expect(r.previous.snapshot).toEqual(edited);

    const p = await row(id);
    expect(p).toMatchObject({ revision: 3, modelRevisionId: v2 });
    const rows = await modelRows(id);
    expect(rows.map((x) => x.revisionId)).toEqual([v2, v1]); // 새 버전 행이 맨 앞, 예전 행은 Undo를 위해 남는다
    const stored = p.snapshot as ProjectSnapshot;
    expect(validateSnapshot(stored).ok).toBe(true);
    expect(stored.assets.filter((a) => a.kind === 'model')).toEqual([{ id: rows[0]!.id, kind: 'model' }]);
    expect(stored.scenes.filter((x) => x.kind === 'model').every((x) => x.assetRefs.includes(rows[0]!.id) && !x.assetRefs.includes(oldAsset))).toBe(true);
    const tracks = stored.scenes.find((x) => x.id === sc.id)!.animationTracks;
    expect(tracks.map((a) => [a.id, a.targetIds])).toEqual([['hl-keep', ['10']]]);
    // 개요 · 편집기가 새 버전을 본다
    const overview = (await load('studio-media-project', id, who.a)).data;
    expect(overview.project.model).toMatchObject({ revisionId: v2, version: 2 });

    // Undo: 바꾸기 전 장면 그대로, 예전 파일 행을 다시 쓴다 (새 행을 만들지 않는다)
    expect((await switchTo(id, v1, 3, who.a, { ...edited, scenes: [] })).data).toMatchObject({ code: 'BAD_INPUT' });
    const u = (await switchTo(id, v1, 3, who.a, r.previous.snapshot)).data;
    expect(u).toMatchObject({ ok: true, revision: 4, report: null });
    const back = await row(id);
    expect(back).toMatchObject({ modelRevisionId: v1 });
    expect(back.snapshot).toEqual(edited);
    expect((await modelRows(id)).map((x) => [x.id, x.revisionId])).toEqual([[oldAsset, v1], [rows[0]!.id, v2]]);
    // 다시 v2로: 이미 있는 행을 다시 쓴다
    expect((await switchTo(id, v2, 4)).data).toMatchObject({ ok: true, revision: 5 });
    expect((await modelRows(id)).map((x) => x.id)).toEqual([rows[0]!.id, oldAsset]);
  });

  it('has nothing for sample models, Media Lab uploads, or projects without a model, and explains an unlinked project', async () => {
    const hidden = (await db.insert(t.projects).values({ ownerId: who.a.id, title: 'Upload', slug: `mv-upload-${stamp}`, status: 'draft', visibility: 'private', permissions: t.DEFAULT_PERMISSIONS, origin: 'media_lab' }).returning())[0]!.id;
    const hv1 = await revision(hidden, 1, ['10']); await revision(hidden, 2, ['10', '11']);
    const mkProject = async (o2: { source: 'upload' | 'sample' | 'photos'; workId: string | null; asset: { revisionId: string; meta: Record<string, unknown> } | null }) => {
      const [p] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'X', aspect: '9:16', durationS: 20, template: 'blank', sourceKind: o2.source, workId: o2.workId, modelRevisionId: o2.asset?.revisionId ?? null }).returning();
      if (o2.asset) await db.insert(t.mediaProjectAssets).values({ projectId: p!.id, kind: 'model', name: 'M', revisionId: o2.asset.revisionId, status: 'ready', meta: o2.asset.meta, position: 0 });
      return p!.id;
    };
    const upload = await mkProject({ source: 'upload', workId: hidden, asset: { revisionId: hv1, meta: { from: 'upload', version: 1 } } });
    const sample = await mkProject({ source: 'sample', workId: null, asset: { revisionId: otherRev, meta: { sample: true } } });
    const photos = await mkProject({ source: 'photos', workId: null, asset: null });
    for (const id of [upload, sample, photos]) {
      expect((await load('studio-media-project-model', id, who.a)).notFound).toBe(true);
      expect((await switchTo(id, v2, 1)).data).toMatchObject({ code: 'BAD_INPUT' });
    }
    // 작품 연결을 푼 프로젝트: 화면은 있지만 무엇을 해야 하는지 말한다
    const { id } = await create(work);
    expect((await rpc('media-projects', 'linkMediaProjectWork', [id, null, 1], who.a)).data).toMatchObject({ ok: true });
    expect((await load('studio-media-project-model', id, who.a)).data).toMatchObject({ versions: { eligible: false, reason: 'no-work' }, to: null, preview: null });
    // 다른 작품에 연결하면 그 작품의 버전으로 건너가지 않는다
    expect((await rpc('media-projects', 'linkMediaProjectWork', [id, other, 2], who.a)).data).toMatchObject({ ok: true });
    expect((await load('studio-media-project-model', id, who.a)).data.versions).toMatchObject({ eligible: false, reason: 'other-work' });
    expect((await switchTo(id, otherRev, 3)).data).toMatchObject({ code: 'BAD_INPUT' });
  });

  it('is gone when the flag is off', async () => {
    const { id } = await create(work);
    process.env.MEDIA_LAB_V2 = '0';
    try {
      expect((await load('studio-media-project-model', id, who.a)).notFound).toBe(true);
      expect((await switchTo(id, v2, 1)).status).toBe(404);
    } finally { process.env.MEDIA_LAB_V2 = '1'; }
  });
});
