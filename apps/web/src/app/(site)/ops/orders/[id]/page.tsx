import type { Metadata } from 'next';
import { requireStaff } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { answerPO, cancelShortfall, createProcurement, inspectPO, markDelivered, placePO, ship } from '@/app/actions/commerce';
import { EventTimeline, Money, OrderStateTag } from '@/components/commerce/Bits';
import { ActionButton } from '@/components/studio/ActionButton';
import { ActionForm } from '@/components/studio/Forms';
import { orderView } from '@/lib/commerce/queries';
import { Field, Input, Tag } from '@/ui';

export const metadata: Metadata = { title: 'Order · Ops' };
export default async function OpsOrder({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff(); // 레이아웃과 페이지는 함께 렌더된다 — 페이지에서도 막는다
  const { id } = await params;
  const o = await orderView(id, null); if (!o) notFound();
  const missing = o.lines.reduce((s, l) => s + Math.max(0, l.qty - l.cancelled - l.received), 0);
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">{o.orderNo}</h2><p className="lf-caption"><Money v={o.totalKrw} /> · paid {o.paidAt ? o.paidAt.toLocaleString('en-GB') : 'not yet'}{o.refundedKrw ? <> · refunded <Money v={o.refundedKrw} /></> : null} · ship to {o.shipName}, {o.shipAddress.slice(0, 24)}…</p></div>
        <OrderStateTag s={o.state} />
      </div>
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          {o.state === 'paid' && <div className="lf-panel lf-row lf-row--between" style={{ gap: 12 }}><span className="lf-caption">Paid. Draft purchase orders from the quote’s supply plan.</span><ActionButton action={createProcurement.bind(null, o.id)} variant="primary" size="md">Draft purchase orders</ActionButton></div>}
          {o.purchaseOrders.map((po) => (
            <section key={po.id} className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={`Purchase order ${po.supplier}`}>
              <div className="lf-row lf-row--between"><span style={{ fontWeight: 500 }}>{po.supplier}{po.supplierRef ? ` · ${po.supplierRef}` : ''}</span><span className="lf-row" style={{ gap: 8 }}><Money v={po.costKrw} /><Tag color={po.status === 'rejected' ? 'danger' : po.status === 'received' ? 'success' : 'neutral'} dot>{po.status}</Tag></span></div>
              {po.status === 'draft' && <ActionForm action={placePO.bind(null, o.id, po.id)} submit="Mark as ordered"><Field label="Supplier order number" optional><Input name="ref" maxLength={80} /></Field></ActionForm>}
              {po.status === 'placed' && <div className="lf-row" style={{ gap: 8 }}><ActionButton action={answerPO.bind(null, o.id, po.id, true)} variant="secondary" size="md">Supplier confirmed</ActionButton><ActionButton action={answerPO.bind(null, o.id, po.id, false)} variant="ghost" size="md" confirm="Mark this purchase order as rejected?">Supplier refused</ActionButton></div>}
              {['placed', 'acknowledged'].includes(po.status) ? (
                <ActionForm action={inspectPO.bind(null, o.id, po.id)} submit="Save inspection">
                  <table className="lf-table"><thead><tr><th>Part</th><th className="lf-num">Ordered</th><th>Passed check</th><th>Defect</th></tr></thead>
                    <tbody>{po.lines.map((l) => <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.colorName} · SKU {l.supplierSku}</div><input type="hidden" name="line" value={l.id} /></td><td className="lf-num">{l.qty}</td>
                      <td><Input name={`received:${l.id}`} type="number" min={0} max={l.qty} defaultValue={l.qty} aria-label={`Passed check ${l.name}`} /></td><td><Input name={`defect:${l.id}`} type="number" min={0} defaultValue={0} aria-label={`Defect ${l.name}`} /></td></tr>)}</tbody></table>
                </ActionForm>
              ) : (
                <table className="lf-table"><thead><tr><th>Part</th><th className="lf-num">Ordered</th><th className="lf-num">Passed</th><th className="lf-num">Defect</th></tr></thead>
                  <tbody>{po.lines.map((l) => <tr key={l.id}><td>{l.name}<div className="lf-caption">#{l.part} · {l.colorName}</div></td><td className="lf-num">{l.qty}</td><td className="lf-num">{l.inspected ? l.receivedQty : '—'}</td><td className="lf-num">{l.inspected ? l.defectQty : '—'}</td></tr>)}</tbody></table>
              )}
            </section>
          ))}
          {o.state === 'procurement_exception' && <div className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}><span className="lf-caption">{missing} pieces are missing. Re-order from another supplier, or cancel and refund them.</span><ActionButton action={cancelShortfall.bind(null, o.id)} variant="primary" size="md" confirm="Cancel the missing pieces and refund the buyer?">Refund missing pieces</ActionButton></div>}
          {o.state === 'packing' && <section className="lf-panel"><ActionForm action={ship.bind(null, o.id)} submit="Mark as shipped"><div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}><Field label="Carrier"><Input name="carrier" defaultValue="CJ Logistics" /></Field><Field label="Tracking number"><Input name="tracking" required /></Field></div></ActionForm></section>}
          {o.shipments.map((s) => <div key={s.id} className="lf-panel lf-row lf-row--between" style={{ gap: 12 }}><span className="lf-caption">{s.carrier} {s.trackingNo} · {s.status}</span>{s.status === 'shipped' && <ActionButton action={markDelivered.bind(null, o.id, s.id)} variant="secondary" size="md">Mark delivered</ActionButton>}</div>)}
        </div>
        <aside className="lf-panel lf-stack" style={{ gap: 12 }}><h2 className="lf-h2">Events</h2><EventTimeline events={o.events} staff /></aside>
      </div>
    </div>
  );
}
