// 서비스 계층 시험 — 캐시 · 오래된 캐시 · 429 회로 · 응답 모양. 브라우저 자리에 가짜 읽기를 끼운다
import { describe, expect, it, vi } from 'vitest';
import { MemoryStore } from '../src/cache';
import { Breaker, QuotaError } from '../src/breaker';
import { Usage } from '../src/usage';
import { BlMap } from '../src/blmap';
import { Service, type ScraperLike } from '../src/service';
import { parseRoute } from '../src/route';
import type { PricePage } from '../src/parse';
import { cfg } from './helpers';

const PAGE: PricePage = {
  currency: 'US $',
  sold: [null, null],
  stock: [{ lots: 1952, qty: 320160, min: 0.04, avg: 0.14, qtyAvg: 0.11, max: 1.44 }, { lots: 3251, qty: 155880, min: 0.01, avg: 0.09, qtyAvg: 0.08, max: 2 }],
};

function setup(over: Partial<ScraperLike> = {}, cfgOver: Record<string, unknown> = {}) {
  const t = { now: 1_000_000 };
  const store = new MemoryStore(() => t.now);
  const c = cfg(cfgOver);
  const breaker = new Breaker(store, c.quotaBackoffMs, c.quotaBackoffMaxMs, () => t.now);
  const scraper: ScraperLike = {
    price: vi.fn(async () => ({ ok: PAGE })),
    colors: vi.fn(async () => ({ ok: [{ color_id: 7, quantity: 10 }, { color_id: 5, quantity: 30 }] })),
    lots: vi.fn(async () => ({ ok: { total: 5, lots: [] } })),
    shipping: vi.fn(async () => ({ notFound: true as const })),
    ...over,
  };
  const fx = vi.fn(async (a: number, f: string, to: string) => { if (f === 'TWD') throw new Error('no rate'); return a * (to === 'KRW' ? 1400 : 1); });
  const svc = new Service({
    cfg: c, store, scraper, fx, breaker, now: () => t.now,
    usage: new Usage(store, c.keepAliveMs, () => t.now),
    blmap: new BlMap(c, store, fetch, async () => { }, () => t.now),
    image: async () => ({ ok: { url: 'https://img.bricklink.com/x.png' } }),
  });
  const get = (path: string) => svc.handle(parseRoute('GET', new URL('https://x.test' + path)));
  return { t, store, scraper, svc, get, breaker, fx };
}
const PRICE = '/api/store/v1/items/PART/3001/price?color_id=7&guide_type=stock&new_or_used=N&currency_code=USD';

describe('가격: 응답 모양 · 캐시', () => {
  it('실제 API 꼴(4자리 문자열 · 수량 숫자)로 내고, 두 번째는 캐시(브라우저를 부르지 않는다)', async () => {
    const { get, scraper } = setup();
    const a = await get(PRICE);
    expect(a.status).toBe(200);
    expect(a.body).toEqual({ meta: { code: 200, message: 'Request processed successfully', description: '' }, data: { avg_price: '0.1400', qty_avg_price: '0.1100', min_price: '0.0400', max_price: '1.4400', unit_quantity: 1952, total_quantity: 320160 } });
    expect(a.headers['x-bl-turn-source']).toBe('upstream');
    const b = await get(PRICE);
    expect(b.headers['x-bl-turn-source']).toBe('cache');
    expect(scraper.price).toHaveBeenCalledTimes(1);
  });
  it('화면 통화(USD)와 다른 통화(KRW)로 물으면 낼 때 바꾼다 — 캐시 키에 통화가 섞이지 않는다', async () => {
    const { get, scraper } = setup();
    const krw = await get(PRICE.replace('USD', 'KRW'));
    expect((krw.body as any).data.qty_avg_price).toBe('154.0000');
    await get(PRICE);                                          // USD로 다시 — 같은 캐시
    expect(scraper.price).toHaveBeenCalledTimes(1);
  });
  it('같은 키를 동시에 물으면 한 번만 읽는다', async () => {
    let n = 0;
    const { get } = setup({ price: async () => { n++; await new Promise((r) => setTimeout(r, 5)); return { ok: PAGE }; } });
    await Promise.all([get(PRICE), get(PRICE), get(PRICE)]);
    expect(n).toBe(1);
  });
  it('TTL(30분)이 지나면 다시 읽는다', async () => {
    const { get, scraper, t } = setup();
    await get(PRICE);
    t.now += 31 * 60_000;
    expect((await get(PRICE)).headers['x-bl-turn-source']).toBe('upstream');
    expect(scraper.price).toHaveBeenCalledTimes(2);
  });
  it('가격 없이 읽힌 lot이 있으면 0.0000으로 속이지 않고 503', async () => {
    const { get } = setup({ price: async () => ({ ok: { ...PAGE, stock: [{ lots: 5, qty: 9, min: null, avg: null, qtyAvg: null, max: null }, null] } }) });
    expect((await get(PRICE)).status).toBe(503);
  });
  it('없는 부품은 404(캐시 24시간) — 두 번째는 읽지 않는다', async () => {
    const price = vi.fn(async () => ({ notFound: true as const }));
    const { get } = setup({ price });
    expect((await get(PRICE)).status).toBe(404);
    expect((await get(PRICE)).headers['x-bl-turn-source']).toBe('cache');
    expect(price).toHaveBeenCalledTimes(1);
  });
  it('유효 부품이어도 그 새것/중고 요약이 없으면 404 (그 색으로는 살 수 없다)', async () => {
    const { get } = setup({ price: async () => ({ ok: { ...PAGE, stock: [PAGE.stock[0], null] } }) });
    expect((await get(PRICE.replace('N&', 'U&'))).status).toBe(404);
  });
});

