import { AlertTriangle, Truck } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { OPTION_LABEL } from '@api/lib/commerce/options';
import { answerPO, cancelShortfall, createProcurement, inspectPO, markDelivered, placePO, reorderShortfall, ship } from '@/actions/commerce';
import { EventTimeline, Money, OrderStateTag, QtyStepper } from '@/components/commerce/Bits';
import { CommerceForm } from '@/components/commerce/Form';
import Link from '@/components/Link';
import { ActionButton } from '@/components/studio/ActionButton';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { Alert, Field, Input, NativeSelect, Tag } from '@/ui';
import { krw } from '@api/lib/commerce/pricing';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/ops-order';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-order');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Order · Ops');

type O = Loaded<typeof load>['o'];
type PO = O['purchaseOrders'][number];
const PO_STATUS: Record<string, [string, 'neutral' | 'info' | 'success' | 'danger' | 'warning']> = {
  draft: ['Draft', 'neutral'], placed: ['Placed', 'neutral'], acknowledged: ['Supplier confirmed', 'info'], received: ['Received', 'success'],
  closed: ['Closed', 'neutral'], rejected: ['Refused', 'danger'], cancelled: ['Cancelled', 'neutral'],
};
const CARRIERS = ['CJ Logistics', 'Hanjin', 'Lotte Global Logistics', 'Korea Post'];
const fmt = (d: Date) => d.toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function OpsOrder() {
  const { o, hold } = useLoaderData<typeof clientLoader>();
  // 결품: 검수 결과로 모자란 수량 (아직 열린 발주로 오고 있는 건 빼고)
  const open = o.purchaseOrders.filter((p) => ['draft', 'placed', 'acknowledged'].includes(p.status));
  const coming = (id: string) => open.flatMap((p) => p.lines).filter((l) => l.orderLineId === id).reduce((n, l) => n + l.qty, 0);
  const short = o.lines.map((l) => ({ l, n: Math.max(0, l.qty - l.cancelled - l.received - coming(l.id)) })).filter((x) => x.n > 0);
  const shortPieces = short.reduce((n, x) => n + x.n, 0);
  const shortKrw = short.reduce((n, x) => n + x.n * x.l.unitKrw, 0);
  const failedAt = (lineId: string) => o.purchaseOrders.find((p) => p.lines.some((l) => l.orderLineId === lineId && (l.defectQty > 0 || l.receivedQty < l.qty) && p.status !== 'cancelled'))?.supplier;
  const passed = o.purchaseOrders.flatMap((p) => p.lines).reduce((n, l) => n + l.receivedQty, 0);
  const shippedAlready = o.lines.reduce((n, l) => n + l.shipped, 0);
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-title">{o.orderNo}</h2><p className="lf-caption"><Money v={o.totalKrw} /> · {o.paidAt ? `paid ${fmt(o.paidAt)}` : 'not paid yet'}{o.refundedKrw ? <> · refunded <Money v={o.refundedKrw} /></> : null} · ship to {o.shipName}, {o.shipAddress.length > 34 ? `${o.shipAddress.slice(0, 34)}…` : o.shipAddress}</p></div>
        <OrderStateTag s={o.state} />
      </div>
      {hold && <Alert tone="danger" title="The payment doesn’t match this order">The payment provider reports {krw(hold.providerKrw)}, the order says {krw(hold.orderKrw)}. The order stays on hold until you resolve it in <Link href="/ops/payments?only=look" style={{ textDecoration: 'underline' }}>Payments</Link>.</Alert>}
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          {o.state === 'paid' && <section className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}><span className="lf-caption">{o.optionKey ? `Paid · ${OPTION_LABEL[o.optionKey]}. Draft the BrickLink purchase order, then buy the parts on BrickLink.` : 'Paid. Draft purchase orders from the quote’s supply plan — one per supplier.'}</span><ActionButton action={createProcurement.bind(null, o.id)} variant="primary" size="md">Draft purchase orders</ActionButton></section>}
          {o.state === 'procurement_exception' && shortPieces > 0 && (
            <section className="lf-panel lf-stack lf-cm-shortfall" style={{ gap: 10 }} aria-label="Missing pieces">
              <div className="lf-row" style={{ gap: 8 }}><AlertTriangle size={16} className="lf-cm-warn-icon" aria-hidden /><b style={{ fontWeight: 500 }}>{plural(shortPieces, 'piece')} {shortPieces === 1 ? 'is' : 'are'} missing</b></div>
              <p className="lf-caption">{short.slice(0, 3).map((x) => `${x.l.name} × ${x.n}${failedAt(x.l.id) ? ` (${failedAt(x.l.id)})` : ''}`).join(', ')}{short.length > 3 ? ` and ${short.length - 3} more` : ''} didn’t pass or didn’t arrive. Re-order from another supplier, or cancel them and refund the buyer {krw(shortKrw)}.</p>
              <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                <ActionButton action={cancelShortfall.bind(null, o.id)} variant="primary" size="md" confirm={`Cancel the missing pieces and refund ${krw(shortKrw)} to the buyer?`}>Refund missing pieces</ActionButton>
                <ActionButton action={reorderShortfall.bind(null, o.id)} variant="secondary" size="md" confirm="Draft purchase orders for the missing pieces from suppliers not used on this order yet?">Re-order from another supplier</ActionButton>
              </div>
            </section>
          )}
          {o.purchaseOrders.map((po) => <PurchaseOrder key={po.id} o={o} po={po} />)}
          {o.state === 'packing' && (
            <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Pack and ship">
              <h3 className="lf-h2">Pack and ship</h3>
              <div className="lf-sumrow"><span className="lf-caption">Passed check</span><span>{plural(passed - shippedAlready, 'piece')} from {plural(o.purchaseOrders.filter((p) => p.lines.some((l) => l.receivedQty > 0)).length, 'supplier')}</span></div>
              <div className="lf-sumrow"><span className="lf-caption">Box</span><span>one box</span></div>
              <CommerceForm action={ship.bind(null, o.id)} submit="Mark as shipped" variant="secondary">
                <div className="lf-cm-shipgrid">
                  <Field label="Carrier"><NativeSelect name="carrier" defaultValue={CARRIERS[0]}>{CARRIERS.map((c) => <option key={c}>{c}</option>)}</NativeSelect></Field>
                  <Field label="Tracking number" required><Input name="tracking" required placeholder="6412-3301-2290" /></Field>
                </div>
              </CommerceForm>
            </section>
          )}
          {o.shipments.map((s, i) => (
            <section key={s.id} className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={`Box ${i + 1}`}>
              <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
                <span className="lf-row" style={{ gap: 8 }}><Truck size={16} aria-hidden />Box {i + 1} · {s.carrier} {s.trackingNo} · {s.status === 'delivered' && s.deliveredAt ? `delivered ${fmt(s.deliveredAt)}` : `shipped ${fmt(s.shippedAt)}`}</span>
                {s.status === 'shipped' && <ActionButton action={markDelivered.bind(null, o.id, s.id)} variant="secondary" size="md">Mark delivered</ActionButton>}
              </div>
              {s.status === 'shipped' && <p className="lf-caption">After shipping: the buyer sees tracking on their order. Mark delivered when the carrier confirms.</p>}
            </section>
          ))}
        </div>
        <aside className="lf-panel lf-stack" style={{ gap: 12 }}><h2 className="lf-h2">Events</h2>
          <EventTimeline events={o.events} staff ctx={{ pos: o.purchaseOrders, lines: o.lines, shipments: o.shipments, payKey: o.payment?.providerKey ?? null }} />
        </aside>
      </div>
    </div>
  );
}

