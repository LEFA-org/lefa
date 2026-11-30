import { commerceOn } from '@api/lib/commerce/flag';
import { and, eq } from 'drizzle-orm';
import { paymentEvents } from '@lefa/db';
import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { orderView } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  const id = params.id!;
  const v = await requireViewer(`/orders/${id}`);
  const o = await orderView(id, v.id); if (!o) notFound();
  const [ev] = await db.select({ payload: paymentEvents.payload }).from(paymentEvents).where(and(eq(paymentEvents.orderId, id), eq(paymentEvents.kind, 'approved')));
  return { o, method: typeof ev?.payload.method === 'string' ? ev.payload.method : null };
}
