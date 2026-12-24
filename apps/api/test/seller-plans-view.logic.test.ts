// 판매자 인지 계획 화면 계약(S4)의 순수 규칙: 배송지 값 · 상태별 모양 · 승인으로 달라진 수요 · 요약
import { describe, expect, it } from 'vitest';
import type { SellerShipInfo } from '../src/lib/bricklink';
import type { GroupInfo, SellersRaw } from '../src/lib/parts/seller-plans-job.logic';
import { OTHER_DEST, parseDest, shipsExcluded, summaryOf, viewOf } from '../src/lib/parts/seller-plans-view.logic';

const info = (shipsTo: boolean): SellerShipInfo => ({ seller: 'x', shipsTo, closed: false, minBuy: null, quote: null, fetchedAt: '' } as unknown as SellerShipInfo);
const lot = (seller: string, n: number, unit = 100_000) => ({ key: `${seller}:${n}`, seller, lot: n, cond: 'N' as const, unit, qty: 100, countryCode: 'DE', feedback: null });
const raw: SellersRaw = {
  v: 2, at: 't', currency: 'USD', usdRates: { USD: 1 }, dests: ['KR', 'US'], weights: { '3001': 2 },
  groups: [{ group: '3001:5:N', lots: [lot('ann', 11), lot('bob', 22, 90_000)], marketQty: 200 }],
  sellers: [{ seller: 'ann', country: 'DE', ships: { KR: info(true), US: info(true) } }, { seller: 'bob', country: 'DE', ships: { KR: info(false), US: info(true) } }],
};
const gi = (id: string, qty: number, cost = 1): GroupInfo => { const [itemId, c, cond] = id.split(':'); return { group: { id, itemId: itemId!, blColor: Number(c), cond: cond as 'N', qty, lineIds: [] }, cost, stocked: true, supply: null }; };
const base = { currency: 'USD', checkedAt: 't', destDefault: 'KR', progress: null, raw, groups: [gi('3001:5:N', 50)], dest: 'KR' };

