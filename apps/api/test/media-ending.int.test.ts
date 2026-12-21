// 엔딩 카드의 작품 페이지 주소 (영상 연출 3.5, 통합 — lefa_test DB, 실제 웹 경로): 프로젝트 로더(Quick · 편집기 · 내보내기)는 모델 뒤의 작품이
// 목록에 나오는 공개일 때만 주소를 넣는다. 비공개 · 링크 공개 · 초안 · 숨김 · 샘플 · 남의 작품 · 모델 없음은 없다. 주소는 저장하지 않는다 (지어낸 주소를 저장해도 남지 않는다).
// 주인만 — 남은 404 그대로. 주소는 짧은 주소 <호스트>/r/<slug> (ML-106 — test/short-links.int.test.ts)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluate, type ProjectSnapshot } from '../src/lib/media-scene';
import { setBuildFirst } from '../src/lib/media-scene/visual-build';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('ending card: the public work address', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = ''; let otherRevision = '';
  // 웹 서버(Vite · server.mjs)가 알려 주는 호스트 — 공유 카드와 같은 규칙 (APP_URL이 있으면 그것)
  const host = () => new URL(process.env.APP_URL || 'http://lefa.test:3000').host;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 29) % 200}`); headers.set('x-forwarded-host', 'lefa.test:3000');
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, id: string, as: Who | null, page = 'quick') =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/${page}` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const create = async (template?: string) => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 10, title: 'Ending', ...(template ? { template } : {}) }], who.a)) as { id: string };
  const quickLink = async (id: string) => ((await load('studio-media-project-quick', id, who.a)).data.snapshot as ProjectSnapshot).work.link;
  const setWork = (patch: Record<string, unknown>) => db.update(t.projects).set(patch).where(o.eq(t.projects.id, workId));
  /** 이 작품의 짧은 주소 (처음 불러올 때 만든 줄) */
  const address = async () => `${host()}/r/${(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.workId, workId)))[0]!.slug}`;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-ending-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `ending-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Ending ${name}`, handle: `ending_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const work = async (owner: Who, slug: string) => {
      const [p] = await db.insert(t.projects).values({ ownerId: owner.id, title: `Ending ${slug}`, slug, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
      const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
        packageKey: `packages/${p!.id}/1`, partCount: 42, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
      await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      return { id: p!.id, revision: r!.id };
    };
    workId = (await work(who.a, `ending-a-${stamp}`)).id;
    otherRevision = (await work(who.b, `ending-b-${stamp}`)).revision;
  });

  it('Quick Create, the editor and the export page load the address of a public work, and the ending shows it', async () => {
    const { id } = await create();
    const link = await quickLink(id);
    const want = await address();
    expect(link).toBe(want);
    expect(want).toMatch(/\/r\/[a-z2-9]{6,7}$/);
    expect((await load('studio-media-project-edit', id, who.a, 'edit')).data.snapshot.work.link).toBe(want);
    const ex = (await load('studio-media-project-export', id, who.a, 'export')).data;
    expect(ex.snapshot.work.link).toBe(want);
    // 평가한 마지막 프레임: 작품 이름 · 만든 이 · 주소 줄
    const s = ex.snapshot as ProjectSnapshot;
    const texts = evaluate(s, s.durationFrames - 1, { models: {} })!.overlays.filter((x) => x.kind === 'text').map((x) => x.text);
    expect(texts).toEqual(expect.arrayContaining([`Ending ending-a-${stamp}`, 'by Ending a', `View on Lefa\n${want}`]));
    // 남의 프로젝트는 그대로 404
    expect((await load('studio-media-project-quick', id, who.b)).notFound).toBe(true);
    expect((await load('studio-media-project-export', id, who.b, 'export')).notFound).toBe(true);
  });

  it('the address is never stored: a made-up one is dropped on save and the real one comes back on load', async () => {
    const { id } = await create();
    const s = (await load('studio-media-project-quick', id, who.a)).data.snapshot as ProjectSnapshot;
    const fake = { ...s, work: { ...s.work, link: 'evil.example/projects/x' } };
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, fake, 1], who.a)).toEqual({ ok: true, revision: 2 });
    const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id));
    expect('link' in (row!.snapshot as ProjectSnapshot).work).toBe(false);
    expect(await quickLink(id)).toBe(await address());
    // 남은 저장할 수 없다 (그대로)
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, fake, 2], who.b)).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('no address unless the work is listed and public: unlisted, private, draft and hidden works show nothing', async () => {
    const { id } = await create();
    try {
      for (const patch of [{ visibility: 'unlisted' }, { visibility: 'private' }, { status: 'draft' }, { hiddenAt: new Date() }]) {
        await setWork({ status: 'published', visibility: 'public', hiddenAt: null, ...patch });
        expect(await quickLink(id), JSON.stringify(patch)).toBeUndefined();
      }
    } finally { await setWork({ status: 'published', visibility: 'public', hiddenAt: null }); }
    expect(await quickLink(id)).toBe(await address());
  });

  it('no address for a sample model, someone else’s work or a project without a 3D model and without a linked work', async () => {
    const { id } = await create();
    const model = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id))).find((x) => x.kind === 'model')!;
    await db.update(t.mediaProjectAssets).set({ meta: { ...(model.meta as object), sample: true } }).where(o.eq(t.mediaProjectAssets.id, model.id));
    expect(await quickLink(id)).toBeUndefined();
    await db.update(t.mediaProjectAssets).set({ meta: model.meta, revisionId: otherRevision }).where(o.eq(t.mediaProjectAssets.id, model.id));
    expect(await quickLink(id)).toBeUndefined();
    // 모델 파일이 없는 프로젝트: 이어 둔 내 작품이 공개이면 그 주소 (실물 창작자 P3 — Technique의 Full instructions). 이어 둔 작품이 없으면 주소 없음
    await db.delete(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.id, model.id));
    expect(await quickLink(id)).toMatch(/\/r\/|\/projects\//);
    await setWork({ visibility: 'private' }); // 이어 둔 작품이 비공개이면 주소 없음
    expect(await quickLink(id)).toBeUndefined();
    await setWork({ visibility: 'public' });
    await db.update(t.mediaProjects).set({ workId: null }).where(o.eq(t.mediaProjects.id, id));
    expect(await quickLink(id)).toBeUndefined();
  });

  it('the “Build the model first” choice is saved in the project (data download carries it, the address is not in it) and account deletion removes the project', async () => {
    const { id } = await create('cinematic_reveal'); // 조립 스위치가 있는 템플릿 (모델 프로젝트의 기본 Cinematic Assembly는 조립이 늘 켜져 있어 스위치가 없다)
    const s = (await load('studio-media-project-quick', id, who.a)).data.snapshot as ProjectSnapshot;
    const r = setBuildFirst(s, true); if (!r.ok) throw new Error(r.reason);
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, r.snapshot, 1], who.a)).toEqual({ ok: true, revision: 2 });
    expect((await load('studio-media-project-quick', id, who.a)).data.snapshot.direction).toMatchObject({ buildFirst: true });
    const ex = await import('../src/lib/data-export'); const storage = await import('../src/lib/storage');
    const req = await ex.requestExport(who.a.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.a.id}/${req.id}.zip`))));
    const mine = JSON.parse(strFromU8(files['lefa-data.json']!)).mediaProjects.find((x: { id: string }) => x.id === id);
    expect(mine.snapshot.direction.buildFirst).toBe(true);
    expect('link' in mine.snapshot.work).toBe(false);
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.a.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id))).toHaveLength(0);
  });
});
