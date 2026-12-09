// 처음 온 사람의 Explore (QA P0): 피드에 글이 하나도 없어도 빈 화면이 아니다 — 공식 샘플 작품(핸들 samples) + 공개 작품, 샘플에는 원작자 표기.
// 글이 있거나 · 거르는 중이거나 · Following 탭이면 안내(starter)가 없다 (lefa_test DB)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MEDIA_CONFIG } from '../src/lib/media-config';

const viewer = vi.hoisted(() => ({ id: '' }));
const feed = vi.hoisted(() => ({ posts: [] as unknown[] }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'Visitor', avatarKey: null, role: 'member' } : null) }));
// 공유 테스트 DB에는 다른 시험이 만든 글이 있을 수 있다 — 피드가 비었는지 아닌지는 여기서 정한다
vi.mock('@api/lib/queries/posts', async (orig) => ({ ...(await orig<typeof import('../src/lib/queries/posts')>()), feedPostsFiltered: async () => feed.posts }));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('explore first visit', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let explore: typeof import('../src/loaders/explore'); let fv: typeof import('../src/lib/first-visit');
  const stamp = Date.now(); const ids = {} as Record<'sample' | 'other' | 'private' | 'draft', string>;
  const args = (sp: Record<string, string>) => ({ params: {}, sp, url: new URL('http://lefa.local/explore') });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-fv-'));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); explore = await import('../src/loaders/explore'); fv = await import('../src/lib/first-visit');
    const o = await import('drizzle-orm');
    const handle = MEDIA_CONFIG.sample.ownerHandles[0]!;
    let [sp] = await db.select().from(t.profiles).where(o.eq(t.profiles.handle, handle));
    if (!sp) {
      const [u] = await db.insert(t.users).values({ email: `fv-samples-${stamp}@t.local`, passwordHash: 'x' }).returning();
      [sp] = await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Lefa Samples', handle }).returning();
    }
    const [v] = await db.insert(t.users).values({ email: `fv-owner-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: v!.id, displayName: 'Fv Owner', handle: `fv_${stamp}`.slice(0, 30) });
    const work = async (ownerId: string, title: string, o2: { status?: 'draft' | 'published'; visibility?: 'public' | 'private'; model?: boolean } = {}) => {
      const status = o2.status ?? 'published';
      const [p] = await db.insert(t.projects).values({ ownerId, title, slug: `fv-${stamp}-${title.replace(/\W/g, '')}`, status, visibility: o2.visibility ?? 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: status === 'published' ? new Date(Date.now() + 60_000) : null, category: 'Town', tags: [] }).returning();
      if (o2.model) {
        const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready', packageKey: `packages/${p!.id}/1`, publishedAt: new Date(),
          capabilities: { view3d: true, partSelection: true, poses: false } }).returning();
        await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      }
      return p!.id;
    };
    ids.sample = await work(sp!.userId, 'Gingerbread House', { model: true });
    ids.other = await work(v!.id, 'Fv Public Work');
    ids.private = await work(v!.id, 'Fv Private Work', { visibility: 'private' });
    ids.draft = await work(v!.id, 'Fv Draft Work', { status: 'draft' });
  });
  beforeEach(() => { viewer.id = ''; feed.posts = []; });

  it('an empty feed gets the official sample first, with the CC BY credit, then public works (never private or draft ones)', async () => {
    const d = await explore.load(args({})) as Extract<Awaited<ReturnType<typeof explore.load>>, { view: 'feed' }>;
    expect(d.posts).toHaveLength(0);
    expect(d.starter).not.toBeNull();
    expect(d.starter!.sample).toMatchObject({ id: ids.sample, title: 'Gingerbread House' });
    expect(d.starter!.works[0]!.id).toBe(ids.sample);
    expect(d.starter!.credits[ids.sample]).toBe('Model: Orion Pobursky · CC BY 2.0');
    const shown = d.starter!.works.map((w) => w.id);
    expect(shown).not.toContain(ids.private); expect(shown).not.toContain(ids.draft);
    expect(d.starter!.works.every((w) => w.status === 'published' && w.visibility === 'public')).toBe(true); // 공유 DB에는 다른 작품이 많아 other가 6개 안에 든다고 장담하지 않는다
    expect(d.starter!.works.length).toBeLessThanOrEqual(fv.FIRST_VISIT_WORKS);
    expect(d.starter!.credits[ids.other]).toBeUndefined(); // 표기는 샘플에만
  });

  it('the Trending tab and a signed-in visitor get the same help; the page still loads the sidebar', async () => {
    const [u] = await db.select().from(t.users).limit(1); viewer.id = u!.id;
    const d = await explore.load(args({ tab: 'trending' })) as Extract<Awaited<ReturnType<typeof explore.load>>, { view: 'feed' }>;
    expect(d.starter?.sample?.id).toBe(ids.sample);
    expect(d.signedIn).toBe(true);
    expect(Array.isArray(d.cats) && Array.isArray(d.tags)).toBe(true);
  });

  it('no help when there are posts, when Following is empty (it has its own prompt), or when the feed is filtered', async () => {
    feed.posts = [{ id: 'p1' }];
    expect((await explore.load(args({})) as { starter: unknown }).starter).toBeNull();
    feed.posts = [];
    expect((await explore.load(args({ tab: 'following' })) as { starter: unknown }).starter).toBeNull();
    expect((await explore.load(args({ kind: 'progress' })) as { starter: unknown }).starter).toBeNull();
    expect((await explore.load(args({ '3d': '1' })) as { starter: unknown }).starter).toBeNull();
    expect((await explore.load(args({ category: 'Castle' })) as { starter: unknown }).starter).toBeNull();
  });

  it('the gallery only gets the help when it is empty and unfiltered', async () => {
    const withWorks = await explore.load(args({ view: 'gallery' })) as { items: unknown[]; starter: unknown; signedIn: boolean };
    expect(withWorks.items.length).toBeGreaterThan(0); expect(withWorks.starter).toBeNull(); expect(withWorks.signedIn).toBe(false);
    const filtered = await explore.load(args({ view: 'gallery', category: 'No Such Category' })) as { items: unknown[]; starter: unknown };
    expect(filtered.items).toHaveLength(0); expect(filtered.starter).toBeNull(); // 거른 결과가 비면 "필터를 지워 보세요"가 맞다
  });

  it('firstVisit hides the sample button when there is no official sample', async () => {
    const own = await fv.firstVisit(null);
    expect(own.sample?.id).toBe(ids.sample);
    const o = await import('drizzle-orm');
    await db.update(t.projects).set({ status: 'draft' }).where(o.eq(t.projects.id, ids.sample));
    try {
      const d = await fv.firstVisit(null);
      expect(d.sample?.id).not.toBe(ids.sample);
      expect(d.works.map((w) => w.id)).not.toContain(ids.sample);
    } finally { await db.update(t.projects).set({ status: 'published' }).where(o.eq(t.projects.id, ids.sample)); }
  });
});
