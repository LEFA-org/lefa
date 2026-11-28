import { Package } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Money, OrderStateTag, TestModeBanner } from '@/components/commerce/Bits';
import { LinkButton } from '@/components/LinkButton';
import { requireViewer } from '@/lib/auth';
import { ordersOf } from '@/lib/commerce/queries';
import { plural, timeAgo } from '@/lib/view';
import { EmptyState } from '@/ui';

export const metadata: Metadata = { title: 'Orders' };
export default async function Orders() {
  const v = await requireViewer('/orders');
  const list = await ordersOf(v.id);
  return (
    <main className="lf-page lf-narrow">
      <h1 className="lf-title" style={{ marginBottom: 20 }}>Orders</h1>
      <TestModeBanner />
      {list.length ? (
        <div className="lf-stack" style={{ gap: 10 }}>
          {list.map((o) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="lf-panel lf-row lf-row--between" style={{ gap: 16 }}>
              <span className="lf-stack" style={{ gap: 4 }}><span style={{ fontWeight: 500 }}>{o.orderNo}</span><span className="lf-caption">{plural(o.pieces, 'piece')} · {timeAgo(o.createdAt.toISOString())}</span></span>
              <span className="lf-row" style={{ gap: 12 }}><Money v={o.totalKrw} /><OrderStateTag s={o.state} /></span>
            </Link>
          ))}
        </div>
      ) : <EmptyState icon={<Package size={20} />} title="No orders yet" description="Open a project’s Parts tab or a Wanted List and choose “Get parts from Lefa”." actions={<LinkButton href="/library?tab=wanted" variant="primary">Wanted lists</LinkButton>} />}
    </main>
  );
}
