// 작품 예상 비용 시세 조회의 순수 논리 (D32): 어느 줄을 물을지 — 없는 줄 먼저, 오래된 줄 다음, 새것은 건너뛴다, 같은 품목 · 색은 한 번, 색 없는 줄은 못 묻는다, 한 번에 묻는 수 한도
import { describe, expect, it } from 'vitest';
import { planLookups } from '../src/lib/parts/estimate-lookup';
import { ESTIMATE_LOOKUP } from '../src/lib/parts/estimate-lookup-config';

const NOW = Date.parse('2026-12-19T12:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const H = 3600_000;
const o = { refreshAfterMs: 24 * H, max: 100 };

describe('planLookups', () => {
  it('asks missing lines first, then stale ones, and skips fresh ones', () => {
    const seen: Record<string, string> = { '3001:5': ago(2 * H), '3023:11': ago(30 * H) };
    const r = planLookups([{ itemId: '3001', blColor: 5, qty: 50 }, { itemId: '3023', blColor: 11, qty: 40 }, { itemId: '3004', blColor: 5, qty: 1 }], (i, c) => seen[`${i}:${c}`], NOW, o);
    expect(r.need.map((n) => n.itemId)).toEqual(['3004', '3023']);
    expect(r).toMatchObject({ left: 0, fresh: 1 });
  });
  it('asks the same item and colour once, counting both quantities for the order', () => {
    const r = planLookups([{ itemId: 'a', blColor: 1, qty: 1 }, { itemId: 'b', blColor: 1, qty: 5 }, { itemId: 'a', blColor: 1, qty: 9 }], () => undefined, NOW, o);
    expect(r.need.map((n) => n.itemId)).toEqual(['a', 'b']);
  });
  it('cannot ask a line without a BrickLink colour, and always asks new-condition prices', () => {
    const r = planLookups([{ itemId: '3023', blColor: null, qty: 2 }, { itemId: '3001', blColor: 5, qty: 2 }], () => undefined, NOW, o);
    expect(r.need).toEqual([{ itemId: '3001', blColor: 5, cond: 'N' }]);
  });
  it('keeps to the per-lookup cap, biggest quantities first, and reports what is left', () => {
    const lines = Array.from({ length: 7 }, (_, i) => ({ itemId: `p${i}`, blColor: 1, qty: i + 1 }));
    const r = planLookups(lines, () => undefined, NOW, { ...o, max: 3 });
    expect(r.need.map((n) => n.itemId)).toEqual(['p6', 'p5', 'p4']);
    expect(r.left).toBe(4);
  });
  it('takes its limits from the config file (TBD values), not from the code', () => {
    expect(ESTIMATE_LOOKUP.perProject.limit).toBeGreaterThan(0);
    const r = planLookups(Array.from({ length: ESTIMATE_LOOKUP.maxLinesPerLookup + 5 }, (_, i) => ({ itemId: `p${i}`, blColor: 1, qty: 1 })), () => undefined, NOW);
    expect([r.need.length, r.left]).toEqual([ESTIMATE_LOOKUP.maxLinesPerLookup, 5]);
  });
});

describe('planLookups with the condition (D37)', () => {
  it('asks the new and the used price of the same item and colour separately', () => {
    const r = planLookups([{ itemId: '3001', blColor: 5, qty: 10, cond: 'N' }, { itemId: '3001', blColor: 5, qty: 10, cond: 'U' }], () => undefined, NOW, o);
    expect(r.need.map((n) => n.cond).sort()).toEqual(['N', 'U']);
  });
  it('knows a fresh new price does not make the used price fresh', () => {
    const r = planLookups([{ itemId: '3001', blColor: 5, qty: 10, cond: 'N' }, { itemId: '3001', blColor: 5, qty: 10, cond: 'U' }], (_i, _c, cond) => (cond === 'N' ? ago(H) : undefined), NOW, o);
    expect(r.need).toEqual([{ itemId: '3001', blColor: 5, cond: 'U' }]); expect(r.fresh).toBe(1);
  });
  it('asks again for a fresh price that has no lot list (an old cache), but not once it has one', () => {
    const lines = [{ itemId: '3001', blColor: 5, qty: 10 }];
    expect(planLookups(lines, () => ago(H), NOW, { ...o, laddered: () => false }).need).toHaveLength(1);
    expect(planLookups(lines, () => ago(H), NOW, { ...o, laddered: () => true }).need).toHaveLength(0);
  });
});
