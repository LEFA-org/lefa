import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react';
import { useLoaderData } from 'react-router';
import { approveQuote, refreshMarketPrices, rejectQuote, saveQuoteOptions } from '@/actions/commerce';
import { LineTag, Money, QuoteStateTag, useMore } from '@/components/commerce/Bits';
import { timeAgo } from '@api/lib/view';
import { CommerceForm } from '@/components/commerce/Form';
import { ActionButton } from '@/components/studio/ActionButton';
import { Alert, Button, Checkbox, Field, Input, NativeSelect, SegmentedControl, Tag, Textarea, useToast } from '@/ui';
import { PRICING, roundUp10 } from '@api/lib/commerce/pricing';
import { OPTION_LABEL, type OptionKey } from '@api/lib/commerce/options';
import { useRouter } from '@/lib/navigation';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-quote';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-quote');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Quote · Ops');

type D = Loaded<typeof load>;
const SOURCE: Record<OptionKey, string> = { cheap: 'Stores anywhere · new parts', fast: 'Stores in Korea · new parts', used: 'Stores anywhere · new and used' };

export default function OpsQuote() {
  const d = useLoaderData<typeof clientLoader>();
  const { id, q, buyer, reviewing, mode } = d;
  const router = useRouter();
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-title">Quote {id.slice(0, 8)}{q.listName ? ` · ${q.listName}` : ''}</h2><p className="lf-caption">{buyer} · {q.conditionPref === 'any' ? 'new or used' : 'new only'} · partial {q.allowPartial ? 'OK' : 'not wanted'} · requested {timeAgo(q.createdAt.toISOString())}{q.buyerNote ? ` · “${q.buyerNote}”` : ''}</p></div>
        <QuoteStateTag s={reviewing ? 'to_review' : q.status} />
      </div>
      {reviewing && <div><SegmentedControl aria-label="Where the parts come from" value={mode} onValueChange={(v) => router.replace(`/ops/quotes/${id}?mode=${v}`)} options={[{ value: 'suppliers', label: 'Our suppliers' }, { value: 'bricklink', label: 'BrickLink options' }]} /></div>}
      {mode === 'bricklink' ? (reviewing ? <OptionsEditor d={d} /> : <OptionsSent d={d} />) : <SupplierPlan d={d} />}
    </div>
  );
}

/** 계약 공급처 재고로 확정 견적 하나 (OPS02) */
function SupplierPlan({ d }: { d: D }) {
  const { id, q, reviewing, rows, money, suppliers, leadDays } = d;
  const [shown, more] = useMore(rows, 8);
  return (
    <>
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
    </>
  );
}

const digits = (s: string) => { const t = s.replace(/[₩,\s]/g, ''); return /^\d+$/.test(t) ? Number(t) : 0; };
const won = (n: number) => `₩${n.toLocaleString('en')}`;

