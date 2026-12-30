// 창작자 공간의 시리즈 · 전시 (A03 · A04 · X01 · X02, 통합 — lefa_test DB, 실제 웹 경로): 꺼져 있으면 404 · 주인만 고친다 · 내 작품만 담는다 ·
// 남에게는 지금 공개된 작품만(비공개 작품의 제목 · id · 사진이 응답에 없다) · 표지 · 현장 사진 파일의 접근 · 끝난 전시의 '안내만' · 지우면 작품은 남고 짧은 주소만 지워진다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpJjQAAAABJRU5ErkJggg==', 'base64');
/* eslint-disable @typescript-eslint/no-explicit-any */

describe.skipIf(!url)('series and exhibitions', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string; handle: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const works: Record<'first' | 'hidden' | 'third' | 'theirs', string> = {} as never;

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('x-forwarded-for', `203.0.113.${stamp % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, params: Record<string, string>, as: Who | null) => {
    const raw = await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: '/' })}`, as)).text();
    return { ...wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(raw), raw };
  };
  const call = async (mod: string, fn: string, arg: Record<string, string | Blob | (string | Blob)[]> | string[], as: Who | null) => {
    let body: BodyInit; const headers: Record<string, string> = { 'x-lefa-rpc': '1' };
    if (Array.isArray(arg)) { body = wire.encode(arg); headers['content-type'] = 'application/json'; }
    else {
      const f = new FormData();
      for (const [k, v] of Object.entries(arg)) for (const x of Array.isArray(v) ? v : [v]) f.append(`__0:${k}`, x);
      f.set('__args', wire.encode([{ __form: 0 }])); body = f;
    }
    return wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers })).text());
  };
  const photo = () => new File([PNG], 'venue.png', { type: 'image/png' });
  // 편집 화면이 읽어 둔 판(version). 따로 주지 않으면 '방금 연 탭'처럼 지금 것을 싣는다
  const versionOf = async (table: 'series' | 'exhibitions', id: string) =>
    ((await db.execute(o.sql`select updated_at::text as v from ${o.sql.identifier(table)} where id = ${id}`)) as unknown as { v: string }[])[0]?.v ?? '';
  const saveSeries = async (f: Record<string, string | Blob>, as: Who | null = who.a) =>
    call('series', 'saveSeries', typeof f.id === 'string' ? { version: await versionOf('series', f.id), ...f } : f, as);
  const saveEx = async (f: Record<string, string | Blob | (string | Blob)[]>, as: Who | null = who.a) =>
    call('exhibitions', 'saveExhibition', typeof f.id === 'string' ? { version: await versionOf('exhibitions', f.id), ...f } : f, as);
  const del = async (mod: 'series' | 'exhibitions', id: string, as: Who | null, version?: string) =>
    call(mod, mod === 'series' ? 'deleteSeries' : 'deleteExhibition', [id, version ?? await versionOf(mod, id)], as);
  const view = (id: string, as: Who | null = null, handle = who.a.handle) => load('series', { handle, id }, as);
  const show = (id: string, as: Who | null = null) => load('exhibition', { id }, as);
  const file = async (path: string, as: Who | null = null) => (await web(path, as)).status;
  const picks = (...ids: string[]) => JSON.stringify(ids.map((id) => ({ id, note: `note ${id === works.hidden ? 'SECRET-NOTE' : 'ok'}` })));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-series-'));
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `series-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      const handle = `sr${name}${stamp}`;
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Series ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
    for (const [key, owner, visibility] of [['first', 'a', 'public'], ['hidden', 'a', 'private'], ['third', 'a', 'public'], ['theirs', 'b', 'public']] as const) {
      const [p] = await db.insert(t.projects).values({ ownerId: who[owner].id, title: key === 'hidden' ? 'SECRET-TITLE' : `Work ${key}`, slug: `series-${key}-${stamp}`, status: 'published', visibility, permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
      works[key] = p!.id;
    }
  });

  it('shows visitors only public works, in the order chosen, and nothing of a private one', async () => {
    const made = await saveSeries({ title: 'Zoo', intro: 'Animals', visibility: 'public', works: picks(works.third, works.hidden, works.first), characters: JSON.stringify([{ name: 'Mora', description: 'keeper' }, { name: '', description: 'dropped' }]) });
    expect(made.data?.ok).toBe(true);
    const id = made.data.id as string;
    const anon = await view(id);
    expect(anon.data.s.works.map((w: any) => w.id)).toEqual([works.third, works.first]);
    expect(anon.data.s.characters).toEqual([{ name: 'Mora', description: 'keeper' }]);
    for (const secret of ['SECRET-TITLE', 'SECRET-NOTE', works.hidden]) expect(anon.raw).not.toContain(secret);
    // 주인이 방문자 화면을 열어도 같다
    expect((await view(id, who.a)).data.s.works).toHaveLength(2);
    // 편집 화면에는 셋 다
    const edit = await load('studio-series-edit', { id }, who.a);
    expect(edit.data.series.works.map((w: any) => w.id)).toEqual([works.third, works.hidden, works.first]);
    // 순서가 바뀌고, 다시 공개한 작품은 제자리에 나온다
    await saveSeries({ id, title: 'Zoo', works: picks(works.first, works.third) });
    expect((await view(id)).data.s.works.map((w: any) => w.id)).toEqual([works.first, works.third]);
    // 남의 핸들 주소로는 없다
    expect((await view(id, null, who.b.handle)).notFound).toBe(true);
  });

  it('keeps private series to the owner, and only the owner edits', async () => {
    const id = (await saveSeries({ title: 'Mine', works: picks(works.first) })).data.id as string;
    expect((await view(id)).notFound).toBe(true);
    expect((await view(id, who.b)).notFound).toBe(true);
    expect((await view(id, who.a)).data.s.visibility).toBe('private');
    await saveSeries({ id, title: 'Mine', visibility: 'unlisted', works: picks(works.first) });
    expect((await view(id)).data.s.visibility).toBe('unlisted');

    expect((await load('studio-series-edit', { id }, who.b)).notFound).toBe(true);
    expect((await saveSeries({ id, title: 'Taken', works: '[]' }, who.b)).notFound).toBe(true);
    expect((await del('series', id, who.b)).notFound).toBe(true);
    expect((await saveSeries({ id, title: 'Anon' }, null)).data?.error).toBe('Log in first.');
    expect((await saveSeries({ title: 'Borrowed', works: picks(works.theirs) })).data?.error).toBe('You can only add your own works.');
    expect((await saveSeries({ title: '   ' })).data?.error).toBe('Enter a title.');
    expect((await load('studio-series-edit', { id: 'new' }, who.a)).data.works.map((w: any) => w.id)).not.toContain(works.theirs);
  });

  it('hides a suspended or blocking creator’s series', async () => {
    const id = (await saveSeries({ title: 'Gone', visibility: 'public', works: picks(works.first) })).data.id as string;
    await db.insert(t.blocks).values({ blockerId: who.a.id, blockedId: who.b.id });
    expect((await view(id, who.b)).notFound).toBe(true);
    await db.delete(t.blocks).where(o.eq(t.blocks.blockerId, who.a.id));
    await db.update(t.users).set({ suspendedUntil: new Date(Date.now() + 3600_000) }).where(o.eq(t.users.id, who.a.id));
    expect((await view(id)).notFound).toBe(true);
    await db.update(t.users).set({ suspendedUntil: null }).where(o.eq(t.users.id, who.a.id));
  });

  it('follows a profile’s public hold: pages, covers, links from the work and Explore, and the avatar others see', async () => {
    const { storyRelated } = await import('../src/lib/story'); const { homeBlocks } = await import('../src/lib/explore-home'); const { today } = await import('../src/lib/exhibitions');
    const series = (await saveSeries({ title: 'HELD-SERIES', visibility: 'public', works: picks(works.first), cover: photo() })).data.id as string;
    const exhibit = (await saveEx({ title: 'HELD-SHOW', venue: 'Seoul', mode: 'page', visibility: 'public', startsOn: today(), endsOn: '2999-12-31', works: picks(works.first), photos: photo() })).data.id as string;
    const cover = (await view(series)).data.s.coverUrl as string; const venue = (await show(exhibit)).data.e.photos[0] as string;
    const key = `media/${who.a.id}/avatar-${stamp}.png`;
    const [face] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: key, mime: 'image/png', width: 1, height: 1, bytes: 1 }).returning();
    await db.update(t.profiles).set({ avatarMediaId: face!.id }).where(o.eq(t.profiles.userId, who.a.id));
    const page = async () => (await load('project', { id: works.first }, who.b)).raw;
    const linked = async () => JSON.stringify([await storyRelated(who.b.id, works.first, who.a.id), (await homeBlocks(who.b.id, [])).show]);
    expect(await page()).toContain(key);
    expect(await linked()).toContain(series);
    expect(await linked()).toContain(exhibit);
    await db.update(t.profiles).set({ publicHold: true }).where(o.eq(t.profiles.userId, who.a.id));
    try {
      expect((await view(series, who.b)).notFound).toBe(true);
      expect((await show(exhibit, who.b)).notFound).toBe(true);
      for (const path of [cover, venue]) { expect(await file(path)).toBe(404); expect(await file(path, who.a)).toBe(200); }
      expect(await page()).not.toContain(key); // 깨진 이미지 대신 기본 아바타
      expect(await linked()).not.toContain(series);
      expect(await linked()).not.toContain(exhibit);
      expect((await storyRelated(who.a.id, works.first, who.a.id)).series?.id).toBeTruthy(); // 주인에게는 그대로
    } finally {
      await db.update(t.profiles).set({ publicHold: false, avatarMediaId: null }).where(o.eq(t.profiles.userId, who.a.id));
      await del('series', series, who.a); await del('exhibitions', exhibit, who.a);
    }
  });

  it('serves an uploaded cover only while the series can be seen, and deleting keeps the works', async () => {
    const id = (await saveSeries({ title: 'Cover', visibility: 'public', works: picks(works.first), cover: photo() })).data.id as string;
    const cover = (await view(id)).data.s.coverUrl as string;
    expect(await file(cover)).toBe(200);
    await saveSeries({ id, title: 'Cover', visibility: 'private', works: picks(works.first) });
    expect(await file(cover)).toBe(404);
    expect(await file(cover, who.a)).toBe(200);
    await db.insert(t.shortLinks).values({ slug: `s${String(stamp).slice(-5)}`, targetKind: 'series', targetId: id, ownerId: who.a.id });
    expect((await del('series', id, who.a)).data?.ok).toBe(true);
    expect(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.targetId, id))).toHaveLength(0);
    expect(await db.select().from(t.projects).where(o.eq(t.projects.id, works.first))).toHaveLength(1);
    expect((await view(id, who.a)).notFound).toBe(true);
  });

  it('gives a record-only exhibition no page, and a visitor page only public things', async () => {
    const base = { title: 'Fair', venue: 'Seoul', startsOn: '2999-03-06', endsOn: '2999-03-21', intro: 'INTRO-TEXT', links: JSON.stringify([{ url: 'https://example.com/fair' }]), works: picks(works.hidden, works.first) };
    const made = await saveEx({ ...base, mode: 'record', visibility: 'public', photos: photo() });
    expect(made.data?.ok).toBe(true);
    const id = made.data.id as string;
    expect((await show(id)).notFound).toBe(true);
    expect((await show(id, who.a)).data.e.mode).toBe('record');
    const draft = (await load('studio-exhibition-edit', { id }, who.a)).data.exhibition;
    const kept = draft.photos[0].id as string; const src = draft.photos[0].url as string;
    expect(await file(src)).toBe(404); // 관람 페이지가 없으면 사진도 남에게 없다

    await saveEx({ ...base, id, mode: 'page', visibility: 'public', keepPhotos: kept });
    const anon = await show(id);
    expect(anon.data.e).toMatchObject({ status: 'upcoming', closed: false, intro: 'INTRO-TEXT' });
    expect(anon.data.e.works.map((w: any) => w.id)).toEqual([works.first]);
    for (const secret of ['SECRET-TITLE', 'SECRET-NOTE', works.hidden]) expect(anon.raw).not.toContain(secret);
    expect(await file(src)).toBe(200);

    // 끝난 전시 + 안내만: 소개 · 작품 · 사진 · 링크가 나가지 않는다
    await saveEx({ ...base, id, mode: 'page', visibility: 'public', endedBehavior: 'notice', startsOn: '2000-01-01', endsOn: '2000-01-02', keepPhotos: kept });
    const over = await show(id);
    expect(over.data.e).toMatchObject({ status: 'ended', closed: true, intro: '', links: [], photos: [], works: [] });
    expect(over.raw).not.toContain('INTRO-TEXT');
    expect(await file(src)).toBe(404);
    await saveEx({ ...base, id, mode: 'page', visibility: 'public', endedBehavior: 'keep', startsOn: '2000-01-01', endsOn: '2000-01-02', keepPhotos: kept });
    expect((await show(id)).data.e).toMatchObject({ status: 'ended', closed: false });

    // 사진을 빼면 목록에서 사라진다. 남의 media id를 남기겠다고 해도 담기지 않는다
    await saveEx({ ...base, id, mode: 'page', visibility: 'public', keepPhotos: randomBytes(16).toString('hex') });
    expect((await load('studio-exhibition-edit', { id }, who.a)).data.exhibition.photos).toEqual([]);

    expect((await load('studio-exhibition-edit', { id }, who.b)).notFound).toBe(true);
    expect((await saveEx({ id, title: 'Taken' }, who.b)).notFound).toBe(true);
    expect((await del('exhibitions', id, who.b)).notFound).toBe(true);
    await db.insert(t.shortLinks).values({ slug: `e${String(stamp).slice(-5)}`, targetKind: 'exhibition', targetId: id, ownerId: who.a.id });
    expect((await del('exhibitions', id, who.a)).data?.ok).toBe(true);
    expect(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.targetId, id))).toHaveLength(0);
    expect((await show(id, who.a)).notFound).toBe(true);
  });

  it('refuses a save or delete from a tab that opened before another save', async () => {
    const STALE = 'This changed in another tab. Reload the page and save again.';
    for (const mod of ['series', 'exhibitions'] as const) {
      const save = mod === 'series' ? saveSeries : saveEx;
      const id = (await save({ title: 'Two tabs', works: picks(works.first) })).data.id as string;
      const opened = await versionOf(mod, id);
      const loaded = (await load(mod === 'series' ? 'studio-series-edit' : 'studio-exhibition-edit', { id }, who.a)).data;
      expect((mod === 'series' ? loaded.series : loaded.exhibition).version).toBe(opened);
      expect((await save({ id, version: opened, title: 'First tab', works: picks(works.first) })).data?.ok).toBe(true);
      expect((await save({ id, version: opened, title: 'Second tab', works: picks(works.third) })).data?.error).toBe(STALE);
      expect((await del(mod, id, who.a, opened)).data?.error).toBe(STALE);
      const after = (await load(mod === 'series' ? 'studio-series-edit' : 'studio-exhibition-edit', { id }, who.a)).data;
      const kept = mod === 'series' ? after.series : after.exhibition;
      expect(kept.title).toBe('First tab');
      expect(kept.works.map((w: any) => w.id)).toEqual([works.first]);
      // 다시 읽은 판으로는 저장 · 삭제된다
      expect((await save({ id, version: kept.version, title: 'Reloaded', works: picks(works.first) })).data?.ok).toBe(true);
      expect((await del(mod, id, who.a)).data?.ok).toBe(true);
    }
  });

  it('checks dates, links and ownership on the server', async () => {
    const err = async (f: Record<string, string>) => (await saveEx({ title: 'Bad', ...f })).data?.error;
    expect(await err({ startsOn: '2027-02-30' })).toBe('Check the dates.');
    expect(await err({ startsOn: '2027-03-02', endsOn: '2027-03-01' })).toBe('The end date is before the start date.');
    expect(await err({ links: JSON.stringify([{ url: 'javascript:alert(1)' }]) })).toBe('Links must start with http:// or https://.');
    expect(await err({ works: picks(works.theirs) })).toBe('You can only add your own works.');
  });

  it('is not there while the flag is off', async () => {
    const id = (await saveSeries({ title: 'Flag', visibility: 'public', works: picks(works.first) })).data.id as string;
    process.env.CREATOR_SPACE_ENABLED = '';
    try {
      expect((await view(id)).notFound).toBe(true);
      expect((await load('studio-series-edit', { id }, who.a)).notFound).toBe(true);
      expect((await load('studio-exhibition-edit', { id: 'new' }, who.a)).notFound).toBe(true);
      expect((await saveSeries({ title: 'Off' })).notFound).toBe(true);
      expect((await saveEx({ title: 'Off' })).notFound).toBe(true);
    } finally { process.env.CREATOR_SPACE_ENABLED = '1'; }
  });
});
