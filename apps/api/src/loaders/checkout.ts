import { desc, eq } from 'drizzle-orm';
import { customerOrders } from '@lefa/db';
import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { SELLER } from '@api/lib/commerce/payments';
import { quoteView } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const quoteId = params.quoteId!;
  const v = await requireViewer(`/checkout/${quoteId}`);
  const q = await quoteView(quoteId);
  if (!q || q.userId !== v.id) notFound();
  // 지난 주문의 받는 사람 · 주소로 채워 둔다
  const [last] = await db.select({ name: customerOrders.shipName, phone: customerOrders.shipPhone, address: customerOrders.shipAddress }).from(customerOrders).where(eq(customerOrders.buyerId, v.id)).orderBy(desc(customerOrders.createdAt)).limit(1);
  // 제안 견적이면 고른 제안 (주소에 ?option=) — 없거나 모르는 값이면 첫 제안
  const option = q.options.find((o) => o.key === sp.option) ?? q.options[0] ?? null;
  return { quoteId, q, option, seller: SELLER, ship: last ?? { name: v.displayName, phone: '', address: '' } };
}
