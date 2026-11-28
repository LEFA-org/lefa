import { requireViewer } from '@api/lib/auth';
import { ordersOf } from '@api/lib/commerce/queries';

export async function load() {
  const v = await requireViewer('/orders');
  return { list: await ordersOf(v.id) };
}
