// 상세(싼 매물 목록) 조회가 실패해도 전에 받은 목록을 지키고, 다시 물을 수 있는 시각까지는 호출하지 않는다 (PRD 작업 04 · T11)
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('detail failure keeps the earlier list', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let market: typeof import('../src/lib/parts/market'); let lookup: typeof import('../src/lib/parts/estimate-lookup'); let bl: typeof import('../src/lib/bricklink');
  const asked: string[] = [];
  const old = { unit: 0.2, min: 0.1, qty: 500, lots: 10, ladder: [[10, 0.1], [20, 0.2]] as [number, number][], detail: { status: 'ok' as const } };
  const row = () => db.select().from(t.marketQuotes).where(o.and(o.eq(t.marketQuotes.source, 'bricklink'), o.eq(t.marketQuotes.itemId, 'D1')));

  beforeAll(async () => {
    const storage = mkdtempSync(join(tmpdir(), 'lefa-md-')); process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'bricklink'; process.env.MARKET_DAILY_BUDGET = '100';
    process.env.BRICKLINK_BASE_URL = 'http://127.0.0.1:4150/api/store/v1'; process.env.BRICKLINK_PACE_MS = '0';
    Object.assign(process.env, { BRICKLINK_CONSUMER_KEY: 'ck', BRICKLINK_CONSUMER_SECRET: 'cs', BRICKLINK_TOKEN: 'tk', BRICKLINK_TOKEN_SECRET: 'ts' });
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 4: ['Red', '#C91A09'] }, parts: {} }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    bl = await import('../src/lib/bricklink'); market = await import('../src/lib/parts/market'); lookup = await import('../src/lib/parts/estimate-lookup');
    bl.setBricklinkFetch(async (input) => {
      const u = new URL(String(input)); asked.push(u.pathname.endsWith('/lots') ? 'lots' : 'price');
      if (u.pathname.endsWith('/lots')) return Response.json({ meta: { code: 503, message: 'down' } }, { status: 503 });
      return Response.json({ meta: { code: 200, message: 'OK' }, data: { qty_avg_price: '0.3000', min_price: '0.1000', unit_quantity: 10, total_quantity: 500 } });
    });
    await db.delete(t.marketQuotes).where(o.eq(t.marketQuotes.itemId, 'D1'));
    await db.insert(t.marketQuotes).values({ source: 'bricklink', itemId: 'D1', color: 5, condition: 'N', currency: 'USD', quote: old, fetchedAt: new Date(Date.now() - 3 * 24 * 3600_000) });
  });
  afterAll(async () => { bl?.setBricklinkFetch(null); await db?.delete(t.marketQuotes).where(o.eq(t.marketQuotes.itemId, 'D1')); for (const k of ['MARKET_PROVIDER', 'BRICKLINK_BASE_URL', 'BRICKLINK_PACE_MS', 'MARKET_DAILY_BUDGET', 'BRICKLINK_CONSUMER_KEY', 'BRICKLINK_CONSUMER_SECRET', 'BRICKLINK_TOKEN', 'BRICKLINK_TOKEN_SECRET']) delete process.env[k]; });

  it('keeps the old list and its time, notes when it may be asked again, and does not ask again before then even though the price is older than a day', async () => {
    const line = { part: 'x', color: 4, qty: 5, bl: { itemId: 'D1', color: 5 } };
    const first = await lookup.lookupWorkPrices('p', [line]).result;
    expect(first).toMatchObject({ asked: 1, detailFailed: 1 }); expect(first.retryAt).not.toBeNull();
    const [r] = await row();
    expect(r!.quote!.ladder).toEqual(old.ladder); // 이전 목록 유지
    expect(Date.now() - r!.fetchedAt.getTime()).toBeGreaterThan(2 * 24 * 3600_000); // 새 시세로 덮지 않았다
    expect(Date.parse(r!.quote!.detail!.retryAt!)).toBeGreaterThan(Date.now());
    asked.length = 0;
    const again = await lookup.lookupWorkPrices('p2', [line]).result; // 24시간이 지난 칸이지만 재시도 시각 전이다
    expect(again).toMatchObject({ asked: 0 }); expect(asked).toEqual([]);
  });
});
