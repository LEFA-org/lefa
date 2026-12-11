// Litor 화면 스위치(LITOR_UI_ENABLED)와 둘러보기(작품 편집기 work_tour · Studio studio_tour) (lefa_test DB)
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'Tour', avatarKey: null, role: 'member' } : null) }));

const url = process.env.DATABASE_URL_TEST;
describe('Litor screens switch', () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it('is off unless LITOR_UI_ENABLED=1', async () => {
    const { litorUiOn } = await import('../src/lib/litor-ui');
    vi.stubEnv('LITOR_UI_ENABLED', ''); expect(litorUiOn()).toBe(false);
    vi.stubEnv('LITOR_UI_ENABLED', '0'); expect(litorUiOn()).toBe(false);
    vi.stubEnv('LITOR_UI_ENABLED', '1'); expect(litorUiOn()).toBe(true);
  });
});

describe.skipIf(!url)('work editor tour', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let hints: typeof import('../src/lib/hints'); let settings: typeof import('../src/actions/settings');
  let me = '';
  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    hints = await import('../src/lib/hints'); settings = await import('../src/actions/settings');
    const [u] = await db.insert(t.users).values({ email: `tour-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Tour' });
    me = u!.id; viewer.id = me;
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('opens on its own once: not seen, nothing published yet, and automatic opening not switched off', async () => {
    expect(await hints.showWorkTour(me)).toBe(true);
    vi.stubEnv('WORK_TOUR_AUTO', '0'); expect(await hints.showWorkTour(me)).toBe(false); vi.unstubAllEnvs();
    // 공개한 작품이 있으면 저절로 열지 않는다
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `tour-${Date.now()}`, title: 'Tour work', status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
    expect(await hints.showWorkTour(me)).toBe(false);
    await db.delete(t.projects).where(o.eq(t.projects.id, p!.id));
    expect(await hints.showWorkTour(me)).toBe(true);
    // 닫으면(건너뛰기 · 끝) 다시 안 열린다
    expect(await settings.dismissHint('work_tour')).toEqual({ ok: true });
    expect(await hints.showWorkTour(me)).toBe(false);
    expect(await settings.dismissHint('not_a_hint')).toEqual({ error: 'Unknown hint.' });
  });
  it('the Studio tour opens once for a new creator, separately from the work editor tour, and not for someone who already published', async () => {
    // work_tour를 닫았어도 Studio 둘러보기는 따로다
    expect(await hints.showStudioTour(me)).toBe(true);
    vi.stubEnv('WORK_TOUR_AUTO', '0'); expect(await hints.showStudioTour(me)).toBe(false); vi.unstubAllEnvs();
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `studio-tour-${Date.now()}`, title: 'Tour work', status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
    expect(await hints.showStudioTour(me)).toBe(false);
    await db.delete(t.projects).where(o.eq(t.projects.id, p!.id));
    expect(await hints.showStudioTour(me)).toBe(true);
    // 건너뛰거나 끝까지 가서 닫으면 다시 안 열리고, 작품 편집기 둘러보기는 영향받지 않는다
    expect(await settings.dismissHint('studio_tour')).toEqual({ ok: true });
    expect(await hints.showStudioTour(me)).toBe(false);
    expect(await hints.showWorkTour(me)).toBe(false); // 위 테스트에서 이미 닫았다
  });
  it('the Media Lab create tour (media_tour) is its own record: it opens once, and WORK_TOUR_AUTO=0 switches it off like the other two', async () => {
    expect(await hints.showMediaTour(me)).toBe(true); // work_tour · studio_tour를 닫았어도 따로다
    vi.stubEnv('WORK_TOUR_AUTO', '0'); expect(await hints.showMediaTour(me)).toBe(false); vi.unstubAllEnvs();
    expect(await settings.dismissHint('media_tour')).toEqual({ ok: true });
    expect(await hints.showMediaTour(me)).toBe(false);
  });
});
