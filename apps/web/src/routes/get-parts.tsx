import { Clock } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { requestQuote, withdrawQuote } from '@/actions/commerce';
import { ago, Colour, Crumbs, HowItWorks, LineTag, MobileLines, Money, QuoteStateTag, TestModeBanner, useMore } from '@/components/commerce/Bits';
import { CommerceForm } from '@/components/commerce/Form';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { Alert, Checkbox, Field, Radio, Stepper, Textarea } from '@/ui';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/get-parts';

export const clientLoader = apiClientLoader<typeof load>('get-parts');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Get parts');

type D = Loaded<typeof load>;
type Quote = NonNullable<D['quote']>;
const CHECK = { ready: ['ok', 'Ready'], colour: ['blocked', 'Choose a colour'], part: ['blocked', 'Check part number'] } as const;
const until = (d: Date) => `${d.toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${Math.max(0, Math.round((d.getTime() - Date.now()) / 3600_000))} h left`;

export default function GetParts() {
  const { id, list, quote, open } = useLoaderData<typeof clientLoader>();
  const canAsk = !quote || ['rejected', 'expired', 'withdrawn'].includes(quote.status);
  const crumbs: [string, string?][] = list.projectId
    ? [[list.projectTitle ?? 'Project', `/projects/${list.projectId}`], ['Parts', `/projects/${list.projectId}?tab=parts`], ['Get parts']]
    : [['Wanted lists', '/library?tab=wanted'], [list.name, `/library/wanted/${id}`], ['Get parts']];
  const options = quote?.status === 'firm' ? quote.options : [];
  const [pick, setPick] = useState<string | null>(null);
  const chosen = options.find((o) => o.key === pick) ?? options[0];
  const notIn = quote?.status === 'firm' ? (chosen ? quote.lines.filter((l) => !chosen.lines[l.id]) : quote.lines.filter((l) => l.qtyOffered < l.qtyRequested)) : [];
  return (
    <main className="lf-page lf-dc">
      <Crumbs items={crumbs} />
      <div className="lf-stack" style={{ gap: 6, marginBottom: 20 }}>
        <h1 className="lf-title">Get parts from Lefa</h1>
        <p className="lf-caption">{list.name} · {plural(open.length, 'kind')} · {plural(open.reduce((s, l) => s + l.qty - l.received, 0), 'piece')}</p>
      </div>
      <TestModeBanner />
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 20, minWidth: 0 }}>
          {quote?.status === 'rejected' && <Alert tone="danger" title="We couldn’t quote this list">{quote.staffNote}</Alert>}
          {quote?.status === 'expired' && <Alert tone="warning" title="Your quote expired">Prices and stock change, so quotes are valid for a limited time. Ask for a new one below.</Alert>}
          {quote && !canAsk && (quote.status === 'reviewing' ? <Checking quote={quote} listId={id} /> : chosen ? <OptionsQuote quote={quote} chosen={chosen} onPick={setPick} /> : <QuoteBlock quote={quote} />)}
          {canAsk && <Request id={id} open={open} />}
        </div>
        <aside className="lf-stack" style={{ gap: 16 }}>
          {notIn.length > 0 && <NotInQuote listId={id} lines={notIn} option={chosen?.label} />}
          {chosen && <OptionNotes chosen={chosen.key} />}
          <section className="lf-panel lf-stack" style={{ gap: 14 }} aria-label="How buying from Lefa works"><h2 className="lf-h2">How buying from Lefa works</h2><HowItWorks /></section>
        </aside>
      </div>
    </main>
  );
}

