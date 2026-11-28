import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requestQuote } from '@/app/actions/commerce';
import { HowItWorks, LineTag, Money, QuoteStateTag, TestModeBanner } from '@/components/commerce/Bits';
import { BackButton } from '@/components/BackButton';
import { LinkButton } from '@/components/LinkButton';
import { ActionForm } from '@/components/studio/Forms';
import { requireViewer } from '@/lib/auth';
import { latestQuote } from '@/lib/commerce/queries';
import { wantedList } from '@/lib/queries/parts';
import { plural, timeAgo } from '@/lib/view';
import { catalog } from '@/lib/parts/catalog';
import { partInfo } from '@/lib/parts/lookup';
import { Alert, Field, Radio, Textarea } from '@/ui';

export const metadata: Metadata = { title: 'Get parts' };

export default async function GetParts({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer(`/get-parts/${id}`);
  const [list, quote, cat] = await Promise.all([wantedList(v.id, id), latestQuote(v.id, id), catalog()]);
  if (!list) notFound();
  const open = list.lines.filter((l) => l.qty > l.received);
  const canAsk = !quote || ['rejected', 'expired'].includes(quote.status);
  return (
    <main className="lf-page">
      <div className="lf-detail__top"><BackButton fallback={`/library/wanted/${id}`} /></div>
      <div className="lf-stack" style={{ gap: 6, marginBottom: 20 }}>
        <h1 className="lf-title">Get parts from Lefa</h1>
        <p className="lf-caption">{list.name} · {plural(open.length, 'kind')} · {plural(open.reduce((s, l) => s + l.qty - l.received, 0), 'piece')}{list.projectId && <> · <Link href={`/projects/${list.projectId}?tab=parts`} style={{ textDecoration: 'underline' }}>{list.projectTitle}</Link></>}</p>
      </div>
      <TestModeBanner />
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 20, minWidth: 0 }}>
          {quote && !canAsk && <QuoteBlock quote={quote} />}
          {quote?.status === 'rejected' && <Alert tone="danger" title="We couldn’t quote this list">{quote.staffNote}</Alert>}
          {quote?.status === 'expired' && <Alert tone="warning" title="Your quote expired">Prices and stock change, so quotes are valid for a limited time. Ask for a new one below.</Alert>}
          {canAsk && (
            <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Request a quote">
              <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Check the parts, then ask for a quote</h2><p className="lf-caption">We check stock and prices with our suppliers and send you a fixed price. Nothing is charged until you accept it.</p></div>
              <table className="lf-table">
                <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Qty</th><th>Check</th></tr></thead>
                <tbody>{open.map((l) => { const ok = partInfo(cat, l.part).known && l.color !== 16 && !!cat.colors[String(l.color)]; return (
                  <tr key={`${l.part}:${l.color}`}><td><a href={`/parts/${encodeURIComponent(l.part)}`} className="lf-partname">{l.name}</a><div className="lf-caption">#{l.part}</div></td>
                    <td className="lf-nowrap"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: l.rgb }} />{l.colorName}</span></td>
                    <td className="lf-num">{l.qty - l.received}</td><td><LineTag s={ok ? 'ok' : 'blocked'} /></td></tr>
                ); })}</tbody>
              </table>
              <ActionForm action={requestQuote.bind(null, id)} submit="Request a quote">
                <Field label="Condition"><div className="lf-row lf-row--wrap" style={{ gap: 16 }}><Radio name="condition" value="new" defaultChecked label="New only" /><Radio name="condition" value="any" label="New or used, whichever is cheaper" /></div></Field>
                <Field label="If some parts can’t be supplied"><div className="lf-stack" style={{ gap: 8 }}><Radio name="partial" value="yes" defaultChecked label="Show me what you can supply — I’ll decide before paying" /><Radio name="partial" value="no" label="Only quote if every part is available" /></div></Field>
                <Field label="Note for us" optional><Textarea name="note" rows={2} maxLength={500} placeholder="Anything we should know about colours or condition" /></Field>
              </ActionForm>
            </section>
          )}
        </div>
        <aside className="lf-panel lf-stack" style={{ gap: 14 }} aria-label="How buying from Lefa works"><h2 className="lf-h2">How buying from Lefa works</h2><HowItWorks /></aside>
      </div>
    </main>
  );
}

function QuoteBlock({ quote }: { quote: NonNullable<Awaited<ReturnType<typeof latestQuote>>> }) {
  const sold = quote.lines.filter((l) => l.qtyOffered > 0);
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Your quote">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Your quote</h2><p className="lf-caption">Requested {timeAgo(quote.createdAt.toISOString())}{quote.expiresAt && quote.status === 'firm' ? ` · valid until ${quote.expiresAt.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p></div>
        <QuoteStateTag s={quote.status} />
      </div>
      {quote.status === 'reviewing' && <Alert tone="info" title="We’re checking stock with our suppliers">You’ll get a fixed price, usually within one business day. Nothing is charged yet.</Alert>}
      {quote.status === 'firm' && quote.partial && <Alert tone="warning" title={`We can supply ${plural(sold.length, 'kind')} of ${quote.lines.length}`}>The rest isn’t available from our suppliers right now. You can buy what we can supply and get the rest elsewhere.</Alert>}
      {quote.staffNote && quote.status === 'firm' && <p className="lf-caption">Note from Lefa: {quote.staffNote}</p>}
      <table className="lf-table">
        <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Asked</th><th className="lf-num">We supply</th>{quote.status !== 'reviewing' && <><th className="lf-num">Price</th><th className="lf-num">Total</th></>}<th>Status</th></tr></thead>
        <tbody>{quote.lines.map((l) => (
          <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.condition === 'used' ? 'Used' : 'New'}{l.blockReason ? ` · ${l.blockReason}` : ''}</div></td>
            <td className="lf-nowrap"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: l.rgb }} />{l.colorName}</span></td>
            <td className="lf-num">{l.qtyRequested}</td><td className="lf-num">{quote.status === 'reviewing' ? '—' : l.qtyOffered}</td>
            {quote.status !== 'reviewing' && <><td className="lf-num">{l.sellUnitKrw ? <Money v={l.sellUnitKrw} /> : '—'}</td><td className="lf-num">{l.sellUnitKrw ? <Money v={l.sellUnitKrw * l.qtyOffered} /> : '—'}</td></>}
            <td><LineTag s={l.status} /></td></tr>
        ))}</tbody>
      </table>
      {quote.status === 'firm' && quote.totalKrw !== null && (
        <div className="lf-stack" style={{ gap: 8, maxWidth: 360, marginLeft: 'auto', width: '100%' }}>
          <div className="lf-sumrow"><span className="lf-caption">Parts</span><Money v={quote.partsKrw!} /></div>
          <div className="lf-sumrow"><span className="lf-caption">Shipping · one box</span>{quote.shippingKrw ? <Money v={quote.shippingKrw} /> : <span>Free</span>}</div>
          <div className="lf-sumrow lf-sumrow--total"><span>Total</span><Money v={quote.totalKrw} /></div>
          <LinkButton href={`/checkout/${quote.id}`} variant="primary" full>Continue to checkout</LinkButton>
        </div>
      )}
      {quote.status === 'converted' && <p className="lf-caption">You ordered this quote. <Link href="/orders" style={{ textDecoration: 'underline' }}>See your orders</Link></p>}
    </section>
  );
}
