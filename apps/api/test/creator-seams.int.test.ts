// 창작자 공간의 화면 사이 이음새 (통합 — lefa_test DB): 작품 화면의 ?series= 이전 · 다음 · 참여 전시 칸(표지, 관람 페이지 없는 전시, 끝난 '안내만') ·
// 시리즈 · 전시를 비공개로 바꾸거나 지우면 /r/ 짧은 주소가 닫힌다
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)('creator space seams', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let story: typeof import('../src/lib/story'); let links: typeof import('../src/lib/short-links');
  let series: typeof import('../src/lib/series'); let exhibitions: typeof import('../src/lib/exhibitions');
  const stamp = Date.now();
  let me = ''; let other = '';
  const works: string[] = [];

  const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
  const picks = (ids: string[]) => JSON.stringify(ids.map((id) => ({ id, note: '' })));
  const saveSeries = async (f: Record<string, string>) => { const r = await series.saveSeries(me, form(f)); if (typeof r === 'string' || 'error' in r) throw new Error(JSON.stringify(r)); return r.id; };
  const saveEx = async (f: Record<string, string>) => { const r = await exhibitions.saveExhibition(me, form(f)); if (typeof r === 'string' || 'error' in r) throw new Error(JSON.stringify(r)); return r.id; };

  beforeAll(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    story = await import('../src/lib/story'); links = await import('../src/lib/short-links');
    series = await import('../src/lib/series'); exhibitions = await import('../src/lib/exhibitions');
    const ids: string[] = [];
    for (const name of ['a', 'b']) {
      const [u] = await db.insert(t.users).values({ email: `seam-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Seam ${name}`, handle: `sm${name}${stamp}` });
      ids.push(u!.id);
    }
    [me, other] = ids as [string, string];
    for (const [i, visibility] of (['public', 'public', 'public', 'private'] as const).entries()) {
      const [m] = await db.insert(t.media).values({ ownerId: me, kind: 'image', storageKey: `media/seam/${stamp}-${i}.png`, mime: 'image/png', bytes: 1 }).returning();
      const [p] = await db.insert(t.projects).values({ ownerId: me, title: `Seam ${i}`, slug: `seam-${i}-${stamp}`, status: 'published', visibility, permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date(), coverMediaId: m!.id, publishedCoverMediaId: m!.id }).returning();
      works.push(p!.id);
    }
  });

  it('follows the series a visitor came from, skipping works that are not public', async () => {
    const first = await saveSeries({ title: 'First made', visibility: 'public', works: picks([works[0]!, works[1]!]) });
    const linkOnly = await saveSeries({ title: 'Link only', visibility: 'unlisted', works: picks([works[2]!, works[3]!, works[0]!, works[1]!]) });
    const hidden = await saveSeries({ title: 'Hidden', works: picks([works[0]!]) });

    expect((await story.storyRelated(other, works[0]!, me)).series?.id).toBe(first);
    const via = await story.storyRelated(other, works[0]!, me, linkOnly);
    expect(via.series).toMatchObject({ id: linkOnly, position: 2, count: 3 });
    expect([via.prev?.id, via.next?.id]).toEqual([works[2], works[1]]);
    // 남의 비공개 시리즈 · 이 작품이 없는 시리즈 · 엉뚱한 값은 따르지 않는다
    expect(await story.seriesNav(other, works[0]!, me, hidden)).toBeNull();
    expect((await story.storyRelated(other, works[0]!, me, hidden)).series?.id).toBe(first);
    expect((await story.seriesNav(me, works[0]!, me, hidden))?.series.id).toBe(hidden);
    expect(await story.seriesNav(other, works[2]!, me, first)).toBeNull();
    expect(await story.seriesNav(other, works[0]!, me, 'nope')).toBeNull();
  });

  it('shows an exhibition on the work page with a cover, and only links one that has a page', async () => {
    const page = await saveEx({ title: 'Page', mode: 'page', visibility: 'public', startsOn: '2999-01-01', works: picks([works[1]!, works[0]!]) });
    const record = await saveEx({ title: 'Record', mode: 'record', visibility: 'public', works: picks([works[0]!]) });
    const over = await saveEx({ title: 'Over', mode: 'page', visibility: 'public', startsOn: '2000-01-01', endsOn: '2000-01-02', endedBehavior: 'notice', works: picks([works[0]!]) });

    const shown = (await story.storyRelated(other, works[0]!, me)).exhibitions;
    expect(shown.map((e) => [e.id, e.page])).toEqual([[page, true], [record, false]]);
    expect(shown.map((e) => e.id)).not.toContain(over);
    // 현장 사진이 없으면 순서상 첫 공개 작품의 표지
    expect(shown[0]!.cover).toContain(`${stamp}-1.png`);
  });

  it('closes a short address when a series or exhibition turns private or is deleted', async () => {
    const sid = await saveSeries({ title: 'Linked', visibility: 'public', works: picks([works[0]!]) });
    const eid = await saveEx({ title: 'Linked', mode: 'page', visibility: 'public', works: picks([works[0]!]) });
    const s = (await links.ensureTargetLink('series', sid, me))!; const e = (await links.ensureTargetLink('exhibition', eid, me))!;
    expect(await links.shortLinkTarget(s)).toBe(`/@sma${stamp}/series/${sid}`);
    expect(await links.shortLinkTarget(e)).toBe(`/exhibitions/${eid}`);

    await saveSeries({ id: sid, title: 'Linked', visibility: 'private', works: picks([works[0]!]) });
    await saveEx({ id: eid, title: 'Linked', mode: 'page', visibility: 'private', works: picks([works[0]!]) });
    expect([await links.shortLinkTarget(s), await links.shortLinkTarget(e)]).toEqual([null, null]);

    expect(await series.deleteSeries(me, sid)).toBe(true);
    expect(await exhibitions.deleteExhibition(me, eid)).toBe(true);
    for (const id of [sid, eid]) expect(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.targetId, id))).toHaveLength(0);
  });
});