/** BrickLink 제안 만들기 (OPS02 · Options): 제안마다 장바구니 금액 · 집하 배송비 · 일수, 줄마다 새것/중고/없음 */
function OptionsEditor({ d }: { d: D }) {
  const { id, options, openLines, marketAt, bricklink } = d;
  const [state, action, pending] = useActionState(saveQuoteOptions.bind(null, id), undefined);
  const { toast } = useToast();
  useEffect(() => { if (state?.ok && state.message) toast({ title: state.message, tone: 'success' }); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const [vals, setVals] = useState(() => Object.fromEntries(options.map((o) => [o.key, { inc: o.included, cart: o.cartKrw ? String(o.cartKrw) : '', inb: o.inboundKrw ? String(o.inboundKrw) : '', days: String(o.leadDays) }])) as Record<OptionKey, { inc: boolean; cart: string; inb: string; days: string }>);
  const [cells, setCells] = useState(() => Object.fromEntries(options.map((o) => [o.key, Object.fromEntries(Object.entries(o.cells).map(([k, c]) => [k, c.cond]))])) as Record<OptionKey, Record<string, string>>);
  const set = (k: OptionKey, f: Partial<(typeof vals)[OptionKey]>) => setVals((v) => ({ ...v, [k]: { ...v[k], ...f } }));
  const saved = (o: D['options'][number]) => o.saved && digits(vals[o.key].cart) === o.cartKrw && digits(vals[o.key].inb) === o.inboundKrw && Object.entries(o.cells).every(([l, c]) => cells[o.key][l] === c.cond);
  const priced = openLines.filter((l) => l.market.new !== null).length;
  const on = options.filter((o) => vals[o.key].inc).length;
  // React 19는 폼 액션이 끝나면 폼을 되돌린다 — 그러면 제어하는 select가 첫 항목으로 보인다. 직접 보내 되돌리지 않게 한다
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(() => action(fd)); };
  return (
    <>
      <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Check on BrickLink">
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
          <div className="lf-stack" style={{ gap: 2, maxWidth: 760 }}><h2 className="lf-h2">1. Check prices on BrickLink</h2><p className="lf-caption">Upload the list to a BrickLink Wanted List, then use Easy Buy for each option: all countries, Korea only, and with used allowed. Enter the cart totals below in won.</p></div>
          <div className="lf-row" style={{ gap: 8 }}>
            <a className="ult-button" data-variant="secondary" data-size="md" href={`/api/ops/quotes/${id}/bricklink.xml`} download><span className="ult-button__label">Download BrickLink XML</span></a>
            <a className="ult-button" data-variant="ghost" data-size="md" href="https://www.bricklink.com/v2/wanted/upload.page" target="_blank" rel="noreferrer"><span className="ult-button__label">Open BrickLink</span></a>
          </div>
        </div>
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
          <p className="lf-caption">{bricklink ? `Market prices: ${priced} of ${openLines.length} lines${marketAt ? ` · read ${timeAgo(marketAt.toISOString())} ago` : ''}. Line prices follow them.` : 'BrickLink API keys aren’t set — line prices follow our supplier prices where we have them, otherwise they’re spread evenly.'}</p>
          {bricklink && <ActionButton action={refreshMarketPrices.bind(null, id)} variant="secondary" size="sm">Read market prices</ActionButton>}
        </div>
      </section>
      <form id="lf-opt-form" onSubmit={submit} className="lf-stack" style={{ gap: 20 }} aria-label="Options">
        {state?.error && <Alert tone="danger" title={state.error} />}
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Option costs">
          <h2 className="lf-h2">2. Enter what each option costs</h2>
          <div className="lf-cm-tablewrap"><table className="lf-table lf-opt-table">
            <thead><tr><th aria-label="Send" /><th>Option</th><th>BrickLink cart</th><th>Shipping to Lefa</th><th>Days to Lefa</th><th className="lf-num">Buyer pays (parts)</th><th className="lf-num">Gross margin</th></tr></thead>
            <tbody>{options.map((o) => {
              const v = vals[o.key]; const cost = digits(v.cart) + digits(v.inb); const exact = saved(o) && o.partsKrw !== null;
              const parts = exact ? o.partsKrw! : roundUp10(cost * (1 + PRICING.markup)); const kinds = Object.values(cells[o.key]).filter((c) => c !== 'none').length;
              return (
                <tr key={o.key}>
                  <td><Checkbox name={`inc_${o.key}`} checked={v.inc} onChange={(e) => set(o.key, { inc: e.target.checked })} aria-label={`Send ${OPTION_LABEL[o.key]}`} /></td>
                  <td><div style={{ fontWeight: 500 }}>{OPTION_LABEL[o.key]}</div><div className="lf-caption">{kinds} of {openLines.length} kinds · {SOURCE[o.key]}</div></td>
                  <td><Input name={`cart_${o.key}`} inputMode="numeric" value={v.cart} onChange={(e) => set(o.key, { cart: e.target.value })} placeholder="₩0" aria-label={`${OPTION_LABEL[o.key]} BrickLink cart`} size="sm" /></td>
                  <td><Input name={`in_${o.key}`} inputMode="numeric" value={v.inb} onChange={(e) => set(o.key, { inb: e.target.value })} placeholder="₩0" aria-label={`${OPTION_LABEL[o.key]} shipping to Lefa`} size="sm" /></td>
                  <td><Input name={`days_${o.key}`} inputMode="numeric" value={v.days} onChange={(e) => set(o.key, { days: e.target.value })} aria-label={`${OPTION_LABEL[o.key]} days`} size="sm" /></td>
                  <td className="lf-num">{cost ? <span title={exact ? 'Sum of line prices' : 'Estimate — save to price each line'}>{exact ? '' : '≈ '}{won(parts)}</span> : '—'}</td>
                  <td className="lf-num">{cost ? <Tag color={parts - cost > 0 ? 'success' : 'danger'} dot>{won(parts - cost)}</Tag> : '—'}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          <p className="lf-caption">Buyer prices add {Math.round(PRICING.markup * 100)}% to the cart and shipping to Lefa, rounded up to ₩10 per part. Gross margin is before outbound shipping and the payment fee. Save to price each line.</p>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 12, minWidth: 0 }} aria-label="Lines by option">
            <h2 className="lf-h2">Lines by option</h2>
            <div className="lf-cm-tablewrap"><table className="lf-table lf-opt-lines">
              <thead><tr><th>Part</th><th className="lf-num">Qty</th><th className="lf-num">Market</th>{options.map((o) => (
                <th key={o.key}><div className="lf-stack" style={{ gap: 4 }}><span>{OPTION_LABEL[o.key]}</span>
                  <NativeSelect aria-label={`Set all lines for ${OPTION_LABEL[o.key]}`} value="" onChange={(e) => { const c = e.target.value; if (c) setCells((s) => ({ ...s, [o.key]: Object.fromEntries(openLines.map((l) => [l.id, c])) })); }}>
                    <option value="">Set all…</option><option value="new">All new</option>{o.key !== 'cheap' && o.key !== 'fast' ? <option value="used">All used</option> : null}<option value="none">None</option>
                  </NativeSelect></div></th>
              ))}</tr></thead>
              <tbody>{openLines.map((l) => (
                <tr key={l.id}><td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">#{l.part} · {l.colorName}</div></td>
                  <td className="lf-num">{l.qty}</td>
                  <td className="lf-num lf-caption">{l.market.new !== null ? won(l.market.new) : '—'}{l.market.used !== null ? <div>{won(l.market.used)} used</div> : null}</td>
                  {options.map((o) => { const c = cells[o.key][l.id] ?? 'none'; const unit = saved(o) ? o.cells[l.id]?.sellUnitKrw : null; return (
                    <td key={o.key}><div className="lf-row" style={{ gap: 6, alignItems: 'center' }}>
                      <NativeSelect name={`c_${o.key}_${l.id}`} value={c} onChange={(e) => setCells((s) => ({ ...s, [o.key]: { ...s[o.key], [l.id]: e.target.value } }))} aria-label={`${l.name} in ${OPTION_LABEL[o.key]}`}>
                        <option value="new">New</option><option value="used">Used</option><option value="none">Not in this option</option>
                      </NativeSelect>
                      {unit ? <span className="lf-caption lf-nowrap">{won(unit)}</span> : null}
                    </div></td>
                  ); })}
                </tr>
              ))}</tbody>
            </table></div>
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 12, maxWidth: 520, marginLeft: 'auto', width: '100%' }} aria-label="Decide">
            <h2 className="lf-h2">3. Send {on === 1 ? '1 option' : `${on} options`}</h2>
            <p className="lf-caption">The buyer picks one and pays. Buy on BrickLink right after the payment — the prices hold for {PRICING.quoteValidHours} h on our side only.</p>
            <Field label="Note to the buyer" optional><Textarea name="note" form="lf-opt-form" rows={3} maxLength={500} placeholder="Optional" /></Field>
            <div className="lf-row" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <Button type="submit" form="lf-opt-form" name="intent" value="save" variant="secondary" loading={pending}>Save</Button>
              <Button type="submit" form="lf-opt-form" name="intent" value="send" variant="primary" loading={pending} disabled={!on}>Send options</Button>
            </div>
          </section>
      </form>
      <section className="lf-panel lf-stack" style={{ gap: 12, maxWidth: 520 }} aria-label="Reject">
        <CommerceForm action={rejectQuote.bind(null, id)} submit="Reject" variant="secondary"><Field label="Why we can’t quote"><Textarea name="note" rows={3} maxLength={500} placeholder="The buyer sees this." /></Field></CommerceForm>
      </section>
    </>
  );
}

/** 보낸 제안 (검토가 끝난 뒤) */
function OptionsSent({ d }: { d: D }) {
  const { q, options } = d;
  const sent = options.filter((o) => o.included && o.totalKrw !== null);
  return (
    <section className="lf-panel lf-cm-flush" aria-label="Options sent"><table className="lf-table">
      <thead><tr><th>Option</th><th className="lf-num">BrickLink cart</th><th className="lf-num">Shipping to Lefa</th><th className="lf-num">Days</th><th className="lf-num">Buyer pays</th><th className="lf-num">Gross margin</th></tr></thead>
      <tbody>{sent.map((o) => (
        <tr key={o.key}><td style={{ fontWeight: 500 }}>{OPTION_LABEL[o.key]}</td><td className="lf-num"><Money v={o.cartKrw} /></td><td className="lf-num"><Money v={o.inboundKrw} /></td><td className="lf-num">{o.leadDays}</td>
          <td className="lf-num"><Money v={o.totalKrw!} /></td><td className="lf-num"><Money v={o.partsKrw! - o.costKrw!} /></td></tr>
      ))}</tbody>
      <caption className="lf-caption" style={{ captionSide: 'bottom', textAlign: 'left', padding: '10px 16px' }}>{q.expiresAt ? `Valid until ${q.expiresAt.toLocaleString('en-GB')}` : ''}{q.staffNote ? ` · note: ${q.staffNote}` : ''}</caption>
    </table></section>
  );
}
