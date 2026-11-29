import { useActionState, useState } from 'react';
import { useLoaderData } from 'react-router';
import { checkout } from '@/actions/commerce';
import { Crumbs, HowItWorks, Money, TestModeBanner } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { Alert, Button, Checkbox, Field, Input, Radio, Textarea } from '@/ui';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/checkout';

export const clientLoader = apiClientLoader<typeof load>('checkout');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Checkout');

const METHODS = [['card', 'Card'], ['toss', 'Toss Pay'], ['kakao', 'Kakao Pay'], ['naver', 'Naver Pay']] as const;

// DC05: 받는 곳 · 결제 수단 · 동의 → 결제. 결제가 끝나면 주문 화면으로
export default function Checkout() {
  const { quoteId, q, option, seller, last } = useLoaderData<typeof clientLoader>();
  // 받는 곳: 지난 주문이 있으면 그 주소를 고른 채로 시작한다 (칸을 저절로 채우지는 않는다)
  const [to, setTo] = useState<'last' | 'new'>(last ? 'last' : 'new');
  const [state, action, pending] = useActionState(checkout.bind(null, quoteId), undefined);
  // 제안 견적이면 고른 제안의 줄 · 금액, 아니면 견적 그대로
  const open = q.lines.filter((l) => l.status !== 'blocked');
  const sold = option ? open.filter((l) => option.lines[l.id]) : q.lines.filter((l) => l.qtyOffered > 0);
  const pieces = option ? option.pieces : sold.reduce((s, l) => s + l.qtyOffered, 0);
  const partial = option ? sold.length < q.lines.length : q.partial;
  const money = option ? { parts: option.partsKrw, shipping: option.shippingKrw, total: option.totalKrw } : { parts: q.partsKrw!, shipping: q.shippingKrw!, total: q.totalKrw! };
  const day = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
  const back = q.wantedListId ? `/get-parts/${q.wantedListId}` : '/orders';
  return (
    <main className="lf-page lf-dc">
      <Crumbs items={[['Get parts', back], ['Checkout']]} />
      <h1 className="lf-title" style={{ marginBottom: 20 }}>Checkout</h1>
      <TestModeBanner />
      {q.status !== 'firm' ? <Alert tone="warning" title={q.status === 'expired' ? 'This quote expired' : 'This quote can’t be bought'}><Link href={back} style={{ textDecoration: 'underline' }}>Go back and ask for a new quote</Link></Alert> : (
        <div className="lf-two-col">
          <form action={action} className="lf-stack" style={{ gap: 16, minWidth: 0 }} aria-label="Delivery and payment">
            {state?.error && <Alert tone="danger" title={state.error} />}
            {option && <input type="hidden" name="option" value={option.key} />}
            <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Delivery">
              <h2 className="lf-h2">Where should we send it?</h2>
              {last && (
                <div className="lf-stack" style={{ gap: 8 }} role="radiogroup" aria-label="Where to send it">
                  <label className="lf-cm-shipopt" data-on={to === 'last' || undefined}>
                    <input type="radio" name="shipTo" value="last" checked={to === 'last'} onChange={() => setTo('last')} />
                    <span className="lf-stack" style={{ gap: 4, minWidth: 0 }}>
                      <b>Send it to the address from my last order</b>
                      {to === 'last'
                        ? <><span>{last.name} · {last.phone}</span><span className="lf-cm-shipopt__addr">{last.address}</span><span className="lf-caption">From order {last.orderNo} · {day(new Date(last.at))}</span></>
                        : <span className="lf-caption lf-clamp1">{last.name} · {last.address}</span>}
                    </span>
                  </label>
                  <label className="lf-cm-shipopt" data-on={to === 'new' || undefined}>
                    <input type="radio" name="shipTo" value="new" checked={to === 'new'} onChange={() => setTo('new')} />
                    <b>Send it somewhere else</b>
                  </label>
                </div>
              )}
              {to === 'new' && <>
                <div className="lf-cm-grid2">
                  <Field label="Name" required><Input name="name" autoComplete="name" maxLength={60} required placeholder="Who receives it" /></Field>
                  <Field label="Phone" required><Input name="phone" type="tel" autoComplete="tel" maxLength={30} required placeholder="010-1234-5678" /></Field>
                </div>
                <Field label="Address" required><Textarea name="address" rows={3} autoComplete="street-address" maxLength={300} required placeholder="Street, building, unit, city, postcode" /></Field>
              </>}
              <p className="lf-caption">We ship within Korea only for now.{last ? ' We don’t keep an address book — your choice is copied into this order only.' : ''}</p>
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Payment method">
              <h2 className="lf-h2">Payment</h2>
              <div className="lf-stack" style={{ gap: 10 }} role="radiogroup" aria-label="Payment method">{METHODS.map(([v, label], i) => <Radio key={v} name="method" value={v} defaultChecked={i === 0} label={label} />)}</div>
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Confirm">
              {partial && <Checkbox name="acceptPartial" defaultChecked label={`Buy only the ${plural(sold.length, 'kind')} ${option ? 'in this option' : 'Lefa can supply'}. The rest isn’t included or charged.`} />}
              <Checkbox name="terms" label="I agree to the sale terms. Parts are ordered from Lefa’s suppliers after payment; I can cancel for a full refund until they’re ordered." />
              <p className="lf-caption">Seller: {seller.name} · {seller.business} · {seller.mailOrder} · {seller.contact}</p>
              <div className="lf-cm-cform__foot"><Button type="submit" variant="primary" size="lg" loading={pending}>Pay ₩{money.total.toLocaleString('en')}</Button></div>
            </section>
          </form>
          <aside className="lf-stack" style={{ gap: 16 }}>
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Order summary">
              <h2 className="lf-h2">Order</h2>
              <p className="lf-caption">{option ? `${option.label} · ` : ''}{plural(sold.length, 'kind')} · {plural(pieces, 'piece')}{q.listName ? ` · ${q.listName}` : ''}</p>
              <div className="lf-sumrow"><span className="lf-caption">Parts</span><Money v={money.parts} /></div>
              <div className="lf-sumrow"><span className="lf-caption">Shipping · one box</span>{money.shipping ? <Money v={money.shipping} /> : <span>Free</span>}</div>
              <div className="lf-sumrow lf-sumrow--total"><span>Total</span><Money v={money.total} /></div>
              <p className="lf-caption">Price fixed until {q.expiresAt!.toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}. {option ? `Arrives ${day(option.arrives.from)} – ${day(option.arrives.to)}.` : 'Usually ships 5–9 days after payment.'}</p>
              {option && <Link href={back} style={{ textDecoration: 'underline' }} className="lf-caption">Change option</Link>}
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 12 }}><h2 className="lf-h2">Good to know</h2><HowItWorks /></section>
          </aside>
        </div>
      )}
    </main>
  );
}
