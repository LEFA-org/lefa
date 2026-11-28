import { useLoaderData } from 'react-router';
import { Money, OrderStateTag } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { EmptyState, Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-orders';

export const clientLoader = apiClientLoader<typeof load>('ops-orders');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Orders · Ops');

export default function OpsOrders() {
  const { list } = useLoaderData<typeof clientLoader>();
  return list.length ? (
    <table className="lf-table"><thead><tr><th>Order</th><th>Buyer</th><th className="lf-num">Total</th><th>State</th></tr></thead>
      <tbody>{list.map((o) => <tr key={o.id}><td><Link href={`/ops/orders/${o.id}`} className="lf-partname">{o.orderNo}</Link><div className="lf-caption">{timeAgo(o.createdAt.toISOString())}</div></td><td>{o.buyer}</td><td className="lf-num"><Money v={o.totalKrw} /></td><td className="lf-row" style={{ gap: 6 }}><OrderStateTag s={o.state} />{o.cancelRequested && o.state !== 'cancelled' && <Tag color="warning">Cancel asked</Tag>}</td></tr>)}</tbody></table>
  ) : <EmptyState title="No orders yet" />;
}
