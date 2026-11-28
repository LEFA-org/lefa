import { useLoaderData } from 'react-router';
import { approveQuote, rejectQuote } from '@/actions/commerce';
import { LineTag, Money, QuoteStateTag } from '@/components/commerce/Bits';
import { ActionForm } from '@/components/studio/Forms';
import { Alert, Field, Textarea } from '@/ui';
import { PRICING } from '@api/lib/commerce/pricing';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-quote';

export const clientLoader = apiClientLoader<typeof load>('ops-quote');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Quote · Ops');

export default function OpsQuote() {
  const { id, q, reviewing, rows, money, suppliers, leadDays } = useLoaderData<typeof clientLoader>();
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Quote {id.slice(0, 8)} · {q.listName}</h2><p className="lf-caption">Condition: {q.conditionPref === 'any' ? 'new or used' : 'new only'} · partial {q.allowPartial ? 'OK' : 'not wanted'}{q.buyerNote ? ` · “${q.buyerNote}”` : ''}</p></div>
        <QuoteStateTag s={q.status} />
      </div>
      <table className="lf-table">
        <thead><tr><th>Part</th><th className="lf-num">Asked</th><th>Supply plan</th><th className="lf-num">Sell</th><th>Line</th></tr></thead>
        <tbody>{rows.map(({ l, a, planned }) => { return (
          <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.colorName}{l.blockReason ? ` · ${l.blockReason}` : ''}</div></td>
            <td className="lf-num">{l.qtyRequested}</td>
            <td className="lf-caption">{a.length ? a.map((x, i) => <div key={i}>{x.supplier} × {x.qty} @ ₩{x.cost}</div>) : l.status === 'blocked' ? 'Blocked' : 'No confirmed offer'}</td>
            <td className="lf-num">{(planned?.sellUnitKrw ?? l.sellUnitKrw) ? <Money v={(planned?.sellUnitKrw ?? l.sellUnitKrw)!} /> : '—'}</td>
            <td>{reviewing ? <LineTag s={l.status === 'blocked' ? 'blocked' : !planned?.offered ? 'unavailable' : planned.offered < planned.qty ? 'partial' : 'ok'} /> : <LineTag s={l.status} />}</td></tr>
        ); })}</tbody>
      </table>
      {money && (
        <div className="lf-two-col">
          <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label="Money">
            <h2 className="lf-h2">If you approve</h2>
            <div className="lf-sumrow"><span className="lf-caption">Buyer pays: parts + shipping</span><span><Money v={money.partsKrw} /> + <Money v={money.shippingKrw} /> = <b><Money v={money.totalKrw} /></b></span></div>
            <div className="lf-sumrow"><span className="lf-caption">Our cost: parts + inbound shipping ({suppliers} suppliers)</span><Money v={money.costKrw} /></div>
            <div className="lf-sumrow"><span className="lf-caption">Outbound shipping · payment fee (est. {Math.round(PRICING.pgFeeRate * 1000) / 10}%)</span><span><Money v={money.shippingKrw} /> · <Money v={money.pgFeeKrw} /></span></div>
            <div className="lf-sumrow lf-sumrow--total"><span>Margin before tax</span><span style={{ color: money.marginKrw < 0 ? 'var(--color-feedback-danger)' : undefined }}><Money v={money.marginKrw} /></span></div>
            {money.marginKrw < 0 && <Alert tone="danger" title="This quote loses money">Inbound shipping from {suppliers} suppliers costs more than the parts earn. Reject it with a note (for example a minimum order), or approve if Lefa chooses to absorb it.</Alert>}
            <p className="lf-caption">Prices use confirmed offers valid right now. Slowest supplier: {leadDays} days. Quote stays valid {PRICING.quoteValidHours} h.</p>
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Decide">
            <ActionForm action={approveQuote.bind(null, id)} submit="Approve and send"><Field label="Note to the buyer" optional><Textarea name="note" rows={2} maxLength={500} /></Field></ActionForm>
            <ActionForm action={rejectQuote.bind(null, id)} submit="Reject"><Field label="Why we can’t quote" helper="The buyer sees this."><Textarea name="note" rows={2} maxLength={500} /></Field></ActionForm>
          </section>
        </div>
      )}
      {!reviewing && q.totalKrw !== null && <p className="lf-caption">Sent: <Money v={q.totalKrw} /> (cost <Money v={q.costKrw ?? 0} />){q.expiresAt ? ` · valid until ${q.expiresAt.toLocaleString('en-GB')}` : ''}{q.staffNote ? ` · note: ${q.staffNote}` : ''}</p>}
    </div>
  );
}