/** DC02 — 부품을 확인하고 견적을 요청 */
function Request({ id, open }: { id: string; open: D['open'] }) {
  const [shown, more] = useMore(open, 6);
  const blocked = open.filter((l) => !l.ok);
  const hidden = open.length - shown.length;
  const why = [
    ...blocked.filter((l) => l.check === 'colour').slice(0, 1).map((l) => `${l.name} has no colour`),
    blocked.some((l) => l.check === 'part') ? `${blocked.filter((l) => l.check === 'part').length === 1 ? 'one part number isn’t' : `${blocked.filter((l) => l.check === 'part').length} part numbers aren’t`} in the catalog` : null,
  ].filter(Boolean).join(' and ');
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Request a quote">
      <h2 className="lf-h2">Check your parts</h2>
      {blocked.length > 0 && <Alert tone="warning" title={`${plural(blocked.length, 'kind')} ${blocked.length === 1 ? 'needs' : 'need'} a check first`}>{why[0]?.toUpperCase()}{why.slice(1)}. Fix them in the <Link href={`/library/wanted/${id}`} style={{ textDecoration: 'underline' }}>Wanted List</Link>, or we’ll leave them out of the quote.</Alert>}
      <div className="lf-dc-table"><table className="lf-table">
        <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Need</th><th>Check</th></tr></thead>
        <tbody>{shown.map((l) => (
          <tr key={`${l.part}:${l.color}`}><td><a href={`/parts/${encodeURIComponent(l.part)}`} className="lf-partname">{l.check === 'part' ? 'Unknown part' : l.name}</a><div className="lf-caption">#{l.part} · New</div></td>
            <td className="lf-nowrap">{l.check === 'colour' ? '—' : <Colour rgb={l.rgb} name={l.colorName} />}</td>
            <td className="lf-num">{l.qty - l.received}</td><td><LineTag s={CHECK[l.check][0]} label={CHECK[l.check][1]} /></td></tr>
        ))}</tbody>
      </table></div>
      <MobileLines rows={shown.map((l) => ({ key: `${l.part}:${l.color}`, name: l.check === 'part' ? 'Unknown part' : l.name, sub: `#${l.part}${l.check === 'colour' ? '' : ` · ${l.colorName}`} · need ${l.qty - l.received}`, tag: <LineTag s={CHECK[l.check][0]} label={CHECK[l.check][1]} /> }))} />
      {hidden > 0 && more(blocked.length > shown.filter((l) => !l.ok).length ? 'kinds' : 'kinds, all ready')}
      <CommerceForm action={requestQuote.bind(null, id)} submit="Request a quote" variant="secondary" className="lf-cm-request" side={<span className="lf-caption">Free, no obligation. We check stock with our suppliers and send a firm price, usually within 1 business day.</span>}>
        <Field label="Condition"><div className="lf-row lf-row--wrap" style={{ gap: 16 }}><Radio name="condition" value="new" defaultChecked label="New only" /><Radio name="condition" value="any" label="New or used" /></div></Field>
        <Checkbox name="partial" value="yes" defaultChecked label="If some parts can’t be supplied, quote the rest" />
        <Field label="Note for Lefa" optional><Textarea name="note" rows={3} maxLength={500} placeholder="Anything we should know?" /></Field>
      </CommerceForm>
    </section>
  );
}

/** DC03 — 재고를 확인하는 중 */
function Checking({ quote, listId }: { quote: Quote; listId: string }) {
  const ask = quote.lines.filter((l) => l.status !== 'blocked'); const out = quote.lines.filter((l) => l.status === 'blocked');
  const pcs = (ls: Quote['lines']) => ls.reduce((n, l) => n + l.qtyRequested, 0);
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Your quote">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Your quote</h2><p className="lf-caption">Requested {ago(quote.createdAt)} · {quote.conditionPref === 'any' ? 'new or used' : 'new only'}{quote.allowPartial ? ' · partial OK' : ''}</p></div>
        <QuoteStateTag s={quote.status} />
      </div>
      <Stepper aria-label="Quote progress" current={1} steps={[{ label: 'Requested' }, { label: 'Lefa checks stock' }, { label: 'Firm price' }, { label: 'Pay' }]} />
      <div className="lf-cm-waitbox"><Clock size={18} aria-hidden /><div><b>We’re checking stock with our suppliers</b><p className="lf-caption">You’ll get a notification when the firm price is ready — usually within 1 business day. Nothing is charged until you pay.</p></div></div>
      <div className="lf-stack" style={{ gap: 8 }}>
        <div className="lf-sumrow"><span className="lf-caption">Asked for</span><span>{plural(ask.length, 'kind')} · {plural(pcs(ask), 'piece')}</span></div>
        {out.length > 0 && <div className="lf-sumrow"><span className="lf-caption">Left out (need a check)</span><span>{plural(out.length, 'kind')} · {plural(pcs(out), 'piece')}</span></div>}
        <div className="lf-sumrow"><span className="lf-caption">Condition</span><span>{quote.conditionPref === 'any' ? 'New or used' : 'New only'}</span></div>
      </div>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <ActionButton action={withdrawQuote.bind(null, quote.id, listId)} variant="ghost" size="md" confirm="Withdraw this quote request?">Withdraw request</ActionButton>
        <LinkButton href={`/library/wanted/${listId}`} variant="secondary">Open Wanted List</LinkButton>
      </div>
    </section>
  );
}

