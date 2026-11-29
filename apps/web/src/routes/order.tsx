import { OPTION_LABEL } from '@api/lib/commerce/options';
import { Boxes, CreditCard, Printer, Truck, X } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { addToParts, cancelOrder, payOrder } from '@/actions/commerce';
import { Colour, Crumbs, EventTimeline, MobileLines, Money, OrderStateTag, OrderSteps, PaymentCard, TestModeBanner, useMore } from '@/components/commerce/Bits';
import { ActionButton } from '@/components/studio/ActionButton';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { Alert, Button, Dialog, Tag, useToast } from '@/ui';
import { krw } from '@api/lib/commerce/pricing';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/order';

export const clientLoader = apiClientLoader<typeof load>('order');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Order');

type O = Loaded<typeof load>['o'];
type Line = O['lines'][number];
const day = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
const when = (d: Date) => d.toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** 줄마다 지금 어디쯤인지 (구매자용 말) */
function status(l: Line, state: string): string {
  const left = l.qty - l.cancelled;
  const now = l.delivered ? `${l.delivered} delivered` : l.shipped ? `${l.shipped} shipped` : l.received >= left && left > 0 ? `${l.received} checked at Lefa` : l.received ? `${l.received} checked · ${left - l.received} on the way to Lefa`
    : state === 'awaiting_payment' ? 'Not paid' : state === 'cancelled' ? 'Cancelled' : state === 'paid' ? 'Ordering' : 'On the way to Lefa';
  return [l.cancelled ? `${l.cancelled} cancelled` : null, left > 0 || !l.cancelled ? now : null, l.added ? `${l.added} in My parts` : null].filter(Boolean).join(' · ');
}

