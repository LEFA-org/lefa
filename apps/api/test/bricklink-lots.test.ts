// 판매자 lot 읽기 (모사 서버의 /lots 확장): 모양을 바꿔 읽고, 파는 곳이 없으면 null, 못 읽으면 던진다
import { afterEach, describe, expect, it } from 'vitest';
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
