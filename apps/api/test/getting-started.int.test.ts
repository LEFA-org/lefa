// Studio 시작하기: 다섯 단계의 진행은 실제 데이터로 계산하고, 닫은 안내는 users.dismissed_hints에 남고, 예시 프로젝트는 세지 않는다 (lefa_test DB)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null) }));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('getting started', () => {
  let gs: typeof import('../src/lib/getting-started'); let hints: typeof import('../src/lib/hints'); let studio: typeof import('../src/actions/studio');
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let me = ''; let n = 0;
  const step = (g: Awaited<ReturnType<typeof gs.gettingStarted>>, k: string) => g.steps.find((s) => s.key === k)!;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-gs-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    gs = await import('../src/lib/getting-started'); hints = await import('../src/lib/hints'); studio = await import('../src/actions/studio');
    const [u] = await db.insert(t.users).values({ email: `gs-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Starter' }); me = u!.id; viewer.id = me;
  });

  const project = async (over: Partial<typeof t.projects.$inferInsert> = {}) => (await db.insert(t.projects).values({ ownerId: me, slug: `gs-${++n}-${Date.now()}`, title: 'P', description: '', category: 'Castle', tags: [], status: 'draft', kind: 'showcase', permissions: t.DEFAULT_PERMISSIONS, ...over }).returning())[0]!;

  it('starts empty: nothing done, the card shows, the dashboard counts are folded away', async () => {
    const g = await gs.gettingStarted(me);
    expect(g).toMatchObject({ done: 0, total: 5, show: true, complete: false, newbie: true, tourSeen: false, projectId: null, sampleId: null });
  });

  it('follows the real data, one step at a time', async () => {
    const p = await project();
    let g = await gs.gettingStarted(me);
    expect(step(g, 'project').done).toBe(true); expect(g.projectId).toBe(p.id); expect(step(g, 'photos').done).toBe(false);

    const [m] = await db.insert(t.media).values({ ownerId: me, kind: 'image', storageKey: `media/${me}/gs-${n}.png`, mime: 'image/png', bytes: 1 }).returning();
    await db.insert(t.projectMedia).values({ projectId: p.id, mediaId: m!.id, position: 0 });
    g = await gs.gettingStarted(me); expect(step(g, 'photos').done).toBe(true); expect(step(g, 'model').done).toBe(false);

    await db.insert(t.revisions).values({ projectId: p.id, number: 1, source: 'web_upload', sourceFileKey: 'k', sourceFileName: 'a.io', status: 'converting' });
    expect(step(await gs.gettingStarted(me), 'model').done).toBe(false); // 변환이 끝나야
    await db.update(t.revisions).set({ status: 'ready' }).where(o.eq(t.revisions.projectId, p.id));
    expect(step(await gs.gettingStarted(me), 'model').done).toBe(true);

    expect(step(await gs.gettingStarted(me), 'story').done).toBe(false);
    await db.insert(t.posts).values({ authorId: me, kind: 'general', body: 'hello', visibility: 'draft' });
    expect(step(await gs.gettingStarted(me), 'story').done).toBe(true);

    g = await gs.gettingStarted(me); expect(g).toMatchObject({ done: 4, complete: false, show: true, newbie: true });
    await db.update(t.projects).set({ status: 'published' }).where(o.eq(t.projects.id, p.id));
    g = await gs.gettingStarted(me); expect(g).toMatchObject({ done: 5, complete: true, show: false, newbie: false });
  });

  it('remembers what was closed, and restores it', async () => {
    const [u] = await db.insert(t.users).values({ email: `gs2-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Second' });
    await hints.dismiss(u!.id, 'gs_hide'); await hints.dismiss(u!.id, 'studio_tour'); await hints.dismiss(u!.id, 'gs_skip_model');
    let g = await gs.gettingStarted(u!.id);
    expect(g).toMatchObject({ show: false, tourSeen: true }); expect(step(g, 'model')).toMatchObject({ done: true, skipped: true }); expect(g.done).toBe(1);
    await hints.restore(u!.id, 'gs_hide'); await hints.restore(u!.id, 'studio_tour');
    g = await gs.gettingStarted(u!.id); expect(g).toMatchObject({ show: true, tourSeen: false });
    expect(await hints.showWelcomeImport(u!.id)).toBe(true); // 다른 안내는 건드리지 않는다
  });

  it('a skipped model step stops counting once a real model is ready', () => {
    const g = gs.gettingStartedFrom({ project: true, photos: true, model: true, story: false, publish: false, project_id: 'p', sample_id: null, hints: ['gs_skip_model'] });
    expect(step(g, 'model')).toMatchObject({ done: true, skipped: false });
  });

  it('the sample project is a private draft with a credited photo, opens the same one twice, and does not count as progress', async () => {
    const [u] = await db.insert(t.users).values({ email: `gs3-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Sampler' }); viewer.id = u!.id;
    const redirect = async () => { try { await studio.createSampleProject(); } catch (e) { return String((e as { location?: string; message?: string }).location ?? (e as Error).message); } return ''; };
    const first = await redirect(); const second = await redirect();
    const mine = await db.select().from(t.projects).where(o.eq(t.projects.ownerId, u!.id));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ status: 'draft', category: 'Creatures' }); expect(mine[0]!.tags).toContain('sample');
    expect(first).toContain(mine[0]!.id); expect(second).toContain(mine[0]!.id);
    const pm = await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, mine[0]!.id));
    expect(pm).toHaveLength(1);
    const [m] = await db.select().from(t.media).where(o.eq(t.media.id, pm[0]!.mediaId));
    expect(m!.credit).toMatch(/CC BY/);
    const g = await gs.gettingStarted(u!.id);
    expect(g).toMatchObject({ done: 0, projectId: null, sampleId: mine[0]!.id });
    viewer.id = me;
  });
});
