// 06-22 · 06-23: 링크 저장(주인 · 중복 · 한도 · 내부망 거절) · 링크로 새 초안 · 가입 직후 안내 (lefa_test DB)
import { beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'Alex Rivera', avatarKey: null, role: 'member' } : null) }));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('project links and the welcome hint', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let studio: typeof import('../src/actions/studio'); let imports: typeof import('../src/actions/imports'); let settings: typeof import('../src/actions/settings');
  let hints: typeof import('../src/lib/hints'); let links: typeof import('../src/lib/links'); let queries: typeof import('../src/lib/queries/imports');
  let me = '', other = ''; let n = 0;

  const user = async (name: string) => {
    const [u] = await db.insert(t.users).values({ email: `links-${name}-${Date.now()}-${++n}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: name });
    return u!.id;
  };
  const project = async (ownerId: string) => (await db.insert(t.projects).values({ ownerId, slug: `links-${++n}`, title: 'Steampunk Elephant', status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!;
  const linksOf = (projectId: string) => db.select().from(t.projectSources).where(o.eq(t.projectSources.projectId, projectId)).orderBy(t.projectSources.createdAt);

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    studio = await import('../src/actions/studio'); imports = await import('../src/actions/imports'); settings = await import('../src/actions/settings');
    hints = await import('../src/lib/hints'); links = await import('../src/lib/links'); queries = await import('../src/lib/queries/imports');
    // 테스트는 밖으로 나가지 않는다: 이름 풀기가 늘 실패 → 제목 없이 저장
    links.linkTesting.resolve = async () => { throw new Error('offline'); };
    me = await user('Alex Rivera'); other = await user('Someone');
    viewer.id = me;
  });

  it('adds a video and a link to my project, normalised, and lists them for the page', async () => {
    const p = await project(me);
    expect(await studio.addProjectLink(p.id, 'https://youtu.be/dQw4w9WgXcQ?si=share')).toEqual({ ok: true, message: 'Video added' });
    expect(await studio.addProjectLink(p.id, 'instagram.com/p/C1a2b3d4/?igsh=1')).toEqual({ ok: true, message: 'Link added' });
    const rows = await linksOf(p.id);
    expect(rows.map((r) => [r.provider, r.url, r.embed])).toEqual([
      ['url', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', { kind: 'youtube', id: 'dQw4w9WgXcQ' }],
      ['instagram', 'https://www.instagram.com/p/C1a2b3d4/', null],
    ]);
    const shown = await queries.sourcesFor(p.id);
    expect(shown[0]).toMatchObject({ provider: 'url', embed: { kind: 'youtube' }, title: '' });
    // 같은 영상을 다른 모양으로 다시 붙여도 하나
    expect(await studio.addProjectLink(p.id, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=youtu.be')).toEqual({ error: 'This link is already on the project.' });
    expect(await linksOf(p.id)).toHaveLength(2);
  });

  it('refuses private addresses, other people’s projects and more than 20 links', async () => {
    const p = await project(me);
    expect(await studio.addProjectLink(p.id, 'http://169.254.169.254/latest/meta-data/')).toEqual({ error: links.BLOCKED });
    expect(await studio.addProjectLink(p.id, 'javascript:alert(1)')).toEqual({ error: 'That doesn’t look like a web link. Paste the full address, starting with http:// or https://.' });
    const theirs = await project(other);
    expect(await studio.addProjectLink(theirs.id, 'https://blog.example.com/a')).toEqual({ error: 'Project not found.' });
    for (let i = 0; i < 20; i++) await db.insert(t.projectSources).values({ projectId: p.id, provider: 'url', url: `https://blog.example.com/${i}` });
    expect(await studio.addProjectLink(p.id, 'https://blog.example.com/one-more')).toEqual({ error: 'A project can have up to 20 links.' });
    // 지우기도 내 작품에서만
    const [first] = await linksOf(p.id);
    viewer.id = other;
    try { expect(await studio.removeProjectLink(p.id, first!.id)).toEqual({ error: 'Project not found.' }); } finally { viewer.id = me; }
    expect(await studio.removeProjectLink(p.id, first!.id)).toMatchObject({ ok: true });
    expect(await linksOf(p.id)).toHaveLength(19);
  });

  it('starts a new draft from a link, or adds to one of my projects — never someone else’s', async () => {
    const r = await imports.importLink('https://www.rebrickable.com/mocs/MOC-152341/brickfox/steampunk-elephant/', null);
    expect(r).toMatchObject({ ok: true });
    const [draft] = await db.select().from(t.projects).where(o.eq(t.projects.id, r!.id!));
    expect(draft).toMatchObject({ ownerId: me, status: 'draft', title: 'rebrickable.com/mocs/MOC-152341/brickfox/steampunk-elephant' });
    expect((await linksOf(draft!.id)).map((x) => x.provider)).toEqual(['rebrickable']);
    // 사진은 하나도 복제하지 않았다
    expect(await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, draft!.id))).toHaveLength(0);

    const mine = await project(me);
    expect(await imports.importLink('https://vimeo.com/76979871', mine.id)).toMatchObject({ ok: true, id: mine.id });
    const theirs = await project(other);
    expect(await imports.importLink('https://vimeo.com/76979871', theirs.id)).toEqual({ error: 'Pick one of your projects to add to.' });
    expect(await linksOf(theirs.id)).toHaveLength(0);
  });

  it('does not leave an empty draft behind when the link can’t be added', async () => {
    const before = (await db.select().from(t.projects).where(o.eq(t.projects.ownerId, me))).length;
    expect(await imports.importLink('http://10.0.0.8/', null)).toEqual({ error: links.BLOCKED });
    expect((await db.select().from(t.projects).where(o.eq(t.projects.ownerId, me))).length).toBe(before);
  });

  it('previews a link without saving anything', async () => {
    expect(await imports.previewLink('youtu.be/dQw4w9WgXcQ')).toEqual({ link: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', site: 'YouTube', title: '', video: true } });
    expect(await imports.previewLink('http://[::1]:3000/')).toEqual({ error: links.BLOCKED });
  });

  it('shows the welcome hint to a new account without projects until it is dismissed', async () => {
    const fresh = await user('Fresh');
    expect(await hints.showWelcomeImport(fresh)).toBe(true);
    viewer.id = fresh;
    try {
      expect(await settings.dismissHint('something-else')).toEqual({ error: 'Unknown hint.' });
      expect(await settings.dismissHint('welcome_import')).toEqual({ ok: true });
      await settings.dismissHint('welcome_import'); // 두 번 눌러도 하나
    } finally { viewer.id = me; }
    expect(await hints.showWelcomeImport(fresh)).toBe(false);
    expect((await db.select({ h: t.users.dismissedHints }).from(t.users).where(o.eq(t.users.id, fresh)))[0]!.h).toEqual(['welcome_import']);
    // 작품이 있거나 오래된 계정에는 보이지 않는다
    const builder = await user('Builder'); await project(builder);
    expect(await hints.showWelcomeImport(builder)).toBe(false);
    const old = await user('Old'); await db.update(t.users).set({ createdAt: new Date(Date.now() - 30 * 86_400_000) }).where(o.eq(t.users.id, old));
    expect(await hints.showWelcomeImport(old)).toBe(false);
  });
});
