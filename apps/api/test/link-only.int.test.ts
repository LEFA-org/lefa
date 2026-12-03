// 링크 공개 (S1, lib/visibility): 공개했지만 unlisted인 프로젝트는 목록(피드 · Explore · 검색 · 태그 · 프로필 · 창작자 · 컬렉션 · "다른 작품" · sitemap)에
// 나오지 않고, 주소를 아는 사람(로그인 안 한 사람 · 남)은 그대로 연다 — 사진 · 모델 · 댓글까지. 숨김 · 정지 · 차단 규칙이 먼저고, 주인은 늘 다 본다 (lefa_test DB)
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { isListedProject } from '../src/lib/visibility';

describe('isListedProject', () => {
  it('only a published public project is listed', () => {
    expect(isListedProject('published', 'public')).toBe(true);
    for (const [s, v] of [['published', 'unlisted'], ['published', 'private'], ['draft', 'public'], ['private', 'public'], ['archived', 'public'], [null, null]] as const) expect(isListedProject(s, v)).toBe(false);
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('link-only projects', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire'); let v: typeof import('../src/lib/visibility');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const tag = `lnk${stamp}`;
  const who: Record<string, Who> = {};
  const proj: Record<string, string> = {}; const post: Record<string, string> = {}; const files: Record<string, string> = {};
  let revision = '';
  const nameOf = (id: string) => Object.entries(proj).find(([, x]) => x === id)?.[0];

  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers: h }); };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const person = async (name: string, extra: Partial<typeof import('@lefa/db').users.$inferInsert> = {}): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `${tag}-${name}@t.local`, passwordHash: 'x', ...extra }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Lnk ${name}`, handle: `${tag}-${name}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };
  const names = (items: { id: string }[]) => items.map((i) => nameOf(i.id)).filter(Boolean).sort();
  const seen = async (frag: ReturnType<typeof v.projectPublic>) =>
    names((await db.execute(o.sql`select pr.id from projects pr where pr.slug like ${tag + '%'} and ${frag}`)) as unknown as { id: string }[]);

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-lnk-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire'); v = await import('../src/lib/visibility');
    const { put } = await import('../src/lib/storage');
    who.owner = await person('owner'); who.stranger = await person('stranger'); who.blocked = await person('blocked'); who.hush = await person('hush');
    who.gone = await person('gone', { suspendedUntil: new Date(Date.now() + 86_400_000) });
    await db.insert(t.blocks).values({ blockerId: who.owner!.id, blockedId: who.blocked!.id });
    const mk = async (name: string, status: 'draft' | 'published', visibility: 'public' | 'unlisted', extra: Partial<typeof t.projects.$inferInsert> = {}, ownerId = who.owner!.id) => {
      const key = `media/${ownerId}/${randomUUID()}.jpg`; await put(key, Buffer.from(`jpeg ${name}`)); files[name] = key;
      const [m] = await db.insert(t.media).values({ ownerId, kind: 'image', storageKey: key, mime: 'image/jpeg', bytes: 10 }).returning();
      const [p] = await db.insert(t.projects).values({ ownerId, title: `${tag} ${name}`, slug: `${tag}-${name}`, status, visibility, tags: [`${tag}${name}`], permissions: t.DEFAULT_PERMISSIONS,
        coverMediaId: m!.id, publishedCoverMediaId: status === 'published' ? m!.id : null, publishedAt: status === 'published' ? new Date() : null, ...extra }).returning();
      proj[name] = p!.id;
    };
    // 이름 = 상태: public만 목록에 나온다. unlisted는 주소로만, draftu(공개 전에 링크 공개를 골라 둔 초안)는 주인만,
    // hiddenu · goneu는 숨김 · 정지가 먼저라 주인 말고는 아무도, lonely는 링크 공개 작품만 있는 사람(hush)의 것
    await mk('public', 'published', 'public'); await mk('unlisted', 'published', 'unlisted'); await mk('draftu', 'draft', 'unlisted');
    await mk('hiddenu', 'published', 'unlisted', { hiddenAt: new Date() }); await mk('goneu', 'published', 'unlisted', {}, who.gone!.id);
    await mk('lonely', 'published', 'unlisted', {}, who.hush!.id);
    const [rv] = await db.insert(t.revisions).values({ projectId: proj.unlisted!, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status: 'ready', publishedAt: new Date() }).returning();
    revision = rv!.id; // 공개된 적 있는 버전 (패키지 없이 — 접근 판단만 본다)
    for (const n of ['public', 'unlisted']) post[n] = (await db.insert(t.posts).values({ authorId: who.owner!.id, kind: 'progress', body: `${tag} post on ${n}`, visibility: 'public', projectId: proj[n] }).returning())[0]!.id;
  });

  it('the fragments: listed is public only, reachable adds link-only, hidden · suspended · draft lose to both', async () => {
    expect(await seen(v.projectListed())).toEqual(['public']);
    expect(await seen(v.projectPublic())).toEqual(['public']);
    expect(await seen(v.projectReachable())).toEqual(['lonely', 'public', 'unlisted']);
    expect(await seen(v.projectVisible(null))).toEqual(['lonely', 'public', 'unlisted']);
    expect(await seen(v.projectVisible(who.stranger!.id))).toEqual(['lonely', 'public', 'unlisted']);
    expect(await seen(v.projectVisible(who.blocked!.id))).toEqual(['lonely']); // 차단이 먼저
    expect(await seen(v.projectVisible(who.owner!.id))).toEqual(['draftu', 'hiddenu', 'lonely', 'public', 'unlisted']);
    expect(await seen(v.projectListedFor(who.stranger!.id))).toEqual(['public']);
    expect(await seen(v.projectListedFor(who.owner!.id))).toEqual(['draftu', 'hiddenu', 'public', 'unlisted']); // 주인은 자기 목록에서 다 본다
    expect(await seen(v.projectListedFor(who.hush!.id))).toEqual(['lonely', 'public']);
  });

  it('Explore, search, the quick search, tags and categories leave link-only work out — for everyone, the owner too', async () => {
    for (const as of [null, who.stranger!, who.owner!]) {
      const g = await load('explore', '/explore', {}, as, { view: 'gallery', sort: 'recent' });
      expect(names(g.data.items)).toEqual(['public']);
      const s = await load('search', '/search', {}, as, { q: tag, tab: 'projects' });
      expect(names(s.data.projects.items)).toEqual(['public']);
      expect(s.data.counts.projects).toBe(1);
      const quick = await (await web(`/api/search?q=${tag}`, as)).json() as { projects: { id: string }[]; tags: string[] };
      expect(names(quick.projects)).toEqual(['public']);
      expect(quick.tags).toEqual([`${tag}public`]);
    }
  });

  it('the profile lists link-only work only to its owner, and Creators skips someone with only link-only work', async () => {
    const mine = async (as: Who | null) => names((await load('profile', '/u/x', { handle: `${tag}-owner` }, as)).data.projects.items);
    expect(await mine(null)).toEqual(['public']);
    expect(await mine(who.stranger!)).toEqual(['public']);
    expect(await mine(who.owner!)).toEqual(['draftu', 'hiddenu', 'public', 'unlisted']);
    expect(names((await load('profile', '/u/x', { handle: `${tag}-hush` }, who.stranger!)).data.projects.items)).toEqual([]);
    const people = (await load('creators', '/creators', {}, null, { q: tag })).data.list as { handle: string }[];
    expect(people.map((p) => p.handle)).toEqual([`${tag}-owner`]);
  });

  it('a post on a link-only project keeps the post but hides the project card, and "more from" skips it', async () => {
    for (const as of [null, who.stranger!, who.owner!]) {
      const onUnlisted = await load('post', `/posts/${post.unlisted}`, { id: post.unlisted! }, as);
      expect(onUnlisted.data.p.project).toBeNull();
      const onPublic = await load('post', `/posts/${post.public}`, { id: post.public! }, as);
      expect(onPublic.data.p.project?.id).toBe(proj.public);
      if (as !== who.owner) expect(names(onPublic.data.more)).toEqual([]); // 이 글의 프로젝트(public)는 빠지고, unlisted는 목록에 없다
    }
    expect(names((await load('post', `/posts/${post.public}`, { id: post.public! }, who.owner!)).data.more).sort()).toEqual(['draftu', 'hiddenu', 'unlisted']); // 주인에게는 자기 것
    const feed = await load('explore', '/explore', {}, null, { tab: 'trending' });
    const card = (feed.data.posts as { id: string; project: unknown }[]).find((x) => x.id === post.unlisted);
    if (card) expect(card.project).toBeNull();
  });

  it('a public collection shows only listed work, and its count matches', async () => {
    const c = (await rpc('collections', 'createCollection', [{ name: `${tag} picks`, visibility: 'public' }, proj.public], who.stranger!)).data.id as string;
    await rpc('collections', 'setProjectCollections', [proj.unlisted, [c]], who.stranger!);
    expect((await db.select().from(t.collectionItems).where(o.eq(t.collectionItems.collectionId, c))).length).toBe(2);
    const view = (await load('collection', `/collections/${c}`, { id: c }, null)).data;
    expect(names(view.c.items)).toEqual(['public']);
    const summary = (await load('profile', '/u/x', { handle: `${tag}-stranger` }, null)).data.collections as { id: string; count: number }[];
    expect(summary.find((x) => x.id === c)?.count).toBe(1);
  });

  it('the direct address opens link-only work for anyone, unless hidden, suspended, blocked or a draft', async () => {
    const page = (name: string, as: Who | null) => load('project', `/projects/${proj[name]}`, { id: proj[name]! }, as);
    for (const as of [null, who.stranger!]) {
      const d = (await page('unlisted', as)).data;
      expect(d.p.id).toBe(proj.unlisted);
      expect(d.p).toMatchObject({ visibility: 'unlisted', listed: false });
      for (const n of ['draftu', 'hiddenu', 'goneu']) expect(await page(n, as)).toMatchObject({ notFound: true });
    }
    expect((await page('public', null)).data.p).toMatchObject({ visibility: 'public', listed: true });
    expect(await page('unlisted', who.blocked!)).toMatchObject({ notFound: true });
    for (const n of ['unlisted', 'draftu', 'hiddenu']) expect((await page(n, who.owner!)).data?.p.id).toBe(proj[n]);
    // 사진 파일 · 3D 패키지 접근 · 댓글
    expect((await web(`/files/${files.unlisted}`, null)).status).toBe(200);
    for (const n of ['draftu', 'hiddenu', 'goneu']) expect((await web(`/files/${files[n]}`, null)).status).toBe(404);
    const priv = await web(`/files/${files.draftu}`, who.owner!);
    expect(priv.status).toBe(200); expect(priv.headers.get('x-robots-tag')).toBe('noindex');
    const { revisionAccess } = await import('../src/lib/queries/revisions');
    expect((await revisionAccess(null, revision))?.canView).toBe(true); // 모델도
    expect((await revisionAccess(who.stranger!.id, revision))?.canParts).toBe(true);
    const { visibleTarget } = await import('../src/lib/access');
    expect(await visibleTarget(who.stranger!.id, 'project', proj.unlisted!)).not.toBeNull();
    expect(await visibleTarget(who.blocked!.id, 'project', proj.unlisted!)).toBeNull();
    const { publicTargetOwner } = await import('../src/lib/analytics-events');
    expect(await publicTargetOwner('project', proj.unlisted!)).toBe(who.owner!.id);
    expect(await publicTargetOwner('project', proj.hiddenu!)).toBeNull();
  });

  it('someone who saved a link-only project still finds it in their Library', async () => {
    expect((await rpc('social', 'toggleSave', ['project', proj.unlisted], who.hush!)).data).toMatchObject({ on: true });
    const lib = (await load('library', '/library', {}, who.hush!)).data;
    expect(names(lib.projects)).toContain('unlisted');
    expect(lib.counts.projects).toBe(names(lib.projects).length);
  });

  it('the sitemap lists listed projects, public profiles and static pages only; robots.txt points to it', async () => {
    const res = await web('/sitemap.xml', null, { headers: { 'x-forwarded-host': 'lefa.example', 'x-forwarded-proto': 'https' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/xml');
    const xml = await res.text();
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(`<loc>https://lefa.example/projects/${proj.public}</loc>`);
    for (const n of ['unlisted', 'draftu', 'hiddenu', 'goneu', 'lonely']) expect(xml).not.toContain(proj[n]!);
    expect(xml).toContain(`<loc>https://lefa.example/@${tag}-owner</loc>`);
    for (const n of ['hush', 'gone', 'stranger']) expect(xml).not.toContain(`/@${tag}-${n}<`);
    for (const p of ['/', '/explore', '/creators', '/about', '/terms', '/privacy']) expect(xml).toContain(`<loc>https://lefa.example${p}</loc>`);
    const robots = await web('/robots.txt', null, { headers: { 'x-forwarded-host': 'lefa.example', 'x-forwarded-proto': 'https' } });
    expect(robots.headers.get('content-type')).toContain('text/plain');
    const txt = await robots.text();
    expect(txt).toContain('User-agent: *');
    expect(txt).toContain('Sitemap: https://lefa.example/sitemap.xml');
    for (const p of ['/studio', '/settings', '/library', '/api/']) expect(txt).toContain(`Disallow: ${p}`);
    expect(txt).not.toMatch(/Disallow: \/projects/);
  });

  it('the owner switches between public and link-only; publishing keeps the choice, bulk publish passes public, and work_published is recorded once', async () => {
    const id = proj.draftu!;
    expect((await rpc('studio', 'setProjectVisibility', [id, 'secret'], who.owner!)).data).toMatchObject({ error: expect.any(String) });
    expect((await rpc('studio', 'setProjectVisibility', [id, 'public'], who.stranger!)).data).toMatchObject({ error: 'Project not found.' });
    expect((await rpc('studio', 'setProjectStatus', [id, 'published', true], who.owner!)).data).toMatchObject({ ok: true });
    const row = async () => (await db.select({ status: t.projects.status, visibility: t.projects.visibility }).from(t.projects).where(o.eq(t.projects.id, id)))[0];
    expect(await row()).toEqual({ status: 'published', visibility: 'unlisted' }); // 골라 둔 링크 공개 그대로
    const events = async () => (await db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.kind, 'work_published'), o.eq(t.analyticsEvents.targetId, id))));
    expect((await events()).map((e) => e.detail)).toEqual(['unlisted']);
    expect(await seen(v.projectReachable())).toContain('draftu');
    expect((await rpc('studio', 'setProjectVisibility', [id, 'public'], who.owner!)).data).toMatchObject({ ok: true, message: 'Now public' });
    expect(await seen(v.projectPublic())).toEqual(['draftu', 'public']);
    expect((await rpc('studio', 'setProjectVisibility', [id, 'unlisted'], who.owner!)).data).toMatchObject({ ok: true, message: 'Now link-only' });
    expect(await seen(v.projectPublic())).toEqual(['public']);
    // 내렸다가 한 번에 공개(Studio의 Publish selected)는 public으로
    await rpc('studio', 'setProjectStatus', [id, 'draft'], who.owner!);
    expect((await rpc('studio', 'setProjectStatus', [id, 'published', false, 'public'], who.owner!)).data).toMatchObject({ ok: true });
    expect(await row()).toEqual({ status: 'published', visibility: 'public' });
    expect((await rpc('studio', 'setProjectStatus', [id, 'published', false, 'private'], who.owner!)).data).toMatchObject({ error: expect.any(String) });
    expect((await events()).length).toBe(2); // 공개로 바뀔 때마다 한 번 (이미 공개면 남기지 않는다)
  });
});
