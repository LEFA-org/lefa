import type { Metadata } from 'next';
import { requireStaff } from '@/lib/auth';
import Link from 'next/link';
import { Money, OrderStateTag } from '@/components/commerce/Bits';
import { opsOrders } from '@/lib/commerce/queries';
import { timeAgo } from '@/lib/view';
import { EmptyState, Tag } from '@/ui';

export const metadata: Metadata = { title: 'Orders · Ops' };
export default async function OpsOrders() {
  await requireStaff(); // 레이아웃과 페이지는 함께 렌더된다 — 페이지에서도 막는다
  const list = await opsOrders();
  return list.length ? (
    <table className="lf-table"><thead><tr><th>Order</th><th>Buyer</th><th className="lf-num">Total</th><th>State</th></tr></thead>
      <tbody>{list.map((o) => <tr key={o.id}><td><Link href={`/ops/orders/${o.id}`} className="lf-partname">{o.orderNo}</Link><div className="lf-caption">{timeAgo(o.createdAt.toISOString())}</div></td><td>{o.buyer}</td><td className="lf-num"><Money v={o.totalKrw} /></td><td className="lf-row" style={{ gap: 6 }}><OrderStateTag s={o.state} />{o.cancelRequested && o.state !== 'cancelled' && <Tag color="warning">Cancel asked</Tag>}</td></tr>)}</tbody></table>
  ) : <EmptyState title="No orders yet" />;
}
