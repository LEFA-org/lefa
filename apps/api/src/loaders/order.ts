import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { orderView } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/orders/${id}`);
  const o = await orderView(id, v.id); if (!o) notFound();
  return { o };
}
