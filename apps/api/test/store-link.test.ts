// 구매 계획 줄 → 가장 싼 판매자 매장: 순수 규칙 (주소 만들기 · 상태 고르기 · 가장 싼 lot)
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SellerLot } from '../src/lib/bricklink';
import { blStoreHref, cheapestStore, condsToAsk, isStoreName, STORE_ORIGIN } from '../src/lib/parts/store-link.logic';
import { STORE_LINK } from '../src/lib/parts/store-link-config';

const lot = (store: string, unit: number, o: Partial<SellerLot> = {}): SellerLot => ({ qty: 10, unit, store, seller: store, countryCode: 'JP', country: 'Japan', feedback: 100, ...o });

describe('condsToAsk', () => {
  it('asks the condition the row is priced by: new → N, used → U, both → N and U', () => {
    expect(condsToAsk('N')).toEqual(['N']);
    expect(condsToAsk('U')).toEqual(['U']);
    expect(condsToAsk('X')).toEqual(['N', 'U']);
  });
});

describe('blStoreHref', () => {
  it('always points at the fixed BrickLink store host, with the store name encoded as one path piece', () => {
    expect(STORE_ORIGIN).toBe('https://store.bricklink.com');
    expect(blStoreHref('japan_shop')).toBe('https://store.bricklink.com/japan_shop');
    expect(blStoreHref('Brick Fan.7')).toBe('https://store.bricklink.com/Brick%20Fan.7');
    expect(blStoreHref('상점')).toBe(`https://store.bricklink.com/${encodeURIComponent('상점')}`);
  });
  it('opens that seller’s own lot with ?itemID=<lot> when the lot number is a positive integer', () => {
    expect(blStoreHref('CodyB2018', 569154677)).toBe('https://store.bricklink.com/CodyB2018?itemID=569154677');
    for (const bad of [0, -1, 1.5, NaN, Infinity, 2 ** 60, '569154677', '1&x=2', null, undefined, {}]) expect(blStoreHref('CodyB2018', bad), String(bad)).toBe('https://store.bricklink.com/CodyB2018');
    expect(blStoreHref('a/b', 5)).toBeNull(); // 이름이 틀리면 번호가 있어도 만들지 않는다
  });
  it('refuses anything that could change the host or path (no open redirect)', () => {
    for (const bad of ['.', '..', '...', '-', ' . ', '._-', '', ' ', ' a', 'a ', '//evil.example', 'evil.example/x', 'a/b', 'a?x=1', 'a#b', 'a\\b', 'https://evil.example', '@evil', 'a%2Fb', 'x'.repeat(STORE_LINK.storeNameMax + 1), null, undefined, 3, {}]) {
      expect(blStoreHref(bad), String(bad)).toBeNull();
    }
    expect(isStoreName('x'.repeat(STORE_LINK.storeNameMax))).toBe(true);
  });
});

describe('cheapestStore', () => {
  it('picks the lowest unit price', () => {
    expect(cheapestStore([lot('b_shop', 0.2), lot('a_shop', 0.1), lot('c_shop', 0.3)])).toEqual({ store: 'a_shop', unit: 0.1 });
  });
  it('carries the cheapest lot’s own number so the link opens that lot (and none when the lot has no number)', () => {
    expect(cheapestStore([lot('b_shop', 0.2, { lot: 22 }), lot('a_shop', 0.1, { lot: 11 })])).toEqual({ store: 'a_shop', unit: 0.1, lot: 11 });
    expect(cheapestStore([lot('a_shop', 0.1)])).toEqual({ store: 'a_shop', unit: 0.1 });
  });
  it('breaks ties by feedback, then by quantity', () => {
    expect(cheapestStore([lot('low', 0.1, { feedback: 5 }), lot('high', 0.1, { feedback: 900 })])?.store).toBe('high');
    expect(cheapestStore([lot('few', 0.1, { feedback: null, qty: 1 }), lot('many', 0.1, { feedback: null, qty: 50 })])?.store).toBe('many');
  });
  it('uses the BrickLink user name (seller), not the display name, for the address', () => {
    expect(cheapestStore([lot('House of Wonders', 0.1, { seller: 'Dwayne_Dibley' }), lot('Other Shop', 0.2, { seller: 'other_shop' })])).toEqual({ store: 'Dwayne_Dibley', unit: 0.1 });
    expect(cheapestStore([lot('House of Wonders', 0.1, { seller: undefined })])).toBeNull(); // 사용자명을 모르면 매장 주소를 만들지 않는다 → 판매 목록
  });
  it('skips lots whose store name is not usable, and says null when none is left', () => {
    expect(cheapestStore([lot('bad/name', 0.01), lot('good', 0.5)])?.store).toBe('good');
    expect(cheapestStore([lot('', 0.1), lot('a?b', 0.2)])).toBeNull();
    expect(cheapestStore([])).toBeNull();
  });
});

// 판매자 조회가 되는 환경에서만 매장 동작을 켠다 (운영의 실제 BrickLink 주소에는 /lots 경로가 없다)
describe('storeLinkAvailable', () => {
  afterEach(() => { delete process.env.BRICKLINK_BASE_URL; vi.resetModules(); });
  const load = async () => (await import('../src/lib/parts/store-link')).storeLinkAvailable;
  it('is on for the fake source (dev · E2E) and for a proxy that has the seller route', async () => {
    vi.resetModules(); const on = await load();
    expect(on('fake')).toBe(true);
    process.env.BRICKLINK_BASE_URL = 'http://127.0.0.1:4150/api/store/v1'; vi.resetModules();
    expect((await load())('bricklink')).toBe(true);
  });
  it('is off with no market, and off on the real BrickLink address (production): plain link, no wasted round trip', async () => {
    delete process.env.BRICKLINK_BASE_URL; vi.resetModules(); const f = await load();
    expect(f(null)).toBe(false);
    expect(f('bricklink')).toBe(false);
    process.env.BRICKLINK_BASE_URL = 'https://api.bricklink.com/api/store/v1/'; vi.resetModules();
    expect((await load())('bricklink')).toBe(false);
  });
});
