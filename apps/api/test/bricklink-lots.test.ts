// 판매자 lot 읽기 (모사 서버의 /lots 확장): 모양을 바꿔 읽고, 파는 곳이 없으면 null, 못 읽으면 던진다
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setBricklinkFetch, stockLots } from '../src/lib/bricklink';

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
const ok = (data: unknown) => reply(200, { meta: { code: 200, message: 'ok', description: '' }, data });
afterEach(() => setBricklinkFetch(null));

describe('stockLots', () => {
  it('reads each lot’s seller country, store, quantity and price, and asks for the colour, condition, currency and ship-to', async () => {
    let asked = '';
    setBricklinkFetch(((u: string) => { asked = u; return ok({ total_count: 1464, lots: [
      { qty: 8, unit_price: '14.3054', currency: 'KRW', store: 'Store A', seller_country_code: 'nl', seller_country: 'Netherlands', feedback: 2004, condition: 'N' },
      { qty: 1, unit_price: '21.4581', currency: 'KRW', store: 'Store B', seller_country_code: 'IT', seller_country: 'Italy', feedback: null, condition: 'N' },
    ] })(u as never) }) as unknown as typeof fetch);
    const r = await stockLots('3024', 88, 'N', 'KRW', 'KR', 5);
    expect(r).toEqual({ total: 1464, lots: [
      { qty: 8, unit: 14.3054, store: 'Store A', countryCode: 'NL', country: 'Netherlands', feedback: 2004 },
      { qty: 1, unit: 21.4581, store: 'Store B', countryCode: 'IT', country: 'Italy', feedback: null },
    ] });
    const q = new URL(asked); expect(q.pathname).toMatch(/\/items\/PART\/3024\/lots$/);
    expect(Object.fromEntries(q.searchParams)).toEqual({ color_id: '88', new_or_used: 'N', currency_code: 'KRW', limit: '5', ship_to: 'KR' });
  });
  it('drops lots without a usable price or quantity, and says null when nobody is selling', async () => {
    setBricklinkFetch(ok({ total_count: 2, lots: [{ qty: 0, unit_price: '3', store: 'x', seller_country_code: 'US' }, { qty: 2, unit_price: 'n/a', store: 'y', seller_country_code: 'US' }] }));
    expect(await stockLots('3024', 88, 'U', 'USD', null)).toBeNull();
    setBricklinkFetch(reply(404, { meta: { code: 404, message: 'Not Found', description: 'Item not found' } }));
    expect(await stockLots('zzzz', 1, 'N', 'USD', null)).toBeNull();
  });
  it('throws when the server can’t answer (the real BrickLink API has no /lots route), so the page can say “seller details aren’t available”', async () => {
    setBricklinkFetch(reply(503, { meta: { code: 503, message: 'Service Unavailable', description: '(turn) upstream unavailable' } }));
    await expect(stockLots('3024', 88, 'N', 'USD', null)).rejects.toThrow(/BrickLink 503/);
  });
});

// 시세 · 색은 공식 API로 내고 판매자 목록(/lots)만 프록시(BRICKLINK_BASE_URL)로 — 공식이 401이면(서버 IP 미등록 등) 프록시로 되묻는다
// (환경값을 새로 읽어야 하니 모듈을 다시 가져온다)
describe('official + proxy mix', () => {
  afterEach(() => { setBricklinkFetch(null); delete process.env.BRICKLINK_OFFICIAL_BASE; delete process.env.BRICKLINK_PACE_MS; delete process.env.BRICKLINK_BASE_URL; });

  it('asks prices of the official API, falls back to the proxy on 401, and always asks lots of the proxy', async () => {
    process.env.BRICKLINK_BASE_URL = 'http://127.0.0.1:4150/api/store/v1';
    process.env.BRICKLINK_OFFICIAL_BASE = 'https://api.bricklink.com/api/store/v1';
    process.env.BRICKLINK_PACE_MS = '0';
    const asked: string[] = [];
    vi.resetModules();
    const bl = await import('../src/lib/bricklink');
    const fetcher = ((u: string) => {
      asked.push(u);
      const url = new URL(u);
      if (url.host === '127.0.0.1:4150') return ok({ qty_avg_price: '0.2000', min_price: '0.0500', unit_quantity: 40, total_quantity: 5000 })(u as never);
      if (asked.filter((x) => x === u).length === 1) return reply(401, { meta: { code: 401, message: 'Unauthorized', description: 'CONSUMER_KEY_UNKNOWN: IP not registered' } })(u as never);
      return ok({ qty_avg_price: '0.2200', min_price: '0.0600', unit_quantity: 30, total_quantity: 4000 })(u as never);
    }) as unknown as typeof fetch;
    bl.setBricklinkFetch(fetcher);
    const q = await bl.stockQuote('3001', 5, 'N', 'USD');
    expect(q?.unit).toBe(0.2); // 공식 401 → 프록시로 되물어 답을 잃지 않는다
    expect(asked[0]?.startsWith('https://api.bricklink.com/api/store/v1/items/PART/3001/price')).toBe(true);
    expect(asked[1]?.startsWith('http://127.0.0.1:4150/api/store/v1/items/PART/3001/price')).toBe(true);
    expect(asked).toHaveLength(2);
  });

  it('keeps lots on the proxy even when the official API is configured', async () => {
    process.env.BRICKLINK_BASE_URL = 'http://127.0.0.1:4150/api/store/v1';
    process.env.BRICKLINK_OFFICIAL_BASE = 'https://api.bricklink.com/api/store/v1';
    process.env.BRICKLINK_PACE_MS = '0';
    let asked = '';
    vi.resetModules();
    const bl = await import('../src/lib/bricklink');
    bl.setBricklinkFetch(((u: string) => { asked = u; return ok({ total_count: 1, lots: [{ qty: 4, unit_price: '1.0000', store: 'A', seller_country_code: 'KR', seller_country: 'South Korea', feedback: 1 }] })(u as never); }) as unknown as typeof fetch);
    expect(await bl.stockLots('3024', 88, 'N', 'USD', null)).not.toBeNull();
    expect(asked.startsWith('http://127.0.0.1:4150/api/store/v1/items/PART/3024/lots')).toBe(true);
  });
});
