import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { ordersOf } from '@api/lib/commerce/queries';

export async function load() {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  const v = await requireViewer('/orders');
  return { list: await ordersOf(v.id) };
}
