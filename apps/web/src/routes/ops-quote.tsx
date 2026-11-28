import { useLoaderData } from 'react-router';
import { approveQuote, rejectQuote } from '@/actions/commerce';
import { LineTag, Money, QuoteStateTag, useMore } from '@/components/commerce/Bits';
import { timeAgo } from '@api/lib/view';
import { CommerceForm } from '@/components/commerce/Form';
import { Alert, Field, Textarea } from '@/ui';
import { PRICING } from '@api/lib/commerce/pricing';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-quote';

export const clientLoader = apiClientLoader<typeof load>('ops-quote');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Quote · Ops');

export default function OpsQuote() {
  const { id, q, buyer, reviewing, rows, money, suppliers, leadDays } = useLoaderData<typeof clientLoader>();
  const [shown, more] = useMore(rows, 8);
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-title">Quote {id.slice(0, 8)}{q.listName ? ` · ${q.listName}` : ''}</h2><p className="lf-caption">{buyer} · {q.conditionPref === 'any' ? 'new or used' : 'new only'} · partial {q.allowPartial ? 'OK' : 'not wanted'} · requested {timeAgo(q.createdAt.toISOString())}{q.buyerNote ? ` · “${q.buyerNote}”` : ''}</p></div>
        <QuoteStateTag s={reviewing ? 'to_review' : q.status} />
      </div>
      <div className="lf-panel lf-cm-flush"><table className="lf-table">
        <thead><tr><th>Part</th><th className="lf-num">Asked</th><th>Supply plan</th><th className="lf-num">Sell</th><th>Line</th></tr></thead>
        <tbody>{shown.map(({ l, a, planned }) => { return (
          <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.colorName}{l.blockReason ? ` · ${l.blockReason}` : ''}</div></td>
            <td className="lf-num">{l.qtyRequested}</td>
            <td className="lf-caption">{a.length ? a.map((x, i) => <div key={i}>{x.supplier} × {x.qty} @ ₩{x.cost}</div>) : l.status === 'blocked' ? 'Blocked' : 'No confirmed offer'}</td>
            <td className="lf-num">{(planned?.sellUnitKrw ?? l.sellUnitKrw) ? <Money v={(planned?.sellUnitKrw ?? l.sellUnitKrw)!} /> : '—'}</td>
            <td>{reviewing ? <LineTag s={l.status === 'blocked' ? 'blocked' : !planned?.offered ? 'unavailable' : planned.offered < planned.qty ? 'partial' : 'ok'} label={planned && planned.offered > 0 && planned.offered < planned.qty ? `${planned.offered} of ${planned.qty}` : undefined} /> : <LineTag s={l.status} label={l.status === 'partial' ? `${l.qtyOffered} of ${l.qtyRequested}` : undefined} />}</td></tr>
        ); })}</tbody>
      </table></div>
      {more('lines')}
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
            <CommerceForm action={approveQuote.bind(null, id)} submit="Approve and send"><Field label="Note to the buyer" optional><Textarea name="note" rows={3} maxLength={500} placeholder="Optional" /></Field></CommerceForm>
            <CommerceForm action={rejectQuote.bind(null, id)} submit="Reject" variant="secondary"><Field label="Why we can’t quote"><Textarea name="note" rows={3} maxLength={500} placeholder="The buyer sees this." /></Field></CommerceForm>
          </section>
        </div>
      )}
      {!reviewing && q.totalKrw !== null && <p className="lf-caption">Sent: <Money v={q.totalKrw} /> (cost <Money v={q.costKrw ?? 0} />){q.expiresAt ? ` · valid until ${q.expiresAt.toLocaleString('en-GB')}` : ''}{q.staffNote ? ` · note: ${q.staffNote}` : ''}</p>}
    </div>
  );
}