/** DC04 — 확정 견적 (또는 주문한 견적) */
function QuoteBlock({ quote }: { quote: Quote }) {
  const sold = quote.lines.filter((l) => l.qtyOffered > 0);
  const [shown, more] = useMore(quote.lines, 6);
  const tag = (l: Quote['lines'][number]) => <LineTag s={l.status} label={l.status === 'partial' ? `${l.qtyOffered} of ${l.qtyRequested}` : undefined} />;
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Your quote">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Your quote</h2><p className="lf-caption">{quote.expiresAt && quote.status === 'firm' ? `Valid until ${until(quote.expiresAt)}` : `Requested ${ago(quote.createdAt)}`}</p></div>
        <QuoteStateTag s={quote.status} />
      </div>
      {quote.status === 'firm' && quote.partial && <Alert tone="warning" title={`We can supply ${plural(sold.length, 'kind')} of ${quote.lines.length}`}>The rest isn’t available from our suppliers right now. You can buy what we can supply — the rest stays on your Wanted List.</Alert>}
      {quote.staffNote && quote.status === 'firm' && <p className="lf-caption">Note from Lefa: {quote.staffNote}</p>}
      <div className="lf-dc-table"><table className="lf-table">
        <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Asked</th><th className="lf-num">We supply</th><th className="lf-num">Price</th><th className="lf-num">Total</th><th>Status</th></tr></thead>
        <tbody>{shown.map((l) => (
          <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.condition === 'used' ? 'Used' : 'New'}{l.blockReason ? ` · ${l.blockReason}` : ''}</div></td>
            <td className="lf-nowrap"><Colour rgb={l.rgb} name={l.colorName} /></td>
            <td className="lf-num">{l.qtyRequested}</td><td className="lf-num">{l.qtyOffered}</td>
            <td className="lf-num">{l.sellUnitKrw && l.qtyOffered ? <Money v={l.sellUnitKrw} /> : '—'}</td><td className="lf-num">{l.sellUnitKrw && l.qtyOffered ? <Money v={l.sellUnitKrw * l.qtyOffered} /> : '—'}</td>
            <td>{tag(l)}</td></tr>
        ))}</tbody>
      </table></div>
      <MobileLines rows={shown.map((l) => ({ key: l.id, name: l.name, sub: `#${l.part} · ${l.colorName} · ${l.qtyOffered < l.qtyRequested ? `${l.qtyOffered} of ${l.qtyRequested}` : l.qtyRequested}`, right: l.sellUnitKrw && l.qtyOffered ? <Money v={l.sellUnitKrw * l.qtyOffered} /> : undefined, tag: l.status === 'ok' ? undefined : tag(l) }))} />
      {more('kinds')}
      {quote.status === 'firm' && quote.totalKrw !== null && (
        <div className="lf-dc-total">
          <div className="lf-sumrow"><span className="lf-caption">Parts · {plural(sold.length, 'kind')} · {plural(sold.reduce((n, l) => n + l.qtyOffered, 0), 'piece')}</span><Money v={quote.partsKrw!} /></div>
          <div className="lf-sumrow"><span className="lf-caption">Shipping · one box</span>{quote.shippingKrw ? <Money v={quote.shippingKrw} /> : <span>Free</span>}</div>
          <div className="lf-dc-cta">
            <div className="lf-sumrow lf-sumrow--total"><span>Total<span className="lf-caption lf-dc-cta__pcs"> · {plural(sold.reduce((n, l) => n + l.qtyOffered, 0), 'piece')}</span></span><Money v={quote.totalKrw} /></div>
            <LinkButton href={`/checkout/${quote.id}`} variant="primary" size="lg" full>Continue to checkout</LinkButton>
          </div>
          <p className="lf-caption">The price is fixed until the quote expires. If a supplier’s price goes up after you pay, Lefa covers it.</p>
        </div>
      )}
      {quote.status === 'converted' && <p className="lf-caption">You ordered this quote. <Link href="/orders" style={{ textDecoration: 'underline' }}>See your orders</Link></p>}
    </section>
  );
}

