// 스토리 시작 흐름 (통합 — lefa_test DB, 실제 웹 경로): 주인만 · 남의 것은 404 · 이미 스토리가 있으면 열지 않는다(덮어쓰지 않음) ·
// 제작 일지는 발췌만 나간다 · 작품 화면의 '스토리 쓰기' 카드는 주인에게만 · 게시 확인은 스토리가 없을 때만 안내 · 꺼져 있으면 404
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
/* eslint-disable @typescript-eslint/no-explicit-any */

describe.skipIf(!url)('story start flow', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let work = ''; let photo = '';

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('x-forwarded-for', `203.0.113.${(stamp + 9) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, as: Who | null) => {
    const res = await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id: work }), __path: '/' })}`, as);
    return wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await res.text());
  };
  const save = async (content: unknown, version: number) => wire.decode<{ data?: any }>(await (await web('/api/rpc/stories/saveStory', who.a, { method: 'POST', body: wire.encode([work, content, version]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data;

  beforeAll(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `story-start-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Start ${name}`, handle: `ss${name}${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: 'Elephant', slug: `story-start-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    work = p!.id;
    const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/story-start-${stamp}.png`, mime: 'image/png', width: 4, height: 3, bytes: 10 }).returning();
    photo = m!.id;
    await db.insert(t.projectMedia).values({ projectId: work, mediaId: photo, position: 0 });
    await db.execute(o.sql`insert into journal_entries (project_id, position, title, body, private_memo, excerpt_text) values (${work}, 0, 'Chain trunk', 'long body only for me', 'secret memo', 'It bends now'), (${work}, 1, '', 'nothing to publish', '', '')`);
  });

  it('opens for the owner only, with the journal excerpts and nothing private', async () => {
    const mine = await load('studio-story-start', who.a);
    expect(mine.data.photos).toEqual([photo]);
    expect(mine.data.version).toBe(0);
    expect(mine.data.journal).toEqual([expect.objectContaining({ title: 'Chain trunk', text: 'It bends now' })]);
    expect(JSON.stringify(mine.data)).not.toMatch(/secret memo|long body only for me/);
    expect((await load('studio-story-start', who.b)).notFound).toBe(true);
    expect((await load('studio-story-start', null)).redirect).toContain('/login');
  });

  it('shows the invite on the work page and the publish check only while there is no story', async () => {
    expect((await load('project', who.a)).data.storyStart).toBe(true);
    expect((await load('project', who.b)).data.storyStart).toBeUndefined();
    expect((await load('project', null)).data.storyStart).toBeUndefined();
    expect((await load('studio-project-publish', who.a)).data.page.storyless).toBe(true);

    const block = { id: randomUUID(), type: 'statement', hidden: false, data: { title: '', text: 'Why I made it' } };
    expect(await save({ blocks: [block] }, 0)).toMatchObject({ ok: true, version: 1 });

    expect((await load('project', who.a)).data.storyStart).toBeUndefined();
    expect((await load('studio-project-publish', who.a)).data.page.storyless).toBe(false);
    expect((await load('studio-story-start', who.a)).redirect).toBe(`/studio/projects/${work}/story`);
    // 늦게 보낸 시작 흐름의 저장(version 0)은 있던 스토리를 덮어쓰지 않는다
    expect(await save({ blocks: [] }, 0)).toMatchObject({ code: 'CONFLICT' });
  });

  it('is a 404 when creator space is off', async () => {
    process.env.CREATOR_SPACE_ENABLED = '0';
    expect((await load('studio-story-start', who.a)).notFound).toBe(true);
    expect((await load('project', who.a)).data.storyStart).toBeUndefined();
    process.env.CREATOR_SPACE_ENABLED = '1';
  });
});
