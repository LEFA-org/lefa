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

// 싼 lot 목록 (D37 "최저가"): 시세와 같이 받는다. 출처는 시세 응답의 price_detail(공식) 또는 모사 서버의 /lots — 하루 한도는 /lots를 한 번 더 센다
describe('stockQuote with the cheapest lots', () => {
  afterEach(() => { setBricklinkFetch(null); delete process.env.BRICKLINK_OFFICIAL_BASE; delete process.env.BRICKLINK_PACE_MS; delete process.env.BRICKLINK_BASE_URL; });
  const price = { qty_avg_price: '0.2000', min_price: '0.0500', unit_quantity: 40, total_quantity: 5000 };
  const budget = () => { const calls = { take: 0, refund: 0 }; return { calls, ladder: { take: async () => { calls.take++; return true; }, refund: async () => { calls.refund++; } } }; };
  async function proxy() {
    process.env.BRICKLINK_BASE_URL = 'http://127.0.0.1:4150/api/store/v1'; process.env.BRICKLINK_PACE_MS = '0';
    vi.resetModules(); return import('../src/lib/bricklink');
  }

  it('asks the proxy’s /lots (25 at most, sorted cheapest first) after the price and counts that call', async () => {
    const bl = await proxy(); const asked: string[] = []; const b = budget();
    bl.setBricklinkFetch(((u: string) => { asked.push(u); const url = new URL(u);
      return (url.pathname.endsWith('/lots') ? ok({ total_count: 90, lots: [{ qty: 5, unit_price: '0.1000', store: 'a' }, { qty: 3, unit_price: '0.0500', store: 'b' }, { qty: 0, unit_price: '0.0100', store: 'c' }] }) : ok(price))(u as never); }) as unknown as typeof fetch);
    const q = await bl.stockQuote('3001', 5, 'N', 'USD', { ladder: b.ladder });
    expect(q).toEqual({ unit: 0.2, min: 0.05, qty: 5000, lots: 40, ladder: [[3, 0.05], [5, 0.1]], detail: { status: 'ok' } }); // 수량 0인 lot은 버리고, 싼 순으로
    expect(asked).toHaveLength(2); expect(new URL(asked[1]!).searchParams.get('limit')).toBe('25'); expect(b.calls).toEqual({ take: 1, refund: 0 });
  });
  it('keeps the price and marks the list as “asked, none” when /lots fails, and gives the call back', async () => {
    const bl = await proxy(); const b = budget();
    bl.setBricklinkFetch(((u: string) => (new URL(u).pathname.endsWith('/lots') ? reply(503, { meta: { code: 503, message: 'down' } }) : ok(price))(u as never)) as unknown as typeof fetch);
    expect(await bl.stockQuote('3001', 5, 'N', 'USD', { ladder: b.ladder })).toMatchObject({ unit: 0.2, ladder: [], detail: { status: 'failed' } }); expect(b.calls).toEqual({ take: 1, refund: 1 });
    // 실패는 재시도 시각을 남긴다 — 그 전에는 다시 묻지 않는다 (즉시 반복 호출 금지)
    const q = await bl.stockQuote('3001', 5, 'N', 'USD', { ladder: b.ladder }); const at = Date.parse(q!.detail!.retryAt!); expect(at).toBeGreaterThan(Date.now());
  });
  it('does not ask /lots when the day’s budget is gone, when the ladder is not wanted, or when only the official address exists', async () => {
    let bl = await proxy(); let asked = 0;
    bl.setBricklinkFetch(((u: string) => { asked++; return ok(price)(u as never); }) as unknown as typeof fetch);
    const limited = await bl.stockQuote('3001', 5, 'N', 'USD', { ladder: { take: async () => false, refund: async () => {} } });
    expect(limited?.ladder).toEqual([]); expect(limited?.detail).toMatchObject({ status: 'limited' }); expect(Date.parse(limited!.detail!.retryAt!)).toBeGreaterThan(Date.now()); expect(asked).toBe(1); // 한도 때문에 못 받은 것은 한도가 풀리는 UTC 자정 이후에 다시
    asked = 0; expect((await bl.stockQuote('3001', 5, 'N', 'USD'))?.ladder).toBeUndefined(); expect(asked).toBe(1); // 목록을 원하지 않으면 필드 자체가 없다
    delete process.env.BRICKLINK_BASE_URL; vi.resetModules(); bl = await import('../src/lib/bricklink'); asked = 0; const b = budget();
    bl.setBricklinkFetch(((u: string) => { asked++; return ok(price)(u as never); }) as unknown as typeof fetch);
    const official = await bl.stockQuote('3001', 5, 'N', 'USD', { ladder: b.ladder });
    expect(official?.ladder).toEqual([]); expect(official?.detail).toEqual({ status: 'empty' }); expect(asked).toBe(1); expect(b.calls.take).toBe(0); // 공식 주소에는 /lots가 없다 (빈 응답: 재시도 시각 없음)
  });
  it('uses the official price_detail when the price answer carries it, with no extra call', async () => {
    const bl = await proxy(); const b = budget(); let asked = 0;
    bl.setBricklinkFetch(((u: string) => { asked++; return ok({ ...price, price_detail: [{ quantity: 7, unit_price: '0.0900' }, { quantity: 2, unit_price: '0.0500' }] })(u as never); }) as unknown as typeof fetch);
    expect((await bl.stockQuote('3001', 5, 'N', 'USD', { ladder: b.ladder }))?.ladder).toEqual([[2, 0.05], [7, 0.09]]); expect(asked).toBe(1); expect(b.calls.take).toBe(0);
  });
});

