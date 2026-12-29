// 탐색 첫 화면 (E01, lefa_test DB, 실제 로더 경로): 플래그가 꺼지면 지금 그대로. 켜면 주제 · 제작 방식 거르기와 추천 묶음이
// 지금 목록에 나오는 공개 작품에서만 나온다 — 비공개 · 링크 공개 · 숨김 · 정지 · 차단은 나오지 않는다
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('explore home: filters and recommended blocks', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  const stamp = Date.now(); const flag = process.env.CREATOR_SPACE_ENABLED;
  const later = new Date(Date.now() + 3600_000);
  type Who = { id: string; cookie: string };
  const who: Record<'maker' | 'gone' | 'viewer', Who> = {} as never;
  const work: Record<'open' | 'secret' | 'link' | 'hidden' | 'gone', string> = {} as never;
  const post: Record<string, string> = {};
  const load = async (query: string, as?: Who) => wire.decode<{ data?: any }>(await (await app.request(`http://lefa.local/api/load/explore?${query}${query ? '&' : ''}__p=%7B%7D&__path=%2Fexplore`, { headers: as ? { cookie: `lefa_session=${as.cookie}` } : {} })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const mine = (ids: string[]) => Object.entries(post).filter(([, id]) => ids.includes(id)).map(([k]) => k).sort();

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['maker', 'gone', 'viewer'] as const) {
      const [u] = await db.insert(t.users).values({ email: `eh-${name}-${stamp}@t.local`, passwordHash: 'x', suspendedUntil: name === 'gone' ? later : null }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `EH ${name}`, handle: `eh-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: later });
      who[name] = { id: u!.id, cookie };
    }
    for (const name of ['open', 'secret', 'link', 'hidden', 'gone'] as const) {
      const owner = name === 'gone' ? who.gone.id : who.maker.id;
      const [m] = await db.insert(t.media).values({ ownerId: owner, kind: 'image', storageKey: `media/${owner}/eh-${name}-${stamp}.jpg`, mime: 'image/jpeg', width: 10, height: 10, bytes: 1 }).returning();
      const [pr] = await db.insert(t.projects).values({
        ownerId: owner, title: `EH ${name} ${stamp}`, slug: `eh-${name}-${stamp}`, permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: later,
        visibility: name === 'secret' ? 'private' : name === 'link' ? 'unlisted' : 'public', hiddenAt: name === 'hidden' ? new Date() : null,
        publishedCoverMediaId: m!.id, coverMediaId: m!.id, productionMethod: 'physical', topics: ['world', 'wip'],
      }).returning();
      work[name] = pr!.id;
      const [po] = await db.insert(t.posts).values({ authorId: owner, projectId: pr!.id, kind: 'progress', body: `EH ${name}`, visibility: 'public' }).returning();
      post[name] = po!.id;
      const story = { blocks: [
        { id: 'b1', type: 'detail', hidden: false, data: { title: 'Parts', points: [{ id: 'p1', title: `Scene ${name}`, description: '', alt: '', mediaId: m!.id, focus: null }] } },
        { id: 'b2', type: 'journal', hidden: false, data: { title: 'Log', entries: [{ id: 'e1', date: '2026-01-01', title: `Note ${name}`, text: 'why', mediaId: null }] } },
      ] } as import('@lefa/db').StoryContent;
      await db.insert(t.workStories).values({ workId: pr!.id, draft: story, version: 1, published: story, publishedMediaIds: [m!.id], publishedAt: later });
    }
    // 공개 시리즈 · 전시에 모든 작품을 담아도 공개 작품만 센다
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const [s] = await db.insert(t.series).values({ ownerId: who.maker.id, title: `EH series ${stamp}`, visibility: 'public', updatedAt: later }).returning();
    const [e] = await db.insert(t.exhibitions).values({ ownerId: who.maker.id, title: `EH show ${stamp}`, startsOn: day, endsOn: day, mode: 'page', visibility: 'public' }).returning();
    // 공개 작품이 0점인 시리즈는 더 최근에 고쳤어도 나오지 않는다
    const [none] = await db.insert(t.series).values({ ownerId: who.maker.id, title: `EH empty series ${stamp}`, visibility: 'public', updatedAt: new Date(later.getTime() + 1000) }).returning();
    await db.insert(t.seriesWorks).values({ seriesId: none!.id, projectId: work.secret, position: 0 });
    for (const [position, id] of [work.open, work.secret, work.link, work.hidden].entries()) {
      await db.insert(t.seriesWorks).values({ seriesId: s!.id, projectId: id, position });
      await db.insert(t.exhibits).values({ exhibitionId: e!.id, projectId: id, position });
    }
  });
  afterAll(async () => {
    if (flag === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = flag;
    await db.delete(t.users).where(o.inArray(t.users.id, Object.values(who).map((w) => w.id)));
  });

  it('stays as before while the flag is off', async () => {
    delete process.env.CREATOR_SPACE_ENABLED;
    const d = await load('topic=world&tab=latest');
    expect(d.creator).toBeNull();
    expect(d.tab).toBe('for-you');
    expect(d.filters.topic).toBeUndefined();
  });

  it('filters the feed and gallery by public works only', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    const d = await load('tab=latest&topic=world&made=physical');
    expect(mine(d.posts.map((p: { id: string }) => p.id))).toEqual(['open']);
    expect(mine((await load('tab=latest&made=digital')).posts.map((p: { id: string }) => p.id))).toEqual([]);
    const g = await load('view=gallery&topic=wip&sort=recent');
    expect(g.items.map((p: { id: string }) => p.id).filter((id: string) => Object.values(work).includes(id))).toEqual([work.open]);
    expect((await load('topic=nope')).creator.filters.topic).toBeUndefined();
  });

  it('builds the blocks and the intro from public works, the intro only when signed out', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    const d = await load('');
    const { blocks, samples } = d.creator;
    const text = JSON.stringify([blocks, samples, d.creator.extras]);
    for (const name of ['secret', 'link', 'hidden', 'gone']) { expect(text).not.toContain(work[name as 'secret']); expect(text).not.toContain(`Scene ${name}`); expect(text).not.toContain(`Note ${name}`); }
    expect(blocks.scenes[0]).toMatchObject({ workId: work.open, blockId: 'b1', pointId: 'p1', title: 'Scene open' });
    expect(blocks.notes[0]).toMatchObject({ workId: work.open, title: 'Note open', wip: true });
    expect(blocks.worlds[0]).toMatchObject({ title: `EH series ${stamp}`, works: 1 });
    expect(blocks.show).toMatchObject({ title: `EH show ${stamp}`, works: 1 });
    expect(text).not.toContain(`EH empty series ${stamp}`);
    expect(samples.find((x: { made: string }) => x.made === 'physical')).toBeTruthy();
    const signed = await load('', who.viewer);
    expect(signed.creator.samples).toEqual([]);
    expect((await load('tab=trending')).creator.blocks).toBeNull();
  });

  it('leaves works awaiting review out of every block', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    await db.insert(t.reports).values(Object.values(who).map((w) => ({ reporterId: w.id, targetKind: 'project', targetId: work.open, reason: 'spam' })));
    try {
      const { blocks } = (await load('')).creator;
      const text = JSON.stringify(blocks);
      expect(text).not.toContain(work.open);
      expect(text).not.toContain(`EH series ${stamp}`);
      expect(text).not.toContain(`EH show ${stamp}`);
    } finally { await db.delete(t.reports).where(o.eq(t.reports.targetId, work.open)); }
  });

  it('leaves out blocked makers', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    await db.insert(t.blocks).values({ blockerId: who.viewer.id, blockedId: who.maker.id });
    const d = await load('', who.viewer);
    const text = JSON.stringify([d.creator.blocks, d.creator.extras, d.posts]);
    expect(text).not.toContain(work.open);
    expect(text).not.toContain(`EH series ${stamp}`);
    expect(text).not.toContain(`EH show ${stamp}`);
  });
});
