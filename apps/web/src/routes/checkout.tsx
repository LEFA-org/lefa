import { useActionState } from 'react';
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
  const { quoteId, q, seller, ship } = useLoaderData<typeof clientLoader>();
  const [state, action, pending] = useActionState(checkout.bind(null, quoteId), undefined);
  const sold = q.lines.filter((l) => l.qtyOffered > 0);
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
            <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Delivery">
              <h2 className="lf-h2">Where should we send it?</h2>
              <div className="lf-cm-grid2">
                <Field label="Name" required><Input name="name" autoComplete="name" maxLength={60} required defaultValue={ship.name} /></Field>
                <Field label="Phone" required><Input name="phone" type="tel" autoComplete="tel" maxLength={30} required defaultValue={ship.phone} placeholder="010-1234-5678" /></Field>
              </div>
              <Field label="Address" required helper="We ship within Korea only for now."><Textarea name="address" rows={3} autoComplete="street-address" maxLength={300} required defaultValue={ship.address} /></Field>
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Payment method">
              <h2 className="lf-h2">Payment</h2>
              <div className="lf-stack" style={{ gap: 10 }} role="radiogroup" aria-label="Payment method">{METHODS.map(([v, label], i) => <Radio key={v} name="method" value={v} defaultChecked={i === 0} label={label} />)}</div>
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Confirm">
              {q.partial && <Checkbox name="acceptPartial" defaultChecked label={`Buy only the ${plural(sold.length, 'kind')} Lefa can supply. The rest isn’t included or charged.`} />}
              <Checkbox name="terms" label="I agree to the sale terms. Parts are ordered from Lefa’s suppliers after payment; I can cancel for a full refund until they’re ordered." />
              <p className="lf-caption">Seller: {seller.name} · {seller.business} · {seller.mailOrder} · {seller.contact}</p>
              <div className="lf-cm-cform__foot"><Button type="submit" variant="primary" size="lg" loading={pending}>Pay ₩{q.totalKrw!.toLocaleString('en')}</Button></div>
            </section>
          </form>
          <aside className="lf-stack" style={{ gap: 16 }}>
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Order summary">
              <h2 className="lf-h2">Order</h2>
              <p className="lf-caption">{plural(sold.length, 'kind')} · {plural(sold.reduce((s, l) => s + l.qtyOffered, 0), 'piece')}{q.listName ? ` · ${q.listName}` : ''}</p>
              <div className="lf-sumrow"><span className="lf-caption">Parts</span><Money v={q.partsKrw!} /></div>
              <div className="lf-sumrow"><span className="lf-caption">Shipping · one box</span>{q.shippingKrw ? <Money v={q.shippingKrw} /> : <span>Free</span>}</div>
              <div className="lf-sumrow lf-sumrow--total"><span>Total</span><Money v={q.totalKrw!} /></div>
              <p className="lf-caption">Price fixed until {q.expiresAt!.toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}. Usually ships 5–9 days after payment.</p>
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 12 }}><h2 className="lf-h2">Good to know</h2><HowItWorks /></section>
          </aside>
        </div>
      )}
    </main>
  );
}