// Workers판 모사 서버(apps/bl-turn): 비밀값 머리와 시간 제한 — 둘 다 설정이 있을 때만 (Node 모사 서버·공식 API에는 그대로)
describe('bl-turn Worker: secret header and timeout', () => {
  afterEach(() => { setBricklinkFetch(null); for (const k of ['BRICKLINK_OFFICIAL_BASE', 'BRICKLINK_PACE_MS', 'BRICKLINK_BASE_URL', 'BL_TURN_SECRET', 'BRICKLINK_TIMEOUT_MS']) delete process.env[k]; });
  const price = { qty_avg_price: '0.2000', min_price: '0.0500', unit_quantity: 40, total_quantity: 5000 };
  async function load(env: Record<string, string>) {
    for (const k of ['BRICKLINK_BASE_URL', 'BL_TURN_SECRET', 'BRICKLINK_TIMEOUT_MS']) delete process.env[k];
    Object.assign(process.env, { BRICKLINK_PACE_MS: '0', ...env });
    vi.resetModules(); return import('../src/lib/bricklink');
  }
  const capture = () => { const seen: { url: string; headers: Record<string, string>; signal?: AbortSignal | null }[] = [];
    return { seen, fetcher: ((u: string, init: RequestInit) => { seen.push({ url: u, headers: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>)), signal: init.signal }); return ok(price)(u as never); }) as unknown as typeof fetch }; };

  it('sends x-bl-turn-key to the proxy only when BL_TURN_SECRET is set', async () => {
    const withKey = await load({ BRICKLINK_BASE_URL: 'https://bl.example.workers.dev/api/store/v1', BL_TURN_SECRET: 'sekret' }); const a = capture();
    withKey.setBricklinkFetch(a.fetcher); await withKey.stockQuote('3001', 5, 'N', 'USD');
    expect(a.seen[0]!.headers['x-bl-turn-key']).toBe('sekret');
    const noKey = await load({ BRICKLINK_BASE_URL: 'http://127.0.0.1:4150/api/store/v1' }); const b = capture();
    noKey.setBricklinkFetch(b.fetcher); await noKey.stockQuote('3001', 5, 'N', 'USD');
    expect(b.seen[0]!.headers['x-bl-turn-key']).toBeUndefined();
  });
  it('never sends the secret to the official API, even when the secret is set', async () => {
    const bl = await load({ BL_TURN_SECRET: 'sekret' }); const c = capture(); // BRICKLINK_BASE_URL 없음 = 공식 주소
    bl.setBricklinkFetch(c.fetcher); await bl.stockQuote('3001', 5, 'N', 'USD');
    expect(c.seen[0]!.url.startsWith('https://api.bricklink.com/')).toBe(true);
    expect(c.seen[0]!.headers['x-bl-turn-key']).toBeUndefined();
  });
  it('keeps the 10 s default timeout and lets BRICKLINK_TIMEOUT_MS raise it', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout');
    try {
      const d = await load({ BRICKLINK_BASE_URL: 'http://127.0.0.1:4150/api/store/v1' }); d.setBricklinkFetch(capture().fetcher); await d.stockQuote('3001', 5, 'N', 'USD');
      expect(spy).toHaveBeenLastCalledWith(10_000);
      const w = await load({ BRICKLINK_BASE_URL: 'http://127.0.0.1:4150/api/store/v1', BRICKLINK_TIMEOUT_MS: '30000' }); w.setBricklinkFetch(capture().fetcher); await w.stockQuote('3001', 5, 'N', 'USD');
      expect(spy).toHaveBeenLastCalledWith(30_000);
    } finally { spy.mockRestore(); }
  });
});
