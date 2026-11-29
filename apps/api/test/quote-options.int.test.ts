// 견적 제안 통합 테스트 — 운영자가 BrickLink 금액으로 제안을 만들고, 구매자가 하나를 골라 결제하면 BrickLink 발주 하나가 된다 (lefa_test DB)
import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const CAT = '../../.storage/catalog/ldraw.json';
const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url || !existsSync(CAT))('quote options: Lowest price · Fastest · Used parts OK', () => {
  let s: typeof import('../src/lib/commerce/service'); let o: typeof import('../src/lib/commerce/quote-options'); let q: typeof import('../src/lib/commerce/queries');
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let d: typeof import('drizzle-orm');
  let buyer = ''; let staff = ''; let listId = '';
  beforeAll(async () => {
    process.env.DATABASE_URL = url; delete process.env.STORAGE_DIR;
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); s = await import('../src/lib/commerce/service'); o = await import('../src/lib/commerce/quote-options'); q = await import('../src/lib/commerce/queries'); d = await import('drizzle-orm');
    const stamp = Date.now();
    const [b, st] = await db.insert(t.users).values([{ email: `obuyer-${stamp}@t.local`, passwordHash: 'x' }, { email: `ostaff-${stamp}@t.local`, passwordHash: 'x', role: 'staff' }]).returning();
    buyer = b!.id; staff = st!.id;
    const [l] = await db.insert(t.wantedLists).values({ ownerId: buyer, name: 'Options list' }).returning(); listId = l!.id;
    await db.insert(t.wantedLines).values([{ listId, part: '3001', color: 4, qty: 40 }, { listId, part: '3023b', color: 1, qty: 8 }, { listId, part: 'zz999', color: 4, qty: 1 }]);
  });

  it('prices options from cart totals, lets the buyer pick one, and drafts one BrickLink purchase order', async () => {
    const quoteId = await s.requestQuote(buyer, listId, { conditionPref: 'any', allowPartial: true, note: '' });
    const draft = await o.optionsDraft(quoteId);
    expect(draft.options.map((x) => [x.key, x.included])).toEqual([['cheap', true], ['fast', true], ['used', true]]); // 중고도 괜찮다고 했으니 중고 제안도 켠다
    const [brick, plate] = (await db.select().from(t.quoteLines).where(d.eq(t.quoteLines.quoteId, quoteId))).filter((l) => l.status !== 'blocked').sort((a, b) => a.part.localeCompare(b.part));
    const cells = [
      { key: 'cheap' as const, lineId: brick!.id, cond: 'new' as const }, { key: 'cheap' as const, lineId: plate!.id, cond: 'new' as const },
      { key: 'fast' as const, lineId: brick!.id, cond: 'new' as const }, { key: 'fast' as const, lineId: plate!.id, cond: 'none' as const }, // 국내에는 플레이트가 없다
      { key: 'used' as const, lineId: brick!.id, cond: 'used' as const }, { key: 'used' as const, lineId: plate!.id, cond: 'new' as const },
    ];
    const opts = [{ key: 'cheap' as const, included: true, cartKrw: 6_000, inboundKrw: 2_900, leadDays: 14 }, { key: 'fast' as const, included: true, cartKrw: 0, inboundKrw: 3_000, leadDays: 4 }, { key: 'used' as const, included: true, cartKrw: 4_000, inboundKrw: 2_900, leadDays: 14 }];
    // 켠 제안에 금액이 없으면 보낼 수 없다 — 저장은 된다
    await expect(o.saveOptions(staff, quoteId, { options: opts, cells, note: '' }, true)).rejects.toThrow(/cart total for Fastest/);
    await o.saveOptions(staff, quoteId, { options: opts, cells, note: '' }, false);
    expect((await o.optionsDraft(quoteId)).options.find((x) => x.key === 'fast')!.cells[plate!.id]!.cond).toBe('none');
    opts[1]!.cartKrw = 5_200;
    await o.saveOptions(staff, quoteId, { options: opts, cells, note: 'Korea has no plates' }, true);
    await expect(o.saveOptions(staff, quoteId, { options: opts, cells, note: '' }, true)).rejects.toThrow(/isn’t waiting/);

    const qv = (await q.quoteView(quoteId))!;
    expect(qv.status).toBe('firm'); expect(qv.sourcing).toBe('bricklink');
    expect(qv.options.map((x) => x.key)).toEqual(['cheap', 'fast', 'used']);
    const cheap = qv.options[0]!, fast = qv.options[1]!, used = qv.options[2]!;
    expect(cheap.totalKrw).toBe(cheap.partsKrw + cheap.shippingKrw);
    expect(cheap.partsKrw).toBeGreaterThanOrEqual(Math.ceil(8_900 * 1.35 / 10) * 10);
    expect(fast.kinds).toBe(1); expect(fast.lines[plate!.id]).toBeUndefined();
    expect(used.used).toBe(true); expect(used.lines[brick!.id]!.condition).toBe('used');
    expect(qv.totalKrw).toBe(Math.min(...qv.options.map((x) => x.totalKrw))); // 목록 · 알림은 가장 싼 제안
    const [note] = await db.select().from(t.notifications).where(d.and(d.eq(t.notifications.userId, buyer), d.eq(t.notifications.kind, 'quote_ready')));
    expect(note!.data).toMatchObject({ quoteId, options: 3, totalKrw: qv.totalKrw });

    // 제안을 고르지 않으면 · 고른 제안에 없는 부품이 있으면 동의해야 주문된다
    const ship = { name: 'A', phone: '1', address: 'x' };
    await expect(s.checkout(buyer, quoteId, ship, true)).rejects.toThrow(/Choose one/);
    await expect(s.checkout(buyer, quoteId, ship, false, 'fast')).rejects.toThrow(/Confirm/);
    const orderId = await s.checkout(buyer, quoteId, ship, true, 'fast');
    expect(await s.checkout(buyer, quoteId, ship, true, 'cheap')).toBe(orderId); // 견적 하나에 주문 하나
    const ov = (await q.orderView(orderId, buyer))!;
    expect(ov.optionKey).toBe('fast'); expect(ov.leadDays).toBe(4); expect(ov.totalKrw).toBe(fast.totalKrw);
    expect(ov.lines).toHaveLength(1); expect(ov.lines[0]!.part).toBe('3001'); expect(ov.lines[0]!.unitKrw).toBe(fast.lines[brick!.id]!.sellUnitKrw);
    // 주문한 견적의 줄에는 고른 값이 남는다
    const after = (await q.quoteView(quoteId))!;
    expect(after.lines.find((l) => l.id === brick!.id)!.qtyOffered).toBe(40); expect(after.lines.find((l) => l.id === plate!.id)!.status).toBe('unavailable');

    await s.pay(buyer, orderId);
    expect(await s.createProcurement(staff, orderId)).toBe(1);
    const pos = await db.select({ po: t.procurementOrders, kind: t.suppliers.kind }).from(t.procurementOrders).innerJoin(t.suppliers, d.eq(t.suppliers.id, t.procurementOrders.supplierId)).where(d.eq(t.procurementOrders.orderId, orderId));
    expect(pos).toHaveLength(1); expect(pos[0]!.kind).toBe('bricklink');
    expect(Math.abs(pos[0]!.po.costKrw - 8_200)).toBeLessThanOrEqual(40); // 장바구니 + 집하 배송 (줄 단가 반올림만큼만 차이)
    const [pl] = await db.select().from(t.procurementLines).where(d.eq(t.procurementLines.procurementOrderId, pos[0]!.po.id));
    expect(pl!.supplierSku).toBe('3001'); expect(pl!.qty).toBe(40);
    // BrickLink 공급처는 Suppliers 목록에 나오지 않는다
    expect((await q.opsSuppliers()).some((x) => x.s.kind === 'bricklink')).toBe(false);
  });
});
