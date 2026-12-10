// Studio › Portfolio (S1 · PTF-02 ~ 06) 통합 테스트 (lefa_test DB, 실제 웹 경로): 화면 데이터 · 한 번에 저장(saveProfile) ·
// 대표 작품은 목록에 공개한 내 작품만 3개까지 · 작품 순서와 컬렉션 순서는 내 것만 · 배너 올리기 규칙 · 링크 규칙 · 공개 프로필이 그 순서로 보인다
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const JPEG = readFileSync(new URL('../../worker/seed/photos/00.jpg', import.meta.url));
describe.skipIf(!url)('studio portfolio', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string; handle: string };
  const stamp = Date.now();
  const who: Record<'owner' | 'fan', Who> = {} as never;
  // 주인의 작품: 공개 셋(a · b · c), 링크 공개 · 비공개 · 초안 · 숨김 하나씩, 남의 공개 작품 하나
  const proj: Record<'a' | 'b' | 'c' | 'unlisted' | 'private' | 'draft' | 'hidden' | 'theirs', string> = {} as never;
  const col: Record<'one' | 'two' | 'three' | 'theirs', string> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${stamp % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...q, __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 포트폴리오 화면이 보내는 것과 같은 폼 (이름 · 핸들은 늘 보낸다. 소개 · 나라는 보낸 것만 바뀐다 — Settings의 기본 프로필은 보내지 않는다) */
  const save = async (fields: [string, string | File][], as: Who | null = who.owner) => {
    const body = new FormData(); body.set('__args', wire.encode([null, { __form: 1 }]));
    const me = as ?? who.owner;
    body.append('__1:displayName', me === who.owner ? 'Pf owner' : 'Pf fan'); body.append('__1:handle', me.handle);
    for (const [k, v] of fields) body.append(`__1:${k}`, v);
    return wire.decode<{ data?: any }>(await (await web('/api/rpc/settings/saveProfile', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const stored = async (id = who.owner.id) => (await db.select().from(t.profiles).where(o.eq(t.profiles.userId, id)))[0]!;
  const many = (k: string, ids: string[]): [string, string][] => ids.map((id) => [k, id]);

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['owner', 'fan'] as const) {
      const handle = `pf_${name}_${stamp}`.slice(0, 30);
      const [u] = await db.insert(t.users).values({ email: `pf-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Pf ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
    let n = 0;
    const mk = async (k: keyof typeof proj, extra: Partial<typeof t.projects.$inferInsert> = {}) => {
      n += 1; // a가 가장 오래된 것: 최신순이면 c · b · a
      const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Pf ${k} ${stamp}`, slug: `pf-${k}-${stamp}`, status: 'published', publishedAt: new Date(Date.now() - (100 - n) * 60_000), permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning();
      proj[k] = p!.id;
    };
    await mk('a'); await mk('b'); await mk('c');
    await mk('unlisted', { visibility: 'unlisted' }); await mk('private', { visibility: 'private' }); await mk('draft', { status: 'draft', publishedAt: null });
    await mk('hidden', { hiddenAt: new Date() }); await mk('theirs', { ownerId: who.fan.id });
    for (const k of ['one', 'two', 'three'] as const) {
      const [c] = await db.insert(t.collections).values({ ownerId: who.owner.id, name: `Pf ${k}`, visibility: k === 'three' ? 'private' : 'public' }).returning();
      col[k] = c!.id;
      await db.insert(t.collectionItems).values({ collectionId: c!.id, projectId: proj.a });
    }
    const [c] = await db.insert(t.collections).values({ ownerId: who.fan.id, name: 'Pf theirs', visibility: 'public' }).returning();
    col.theirs = c!.id;
  });

  it('loads the page only for the signed-in owner, with every work and whether it can be featured', async () => {
    expect((await load('studio-portfolio', '/studio/portfolio', {}, null)).redirect).toMatch(/^\/login/);
    const d = (await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data;
    expect(d.profile).toMatchObject({ displayName: 'Pf owner', handle: who.owner.handle, worksSort: 'recent', worksOrder: [], featured: [] });
    const state = Object.fromEntries(d.works.map((w: { id: string; state: string }) => [w.id, w.state]));
    expect(state).toMatchObject({ [proj.a]: 'public', [proj.b]: 'public', [proj.c]: 'public', [proj.unlisted]: 'unlisted', [proj.private]: 'private', [proj.draft]: 'draft' });
    expect(state[proj.theirs]).toBeUndefined();
    expect(d.works.filter((w: { state: string }) => w.state === 'public').map((w: { id: string }) => w.id).slice(0, 3)).toEqual([proj.hidden, proj.c, proj.b]); // 최신순
    expect(d.collections).toBeUndefined(); // 컬렉션은 Library에서 (순서도 거기서 바꾼다)
  });

  it('features only my listed works, up to three, in the order picked', async () => {
    expect(await save([['featuredSent', '1'], ...many('featured', [proj.c, proj.unlisted, proj.a])])).toMatchObject({ ok: true });
    expect((await stored()).featuredProjectIds).toEqual([proj.c, proj.a]);
    for (const id of [proj.private, proj.draft, proj.theirs]) {
      expect(await save([['featuredSent', '1'], ...many('featured', [id])])).toMatchObject({ ok: true });
      expect((await stored()).featuredProjectIds).toEqual([]);
    }
    expect(await save([['featuredSent', '1'], ...many('featured', [proj.b, proj.a, proj.c, proj.hidden])])).toMatchObject({ ok: true });
    expect((await stored()).featuredProjectIds).toEqual([proj.b, proj.a, proj.c]); // 3개까지
    // 대표 작품 칸을 보내지 않은 저장은 그대로 둔다
    expect(await save([['bio', 'Moving joints.']])).toMatchObject({ ok: true });
    expect((await stored()).featuredProjectIds).toEqual([proj.b, proj.a, proj.c]);
    expect((await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data.profile.featured).toEqual([proj.b, proj.a, proj.c]);
  });

  it('saves the works order (only my listed works) and the sort, ignoring junk', async () => {
    expect(await save([['worksSent', '1'], ['worksSort', 'custom'], ...many('worksOrder', [proj.a, proj.theirs, proj.unlisted, 'not-a-uuid', proj.c, proj.a, proj.draft, proj.b])])).toMatchObject({ ok: true });
    expect(await stored()).toMatchObject({ worksSort: 'custom', worksOrder: [proj.a, proj.c, proj.b] });
    expect(await save([['worksSent', '1'], ['worksSort', 'sideways']])).toMatchObject({ ok: true });
    expect(await stored()).toMatchObject({ worksSort: 'recent', worksOrder: [] });
    // 남이 내 작품을 자기 순서에 넣을 수 없다
    expect(await save([['worksSent', '1'], ['worksSort', 'custom'], ...many('worksOrder', [proj.a, proj.theirs])], who.fan)).toMatchObject({ ok: true });
    expect((await stored(who.fan.id)).worksOrder).toEqual([proj.theirs]);
    expect(await save([['worksSent', '1'], ['worksSort', 'custom']], null)).toEqual({ error: 'Log in first.' });
  });

  it('shows the custom order on the public profile, unplaced works first, unless the visitor picks a sort', async () => {
    await save([['worksSent', '1'], ['worksSort', 'custom'], ...many('worksOrder', [proj.a, proj.c, proj.b])]);
    const ids = async (q: Record<string, string> = {}) => (await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, who.fan, q)).data.projects.items.map((x: { id: string }) => x.id);
    expect(await ids()).toEqual([proj.a, proj.c, proj.b]); // 숨김 · 링크 공개 · 비공개 · 초안은 남에게 없다
    expect(await ids({ sort: 'popular' })).toHaveLength(3);
    // 새로 공개한 작품(순서에 없는 것)은 앞에
    const [fresh] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Pf fresh ${stamp}`, slug: `pf-fresh-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    expect(await ids()).toEqual([fresh!.id, proj.a, proj.c, proj.b]);
    await save([['worksSent', '1'], ['worksSort', 'recent'], ...many('worksOrder', [proj.a, proj.c, proj.b])]);
    expect(await ids()).toEqual([fresh!.id, proj.c, proj.b, proj.a]);
    await db.delete(t.projects).where(o.eq(t.projects.id, fresh!.id));
    // 대표 작품: 공개한 작품이 적으면(PROFILE.hideFeaturedAtMostWorks 이하) 아래 목록과 같은 카드를 되풀이할 뿐이라 숨기고, 그보다 많으면 정한 순서로
    const featured = async () => (await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, null)).data.featured.map((x: { id: string }) => x.id);
    expect(await featured()).toEqual([]); // 공개 3개 = 기준 이하
    const [extra] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Pf extra ${stamp}`, slug: `pf-extra-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    expect(await featured()).toEqual([proj.b, proj.a, proj.c]); // 공개 4개 = 기준 초과
    await db.delete(t.projects).where(o.eq(t.projects.id, extra!.id));
  });

  it('orders collections (only mine) from Library; the profile shows the public ones in that order', async () => {
    const reorder = async (ids: string[], as: Who | null = who.owner) => wire.decode<{ data?: any }>(await (await web('/api/rpc/collections/reorderCollections', as, { method: 'POST', body: wire.encode([ids]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data;
    const library = async () => (await load('library', '/library', {}, who.owner)).data;
    expect(await reorder([col.three, col.theirs, col.one, col.two])).toMatchObject({ ok: true });
    expect((await stored()).collectionOrder).toEqual([col.three, col.one, col.two]); // 남의 것은 빠진다
    expect((await library()).collections.map((c: { id: string }) => c.id)).toEqual([col.three, col.one, col.two]);
    // 남에게는 공개 컬렉션만, 그 순서로
    expect((await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, who.fan)).data.collections.map((c: { id: string }) => c.id)).toEqual([col.one, col.two]);
    expect(await reorder([col.two, col.one])).toMatchObject({ ok: true });
    expect((await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, null)).data.collections.map((c: { id: string }) => c.id)).toEqual([col.two, col.one]);
    expect((await library()).collections.map((c: { id: string }) => c.id)).toEqual([col.two, col.one, col.three]); // 순서에 없는 것은 뒤에
    expect(await reorder([col.one], null)).toMatchObject({ needLogin: true });
    expect(await reorder([col.one, col.theirs], who.fan)).toMatchObject({ ok: true }); // 남의 컬렉션(col.one)은 내 순서에 안 들어간다
    expect((await stored(who.fan.id)).collectionOrder).toEqual([col.theirs]);
  });

  it('replaces the banner only with a real image, and keeps the old one when the file is wrong', async () => {
    const bad = await save([['cover', new File([Buffer.from('not an image at all')], 'banner.jpg', { type: 'image/jpeg' })]]);
    expect(bad).toEqual({ error: 'banner.jpg isn’t a JPEG, PNG, WebP or GIF image.' });
    expect((await stored()).coverMediaId).toBeNull();
    // 배너가 없으면 미리보기는 최근 작품 표지를 쓴다 (공개 프로필과 같게) — 이 테스트 작품에는 표지가 없다
    expect((await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data.profile.banner).toBeNull();
    expect(await save([['cover', new File([JPEG], 'banner.jpg', { type: 'image/jpeg' })]])).toMatchObject({ ok: true });
    const { coverMediaId } = await stored();
    const [m] = await db.select().from(t.media).where(o.eq(t.media.id, coverMediaId!));
    expect(m).toMatchObject({ ownerId: who.owner.id, kind: 'image', mime: 'image/jpeg' });
    const d = (await load('studio-portfolio', '/studio/portfolio', {}, who.owner)).data;
    expect(d.profile.coverUrl).toBe(`/files/${m!.storageKey}`);
    expect(d.profile.banner).toBe(d.profile.coverUrl);
    expect((await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, null)).data.banner.url).toBe(d.profile.coverUrl);
    // 이미지가 아니면 이름 · 소개 같은 다른 칸도 저장하지 않는다
    expect(await save([['bio', 'Moving joints.']])).toMatchObject({ ok: true });
    expect(await save([['bio', 'Changed'], ['avatar', new File([Buffer.from('nope')], 'me.png', { type: 'image/png' })]])).toEqual({ error: 'me.png isn’t a JPEG, PNG, WebP or GIF image.' });
    expect((await stored()).bio).toBe('Moving joints.');
  });

  it('checks profile links with the shared link policy, in the order sent', async () => {
    const row = (kind: string, label: string, u: string): [string, string][] => [['linkKind', kind], ['linkLabel', label], ['linkUrl', u]];
    expect(await save([['linksSent', '1'], ...row('shop', 'Etsy store', 'http://shop.example.com')])).toEqual({ error: 'Links need to start with https://.' });
    expect(await save([['linksSent', '1'], ...row('social', 'Instagram', 'https://instagram.com/pf'), ...row('website', '', 'pf.example.com')])).toMatchObject({ ok: true });
    expect((await stored()).links).toEqual([{ kind: 'social', label: 'Instagram', url: 'https://instagram.com/pf' }, { kind: 'website', label: 'pf.example.com', url: 'https://pf.example.com/' }]);
    expect((await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, null)).data.p.links.map((l: { label: string }) => l.label)).toEqual(['Instagram', 'pf.example.com']);
  });
  it('the owner sees a separate count of works that are not public; visitors never get one', async () => {
    const at = { at: `@${who.owner.handle}` };
    const mine = (await load('profile', `/@${who.owner.handle}`, at, who.owner)).data;
    // 머리의 Works는 공개한 것(a · b · c)만. 링크 공개 · 비공개 · 초안 · 숨김은 따로 센다
    expect(mine.p.projects).toBe(3);
    expect(mine.draftCount).toBe(4);
    expect(mine.projects.total).toBe(mine.p.projects + mine.draftCount); // 목록이 보여 주는 것 = 공개 + 따로 센 것
    for (const as of [null, who.fan]) {
      const seen = (await load('profile', `/@${who.owner.handle}`, at, as)).data;
      expect(seen.p.projects).toBe(3);
      expect(seen.draftCount ?? null).toBeNull();
      expect(seen.projects.total).toBe(3);
      expect(JSON.stringify(seen)).not.toContain('"draftCount":4');
    }
    // 남의 것이 내 숫자에 섞이지 않는다: fan은 공개 작품 하나, 초안 없음
    expect((await load('profile', `/@${who.fan.handle}`, { at: `@${who.fan.handle}` }, who.fan)).data.draftCount).toBe(0);
    expect((await load('profile', `/@${who.fan.handle}`, { at: `@${who.fan.handle}` }, who.owner)).data.draftCount ?? null).toBeNull();
  });

  it('Settings › Profile: creators get a summary, accounts without works get the basic form, and the basic form keeps bio, country and links', async () => {
    const [u] = await db.insert(t.users).values({ email: `pf-new-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Pf new', handle: `pf_new_${stamp}`.slice(0, 30) });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    const newbie: Who = { id: u!.id, cookie, handle: `pf_new_${stamp}`.slice(0, 30) };
    const settings = async (as: Who) => (await load('settings', '/settings/profile', { section: 'profile' }, as)).data;
    expect((await settings(who.owner)).creator).toBe(true);
    expect((await settings(newbie)).creator).toBe(false);
    // 내 작품이 초안뿐이어도 창작자다
    await db.insert(t.projects).values({ ownerId: newbie.id, title: `Pf draft ${stamp}`, slug: `pf-newdraft-${stamp}`, status: 'draft', publishedAt: null, permissions: t.DEFAULT_PERMISSIONS });
    expect((await settings(newbie)).creator).toBe(true);
    // Settings의 기본 프로필(이름 · 핸들 · 사진)만 보내도 소개 · 나라 · 링크는 그대로
    expect(await save([['bio', 'Keeps this'], ['country', 'KR'], ['linksSent', '1'], ['linkKind', 'website'], ['linkLabel', 'Mine'], ['linkUrl', 'https://pf-keep.example.com']])).toMatchObject({ ok: true });
    expect(await save([])).toMatchObject({ ok: true });
    const kept = await stored();
    expect(kept).toMatchObject({ bio: 'Keeps this', country: 'KR' });
    expect(kept.links).toEqual([{ kind: 'website', label: 'Mine', url: 'https://pf-keep.example.com/' }]);
    // Portfolio는 소개 · 나라를 늘 보낸다 — 비워서 보내면 비워진다
    expect(await save([['bio', ''], ['country', '']])).toMatchObject({ ok: true });
    expect(await stored()).toMatchObject({ bio: '', country: null });
  });
});
