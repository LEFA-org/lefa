// 구매 계획 줄 → 가장 싼 판매자 매장: 순수 규칙 (주소 만들기 · 상태 고르기 · 가장 싼 lot)
import { describe, expect, it } from 'vitest';
import type { SellerLot } from '../src/lib/bricklink';
import { blStoreHref, cheapestStore, condsToAsk, isStoreName, STORE_ORIGIN } from '../src/lib/parts/store-link.logic';
import { STORE_LINK } from '../src/lib/parts/store-link-config';

const lot = (store: string, unit: number, o: Partial<SellerLot> = {}): SellerLot => ({ qty: 10, unit, store, countryCode: 'JP', country: 'Japan', feedback: 100, ...o });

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
  it('refuses anything that could change the host or path (no open redirect)', () => {
    for (const bad of ['', ' ', ' a', 'a ', '//evil.example', 'evil.example/x', 'a/b', 'a?x=1', 'a#b', 'a\\b', 'https://evil.example', '@evil', 'a%2Fb', 'x'.repeat(STORE_LINK.storeNameMax + 1), null, undefined, 3, {}]) {
      expect(blStoreHref(bad), String(bad)).toBeNull();
    }
    expect(isStoreName('x'.repeat(STORE_LINK.storeNameMax))).toBe(true);
  });
});

describe('cheapestStore', () => {
  it('picks the lowest unit price', () => {
    expect(cheapestStore([lot('b_shop', 0.2), lot('a_shop', 0.1), lot('c_shop', 0.3)])).toEqual({ store: 'a_shop', unit: 0.1 });
  });
  it('breaks ties by feedback, then by quantity', () => {
    expect(cheapestStore([lot('low', 0.1, { feedback: 5 }), lot('high', 0.1, { feedback: 900 })])?.store).toBe('high');
    expect(cheapestStore([lot('few', 0.1, { feedback: null, qty: 1 }), lot('many', 0.1, { feedback: null, qty: 50 })])?.store).toBe('many');
  });
  it('skips lots whose store name is not usable, and says null when none is left', () => {
    expect(cheapestStore([lot('bad/name', 0.01), lot('good', 0.5)])?.store).toBe('good');
    expect(cheapestStore([lot('', 0.1), lot('a?b', 0.2)])).toBeNull();
    expect(cheapestStore([])).toBeNull();
  });
});
