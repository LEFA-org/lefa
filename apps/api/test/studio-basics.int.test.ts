// 04-03 · 04-05 통합 테스트 (lefa_test DB, 실제 웹 경로): Buildable로 보이는 조건(부품 목록 있는 3D + 설명서 PDF나 조립 단계),
// 예전 변환본의 조립 단계 채우기, 갤러리 순서 바꾸기와 공개 전까지 예전 순서
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { useFakePack } from './fake-pack';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio basics: buildable rule and gallery order', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage = '';
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'fan', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const category = `Bld${stamp}`;
  let project = ''; const photos: string[] = [];
  // 진짜처럼 읽히는 작은 패키지 (가짜 변환기로) — 상세 화면이 parts.json을 읽는다
  const pack = (key: string) => { execFileSync(process.env.LITOR_PACK_BIN!, ['in.ldr', '-o', join(storage, key)]); return key; };

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-studio-basics-')); process.env.STORAGE_DIR = storage; useFakePack(storage);
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['owner', 'fan'] as const) {
      const [u] = await db.insert(t.users).values({ email: `sb-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `SB ${name}`, handle: `sb-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [pr] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Crane ${stamp}`, slug: `sb-${stamp}`, category, kind: 'buildable', status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = pr!.id;
    for (let i = 0; i < 3; i++) {
      const key = `media/${who.owner.id}/sb-${stamp}-${i}.png`;
      mkdirSync(join(storage, `media/${who.owner.id}`), { recursive: true }); writeFileSync(join(storage, key), 'png');
      const [m] = await db.insert(t.media).values({ ownerId: who.owner.id, kind: 'image', storageKey: key, mime: 'image/png', bytes: 3 }).returning();
      photos.push(m!.id);
      await db.insert(t.projectMedia).values({ projectId: project, mediaId: m!.id, position: i });
      await db.insert(t.projectMediaPublished).values({ projectId: project, mediaId: m!.id, position: i });
    }
    await db.update(t.projects).set({ coverMediaId: photos[0], publishedCoverMediaId: photos[0] }).where(o.eq(t.projects.id, project));
  });

  const card = async () => (await load('explore', '/explore', {}, who.fan, { view: 'gallery', category })).data.items.find((x: { id: string }) => x.id === project);
  const inBuildable = async () => (await load('explore', '/explore', {}, who.fan, { view: 'gallery', category, buildable: '1' })).data.items.some((x: { id: string }) => x.id === project);
  const detail = async (as: Who) => (await load('project', `/projects/${project}`, { id: project }, as)).data.p;

  it('a project chosen as Buildable shows as a Showcase until it has a 3D parts list and instructions or steps', async () => {
    expect((await card()).kind).toBe('showcase');
    expect(await inBuildable()).toBe(false);
    expect(await detail(who.owner)).toMatchObject({ kind: 'buildable', shownKind: 'showcase', buildable: { parts: false, steps: false, instructions: false } });
    // 부품 목록이 있는 3D만으로는 아직 아니다
    const [rv] = await db.insert(t.revisions).values({ projectId: project, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'crane.ldr', status: 'ready', partCount: 120, packageKey: pack(`packages/sb-cur-${stamp}`),
      capabilities: { view3d: true, partSelection: true, poses: false, steps: false }, publishedAt: new Date() }).returning();
    await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, project));
    expect(await detail(who.fan)).toMatchObject({ shownKind: 'showcase', buildable: { parts: true, steps: false } });
    // 공개된 설명서 PDF가 있으면 Buildable
    const [pdf] = await db.insert(t.media).values({ ownerId: who.owner.id, kind: 'document', storageKey: `media/${who.owner.id}/sb-${stamp}.pdf`, mime: 'application/pdf', bytes: 3 }).returning();
    await db.update(t.projects).set({ instructionsMediaId: pdf!.id }).where(o.eq(t.projects.id, project));
    expect((await detail(who.owner)).buildable).toMatchObject({ instructions: false, draftInstructions: true }); // 아직 공개 안 함
    expect(await rpc('studio', 'publishProjectChanges', [project], who.owner)).toMatchObject({ data: { ok: true } });
    expect(await detail(who.fan)).toMatchObject({ shownKind: 'buildable', buildable: { instructions: true } });
    expect((await card()).kind).toBe('buildable');
    expect(await inBuildable()).toBe(true);
    // PDF가 없어도 모델에 조립 단계가 있으면 Buildable
    await db.update(t.projects).set({ instructionsMediaId: null, publishedInstructionsMediaId: null }).where(o.eq(t.projects.id, project));
    expect((await detail(who.fan)).shownKind).toBe('showcase');
    await db.update(t.revisions).set({ capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).where(o.eq(t.revisions.id, rv!.id));
    expect((await detail(who.fan)).shownKind).toBe('buildable');
    // 주인이 Showcase로 고르면 조건과 상관없이 Showcase
    await db.update(t.projects).set({ kind: 'showcase' }).where(o.eq(t.projects.id, project));
    expect((await card()).kind).toBe('showcase');
    await db.update(t.projects).set({ kind: 'buildable' }).where(o.eq(t.projects.id, project));
  });

  it('old conversions get their build-steps flag from the package manifest', async () => {
    const { backfillSteps } = await import('../../worker/src/sweep');
    const key = `packages/sb-${stamp}`;
    mkdirSync(join(storage, key), { recursive: true });
    writeFileSync(join(storage, key, 'manifest.json'), JSON.stringify({ capabilities: { steps: true } }));
    const [old] = await db.insert(t.revisions).values({ projectId: project, number: 2, source: 'web_upload', sourceFileKey: 'y', sourceFileName: 'old.ldr', status: 'ready', packageKey: key, partCount: 5,
      capabilities: { view3d: true, partSelection: true, poses: false } }).returning();
    const [lost] = await db.insert(t.revisions).values({ projectId: project, number: 3, source: 'web_upload', sourceFileKey: 'z', sourceFileName: 'gone.ldr', status: 'ready', packageKey: `packages/missing-${stamp}`, partCount: 5,
      capabilities: { view3d: true, partSelection: true, poses: false } }).returning();
    while (await backfillSteps(db)); // 다른 테스트가 남긴 것까지 다 채울 때까지
    const caps = async (id: string) => (await db.select({ c: t.revisions.capabilities }).from(t.revisions).where(o.eq(t.revisions.id, id)))[0]!.c;
    expect((await caps(old!.id))?.steps).toBe(true);
    expect((await caps(lost!.id))?.steps).toBe(false); // 패키지를 못 읽으면 없음으로 — 다시 보지 않는다
  });

  it('the gallery order can be changed, and visitors keep the old order until changes are published', async () => {
    const order = async (table: 'projectMedia' | 'projectMediaPublished') => (await db.select().from(t[table]).where(o.eq(t[table].projectId, project)).orderBy(t[table].position)).map((x) => x.mediaId);
    const next = [photos[2]!, photos[0]!, photos[1]!];
    expect((await rpc('studio', 'reorderProjectPhotos', [project, next], who.fan)).data?.ok).not.toBe(true); // 남의 프로젝트
    expect((await rpc('studio', 'reorderProjectPhotos', [project, [photos[0], photos[1]]], who.owner)).data).toMatchObject({ error: expect.stringContaining('changed') }); // 하나 빠짐
    expect((await rpc('studio', 'reorderProjectPhotos', [project, [photos[0], photos[0], photos[1]]], who.owner)).data).toMatchObject({ error: expect.any(String) }); // 겹침
    expect((await rpc('studio', 'reorderProjectPhotos', [project, next], who.owner)).data).toMatchObject({ ok: true });
    expect(await order('projectMedia')).toEqual(next);
    expect(await order('projectMediaPublished')).toEqual(photos); // 남에게는 아직 예전 순서
    const { mediaChanges } = await import('../src/lib/published-media');
    expect(await mediaChanges(project)).toMatchObject({ reordered: true, count: 1 });
    expect((await load('project', `/projects/${project}`, { id: project }, who.fan)).data.p.media.map((m: { id: string }) => m.id)).toEqual(photos);
    expect(await rpc('studio', 'publishProjectChanges', [project], who.owner)).toMatchObject({ data: { ok: true } });
    expect(await order('projectMediaPublished')).toEqual(next);
    expect(await mediaChanges(project)).toMatchObject({ reordered: false, count: 0 });
  });
});
