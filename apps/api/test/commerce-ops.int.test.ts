// 운영 화면의 규칙 — 결제 대사 · 결품 재발주 · 견적 철회 · 공급업체 (lefa_test DB · LDraw 카탈로그가 있어야)
import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
// DB를 여는 모듈은 beforeAll에서 테스트 DB 주소를 정한 뒤에만 불러온다 (위에서 부르면 개발 DB에 붙는다)
import { nextStep } from '../src/lib/commerce/ops';

describe('next step on the orders board', () => {
  const base = { drafts: 0, placed: 0, acked: 0, missing: 0, cancelRequested: false };
  it('says what Ops does next and whether it needs them now', () => {
    expect(nextStep({ ...base, state: 'paid' })).toEqual({ step: 'Draft purchase orders', group: 'action' });
    expect(nextStep({ ...base, state: 'procuring', drafts: 2 })).toEqual({ step: 'Place 2 purchase orders', group: 'action' });
    expect(nextStep({ ...base, state: 'procuring', placed: 1 })).toEqual({ step: 'Waiting for 1 supplier', group: 'progress' });
    expect(nextStep({ ...base, state: 'procurement_exception', missing: 3 })).toEqual({ step: 'Refund or re-order 3 pieces', group: 'action' });
    expect(nextStep({ ...base, state: 'packing' }).group).toBe('action');
    expect(nextStep({ ...base, state: 'shipped' }).group).toBe('progress');
    expect(nextStep({ ...base, state: 'completed' }).group).toBe('done');
    // 취소 요청이 오면 기다리는 중이어도 손이 가야 한다
    expect(nextStep({ ...base, state: 'procuring', placed: 1, cancelRequested: true }).group).toBe('action');
  });
});

