// 부품 직접판매 통합 테스트 — lefa_test DB에서 PRD §15 시나리오를 돌린다 (DATABASE_URL_TEST · LDraw 카탈로그가 있어야)
import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const CAT = '../../.storage/catalog/ldraw.json';
const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url || !existsSync(CAT))('direct sales: quote → order → procurement → delivery', () => {
  let s: typeof import('../src/lib/commerce/service'); let q: typeof import('../src/lib/commerce/queries'); let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let buyer = ''; let other = ''; let staff = ''; let listId = '';
  beforeAll(async () => {
    process.env.DATABASE_URL = url; delete process.env.STORAGE_DIR;
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); s = await import('../src/lib/commerce/service'); q = await import('../src/lib/commerce/queries');
    const stamp = Date.now();
    const [b, o, st] = await db.insert(t.users).values([{ email: `buyer-${stamp}@t.local`, passwordHash: 'x' }, { email: `other-${stamp}@t.local`, passwordHash: 'x' }, { email: `staff-${stamp}@t.local`, passwordHash: 'x', role: 'staff' }]).returning();
    buyer = b!.id; other = o!.id; staff = st!.id;
    const [l] = await db.insert(t.wantedLists).values({ ownerId: buyer, name: 'Test list' }).returning(); listId = l!.id;
    await db.insert(t.wantedLines).values([{ listId, part: '3001', color: 4, qty: 100 }, { listId, part: '3023b', color: 1, qty: 10 }, { listId, part: '3829c01', color: 4, qty: 1 }, { listId, part: 'zz999', color: 4, qty: 1 }]);
    // 이전 실행이 남긴 공급 제안은 쓰지 않는다 (테스트 DB에서만)
    await db.update(t.supplierOffers).set({ validUntil: new Date(0) });
    const [A, B] = await db.insert(t.suppliers).values([{ name: `A ${stamp}`, inboundShippingKrw: 0 }, { name: `B ${stamp}`, inboundShippingKrw: 0 }]).returning();
    const until = new Date(Date.now() + 3600_000);
    await db.insert(t.supplierOffers).values([
      { supplierId: A!.id, supplierSku: 'a-3001', part: '3001', color: 4, condition: 'new', qtyAvailable: 30, costKrw: 100, leadDays: 2, validUntil: until },
      { supplierId: B!.id, supplierSku: 'b-3001', part: '3001', color: 4, condition: 'new', qtyAvailable: 70, costKrw: 110, leadDays: 3, validUntil: until },
      { supplierId: B!.id, supplierSku: 'b-3023b', part: '3023b', color: 1, condition: 'new', qtyAvailable: 50, costKrw: 40, leadDays: 3, validUntil: until },
      { supplierId: A!.id, supplierSku: 'a-old', part: '3023b', color: 1, condition: 'new', qtyAvailable: 50, costKrw: 1, leadDays: 1, validUntil: new Date(Date.now() - 1000) }, // 만료 — 쓰면 안 된다 (T17)
    ]);
  });

  it('runs the whole flow and keeps money and quantities consistent', async () => {
    // 견적: 모르는 부품은 막히고, 조립품은 공급처가 없어 공급 불가 (T02)
    const quoteId = await s.requestQuote(buyer, listId, { conditionPref: 'new', allowPartial: true, note: '' });
    const plan = await s.planQuote(quoteId);
    expect(plan.plan.allocations.find((a) => a.sku === 'a-old')).toBeUndefined();
    await s.approveQuote(staff, quoteId, 'ok');
    const qv = (await q.quoteView(quoteId))!;
    expect(qv.status).toBe('firm');
    expect(qv.lines.find((l) => l.part === 'zz999')!.status).toBe('blocked');
    expect(qv.lines.find((l) => l.part === '3829c01')!.status).toBe('unavailable');
    expect(qv.lines.find((l) => l.part === '3001')!.qtyOffered).toBe(100); // A 30 + B 70 (T03)
    expect(qv.totalKrw).toBe(qv.partsKrw! + qv.shippingKrw!);
    // 목록의 집계는 이 견적의 줄을 센다 (상관 서브쿼리가 바깥 테이블을 가리키는지)
    expect((await q.opsQuotes('all')).find((x) => x.id === quoteId)!.kinds).toBe(4);
    // 구매자에게 견적 알림이 한 번 간다 — 다시 승인하려 해도(실패) 늘지 않는다
    await expect(s.approveQuote(staff, quoteId, 'again')).rejects.toThrow();
    const { eq, and } = await import('drizzle-orm');
    const sent = await db.select().from(t.notifications).where(and(eq(t.notifications.userId, buyer), eq(t.notifications.kind, 'quote_ready')));
    expect(sent).toHaveLength(1); expect(sent[0]!.data).toMatchObject({ quoteId, listId, listName: 'Test list', totalKrw: qv.totalKrw, excerpt: 'ok' });
    const { notificationList } = await import('../src/lib/queries/notifications');
    const item = (await notificationList(buyer)).find((n) => n.kind === 'quote_ready')!;
    expect(item.href).toBe(`/get-parts/${listId}`); expect(item.actor).toBeNull(); expect(item.text).toContain('Test list');
    // 일부만 공급 → 동의 없이는 주문 불가, 동의하면 주문 1건 (T06: 여러 번 눌러도 하나)
    await expect(s.checkout(buyer, quoteId, { name: 'A', phone: '1', address: 'x' }, false)).rejects.toThrow(/Confirm/);
    const ids = await Promise.all([1, 2, 3].map(() => s.checkout(buyer, quoteId, { name: 'A', phone: '1', address: 'x' }, true)));
    expect(new Set(ids).size).toBe(1); const orderId = ids[0]!;
    // 결제 두 번 → 승인 이벤트 하나 (T08)
    await s.pay(buyer, orderId); await s.pay(buyer, orderId);
    expect(await db.select().from(t.paymentEvents).where((await import('drizzle-orm')).eq(t.paymentEvents.orderId, orderId))).toHaveLength(1);
    // 남의 주문은 안 보인다 (T13)
    expect(await q.orderView(orderId, other)).toBeNull();
    // 발주: 공급처마다 한 번 (T20)
    expect(await s.createProcurement(staff, orderId)).toBe(2);
    await expect(s.createProcurement(staff, orderId)).rejects.toThrow();
    let o = (await q.orderView(orderId, null))!;
    expect(o.purchaseOrders).toHaveLength(2);
    // 입고: B에서 3001을 68개만 → 결품 예외, 완료 아님 (T09)
    for (const po of o.purchaseOrders) {
      await s.placePO(staff, po.id, 'REF'); await s.answerPO(staff, po.id, true, '');
      await s.inspectPO(staff, po.id, po.lines.map((l) => ({ lineId: l.id, received: l.supplierSku === 'b-3001' ? 68 : l.qty, defect: l.supplierSku === 'b-3001' ? 2 : 0 })));
    }
    o = (await q.orderView(orderId, null))!; expect(o.state).toBe('procurement_exception');
    // 결품 2개 환불, 다시 눌러도 두 번 환불되지 않는다 (T12)
    const line3001 = o.lines.find((l) => l.part === '3001')!;
    expect(await s.cancelShortfall(staff, orderId)).toBe(2 * line3001.unitKrw);
    await expect(s.cancelShortfall(staff, orderId)).rejects.toThrow();
    // 배송 → 배달 → 내 부품에 한 번만 (T15)
    await s.ship(staff, orderId, 'CJ', '123'); o = (await q.orderView(orderId, null))!;
    expect(o.lines.find((l) => l.part === '3001')!.shipped).toBe(98);
    await s.markDelivered(staff, o.shipments[0]!.id);
    expect(await s.addDeliveredToParts(buyer, orderId)).toBe(108);
    expect(await s.addDeliveredToParts(buyer, orderId)).toBe(0);
    o = (await q.orderView(orderId, null))!;
    expect(o.state).toBe('completed');
    expect((await q.ordersOf(buyer)).find((x) => x.id === orderId)!.pieces).toBe(o.lines.reduce((n, l) => n + l.qty - l.cancelled, 0));
    expect(o.refundedKrw).toBe(2 * line3001.unitKrw);
    // 이벤트는 순서대로 남아 있다
    expect(o.events.map((e) => e.type)).toEqual(expect.arrayContaining(['created', 'paid', 'procurement_created', 'shortfall', 'refunded', 'shortfall_cancelled', 'shipped', 'delivered', 'added_to_parts']));
  });

  it('refunds in full when cancelled before parts are ordered, and never charges an expired quote', async () => {
    const [l] = await db.insert(t.wantedLists).values({ ownerId: buyer, name: 'Second' }).returning();
    await db.insert(t.wantedLines).values({ listId: l!.id, part: '3001', color: 4, qty: 5 });
    const quoteId = await s.requestQuote(buyer, l!.id, { conditionPref: 'new', allowPartial: false, note: '' });
    await s.approveQuote(staff, quoteId, '');
    const orderId = await s.checkout(buyer, quoteId, { name: 'A', phone: '1', address: 'x' }, false);
    await s.pay(buyer, orderId);
    expect(await s.cancelOrder(buyer, orderId, 'changed mind')).toBe('cancelled');
    const o = (await q.orderView(orderId, null))!; expect(o.state).toBe('cancelled'); expect(o.refundedKrw).toBe(o.totalKrw);
    // 거절하면 이유와 함께 알림
    const [l3] = await db.insert(t.wantedLists).values({ ownerId: buyer, name: 'Rejected' }).returning();
    await db.insert(t.wantedLines).values({ listId: l3!.id, part: '3001', color: 4, qty: 1 });
    const q3 = await s.requestQuote(buyer, l3!.id, { conditionPref: 'new', allowPartial: false, note: '' });
    await s.rejectQuote(staff, q3, 'Minimum order is ₩10,000.');
    await expect(s.rejectQuote(staff, q3, 'again')).rejects.toThrow();
    const { eq: eq2, and: and2 } = await import('drizzle-orm');
    const rej = await db.select().from(t.notifications).where(and2(eq2(t.notifications.userId, buyer), eq2(t.notifications.kind, 'quote_rejected')));
    expect(rej).toHaveLength(1); expect(rej[0]!.data).toMatchObject({ quoteId: q3, listId: l3!.id, excerpt: 'Minimum order is ₩10,000.' });
    // 만료된 견적 (T17)
    const [l2] = await db.insert(t.wantedLists).values({ ownerId: buyer, name: 'Third' }).returning();
    await db.insert(t.wantedLines).values({ listId: l2!.id, part: '3001', color: 4, qty: 1 });
    const q2 = await s.requestQuote(buyer, l2!.id, { conditionPref: 'new', allowPartial: false, note: '' });
    await s.approveQuote(staff, q2, '');
    const { eq } = await import('drizzle-orm');
    await db.update(t.purchaseQuotes).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(t.purchaseQuotes.id, q2));
    await expect(s.checkout(buyer, q2, { name: 'A', phone: '1', address: 'x' }, false)).rejects.toThrow(/expired/);
  });
});