describe('parseDest', () => {
  it('two letters → upper case, other → null, anything else → undefined (use the default)', () => {
    expect(parseDest('kr')).toBe('KR'); expect(parseDest('US')).toBe('US'); expect(parseDest(OTHER_DEST)).toBeNull(); expect(parseDest('OTHER')).toBeNull();
    for (const v of [undefined, null, '', 'zz9', 'K', 'korea', '../x', 'KR ']) expect(parseDest(v)).toBeUndefined();
  });
});
describe('shipsExcluded', () => {
  it('counts the sellers that said they do not deliver to the destination and their lots; unknown or no destination → none', () => {
    expect(shipsExcluded(raw, 'KR')).toEqual({ sellers: 1, lots: 1 });
    expect(shipsExcluded(raw, 'US')).toEqual({ sellers: 0, lots: 0 });
    expect(shipsExcluded(raw, 'JP')).toEqual({ sellers: 0, lots: 0 });
    expect(shipsExcluded(raw, null)).toEqual({ sellers: 0, lots: 0 });
  });
});
describe('viewOf', () => {
  it('ready: three cards (balanced recommended), rows with store links, bob dropped for KR', () => {
    const v = viewOf({ ...base, state: 'ready' });
    expect(v.plans.map((c) => c.id)).toEqual(['cheapest', 'fewest', 'balanced']);
    expect(v.rows.cheapest!.map((r) => r.seller)).toEqual(['ann']);
    expect(v.rows.cheapest![0]!.lots[0]).toMatchObject({ lot: 11, href: 'https://store.bricklink.com/ann?itemID=11', qty: 50 });
    expect(v.coverage).toMatchObject({ groups: 1, of: 1, shipsExcluded: { sellers: 1, lots: 1 } });
    expect(v.weights).toEqual({ known: 1, of: 1 }); expect(v.destinations).toEqual(['KR', 'US', 'other']);
    // 미국으로는 더 싼 bob도 쓴다
    expect(viewOf({ ...base, state: 'ready', dest: 'US' }).rows.cheapest!.map((r) => r.seller)).toEqual(['bob']);
  });
  it('not solvable states carry the state only — no cards, no rows', () => {
    for (const state of ['off', 'limit', 'failed', 'running', 'queued'] as const) expect(viewOf({ ...base, state })).toMatchObject({ state, plans: [], rows: {} });
    expect(viewOf({ ...base, state: 'ready', raw: null })).toMatchObject({ plans: [] });
  });
  it('a group the raw data never saw: unreached, state ready → partial, counted with its parts amount', () => {
    const v = viewOf({ ...base, state: 'ready', groups: [gi('3001:5:N', 50), gi('3023:5:N', 7, 3.5)] });
    expect(v.state).toBe('partial'); expect(v.coverage).toMatchObject({ groups: 1, of: 2, unreached: { groups: 1, parts: 3.5 } });
    expect(v.plans.every((c) => c.short.lines === 1 && c.short.pieces === 7)).toBe(true);
  });
  it('a smaller demand than stored is solved at the new quantity (not the stored one)', () => {
    expect(viewOf({ ...base, state: 'ready', groups: [gi('3001:5:N', 10)] }).rows.cheapest![0]!.pieces).toBe(10);
  });
});
describe('verification marks', () => {
  it('shipsKnown follows the destination\'s stored conditions; unknown / failed / other destination are unchecked', () => {
    const kr = viewOf({ ...base, state: 'ready' });
    expect(kr.rows.cheapest!.every((r) => r.shipsKnown)).toBe(true); expect(kr.coverage.shipsUnchecked).toEqual({ sellers: 0 });
    const failed = { ...raw, sellers: raw.sellers.map((s) => (s.seller === 'ann' ? { ...s, ships: { KR: null, US: info(true) } } : s)) };
    const v = viewOf({ ...base, raw: failed, state: 'ready' });
    expect(v.rows.cheapest![0]).toMatchObject({ seller: 'ann', shipsKnown: false }); expect(v.coverage.shipsUnchecked).toEqual({ sellers: 1 });
    expect(viewOf({ ...base, state: 'ready', dest: null }).coverage.shipsUnchecked.sellers).toBeGreaterThan(0);
  });
});
describe('card basis fields', () => {
  it('a zero tax still says why: KR under the duty-free line is "estimated" 0, not "no tax"; the fee is flagged as an assumption; thresholds come from the config', () => {
    const v = viewOf({ ...base, state: 'ready' });
    for (const c of v.plans) { expect(c.tax).toBe(0); expect(c.taxBasis).toBe('estimated'); expect(c.feeEstimated).toBe(c.fee > 0); }
    expect(v.plans.some((c) => c.feeEstimated)).toBe(true);
    expect(v.taxThresholds).toEqual({ KR: { usd: 150, usOriginUsd: 200 } });
    expect(viewOf({ ...base, state: 'limit' }).taxThresholds).toEqual(v.taxThresholds); // 카드가 없는 상태에도 있다
    // 판매자 국가를 원산지로 어림하는 미국행 · 세금 미포함
    expect(viewOf({ ...base, state: 'ready', dest: 'US' }).plans.every((c) => c.taxBasis === 'estimated_origin')).toBe(true);
    expect(viewOf({ ...base, state: 'ready', dest: null }).plans.every((c) => c.taxBasis === 'not_included')).toBe(true);
  });
});
describe('summaryOf', () => {
  it('totals · sellers · parcels per plan, recommended and destination; null without cards', () => {
    const v = viewOf({ ...base, state: 'ready' });
    const s = summaryOf('L1', v)!;
    expect(s).toMatchObject({ listId: 'L1', currency: 'USD', dest: 'KR', recommended: 'balanced', state: 'ready' });
    expect(s.totals.balanced).toBe(v.plans[2]!.total); expect(s.parcels.cheapest).toBe(1);
    expect(summaryOf('L1', viewOf({ ...base, state: 'limit' }))).toBeNull();
  });
});
