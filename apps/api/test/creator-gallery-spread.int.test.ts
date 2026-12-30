// R11: 둘러보기 갤러리에서 같은 작가의 작품이 줄줄이 이어지지 않게 — 순서만 바꾸고, 거르기 · 정렬 · 더 보기에서 빠지거나 겹치지 않는다
import { describe, expect, it, afterAll, beforeAll } from 'vitest';
import { spreadByOwner } from '../src/lib/spread';

const run = (xs: string[]) => xs.reduce<{ max: number; n: number; last: string }>((a, o) => { const n = o === a.last ? a.n + 1 : 1; return { max: Math.max(a.max, n), n, last: o }; }, { max: 0, n: 0, last: '' }).max;
const spread = (s: string) => spreadByOwner([...s].map((owner, i) => ({ owner, i })), (x) => x.owner, 2);
const owners = (s: string) => spread(s).map((x) => x.owner).join('');

describe('spreadByOwner', () => {
  it('lets at most two of one creator stand together, moving the next creator up', () => {
    expect(owners('aaaabb')).toBe('aabaab');
    expect(owners('ab')).toBe('ab');
    expect(owners('aabbaa')).toBe('aabbaa');
  });
  it('keeps every item once, and keeps each creator’s own order', () => {
    const out = spread('aaaaaaabbcab');
    expect(out.map((x) => x.i).sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
    const mine = out.filter((x) => x.owner === 'a').map((x) => x.i);
    expect(mine).toEqual([...mine].sort((a, b) => a - b));
  });
  it('when only one creator is left, shows the rest instead of dropping them', () => expect(owners('aaaaab')).toBe('aabaaa'));
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('explore gallery: one creator does not fill a stretch', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  const stamp = Date.now(); const flag = process.env.CREATOR_SPACE_ENABLED;
  // 이 시험의 작품만 걸리게 분류를 따로 둔다
  const category = `spread-${stamp}`;
  const users: string[] = []; const ownerOf = new Map<string, string>(); let newestFirst: string[] = [];
  type Card = { id: string; owner: { id: string } };
  const load = async (query: string) => wire.decode<{ data?: { items: Card[]; total: number; hasMore: boolean } }>(await (await app.request(`http://lefa.local/api/load/explore?view=gallery&category=${category}&${query}&__p=%7B%7D&__path=%2Fexplore`)).text()).data!;

  beforeAll(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['many', 'two', 'three']) {
      const [u] = await db.insert(t.users).values({ email: `sp-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `SP ${name}`, handle: `sp-${name}-${stamp}` });
      users.push(u!.id);
    }
    // 최신순으로 54점: 앞 34점이 한 사람, 뒤 20점이 두 사람 — 다른 사람의 작품은 첫 쪽(30점)의 순위 밖에 있다
    const made = Array.from({ length: 54 }, (_, i) => (i < 34 ? users[0]! : users[i % 2 ? 1 : 2]!));
    for (const [i, owner] of made.entries()) {
      const [pr] = await db.insert(t.projects).values({ ownerId: owner, title: `SP ${i} ${stamp}`, slug: `sp-${i}-${stamp}`, category, permissions: t.DEFAULT_PERMISSIONS,
        status: 'published', visibility: 'public', publishedAt: new Date(stamp - i * 60_000) }).returning();
      ownerOf.set(pr!.id, owner); newestFirst.push(pr!.id);
    }
  });
  afterAll(async () => {
    if (flag === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = flag;
    await db.delete(t.users).where(o.inArray(t.users.id, users));
  });

  it('recent: newest first stays newest first, even when one creator fills the page', async () => {
    const one = await load('sort=recent');
    const both = await load('sort=recent&page=2');
    expect(one.items.map((x) => x.id)).toEqual(newestFirst.slice(0, 30));
    expect(both.items.map((x) => x.id)).toEqual(newestFirst);
  });

  for (const sort of ['popular', 'recommended']) {
    it(`${sort}: the other creators come up, and two pages hold every work once`, async () => {
      const one = await load(`sort=${sort}`);
      const both = await load(`sort=${sort}&page=2`);
      expect(one.total).toBe(54);
      expect(one.items).toHaveLength(30);
      expect(run(one.items.map((x) => x.owner.id))).toBeLessThanOrEqual(2);
      expect(one.items.filter((x) => x.owner.id !== users[0]).length).toBe(10);
      // 더 보기: 앞 30점은 그대로이고, 합치면 54점이 한 번씩
      expect(both.items.slice(0, 30).map((x) => x.id)).toEqual(one.items.map((x) => x.id));
      expect([...both.items.map((x) => x.id)].sort()).toEqual([...newestFirst].sort());
      expect(run(both.items.map((x) => x.owner.id))).toBeLessThanOrEqual(2);
      expect(both.hasMore).toBe(false);
    });
  }

  it('with the creator space off the order is the one from before', async () => {
    process.env.CREATOR_SPACE_ENABLED = '0';
    try {
      const r = await load('sort=popular');
      expect(r.items.map((x) => x.id)).toEqual(newestFirst.slice(0, 30));
    } finally { process.env.CREATOR_SPACE_ENABLED = '1'; }
  });
});
