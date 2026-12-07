// 짧은 주소 /r/<slug> (ML-106, 통합 — lefa_test DB, 실제 웹 경로): 작품 주인이 자기 Media Lab 프로젝트를 열 때만 만든다 (목록에 나오는 공개 작품일 때만, 작품 하나에 하나,
// 함께 와도 하나). /r/<slug>는 지금 목록에 나오는 공개 작품일 때만 작품 화면으로 보내고, 아니면 없는 slug와 똑같이 404. 작품을 지우면 함께 지워진다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectSnapshot } from '../src/lib/media-scene';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('short links for the video ending', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let sl: typeof import('../src/lib/short-links');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const host = () => new URL(process.env.APP_URL || 'http://lefa.test:3000').host;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 31) % 200}`); headers.set('x-forwarded-host', 'lefa.test:3000');
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, params: Record<string, string>, path: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const open = (slug: string, as: Who | null = null) => load('short-link', { slug }, `/r/${slug}`, as);
  const quickLink = async (id: string, as: Who = who.a) => ((await load('studio-media-project-quick', { id }, `/studio/media/projects/${id}/quick`, as)).data.snapshot as ProjectSnapshot).work.link;
  const rows = (workId: string) => db.select().from(t.shortLinks).where(o.eq(t.shortLinks.workId, workId));

  /** 이 사람의 작품 하나 (공개 · 목록) + 그 작품으로 만든 Media Lab 프로젝트 */
  const work = async (owner: Who, name: string) => {
    const [p] = await db.insert(t.projects).values({ ownerId: owner.id, title: `Short ${name}`, slug: `short-${name}-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 42, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    return { id: p!.id, revision: r!.id };
  };
  const mediaProject = async (owner: Who, workId: string) =>
    ((await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Short' }], owner)) as { id: string }).id;
  const setWork = (id: string, patch: Record<string, unknown>) => db.update(t.projects).set(patch).where(o.eq(t.projects.id, id));
  const slugOf = (link: string | null | undefined) => { const m = new RegExp(`^${host().replace(/\./g, '\\.')}/r/([a-z2-9]{6,7})$`).exec(link ?? ''); expect(m, `not a short address: ${link}`).not.toBeNull(); return m![1]!; };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-short-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); sl = await import('../src/lib/short-links');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `short-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Short ${name}`, handle: `short_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('the owner opening the project gets <host>/r/<slug>; loading again, the editor and the export page reuse the same one row', async () => {
    const w = await work(who.a, 'one');
    const id = await mediaProject(who.a, w.id);
    const slug = slugOf(await quickLink(id));
    expect(await quickLink(id)).toBe(`${host()}/r/${slug}`);
    expect((await load('studio-media-project-edit', { id }, `/studio/media/projects/${id}/edit`, who.a)).data.snapshot.work.link).toBe(`${host()}/r/${slug}`);
    expect((await load('studio-media-project-export', { id }, `/studio/media/projects/${id}/export`, who.a)).data.snapshot.work.link).toBe(`${host()}/r/${slug}`);
    // 같은 작품의 두 번째 Media Lab 프로젝트도 같은 slug
    expect(await quickLink(await mediaProject(who.a, w.id))).toBe(`${host()}/r/${slug}`);
    expect(await rows(w.id)).toEqual([expect.objectContaining({ slug, workId: w.id, ownerId: who.a.id })]);
    // 보낸다: 302 자리 (웹이 받는 봉투) — 로그인 없이도
    expect(await open(slug)).toEqual({ redirect: `/projects/${w.id}` });
    expect(await open(slug.toUpperCase())).toEqual({ redirect: `/projects/${w.id}` });
    // 저장한 스냅샷에는 주소가 없다
    const s = (await load('studio-media-project-quick', { id }, `/studio/media/projects/${id}/quick`, who.a)).data.snapshot as ProjectSnapshot;
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, 1], who.a)).toEqual({ ok: true, revision: 2 });
    const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id));
    expect('link' in (row!.snapshot as ProjectSnapshot).work).toBe(false);
  });

  it('get-or-create is idempotent when two calls race: one row, one slug', async () => {
    const w = await work(who.a, 'race');
    const got = await Promise.all([sl.ensureShortLink(w.id, who.a.id), sl.ensureShortLink(w.id, who.a.id), sl.ensureShortLink(w.id, who.a.id)]);
    expect(new Set(got).size).toBe(1);
    expect(await rows(w.id)).toHaveLength(1);
    // 두 프로젝트를 함께 열어도
    const w2 = await work(who.a, 'race2');
    const [p1, p2] = [await mediaProject(who.a, w2.id), await mediaProject(who.a, w2.id)];
    const [l1, l2] = await Promise.all([quickLink(p1), quickLink(p2)]);
    expect(l1).toBe(l2);
    expect(await rows(w2.id)).toHaveLength(1);
  });

  it('a slug that is taken is drawn again', async () => {
    const [w1, w2] = [await work(who.a, 'taken1'), await work(who.a, 'taken2')];
    const taken = await sl.ensureShortLink(w1.id, who.a.id);
    const fresh = sl.newSlug(7); const draws = [taken!, fresh]; let n = 0;
    expect(await sl.ensureShortLink(w2.id, who.a.id, db, () => { n++; return draws.shift() ?? sl.newSlug(7); })).toBe(fresh);
    expect(n).toBe(2);
    expect((await rows(w2.id)).map((r) => r.slug)).toEqual([fresh]);
  });

  it('only the owner creates a link: someone else gets a 404 and a project over someone else’s work has no line and no row', async () => {
    const w = await work(who.a, 'mine');
    const id = await mediaProject(who.a, w.id);
    expect((await load('studio-media-project-quick', { id }, `/studio/media/projects/${id}/quick`, who.b)).notFound).toBe(true);
    // b의 프로젝트가 a의 작품 버전을 가리켜도 (지어낸 경우) 주소 줄도 줄(행)도 없다
    const bw = await work(who.b, 'theirs');
    const bid = await mediaProject(who.b, bw.id);
    const model = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, bid))).find((x) => x.kind === 'model')!;
    await db.update(t.mediaProjectAssets).set({ revisionId: w.revision }).where(o.eq(t.mediaProjectAssets.id, model.id));
    expect(await quickLink(bid, who.b)).toBeUndefined();
    expect(await rows(w.id)).toHaveLength(0);
    // 공개 화면은 만들지 않는다: 작품 화면을 열어도 줄이 없다
    await load('project', { id: w.id }, `/projects/${w.id}`, null);
    await load('project', { id: w.id }, `/projects/${w.id}`, who.b);
    expect(await rows(w.id)).toHaveLength(0);
  });

  it('no row and no line for unlisted, private, draft, hidden and sample works', async () => {
    for (const [name, patch] of [['unlisted', { visibility: 'unlisted' }], ['private', { visibility: 'private' }], ['draft', { status: 'draft' }], ['hidden', { hiddenAt: new Date() }]] as const) {
      const w = await work(who.a, name);
      const id = await mediaProject(who.a, w.id);
      await setWork(w.id, patch);
      expect(await quickLink(id), name).toBeUndefined();
      expect(await rows(w.id), name).toHaveLength(0);
    }
    const w = await work(who.a, 'sample');
    const id = await mediaProject(who.a, w.id);
    const model = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id))).find((x) => x.kind === 'model')!;
    await db.update(t.mediaProjectAssets).set({ meta: { ...(model.meta as object), sample: true } }).where(o.eq(t.mediaProjectAssets.id, model.id));
    expect(await quickLink(id)).toBeUndefined();
    expect(await rows(w.id)).toHaveLength(0);
  });

  it('/r/<slug> is a 404 like an unknown slug unless the work is listed and public now; republishing brings the same slug back', async () => {
    const w = await work(who.a, 'flip');
    const id = await mediaProject(who.a, w.id);
    const slug = slugOf(await quickLink(id));
    const unknown = await open('zzzzzz'); const malformed = await open('../x');
    expect(unknown).toEqual({ notFound: true }); expect(malformed).toEqual({ notFound: true });
    for (const patch of [{ visibility: 'private' }, { visibility: 'unlisted' }, { status: 'draft' }, { hiddenAt: new Date() }] as const) {
      await setWork(w.id, { status: 'published', visibility: 'public', hiddenAt: null, ...patch });
      expect(await open(slug), JSON.stringify(patch)).toEqual(unknown);
      expect(await open(slug, who.a), `${JSON.stringify(patch)} as the owner`).toEqual(unknown);
      expect(await quickLink(id), JSON.stringify(patch)).toBeUndefined();
    }
    // 주인이 정지되면
    await setWork(w.id, { status: 'published', visibility: 'public', hiddenAt: null });
    await db.update(t.users).set({ suspendedUntil: new Date(Date.now() + 86_400_000) }).where(o.eq(t.users.id, who.a.id));
    try { expect(await open(slug)).toEqual(unknown); } finally { await db.update(t.users).set({ suspendedUntil: null }).where(o.eq(t.users.id, who.a.id)); }
    // 다시 공개: 같은 slug, 같은 한 줄
    expect(await quickLink(id)).toBe(`${host()}/r/${slug}`);
    expect(await open(slug)).toEqual({ redirect: `/projects/${w.id}` });
    expect(await rows(w.id)).toHaveLength(1);
  });

  it('deleting the work deletes its short link', async () => {
    const w = await work(who.a, 'gone');
    const id = await mediaProject(who.a, w.id);
    const slug = slugOf(await quickLink(id));
    await db.delete(t.projects).where(o.eq(t.projects.id, w.id));
    expect(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.slug, slug))).toHaveLength(0);
    expect(await open(slug)).toEqual({ notFound: true });
  });

  it('robots.txt keeps search engines out of /r/', async () => {
    const txt = await (await web('/robots.txt', null)).text();
    expect(txt).toContain('Disallow: /r/');
  });
});