type Option = Quote['options'][number];
const day = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
const arrives = (o: Option) => `${day(o.arrives.from)} – ${day(o.arrives.to)}`;
const SOURCE: Record<string, string> = { cheap: 'Stores abroad', fast: 'Stores in Korea', used: 'Stores abroad' };

/** DC04 — 제안 고르기 (싸게 · 빠르게 · 중고 포함). 고른 제안의 줄 · 합계를 보여 주고 그 제안으로 결제한다 */
function OptionsQuote({ quote, chosen, onPick }: { quote: Quote; chosen: Option; onPick: (k: string) => void }) {
  const open = quote.lines.filter((l) => l.status !== 'blocked');
  const rows = [...open].sort((a, b) => Number(!!chosen.lines[a.id]) - Number(!!chosen.lines[b.id])); // 이 제안에 없는 줄이 먼저
  const [shown, more] = useMore(rows, 6);
  const live = quote.status === 'firm';
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Your quote">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Choose how we get your parts</h2><p className="lf-caption">{plural(quote.options.length, 'option')}{quote.expiresAt && live ? ` · prices fixed until ${until(quote.expiresAt)}` : ''}</p></div>
        <QuoteStateTag s={quote.status} />
      </div>
      <div className="lf-opts" role="radiogroup" aria-label="Options">
        {quote.options.map((o) => (
          <label key={o.key} className="lf-opt" data-on={o.key === chosen.key || undefined}>
            <span className="lf-opt__head"><input type="radio" name="option" value={o.key} checked={o.key === chosen.key} onChange={() => onPick(o.key)} /><span className="lf-opt__name">{o.label}</span></span>
            <span className="lf-opt__price"><Money v={o.totalKrw} /></span>
            <span className="lf-caption">Arrives {arrives(o)} · {o.arrives.text}</span>
            <span className="lf-caption">{SOURCE[o.key]} · {o.used ? 'new and used' : 'new parts'}</span>
            <span><LineTag s={o.kinds === open.length ? 'ok' : 'partial'} label={o.kinds === open.length ? `All ${plural(o.kinds, 'kind')}` : `${o.kinds} of ${plural(open.length, 'kind')}`} /></span>
          </label>
        ))}
      </div>
      {quote.staffNote && <p className="lf-caption">Note from Lefa: {quote.staffNote}</p>}
      <hr className="lf-opt-sep" />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}><h2 className="lf-h2">{chosen.label} · what you get</h2><span className="lf-caption">{plural(chosen.pieces, 'piece')} · {chosen.kinds === open.length ? `all ${plural(chosen.kinds, 'kind')}` : `${chosen.kinds} of ${plural(open.length, 'kind')}`}</span></div>
      <div className="lf-dc-table"><table className="lf-table">
        <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Qty</th><th className="lf-num">Price</th><th className="lf-num">Total</th><th /></tr></thead>
        <tbody>{shown.map((l) => { const c = chosen.lines[l.id]; return (
          <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {c?.condition === 'used' ? 'Used' : 'New'}</div></td>
            <td className="lf-nowrap"><Colour rgb={l.rgb} name={l.colorName} /></td>
            <td className="lf-num">{l.qtyRequested}</td>
            <td className="lf-num">{c ? <Money v={c.sellUnitKrw} /> : '—'}</td><td className="lf-num">{c ? <Money v={c.sellUnitKrw * l.qtyRequested} /> : '—'}</td>
            <td>{c ? <LineTag s={c.condition === 'used' ? 'pending' : 'ok'} label={c.condition === 'used' ? 'Used' : 'New'} /> : <LineTag s="unavailable" label="Not in this option" />}</td></tr>
        ); })}</tbody>
      </table></div>
      <MobileLines rows={shown.map((l) => { const c = chosen.lines[l.id]; return { key: l.id, name: l.name, sub: `#${l.part} · ${l.colorName} · ${l.qtyRequested} · ${c?.condition === 'used' ? 'Used' : 'New'}`, right: c ? <Money v={c.sellUnitKrw * l.qtyRequested} /> : undefined, tag: c ? undefined : <LineTag s="unavailable" label="Not in this option" /> }; })} />
      {more('kinds')}
      {live && (
        <div className="lf-dc-total">
          <div className="lf-sumrow"><span className="lf-caption">Parts · {plural(chosen.kinds, 'kind')} · {plural(chosen.pieces, 'piece')}</span><Money v={chosen.partsKrw} /></div>
          <div className="lf-sumrow"><span className="lf-caption">Shipping · one box</span>{chosen.shippingKrw ? <Money v={chosen.shippingKrw} /> : <span>Free</span>}</div>
          <div className="lf-sumrow"><span className="lf-caption">Arrives</span><span>{arrives(chosen)}</span></div>
          <div className="lf-dc-cta">
            <div className="lf-sumrow lf-sumrow--total"><span>Total<span className="lf-caption lf-dc-cta__pcs"> · {chosen.label}</span></span><Money v={chosen.totalKrw} /></div>
            <LinkButton href={`/checkout/${quote.id}?option=${chosen.key}`} variant="primary" size="lg" full>Continue with {chosen.label.toLowerCase()}</LinkButton>
          </div>
          <p className="lf-caption">The price is fixed until the quote expires. If a store’s price goes up after you pay, Lefa covers it.</p>
        </div>
      )}
      {quote.status === 'converted' && <p className="lf-caption">You ordered this quote. <Link href="/orders" style={{ textDecoration: 'underline' }}>See your orders</Link></p>}
    </section>
  );
}

