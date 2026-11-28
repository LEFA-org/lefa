import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { checkout } from '@/app/actions/commerce';
import { HowItWorks, Money, TestModeBanner } from '@/components/commerce/Bits';
import { BackButton } from '@/components/BackButton';
import { ActionForm } from '@/components/studio/Forms';
import { requireViewer } from '@/lib/auth';
import { SELLER } from '@/lib/commerce/payments';
import { quoteView } from '@/lib/commerce/queries';
import { plural } from '@/lib/view';
import { Alert, Checkbox, Field, Input, Textarea } from '@/ui';

export const metadata: Metadata = { title: 'Checkout' };

export default async function Checkout({ params }: { params: Promise<{ quoteId: string }> }) {
  const { quoteId } = await params;
  const v = await requireViewer(`/checkout/${quoteId}`);
  const q = await quoteView(quoteId);
  if (!q || q.userId !== v.id) notFound();
  const sold = q.lines.filter((l) => l.qtyOffered > 0);
  const back = q.wantedListId ? `/get-parts/${q.wantedListId}` : '/orders';
  return (
    <main className="lf-page">
      <div className="lf-detail__top"><BackButton fallback={back} /></div>
      <h1 className="lf-title" style={{ marginBottom: 20 }}>Checkout</h1>
      <TestModeBanner />
      {q.status !== 'firm' ? <Alert tone="warning" title={q.status === 'expired' ? 'This quote expired' : 'This quote can’t be bought'}><Link href={back} style={{ textDecoration: 'underline' }}>Go back and ask for a new quote</Link></Alert> : (
        <div className="lf-two-col">
          <section className="lf-panel lf-stack" style={{ gap: 16, minWidth: 0 }} aria-label="Delivery and payment">
            <h2 className="lf-h2">Where should we send it?</h2>
            <ActionForm action={checkout.bind(null, quoteId)} submit={`Place order · ₩${q.totalKrw!.toLocaleString('en')}`}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field label="Name" required><Input name="name" autoComplete="name" maxLength={60} required /></Field>
                <Field label="Phone" required><Input name="phone" type="tel" autoComplete="tel" maxLength={30} required /></Field>
              </div>
              <Field label="Address" required helper="We ship within Korea only for now."><Textarea name="address" rows={2} autoComplete="street-address" maxLength={300} required /></Field>
              {q.partial && <Checkbox name="acceptPartial" label={`Buy only the ${plural(sold.length, 'kind')} Lefa can supply. The rest isn’t included or charged.`} />}
              <Checkbox name="terms" label="I agree to the sale terms. Parts are ordered from Lefa’s suppliers after payment; I can cancel for a full refund until they’re ordered." />
              <p className="lf-caption">Seller: {SELLER.name} · {SELLER.business} · {SELLER.mailOrder} · {SELLER.contact}</p>
            </ActionForm>
          </section>
          <aside className="lf-stack" style={{ gap: 16 }}>
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Order summary">
              <h2 className="lf-h2">Order</h2>
              <p className="lf-caption">{plural(sold.length, 'kind')} · {plural(sold.reduce((s, l) => s + l.qtyOffered, 0), 'piece')} · {q.listName}</p>
              <div className="lf-sumrow"><span className="lf-caption">Parts</span><Money v={q.partsKrw!} /></div>
              <div className="lf-sumrow"><span className="lf-caption">Shipping · one box</span>{q.shippingKrw ? <Money v={q.shippingKrw} /> : <span>Free</span>}</div>
              <div className="lf-sumrow lf-sumrow--total"><span>Total</span><Money v={q.totalKrw!} /></div>
              <p className="lf-caption">Price fixed until {q.expiresAt!.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Usually ships 5–9 days after payment.</p>
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 12 }}><h2 className="lf-h2">Good to know</h2><HowItWorks /></section>
          </aside>
        </div>
      )}
    </main>
  );
}