export default function OrderPage() {
  const { o, method } = useLoaderData<typeof clientLoader>();
  const [shown, more] = useMore(o.lines, 6);
  const missing = o.lines.reduce((s, l) => s + Math.max(0, l.qty - l.cancelled - l.received), 0);
  const cancelled = o.lines.reduce((s, l) => s + l.cancelled, 0);
  const pieces = o.lines.reduce((s, l) => s + l.qty - l.cancelled, 0);
  const asked = o.events.some((e) => e.type === 'cancel_requested');
  const canCancel = ['paid', 'procuring'].includes(o.state) && !asked;
  const ordered = o.events.some((e) => e.type === 'po_placed');
  const refundEvents = o.events.filter((e) => e.type === 'refunded');
  const shortRefund = o.refunds.filter((r) => r.state === 'done' && /couldn’t supply/.test(r.reason)).reduce((s, r) => s + r.amountKrw, 0);
  return (
    <main className="lf-page lf-dc">
      <Crumbs items={[['Orders', '/orders'], [o.orderNo]]} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, marginBottom: 16, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">Order {o.orderNo}</h1>
          <p className="lf-caption">Sold by {o.seller.name}{o.optionKey ? ` · ${OPTION_LABEL[o.optionKey]}` : ''} · {plural(pieces, 'piece')} · <Money v={o.totalKrw} />{o.refundedKrw ? <> · refunded <Money v={o.refundedKrw} /></> : o.paidAt ? ` · paid ${when(o.paidAt)}` : ''}</p></div>
        <OrderStateTag s={o.state} />
      </div>
      <TestModeBanner />
      {o.state === 'awaiting_payment' && (
        <section className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ gap: 12, marginBottom: 20 }} aria-label="Payment">
          <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Pay <Money v={o.totalKrw} /></h2><p className="lf-caption">The payment didn’t go through. Test payment — no card is charged.</p></div>
          <div className="lf-row" style={{ gap: 8 }}><ActionButton action={cancelOrder.bind(null, o.id, 'Not paid')} variant="ghost" size="md" icon={<X size={16} />}>Cancel</ActionButton><ActionButton action={payOrder.bind(null, o.id)} variant="primary" size="md" icon={<CreditCard size={16} />}>Pay with test card</ActionButton></div>
        </section>
      )}
      <div className="lf-dc-steps"><OrderSteps state={o.state} /></div>
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          {['paid', 'procuring', 'receiving'].includes(o.state) && !asked && <Alert tone="info" title="We’re ordering your parts">Your parts come from several suppliers to Lefa first. We check every piece and ship them to you in one box — usually 5–9 days after payment.</Alert>}
          {o.state === 'procurement_exception' && <Alert tone="warning" title={`${plural(missing, 'piece')} didn’t arrive from our suppliers`}>We’re trying another supplier. If we can’t get them, we’ll cancel those parts and refund them — you won’t pay more than you agreed.</Alert>}
          {cancelled > 0 && o.state !== 'cancelled' && <Alert tone="info" title={`${plural(cancelled, 'piece')} cancelled and refunded`}>{shortRefund ? `We couldn’t supply them, so we refunded ${krw(shortRefund)} to your ${method === 'card' || !method ? 'card' : 'account'}.` : 'Those parts couldn’t be supplied.'} The rest of your order {['delivered', 'completed'].includes(o.state) ? 'arrived' : 'continues'}.</Alert>}
          {asked && o.state !== 'cancelled' && <Alert tone="info" title="Cancellation requested">Your parts were already ordered, so we’re checking what we can cancel. We’ll reply within 1 business day.</Alert>}
          {o.canAdd && (
            <section className="lf-panel lf-cm-soft lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }} aria-label="Add to My parts">
              <div className="lf-stack" style={{ gap: 2 }}><b style={{ fontWeight: 500 }}>Your parts arrived</b><span className="lf-caption">Add the {plural(o.lines.reduce((n, l) => n + l.delivered - l.added, 0), 'delivered piece')} to My parts so Build this stays up to date.</span></div>
              <ActionButton action={addToParts.bind(null, o.id)} variant="primary" size="md" icon={<Boxes size={16} />}>Add to My parts</ActionButton>
            </section>
          )}
          <div className="lf-dc-table lf-panel lf-cm-flush"><table className="lf-table">
            <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Qty</th><th className="lf-num">Price</th><th>Status</th></tr></thead>
            <tbody>{shown.map((l) => (
              <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.condition === 'used' ? 'Used' : 'New'}</div></td>
                <td className="lf-nowrap"><Colour rgb={l.rgb} name={l.colorName} /></td>
                <td className="lf-num">{l.qty - l.cancelled}</td><td className="lf-num"><Money v={l.unitKrw * (l.qty - l.cancelled)} /></td>
                <td className="lf-caption">{status(l, o.state)}</td></tr>
            ))}</tbody>
          </table></div>
          <MobileLines rows={shown.map((l) => ({ key: l.id, name: l.name, sub: `#${l.part} · ${l.colorName}`, right: <span>{l.delivered ? `${l.delivered} delivered` : `${l.qty - l.cancelled} × ${krw(l.unitKrw)}`}</span>, tag: l.cancelled ? <Tag color="neutral" dot>{l.cancelled} cancelled</Tag> : undefined }))} />
          {more('kinds')}
          {o.shipments.map((s, i) => <p key={s.id} className="lf-caption lf-row" style={{ gap: 8 }}><Truck size={16} aria-hidden />Box {i + 1} · {s.carrier} {s.trackingNo} · {s.status === 'delivered' && s.deliveredAt ? `delivered ${day(s.deliveredAt)}` : 'on the way'}</p>)}
          {canCancel && <ChangedMind orderId={o.id} ordered={ordered} />}
        </div>
        <aside className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Order history"><h2 className="lf-h2">History</h2><EventTimeline events={o.events} ctx={{ shipments: o.shipments, lines: o.lines, method }} /></section>
          {o.state !== 'awaiting_payment' && (
            <PaymentCard partsKrw={o.partsKrw} shippingKrw={o.shippingKrw} totalKrw={o.totalKrw} refundedKrw={o.refundedKrw} paid={!!o.paidAt}>
              {!o.refundedKrw && o.paidAt && <div><Button variant="ghost" size="sm" leadingIcon={<Printer size={14} />} onClick={() => window.print()}>Get receipt</Button></div>}
              {refundEvents.length > 1 && <p className="lf-caption">{refundEvents.length} refunds</p>}
            </PaymentCard>
          )}
          <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label="Help">
            <h2 className="lf-h2">Need help?</h2>
            <p className="lf-caption">Wrong or missing parts, or a change of mind — contact {o.seller.contact}. Lefa handles returns and refunds.</p>
          </section>
        </aside>
      </div>
      {o.canAdd && <div className="lf-dc-mbar"><ActionButton action={addToParts.bind(null, o.id)} variant="primary" size="md" icon={<Boxes size={16} />}>Add to My parts</ActionButton></div>}
    </main>
  );
}

/** DC06 · DC08 — 마음이 바뀌었을 때. 아직 발주 전이면 바로 전액 환불, 발주했으면 운영자가 확인 */
function ChangedMind({ orderId, ordered }: { orderId: string; ordered: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const { toast } = useToast();
  const go = () => start(async () => {
    const r = await cancelOrder(orderId, 'Buyer request');
    setOpen(false);
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' });
  });
  return (
    <section className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ gap: 16 }} aria-label="Cancel">
      <div className="lf-stack" style={{ gap: 2, maxWidth: 520 }}><b style={{ fontWeight: 500 }}>Changed your mind?</b>
        <span className="lf-caption">{ordered ? 'Some parts are already ordered. Ask to cancel and we’ll reply within 1 business day — parts we can still stop are refunded in full.' : 'We haven’t ordered your parts yet. Cancel now for a full refund.'}</span></div>
      <Button variant="secondary" onClick={() => setOpen(true)}>{ordered ? 'Ask to cancel' : 'Cancel order'}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={ordered ? 'Ask to cancel this order?' : 'Cancel this order?'}
        description={ordered ? 'Some parts are already on order. We’ll check with our suppliers and reply within 1 business day — parts we can still stop are refunded in full, the rest ships as planned.' : 'You get a full refund to the way you paid. This can’t be undone.'}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Keep order</Button><Button variant="primary" loading={pending} onClick={go}>{ordered ? 'Ask to cancel' : 'Cancel order'}</Button></>} />
    </section>
  );
}