const NOTES: Record<string, [string, string][]> = {
  used: [['Checked by us.', 'No cracks, no bite marks, no stickers or glue. The colour must match a new part side by side.'], ['Marked on your order.', 'You can see which parts are used before you pay and on your receipt.'], ['Not good enough?', 'Tell us within 14 days of delivery and we replace or refund that part.']],
  other: [['Lowest price', 'buys from stores abroad. It takes longer because the parts travel to Lefa first.'], ['Fastest', 'buys only from stores in Korea. Some parts may not be available.'], ['Used parts OK', 'lets us pick used parts where they cost less. We check every one.']],
};
/** DC04 옆 — 제안끼리 다른 점, 중고를 고르면 중고 기준 */
function OptionNotes({ chosen }: { chosen: string }) {
  const used = chosen === 'used';
  return (
    <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label={used ? 'About used parts' : 'How the options differ'}>
      <h2 className="lf-h2">{used ? 'About used parts' : 'How the options differ'}</h2>
      {NOTES[used ? 'used' : 'other']!.map(([b, t]) => <p key={b} className="lf-caption"><b style={{ color: 'var(--color-text-primary)' }}>{b}</b> {t}</p>)}
    </section>
  );
}

/** DC04 옆 — 견적에 들어가지 못한 부품은 Wanted List에 남는다 */
function NotInQuote({ listId, lines, option }: { listId: string; lines: Quote['lines']; option?: string }) {
  const none = lines.filter((l) => l.status === 'unavailable' || (l.qtyOffered === 0 && l.status !== 'blocked')).length;
  const check = lines.filter((l) => l.status === 'blocked').length;
  const part = lines.filter((l) => l.qtyOffered > 0).length;
  const said = [none && `${plural(none, 'kind')} ${none === 1 ? 'isn’t' : 'aren’t'} available`, part && `${plural(part, 'kind')} ${part === 1 ? 'is' : 'are'} only partly available`, check && `${check} need a check`].filter(Boolean).join(', ');
  return (
    <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Not in this quote">
      <h2 className="lf-h2">{option ? `Not in ${option}` : 'Not in this quote'}</h2>
      <p className="lf-caption">{option ? `${plural(lines.length, 'kind')} ${lines.length === 1 ? 'isn’t' : 'aren’t'} in this option${check ? `, including ${check} that need a check` : ''}` : <>{said[0]?.toUpperCase()}{said.slice(1)}</>}. They stay on your Wanted List — export it for BrickLink or Rebrickable.</p>
      <a className="ult-button" data-variant="secondary" data-size="md" data-full href={`/api/wanted/${listId}/export?format=bricklink`} download><span className="ult-button__label">Export Wanted List</span></a>
    </section>
  );
}
