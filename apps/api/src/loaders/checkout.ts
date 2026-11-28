import { desc, eq } from 'drizzle-orm';
import { customerOrders } from '@lefa/db';
import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { SELLER } from '@api/lib/commerce/payments';
import { quoteView } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const quoteId = params.quoteId!;
  const v = await requireViewer(`/checkout/${quoteId}`);
  const q = await quoteView(quoteId);
  if (!q || q.userId !== v.id) notFound();
  // 지난 주문의 받는 사람 · 주소로 채워 둔다
  const [last] = await db.select({ name: customerOrders.shipName, phone: customerOrders.shipPhone, address: customerOrders.shipAddress }).from(customerOrders).where(eq(customerOrders.buyerId, v.id)).orderBy(desc(customerOrders.createdAt)).limit(1);
  return { quoteId, q, seller: SELLER, ship: last ?? { name: v.displayName, phone: '', address: '' } };
}