const CAT = '../../.storage/catalog/ldraw.json';
const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url || !existsSync(CAT))('ops: payments, shortfalls, suppliers', () => {
  let s: typeof import('../src/lib/commerce/service'); let q: typeof import('../src/lib/commerce/queries'); let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let d: typeof import('drizzle-orm');
  let buyer = ''; let staff = ''; let A = ''; let B = ''; let stamp = 0;
  const until = () => new Date(Date.now() + 3600_000);

  beforeAll(async () => {
    process.env.DATABASE_URL = url; delete process.env.STORAGE_DIR;
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); s = await import('../src/lib/commerce/service'); q = await import('../src/lib/commerce/queries'); d = await import('drizzle-orm');
    stamp = Date.now();
    const [b, st] = await db.insert(t.users).values([{ email: `ops-buyer-${stamp}@t.local`, passwordHash: 'x' }, { email: `ops-staff-${stamp}@t.local`, passwordHash: 'x', role: 'staff' }]).returning();
    buyer = b!.id; staff = st!.id;
    await db.update(t.supplierOffers).set({ validUntil: new Date(0) }); // 이전 실행의 제안은 쓰지 않는다
    A = await s.addSupplier({ name: `Ops A ${stamp}`, contact: '', leadDays: 2, inboundShippingKrw: 0, minOrderKrw: 0, note: '' });
    B = await s.addSupplier({ name: `Ops B ${stamp}`, contact: '', leadDays: 3, inboundShippingKrw: 0, minOrderKrw: 0, note: '' });
    await db.insert(t.supplierOffers).values([
      { supplierId: A, supplierSku: 'a-3001', part: '3001', color: 4, condition: 'new', qtyAvailable: 50, costKrw: 100, leadDays: 2, validUntil: until() },
      { supplierId: B, supplierSku: 'b-3001', part: '3001', color: 4, condition: 'new', qtyAvailable: 50, costKrw: 150, leadDays: 3, validUntil: until() },
    ]);
  });

  /** 3001 빨강 n개를 사서 결제까지 */
  async function paidOrder(n: number) {
    const [l] = await db.insert(t.wantedLists).values({ ownerId: buyer, name: `Ops ${n}` }).returning();
    await db.insert(t.wantedLines).values({ listId: l!.id, part: '3001', color: 4, qty: n });
    const quoteId = await s.requestQuote(buyer, l!.id, { conditionPref: 'new', allowPartial: false, note: '' });
    await s.approveQuote(staff, quoteId, '');
    const orderId = await s.checkout(buyer, quoteId, { name: 'A', phone: '1', address: 'x' }, false);
    await s.pay(buyer, orderId, 'kakao');
    return { orderId, listId: l!.id, quoteId };
  }

  it('rejects duplicate suppliers and skips paused ones when quoting', async () => {
    await expect(s.addSupplier({ name: `ops a ${stamp}`, contact: '', leadDays: 1, inboundShippingKrw: 0, minOrderKrw: 0, note: '' })).rejects.toThrow(/already exists/);
    await s.setSupplierStatus(A, 'suspended');
    const [l] = await db.insert(t.wantedLists).values({ ownerId: buyer, name: 'Paused' }).returning();
    await db.insert(t.wantedLines).values({ listId: l!.id, part: '3001', color: 4, qty: 5 });
    const quoteId = await s.requestQuote(buyer, l!.id, { conditionPref: 'new', allowPartial: false, note: '' });
    expect((await s.planQuote(quoteId)).plan.suppliers).toEqual([B]);
    await s.setSupplierStatus(A, 'active');
    // 견적 철회: 확인 중인 견적은 되고, 두 번은 안 된다
    await s.withdrawQuote(buyer, quoteId);
    await expect(s.withdrawQuote(buyer, quoteId)).rejects.toThrow();
  });

  it('holds an order whose payment amount differs until Ops resolves it, refunding an overcharge', async () => {
    const { orderId } = await paidOrder(3);
    const o = (await q.orderView(orderId, null))!;
    expect(await s.paymentOnHold(db, orderId)).toBeNull();
    // 결제사가 주문보다 500원 더 받았다고 알려 온 경우
    await db.update(t.paymentEvents).set({ payload: { amountKrw: o.totalKrw + 500, method: 'kakao' } }).where(d.eq(t.paymentEvents.orderId, orderId));
    expect(await s.paymentOnHold(db, orderId)).toEqual({ providerKrw: o.totalKrw + 500, orderKrw: o.totalKrw });
    await expect(s.createProcurement(staff, orderId)).rejects.toThrow(/doesn’t match/);
    const look = await q.opsPayments('30d', 'look');
    expect(look.look.differs.map((r) => r.orderId)).toContain(orderId);
    expect(await s.resolvePayment(staff, orderId, 'checked with provider', true)).toBe(500);
    await expect(s.resolvePayment(staff, orderId, 'again', true)).rejects.toThrow(/already matches/);
    expect(await s.paymentOnHold(db, orderId)).toBeNull();
    expect((await q.opsPayments('30d', 'all')).rows.find((r) => r.kind === 'payment' && r.orderId === orderId)!.match).toBe('checked');
    expect((await q.orderView(orderId, null))!.refundedKrw).toBe(500);
    expect(await s.createProcurement(staff, orderId)).toBe(1);
  });

  it('re-orders missing pieces from a supplier not used yet, and refunds only what is really missing', async () => {
    const { orderId } = await paidOrder(10);
    await s.createProcurement(staff, orderId);
    let o = (await q.orderView(orderId, null))!;
    const po = o.purchaseOrders[0]!; expect(po.supplier).toBe(`Ops A ${stamp}`);
    await s.placePO(staff, po.id, 'R1');
    await s.inspectPO(staff, po.id, po.lines.map((l) => ({ lineId: l.id, received: l.qty - 4, defect: 4 })));
    o = (await q.orderView(orderId, null))!; expect(o.state).toBe('procurement_exception');
    // 다른 공급처(B)에 4개를 다시 발주 → 조달 중으로
    expect(await s.reorderShortfall(staff, orderId)).toEqual({ purchaseOrders: 1, pieces: 4, left: 0 });
    o = (await q.orderView(orderId, null))!; expect(o.state).toBe('procuring');
    const again = o.purchaseOrders.find((p) => p.status === 'draft')!; expect(again.supplier).toBe(`Ops B ${stamp}`);
    expect(o.events.map((e) => e.type)).toContain('reordered');
    // B도 2개 모자라면 다시 결품 → 이제 쓸 공급처가 없다 → 환불은 그 2개만
    await s.placePO(staff, again.id, 'R2');
    await s.inspectPO(staff, again.id, again.lines.map((l) => ({ lineId: l.id, received: 2, defect: 2 })));
    o = (await q.orderView(orderId, null))!; expect(o.state).toBe('procurement_exception');
    await expect(s.reorderShortfall(staff, orderId)).rejects.toThrow(/No other supplier/);
    const unit = o.lines[0]!.unitKrw;
    expect(await s.cancelShortfall(staff, orderId)).toBe(2 * unit);
    o = (await q.orderView(orderId, null))!; expect(o.state).toBe('packing'); expect(o.lines[0]!.cancelled).toBe(2);
  });

  it('refunds only the refused part while other purchase orders are still on the way', async () => {
    // A에 50개뿐 → 60개는 A 50 + B 10으로 나뉜다
    const { orderId } = await paidOrder(60);
    expect(await s.createProcurement(staff, orderId)).toBe(2);
    let o = (await q.orderView(orderId, null))!;
    const [pa, pb] = [o.purchaseOrders.find((p) => p.supplier.startsWith('Ops A'))!, o.purchaseOrders.find((p) => p.supplier.startsWith('Ops B'))!];
    await s.placePO(staff, pa.id, ''); await s.placePO(staff, pb.id, '');
    await s.answerPO(staff, pb.id, false, 'out of stock'); // B가 거절 — A는 아직 오는 중
    o = (await q.orderView(orderId, null))!; expect(o.state).toBe('procurement_exception');
    expect(await s.cancelShortfall(staff, orderId)).toBe(10 * o.lines[0]!.unitKrw);
    o = (await q.orderView(orderId, null))!; expect(o.state).toBe('procuring'); // A가 아직 열려 있다
    await s.inspectPO(staff, pa.id, pa.lines.map((l) => ({ lineId: l.id, received: l.qty, defect: 0 })));
    expect((await q.orderView(orderId, null))!.state).toBe('packing');
  });

  it('caps a CSV import at 20,000 lines', async () => {
    const head = 'sku,part,color,condition,qty,cost_krw,lead_days,valid_hours';
    await expect(s.importOffers(A, [head, ...Array.from({ length: s.MAX_OFFER_LINES + 1 }, (_, i) => `x${i},3001,4,new,1,100,1,24`)].join('\n'))).rejects.toThrow(/Up to 20,000 lines/);
  });
});
