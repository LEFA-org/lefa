import { Boxes, CreditCard, X } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { addToParts, cancelOrder, payOrder } from '@/app/actions/commerce';
import { EventTimeline, Money, OrderStateTag, OrderSteps, TestModeBanner } from '@/components/commerce/Bits';
import { BackButton } from '@/components/BackButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { requireViewer } from '@/lib/auth';
import { orderView } from '@/lib/commerce/queries';
import { plural } from '@/lib/view';
import { Alert } from '@/ui';

export const metadata: Metadata = { title: 'Order' };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer(`/orders/${id}`);
  const o = await orderView(id, v.id); if (!o) notFound();
  const missing = o.lines.reduce((s, l) => s + Math.max(0, l.qty - l.cancelled - l.received), 0);
  const cancelled = o.lines.reduce((s, l) => s + l.cancelled, 0);
  const asked = o.events.some((e) => e.type === 'cancel_requested');
  const canCancel = ['awaiting_payment', 'paid', 'procuring'].includes(o.state) && !asked;
  return (
    <main className="lf-page">
      <div className="lf-detail__top"><BackButton fallback="/orders" /></div>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, marginBottom: 16, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">Order {o.orderNo}</h1><p className="lf-caption">Sold by {o.seller.name} · {plural(o.lines.reduce((s, l) => s + l.qty - l.cancelled, 0), 'piece')} · <Money v={o.totalKrw} />{o.refundedKrw ? <> · refunded <Money v={o.refundedKrw} /></> : null}</p></div>
        <OrderStateTag s={o.state} />
      </div>
      <TestModeBanner />
      {o.state === 'awaiting_payment' && (
        <section className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ gap: 12, marginBottom: 20 }} aria-label="Payment">
          <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Pay <Money v={o.totalKrw} /></h2><p className="lf-caption">Test payment — no card is charged.</p></div>
          <div className="lf-row" style={{ gap: 8 }}><ActionButton action={cancelOrder.bind(null, o.id, 'Not paid')} variant="ghost" size="md" icon={<X size={16} />}>Cancel</ActionButton><ActionButton action={payOrder.bind(null, o.id)} variant="primary" size="md" icon={<CreditCard size={16} />}>Pay with test card</ActionButton></div>
        </section>
      )}
      {o.state === 'procurement_exception' && <Alert tone="warning" title={`${plural(missing, 'piece')} didn’t arrive from our suppliers`}>We’re trying another supplier. If we can’t get them, we’ll cancel those parts and refund them — you won’t pay more than you agreed.</Alert>}
      {cancelled > 0 && o.state !== 'cancelled' && <Alert tone="info" title={`${plural(cancelled, 'piece')} cancelled and refunded`}>Those parts couldn’t be supplied. The rest of your order continues.</Alert>}
      {asked && o.state !== 'cancelled' && <Alert tone="info" title="Cancellation requested">Your parts were already ordered, so we’re checking what we can cancel. We’ll update this page.</Alert>}
      <div style={{ margin: '20px 0' }}><OrderSteps state={o.state} /></div>
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <table className="lf-table">
            <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Qty</th><th className="lf-num">Price</th><th>Status</th></tr></thead>
            <tbody>{o.lines.map((l) => (
              <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.condition === 'used' ? 'Used' : 'New'}</div></td>
                <td className="lf-nowrap"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: l.rgb }} />{l.colorName}</span></td>
                <td className="lf-num">{l.qty}</td><td className="lf-num"><Money v={l.unitKrw * l.qty} /></td>
                <td className="lf-caption">{l.cancelled ? `${l.cancelled} cancelled · ` : ''}{l.delivered ? `${l.delivered} delivered` : l.shipped ? `${l.shipped} shipped` : l.received ? `${l.received} checked` : o.state === 'awaiting_payment' ? 'Not paid' : o.state === 'cancelled' ? 'Cancelled' : 'Ordering'}{l.added ? ` · ${l.added} in My parts` : ''}</td></tr>
            ))}</tbody>
          </table>
          {o.shipments.map((s, i) => <p key={s.id} className="lf-caption">Box {i + 1}: {s.carrier} {s.trackingNo} · {s.status === 'delivered' ? 'delivered' : 'on the way'}</p>)}
          {o.canAdd && <div className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}><span className="lf-caption">Got your parts? Add what was delivered to My parts.</span><ActionButton action={addToParts.bind(null, o.id)} variant="primary" size="md" icon={<Boxes size={16} />}>Add to My parts</ActionButton></div>}
        </div>
        <aside className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Order history"><h2 className="lf-h2">History</h2><EventTimeline events={o.events} /></section>
          <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label="Help">
            <h2 className="lf-h2">Need help?</h2>
            <p className="lf-caption">Wrong or missing parts, or a change of mind — contact {o.seller.contact}. Lefa handles returns and refunds.</p>
            {canCancel && <ActionButton action={cancelOrder.bind(null, o.id, 'Buyer request')} variant="secondary" size="md" confirm="Cancel this order?">Cancel order</ActionButton>}
          </section>
        </aside>
      </div>
    </main>
  );
}
