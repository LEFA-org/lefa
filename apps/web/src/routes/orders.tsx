import { Boxes, Package } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Money, OrderStateTag, TestModeBanner } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/orders';

export const clientLoader = apiClientLoader<typeof load>('orders');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Orders');

export default function Orders() {
  const { list } = useLoaderData<typeof clientLoader>();
  return (
    <main className="lf-page lf-narrow">
      <h1 className="lf-title" style={{ marginBottom: 20 }}>Orders</h1>
      <TestModeBanner />
      {list.length ? (
        <div className="lf-stack" style={{ gap: 10 }}>
          {list.map((o) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="lf-panel lf-cm-orderrow">
              <span className="lf-row lf-row--between" style={{ gap: 16 }}>
                <span className="lf-stack" style={{ gap: 4, minWidth: 0 }}><span style={{ fontWeight: 500 }}>{o.orderNo}</span><span className="lf-caption">{[plural(o.pieces, 'piece'), o.what, o.createdAt.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })].filter(Boolean).join(' · ')}</span></span>
                <span className="lf-row" style={{ gap: 12 }}><Money v={o.totalKrw} /><OrderStateTag s={o.state} /></span>
              </span>
              {o.toAdd > 0 && <span className="lf-caption lf-row" style={{ gap: 8 }}><Boxes size={14} aria-hidden />Delivered — add {plural(o.toAdd, 'piece')} to My parts</span>}
            </Link>
          ))}
        </div>
      ) : <EmptyState icon={<Package size={20} />} title="No orders yet" description="Open a project’s Parts tab or a Wanted List and choose “Get parts from Lefa”." actions={<LinkButton href="/library?tab=wanted" variant="primary">Wanted lists</LinkButton>} />}
    </main>
  );
}
