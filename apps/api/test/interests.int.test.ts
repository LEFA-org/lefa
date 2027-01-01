// 관심 분류 (lefa_test DB, 실제 웹 경로): 가입하면 관심을 묻는 화면으로, 고른 것만 남고, For you · 추천 갤러리가 그 분류를 먼저 보여 준다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('interests', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, q: Record<string, string> = {}, lang?: string) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: '{}', __path: path, ...q })}`, as, lang ? { headers: { 'accept-language': lang } } : {})).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const person = async (name: string): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `int-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Int ${name}`, handle: `int-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-interests-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
  });

  it('signing up leads to the interests question, which keeps only real categories and goes on to where you were headed', async () => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ name: 'New Builder', email: `int-new-${stamp}@t.local`, password: 'testing-123', age: 'on', agree: 'on', next: '/library' })) form.append(`__1:${k}`, v);
    form.set('__args', wire.encode([null, { __form: 1 }]));
    const res = await app.request('http://lefa.local/api/rpc/auth/signup', { method: 'POST', body: form, headers: { 'x-lefa-rpc': '1' } });
    const r = wire.decode<{ redirect?: string }>(await res.text());
    expect(r.redirect).toBe('/welcome?next=%2Flibrary');
    const session = /lefa_session=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
    expect(session).toBeTruthy();
    const [u] = await db.select().from(t.users).where(o.eq(t.users.email, `int-new-${stamp}@t.local`));
    const me = { id: u!.id, cookie: session! };
    // 질문 화면: 고를 수 있는 분류(Other는 없다) · 이어서 갈 곳 · 브라우저 언어로 짐작한 나라
    const page = await load('welcome', '/welcome', me, { next: '/library' }, 'ko-KR,ko;q=0.9,en;q=0.8');
    expect(page.data).toMatchObject({ next: '/library', interests: [], country: 'KR', role: null });
    const names = page.data.categories.map((c: { name: string }) => c.name);
    expect(names).toContain('Space'); expect(names).not.toContain('Other');
    expect(page.data.popular).not.toContain('KR');
    expect((await load('welcome', '/welcome', me, {}, 'ja')).data.country).toBe('JP');
    // 고르면 실제 분류만, 목록 순서대로 남고 이어서 간다
    const saved = await rpc('settings', 'saveInterests', [['Vehicles', 'Nonsense', 'Space', 'Space'], '/library'], me);
    expect(saved.redirect).toBe('/library');
    const [p] = await db.select().from(t.profiles).where(o.eq(t.profiles.userId, me.id));
    expect(p!.interests).toEqual(['Space', 'Vehicles']);
    expect(p!.interestsAskedAt).not.toBeNull();
    // 로그인하지 않으면 로그인으로
    expect((await load('welcome', '/welcome', null)).redirect).toMatch(/^\/login\?next=/);
  });

  it('the three welcome steps save the role, country and interests together, and a builder sees the tools once', async () => {
    const me = await person('onb');
    // 만드는 사람 + 기본 다음 자리 → 도구 소개(한 번) → 거기서 Studio로
    const r = await rpc('settings', 'saveOnboarding', [{ role: 'builder', country: 'jp', interests: ['Trains', 'Nope'] }, '/explore'], me);
    expect(r.redirect).toBe('/tools?welcome=1');
    const [p] = await db.select().from(t.profiles).where(o.eq(t.profiles.userId, me.id));
    expect(p).toMatchObject({ role: 'builder', country: 'JP', interests: ['Trains'] });
    expect(p!.interestsAskedAt).not.toBeNull();
    // 구경하는 사람은 가려던 곳으로, 모르는 값은 버린다
    expect((await rpc('settings', 'saveOnboarding', [{ role: 'explorer', country: 'XX', interests: [] }, '/library'], me)).redirect).toBe('/library');
    expect((await rpc('settings', 'saveOnboarding', [{ role: 'admin' }, '/explore'], me)).redirect).toBe('/explore');
    const [q] = await db.select().from(t.profiles).where(o.eq(t.profiles.userId, me.id));
    expect(q).toMatchObject({ role: null, country: null, interests: [] });
  });

  it('For you and the recommended gallery put the categories you picked first', async () => {
    const maker = await person('maker'); const viewer = await person('viewer');
    const project = async (category: string, ago: number) => {
      const [pr] = await db.insert(t.projects).values({ ownerId: maker.id, title: `${category} ${stamp}`, slug: `int-${category}-${stamp}`, category, status: 'published', publishedAt: new Date(Date.now() - ago), permissions: t.DEFAULT_PERMISSIONS }).returning();
      const [po] = await db.insert(t.posts).values({ authorId: maker.id, kind: 'showcase', body: `${category} ${stamp}`, visibility: 'public', projectId: pr!.id, createdAt: new Date(Date.now() - ago) }).returning();
      return { project: pr!.id, post: po!.id };
    };
    const castle = await project('Castle', 30 * 60_000); // 30분 전
    const space = await project('Space', 60_000); // 1분 전 — 관심이 없으면 이쪽이 앞선다
    const { feedPostsFiltered } = await import('../src/lib/queries/posts');
    const { galleryProjects } = await import('../src/lib/queries/projects');
    const order = async () => {
      const feed = (await feedPostsFiltered(viewer.id, 'for-you', {}, 5000)).map((x) => x.id);
      const gallery = (await galleryProjects(viewer.id, { sort: 'recommended' }, 5000)).items.map((x) => x.id);
      return { feed: [feed.indexOf(castle.post), feed.indexOf(space.post)], gallery: [gallery.indexOf(castle.project), gallery.indexOf(space.project)] };
    };
    const before = await order();
    expect(before.feed.every((i) => i >= 0) && before.feed[1]! < before.feed[0]!).toBe(true);
    expect(before.gallery.every((i) => i >= 0) && before.gallery[1]! < before.gallery[0]!).toBe(true);
    await rpc('settings', 'saveInterests', [['Castle']], viewer);
    const after = await order();
    expect(after.feed[0]!).toBeLessThan(after.feed[1]!);
    expect(after.gallery[0]!).toBeLessThan(after.gallery[1]!);
  });
});
