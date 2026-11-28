import { describe, expect, it } from 'vitest';
import { allocate, type Offer } from '../src/lib/commerce/allocate';
import { quoteMoney, sellUnit, shippingFor } from '../src/lib/commerce/pricing';

const offer = (id: string, supplierId: string, part: string, qty: number, costKrw: number, condition: 'new' | 'used' = 'new', color = 4): Offer => ({ id, supplierId, sku: `${supplierId}-${part}`, part, color, condition, qty, costKrw, leadDays: 3 });

describe('allocate', () => {
  it('splits one line across suppliers when no single one has enough (PRD T03)', () => {
    const p = allocate([{ key: 'a', part: '3001', color: 4, condition: 'new', qty: 100 }], [offer('o1', 'A', '3001', 30, 100), offer('o2', 'B', '3001', 70, 110)], { A: 0, B: 0 });
    expect(p.allocations.map((a) => [a.supplierId, a.qty])).toEqual([['A', 30], ['B', 70]]);
    expect(p.unfilled).toEqual({});
  });
  it('never claims what isn’t there', () => {
    const p = allocate([{ key: 'a', part: '3001', color: 4, condition: 'new', qty: 100 }], [offer('o1', 'A', '3001', 29, 100)], {});
    expect(p.unfilled).toEqual({ a: 71 });
  });
  it('matches exact part, colour and condition only', () => {
    const p = allocate([{ key: 'a', part: '3023B', color: 4, condition: 'new', qty: 5 }], [offer('o1', 'A', '3023', 9, 10), offer('o2', 'A', '3023b', 9, 10, 'used'), offer('o3', 'A', '3023b', 9, 10, 'new', 1)], {});
    expect(p.allocations).toEqual([]); expect(p.unfilled).toEqual({ a: 5 });
    const any = allocate([{ key: 'a', part: '3023b', color: 4, condition: 'any', qty: 5 }], [offer('o2', 'A', '3023b', 9, 10, 'used')], {});
    expect(any.allocations[0]).toMatchObject({ condition: 'used', qty: 5 });
  });
  it('drops a supplier when its inbound shipping costs more than buying elsewhere', () => {
    const needs = [{ key: 'a', part: '3001', color: 4, condition: 'new' as const, qty: 10 }, { key: 'b', part: '3002', color: 4, condition: 'new' as const, qty: 10 }];
    const offers = [offer('a1', 'A', '3001', 50, 100), offer('a2', 'A', '3002', 50, 130), offer('b2', 'B', '3002', 50, 120)];
    const p = allocate(needs, offers, { A: 3000, B: 3000 });
    expect(p.suppliers).toEqual(['A']); expect(p.partsCostKrw).toBe(2300); expect(p.inboundKrw).toBe(3000);
  });
});

describe('pricing', () => {
  it('rounds sell prices up to 10 won and adds shipping under the free threshold', () => {
    expect(sellUnit(100)).toBe(140); expect(sellUnit(1)).toBe(10);
    expect(shippingFor(49_990)).toBe(3500); expect(shippingFor(50_000)).toBe(0); expect(shippingFor(0)).toBe(0);
    const m = quoteMoney([{ qty: 12, sellUnitKrw: 190 }], 1800);
    expect(m).toMatchObject({ partsKrw: 2280, shippingKrw: 3500, totalKrw: 5780 });
    expect(m.marginKrw).toBe(5780 - 1800 - 3500 - Math.round(5780 * 0.033));
  });
});