function PurchaseOrder({ o, po }: { o: O; po: PO }) {
  const [label, tone] = PO_STATUS[po.status] ?? [po.status, 'neutral'];
  const pieces = po.lines.reduce((n, l) => n + l.qty, 0);
  const inspecting = ['placed', 'acknowledged'].includes(po.status);
  return (
    <section className="lf-panel lf-stack lf-cm-po" style={{ gap: 12 }} aria-label={`Purchase order ${po.supplier}`}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <span style={{ fontWeight: 500 }}>{po.supplier}{po.supplierRef ? ` · ${po.supplierRef}` : ''}</span>
        <span className="lf-row" style={{ gap: 8 }}><Money v={po.costKrw} /><Tag color={tone} dot>{label}</Tag></span>
      </div>
      {po.status === 'draft' && <>
        <p className="lf-caption">{plural(po.lines.length, 'kind')} · {plural(pieces, 'piece')} · {po.supplierKind === 'bricklink' ? `budget ${krw(po.costKrw)} including shipping to Lefa${o.optionKey ? ` · ${OPTION_LABEL[o.optionKey]}` : ''}` : 'not sent to the supplier yet'}</p>
        {po.supplierKind === 'bricklink' && <div className="lf-row lf-row--wrap" style={{ gap: 8, alignItems: 'center' }}>
          <a className="ult-button" data-variant="secondary" data-size="md" href={`/api/ops/po/${po.id}/bricklink.xml`} download><span className="ult-button__label">Download BrickLink XML</span></a>
          <span className="lf-caption">Upload it as a Wanted List, buy with Easy Buy{o.optionKey === 'fast' ? ' (Korea only)' : o.optionKey === 'used' ? ' (used allowed)' : ''}, then enter the BrickLink order numbers.</span>
        </div>}
        <CommerceForm action={placePO.bind(null, o.id, po.id)} submit="Mark as ordered" variant="secondary"><Field label={po.supplierKind === 'bricklink' ? 'BrickLink order numbers' : 'Supplier order number'} optional><Input name="ref" maxLength={80} placeholder={po.supplierKind === 'bricklink' ? '28345112, 28345120' : undefined} /></Field></CommerceForm>
      </>}
      {po.status === 'placed' && <>
        <p className="lf-caption">{plural(po.lines.length, 'kind')} · {plural(pieces, 'piece')} · waiting for the supplier to confirm stock</p>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}><ActionButton action={answerPO.bind(null, o.id, po.id, true)} variant="secondary" size="md">Supplier confirmed</ActionButton><ActionButton action={answerPO.bind(null, o.id, po.id, false)} variant="ghost" size="md" confirm="Mark this purchase order as refused by the supplier?">Supplier refused</ActionButton></div>
      </>}
      {inspecting ? (
        <CommerceForm action={inspectPO.bind(null, o.id, po.id)} submit="Save inspection" variant="secondary" label={`Inspect ${po.supplier}`}>
          <div className="lf-cm-tablewrap"><table className="lf-table"><thead><tr><th>Part</th><th className="lf-num">Ordered</th><th>Passed check</th><th>Defect</th></tr></thead>
            <tbody>{po.lines.map((l) => <tr key={l.id}>
              <td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.colorName} · SKU {l.supplierSku}</div><input type="hidden" name="line" value={l.id} /></td>
              <td className="lf-num">{l.qty}</td>
              <td><QtyStepper name={`received:${l.id}`} defaultValue={l.qty} max={l.qty} label={`Passed check ${l.name}`} /></td>
              <td><QtyStepper name={`defect:${l.id}`} defaultValue={0} label={`Defect ${l.name}`} /></td></tr>)}</tbody></table></div>
        </CommerceForm>
      ) : po.status !== 'draft' && (
        <div className="lf-cm-tablewrap"><table className="lf-table"><thead><tr><th>Part</th><th className="lf-num">Ordered</th><th className="lf-num">Passed</th><th className="lf-num">Defect</th></tr></thead>
          <tbody>{po.lines.map((l) => <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.colorName}</div></td><td className="lf-num">{l.qty}</td><td className="lf-num">{l.inspected ? l.receivedQty : '—'}</td><td className="lf-num">{l.inspected ? l.defectQty : '—'}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}
