// 02-08 · 받는 곳: 지난 주문 주소는 고를 때만 복사되고, 넣은 주문의 받는 곳은 나중 주문에 바뀌지 않는다 (lefa_test DB)
import { randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('shipping address', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let q: typeof import('../src/lib/commerce/queries');
  let buyer = '';
  const order = async (address: string, at: Date) => {
    const [quote] = await db.insert(t.purchaseQuotes).values({ userId: buyer, status: 'converted' }).returning();
    const [x] = await db.insert(t.customerOrders).values({ orderNo: `LF-${randomBytes(4).toString('hex')}`, buyerId: buyer, quoteId: quote!.id, state: 'delivered', partsKrw: 1, shippingKrw: 1, totalKrw: 2,
      termsVersion: 't', seller: {}, shipName: 'Ana', shipPhone: '010-1', shipAddress: address, createdAt: at }).returning();
    return x!;
  };
  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); q = await import('../src/lib/commerce/queries');
    const [u] = await db.insert(t.users).values({ email: `ship-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); buyer = u!.id;
  });

  it('offers the latest order’s address, and earlier orders keep their own', async () => {
    expect(await q.lastShipping(buyer)).toBeNull(); // 처음 주문하는 사람에게는 고를 것이 없다
    const first = await order('1 Old-ro, Seoul', new Date(Date.now() - 86_400_000));
    expect(await q.lastShipping(buyer)).toMatchObject({ address: '1 Old-ro, Seoul', orderNo: first.orderNo });
    await order('2 New-ro, Busan', new Date());
    expect(await q.lastShipping(buyer)).toMatchObject({ address: '2 New-ro, Busan' });
    const [kept] = await db.select().from(t.customerOrders).where(o.eq(t.customerOrders.id, first.id));
    expect(kept!.shipAddress).toBe('1 Old-ro, Seoul'); // 주문마다 그때의 받는 곳
    // 가려진 주문(탈퇴)은 고를 거리로 내놓지 않는다
    await db.update(t.customerOrders).set({ shipAddress: '' }).where(o.and(o.eq(t.customerOrders.buyerId, buyer), o.ne(t.customerOrders.id, first.id)));
    expect(await q.lastShipping(buyer)).toMatchObject({ address: '1 Old-ro, Seoul' });
  });
});
