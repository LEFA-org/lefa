import { Check } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Money, OrderStateTag } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { EmptyState, Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/ops-orders';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-orders');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Orders · Ops');

export default function OpsOrders() {
  const { g, list, counts } = useLoaderData<typeof clientLoader>();
  const chips = [['action', 'Needs action', counts.action], ['progress', 'In progress', counts.progress], ['done', 'Done', null], ['all', 'All', null]] as const;
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-cm-filterchips" role="list">{chips.map(([x, label, n]) => (
        <Link key={x} role="listitem" href={`/ops/orders${x === 'action' ? '' : `?g=${x}`}`} className="lf-cm-fchip" aria-current={g === x ? 'page' : undefined}>{g === x && <Check size={14} aria-hidden />}{label}{n !== null && <span>· {n}</span>}</Link>
      ))}</div>
      {list.length ? (
        <div className="ops-panel ops-panel--flush"><div className="ops-tblwrap"><table className="lf-table ops-tbl"><thead><tr><th>Order</th><th>Buyer</th><th className="lf-num">Total</th><th>State</th><th>Next step</th></tr></thead>
          <tbody>{list.map((o) => <tr key={o.id}>
            <td><Link href={`/ops/orders/${o.id}`} className="lf-partname">{o.orderNo}</Link><div className="lf-caption">{timeAgo(o.createdAt.toISOString())}</div></td>
            <td data-label="Buyer">{o.buyer}</td><td className="lf-num" data-label="Total"><Money v={o.totalKrw} /></td>
            <td data-label="State"><span className="lf-row lf-row--wrap" style={{ gap: 6 }}><OrderStateTag s={o.state} />{o.cancelRequested && o.state !== 'cancelled' && <Tag color="warning" dot>Cancel asked</Tag>}</span></td>
            <td className="lf-caption" data-label="Next step">{o.step}</td></tr>)}</tbody></table></div></div>
      ) : <EmptyState title={g === 'action' ? 'Nothing needs you right now' : 'No orders here'} description={g === 'action' ? 'Orders that need a purchase order, an inspection, a refund or shipping show up here.' : undefined} />}
    </div>
  );
}