describe('429 회로 차단 · 오래된 캐시', () => {
  it('429면 503 + retry-after, 회로가 걸려 다음 요청은 브라우저를 아예 부르지 않는다', async () => {
    const price = vi.fn(async () => { throw new QuotaError(); });
    const { get, breaker, t } = setup({ price });
    breaker.trip();                                          // (실제로는 브라우저 풀이 429를 보면 건다)
    const a = await get(PRICE);
    expect(a.status).toBe(503);
    expect((a.body as any).meta.description).toMatch(/quota lockout/);
    expect(Number(a.headers['retry-after'])).toBe(30);
    expect(price).not.toHaveBeenCalled();
    t.now += 31_000;                                         // 잠금이 풀리면 다시 접촉한다
    await get(PRICE);
    expect(price).toHaveBeenCalledTimes(1);
  });
  it('캐시가 있으면 막혀도 오래된 캐시를 cache-stale로 낸다', async () => {
    let fail = false;
    const { get, t } = setup({ price: async () => { if (fail) throw new QuotaError(); return { ok: PAGE }; } });
    await get(PRICE);
    t.now += 3 * 3_600_000; fail = true;
    const r = await get(PRICE);
    expect(r.status).toBe(200);
    expect(r.headers['x-bl-turn-source']).toBe('cache-stale');
  });
  it('Breaker: 잠그고 30s → 60s → … 최대 15분으로 넓힌다, 성공하면 처음 값으로, 상태는 저장소에 남는다', () => {
    const t = { now: 1_000 };
    const store = new MemoryStore(() => t.now);
    const b = new Breaker(store, 30_000, 900_000, () => t.now);
    expect(b.locked()).toBe(false);
    b.trip(); expect(b.remainingMs()).toBe(30_000);
    t.now += 30_000; expect(b.locked()).toBe(false);
    b.trip(); expect(b.remainingMs()).toBe(60_000);
    for (let i = 0; i < 8; i++) { t.now += b.remainingMs(); b.trip(); }
    expect(b.remainingMs()).toBe(900_000);
    expect(new Breaker(store, 30_000, 900_000, () => t.now).locked()).toBe(true); // 다시 떠도 이어진다
    t.now += 900_000; b.ok(); b.trip(); expect(b.remainingMs()).toBe(30_000);
  });
});

describe('색 · lots · 사용량', () => {
  it('colors는 많이 나온 색부터', async () => {
    const { get } = setup();
    expect(((await get('/items/PART/3001/colors')).body as any).data).toEqual([{ color_id: 5, quantity: 30 }, { color_id: 7, quantity: 10 }]);
  });
  it('lots: 판매자 통화 값을 요청 통화로 바꿔 4자리로, 환율을 모르는 통화(TWD)는 화면 값으로 대신하고 price_source를 단다', async () => {
    const { get } = setup({ lots: async () => ({ ok: { total: 2, lots: [
      { qty: 8, cond: 'N', price: 'EUR 0.0034', display: 'KRW 5', lotId: 1, store: 'Fake A', seller: 'fakea', cc: 'NL', country: 'Netherlands', feedback: 9 },
      { qty: 2, cond: 'N', price: 'NT $0.1', display: 'KRW 4', lotId: 2, store: 'Fake B', seller: 'fakeb', cc: 'TW', country: 'Taiwan', feedback: 1 },
    ] } }) });
    const r = await get('/items/PART/3001/lots?color_id=88&currency_code=KRW&ship_to=KR&limit=5');
    const lots = (r.body as any).data.lots;
    expect(lots[0]).toMatchObject({ unit_price: '4.7600', currency: 'KRW', seller: 'fakea', seller_country_code: 'NL' });
    expect(lots[1]).toMatchObject({ unit_price: '4.0000', price_source: 'display' });
  });
  it('사용량: 조회마다 쌓이고, 새 세션을 열면 앞 세션의 어림 시간이 더해진다', () => {
    const t = { now: Date.UTC(2026, 11, 26, 3, 0, 0) };
    const store = new MemoryStore(() => t.now);
    const u = new Usage(store, 30_000, () => t.now);
    u.sessionOpened();
    t.now += 4_000; u.lookup(3_500);
    t.now += 2_000; u.lookup(1_500);
    expect(u.report().today).toMatchObject({ lookups: 2, busyMs: 5_000, sessions: 1 });
    t.now += 600_000; u.sessionOpened();                        // 앞 세션 = 마지막 사용(+6s) + 30s keep_alive
    expect(u.report().today.sessionMs).toBe(36_000);
    expect(u.report().month.lookups).toBe(2);
  });
});
