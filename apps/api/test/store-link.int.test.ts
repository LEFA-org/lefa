// 구매 계획 줄 → 가장 싼 판매자 매장 (lefa_test DB): 주인만 · 남의 목록 404 · 입력 검증 · 계획에 없는 줄 404 · 판매자 없음 · 한도 소진 · 조회 실패는 이유와 함께 폴백
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({
  getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null),
  requireViewer: async () => ({ id: viewer.id }),
}));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('store link', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let action: typeof import('../src/actions/store-link'); let lib: typeof import('../src/lib/parts/store-link'); let pp: typeof import('../src/lib/parts/part-price'); let bl: typeof import('../src/lib/bricklink');
  let me = ''; let other = ''; let listId = ''; let item = { itemId: '', blColor: 0 };
  const stamp = Date.now();

  beforeAll(async () => {
    const storage = mkdtempSync(join(tmpdir(), 'lefa-store-link-'));
    process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'fake';
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 4: ['Red', '#FF0000'] }, parts: { '3001': ['Brick 2 x 4', '3001', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    action = await import('../src/actions/store-link'); lib = await import('../src/lib/parts/store-link'); pp = await import('../src/lib/parts/part-price'); bl = await import('../src/lib/bricklink');
    const [u] = await db.insert(t.users).values({ email: `sl-${stamp}@t.local`, passwordHash: 'x' }).returning(); me = u!.id;
    const [u2] = await db.insert(t.users).values({ email: `sl2-${stamp}@t.local`, passwordHash: 'x' }).returning(); other = u2!.id;
    await db.insert(t.profiles).values([{ userId: me, displayName: 'Me', country: 'KR' }, { userId: other, displayName: 'Other' }]);
    const [l] = await db.insert(t.wantedLists).values({ ownerId: me, name: 'Store link' }).returning(); listId = l!.id;
    // 계획 한 줄 (워커 대신 ready 상태로 바로 넣는다)
    const buy = { itemId: '3001', blColor: 5, condition: 'N', qty: 4, hidden: false, unit: 0.1, reasons: [], alts: [] };
    await db.insert(t.wantedPlans).values({ listId, ownerId: me, status: 'ready', currency: 'USD', prefs: {} as never, snapshot: { lines: [] } as never, plan: { lines: [{ part: '3001', color: 4, buys: [buy] }] } as never });
    item = { itemId: '3001', blColor: 5 };
    viewer.id = me;
  });
  afterEach(() => { delete process.env.MARKET_DAILY_BUDGET; bl.setBricklinkFetch(null); pp.clearLotsCache(); viewer.id = me; });
  afterAll(() => { delete process.env.MARKET_PROVIDER; });

  it('gives the owner the cheapest seller’s store for a part in the plan (fake source, ship to KR skips far stores)', async () => {
    for (const cond of ['N', 'U', 'X']) expect(await action.cheapestStore(listId, item.itemId, item.blColor, cond), cond).toEqual({ store: 'japan_shop', lot: 700_000_000 });
  });
  it('is a 404 for someone else’s list, for a logged-out visitor, and for a part that is not in the plan', async () => {
    viewer.id = other; await expect(action.cheapestStore(listId, item.itemId, item.blColor, 'N')).rejects.toBeTruthy();
    viewer.id = ''; await expect(action.cheapestStore(listId, item.itemId, item.blColor, 'N')).rejects.toBeTruthy();
    viewer.id = me; await expect(action.cheapestStore(listId, '3023', 5, 'N')).rejects.toBeTruthy();
    await expect(action.cheapestStore(listId, item.itemId, 99, 'N')).rejects.toBeTruthy();
    await expect(action.cheapestStore('not-a-uuid', item.itemId, item.blColor, 'N')).rejects.toBeTruthy();
  });
  it('rejects malformed input without asking anyone', async () => {
    for (const [i, c, k] of [['../x', 5, 'N'], ['3001 ', 5, 'N'], ['', 5, 'N'], ['3001', 1.5, 'N'], ['3001', -1, 'N'], ['3001', 99999, 'N'], ['3001', 5, 'Z'], ['3001', 5, 'n'], ['3001', Number.NaN, 'N']] as const) {
      await expect(action.cheapestStore(listId, i, c, k), `${i} ${c} ${k}`).rejects.toBeTruthy();
    }
  });

  // 실제 조회 경로 (BrickLink 모사 응답): 이유와 함께 { store: null }로 폴백
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
  const lots = (rows: [string, number, number?][]) => ({ meta: { code: 200, message: 'ok', description: '' }, data: { total_count: rows.length, lots: rows.map(([store, unit, lot]) => ({ qty: 5, unit_price: String(unit), store, seller: store, ...(lot ? { lot_id: lot } : {}), seller_country_code: 'JP', seller_country: 'Japan', feedback: 10 })) } });
  it('both N and U are asked for an “any” row and the cheaper store wins', async () => {
    bl.setBricklinkFetch(((u: string) => reply(200, new URL(u).searchParams.get('new_or_used') === 'U' ? lots([['used_cheap', 0.05]]) : lots([['new_shop', 0.2]]))(u as never)) as unknown as typeof fetch);
    expect(await lib.lookupStore('bricklink', 'USD', 'T1', 1, 'X', null)).toEqual({ store: 'used_cheap' });
    expect(await lib.lookupStore('bricklink', 'USD', 'T1', 1, 'N', null)).toEqual({ store: 'new_shop' });
  });
  it('carries the cheapest lot’s number from the mimic server so the page can open that seller’s lot', async () => {
    bl.setBricklinkFetch(reply(200, lots([['dear_shop', 0.9, 111], ['cheap_shop', 0.1, 222]])));
    expect(await lib.lookupStore('bricklink', 'USD', 'T7', 1, 'N', null)).toEqual({ store: 'cheap_shop', lot: 222 });
    bl.setBricklinkFetch(reply(200, lots([['cheap_shop', 0.1, -5]]))); // 이상한 번호는 버리고 매장 첫 화면까지만
    expect(await lib.lookupStore('bricklink', 'USD', 'T8', 1, 'N', null)).toEqual({ store: 'cheap_shop' });
  });
  it('falls back with a reason: nobody selling, budget used up, and lookup failure (the real API has no seller route)', async () => {
    bl.setBricklinkFetch(reply(404, { meta: { code: 404, message: 'Not Found', description: '' } }));
    expect(await lib.lookupStore('bricklink', 'USD', 'T2', 1, 'N', null)).toEqual({ store: null, why: 'none' });
    const used = async () => (await db.select().from(t.marketCalls).where(o.and(o.eq(t.marketCalls.source, 'bricklink'), o.eq(t.marketCalls.day, new Date().toISOString().slice(0, 10)))))[0]?.calls ?? 0;
    bl.setBricklinkFetch(reply(503, { meta: { code: 503, message: 'Service Unavailable', description: '' } }));
    const before = await used();
    expect(await lib.lookupStore('bricklink', 'USD', 'T3', 1, 'N', null)).toEqual({ store: null, why: 'off' });
    expect(await used(), 'a failed lookup used up today’s BrickLink call budget').toBe(before); // 못 읽었으면 호출 셈에서 거둔다
    process.env.MARKET_DAILY_BUDGET = '0';
    expect(await lib.lookupStore('bricklink', 'USD', 'T4', 1, 'N', null)).toEqual({ store: null, why: 'limit' });
    expect(await lib.lookupStore(null, 'USD', 'T5', 1, 'N', null)).toEqual({ store: null, why: 'off' });
  });
  it('does not ask or count anything where the seller route does not exist (production): off right away', async () => {
    process.env.MARKET_PROVIDER = 'bricklink'; Object.assign(process.env, { BRICKLINK_CONSUMER_KEY: 'k', BRICKLINK_CONSUMER_SECRET: 's', BRICKLINK_TOKEN: 't', BRICKLINK_TOKEN_SECRET: 'ts' });
    let asked = 0;
    bl.setBricklinkFetch((() => { asked++; throw new Error('asked BrickLink'); }) as unknown as typeof fetch);
    try { expect(await action.cheapestStore(listId, item.itemId, item.blColor, 'N')).toEqual({ store: null, why: 'off' }); expect(asked).toBe(0); } // 게이트가 없으면 모의 fetch가 불리고(asked 1) 오류는 삼켜져 같은 'off'가 나온다 — 그래서 호출 수로 증명한다
    finally { process.env.MARKET_PROVIDER = 'fake'; for (const k of ['BRICKLINK_CONSUMER_KEY', 'BRICKLINK_CONSUMER_SECRET', 'BRICKLINK_TOKEN', 'BRICKLINK_TOKEN_SECRET']) delete process.env[k]; }
  });
  it('stops after the hourly limit with why “limit” (the page then opens the listing)', async () => {
    const seen: unknown[] = [];
    for (let i = 0; i < 70; i++) { const r = await action.cheapestStore(listId, item.itemId, item.blColor, 'N'); seen.push(r); if ('why' in r) break; }
    const last = seen[seen.length - 1];
    expect(last).toEqual({ store: null, why: 'limit' });
    expect(seen.length).toBeGreaterThan(30); expect(seen.slice(0, -1).every((r) => (r as { store: string }).store === 'japan_shop')).toBe(true);
  });
  it('still answers from the side that worked when only one of N and U fails', async () => {
    bl.setBricklinkFetch(((u: string) => (new URL(u).searchParams.get('new_or_used') === 'U' ? reply(503, { meta: { code: 503, message: 'x', description: '' } }) : reply(200, lots([['new_only', 0.3]])))(u as never)) as unknown as typeof fetch);
    expect(await lib.lookupStore('bricklink', 'USD', 'T6', 1, 'X', null)).toEqual({ store: 'new_only' });
  });
});
