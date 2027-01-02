import { Check, CircleX } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { resolvePayment, retryRefund } from '@/actions/commerce';
import { Money } from '@/components/commerce/Bits';
import { Stat } from '@/components/ops/Bits';
import { CommerceForm } from '@/components/commerce/Form';
import Link from '@/components/Link';
import { ActionButton } from '@/components/studio/ActionButton';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { Button, Checkbox, Dialog, EmptyState, Field, Tag, Textarea } from '@/ui';
import { krw } from '@api/lib/commerce/pricing';
import type { load } from '@api/loaders/ops-payments';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-payments');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Payments · Ops');

type Row = Loaded<typeof load>['rows'][number];
const MATCH: Record<Row['match'], [string, 'success' | 'warning' | 'danger' | 'neutral']> = {
  matches: ['Matches', 'success'], checked: ['Checked', 'neutral'], pending: ['Pending at provider', 'warning'], differs: ['Amount differs', 'danger'], failed: ['Refund failed', 'danger'], declined: ['Declined', 'neutral'],
};
const time = (d: Date, range: string) => range === 'today' ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const q = (o: Record<string, string>) => { const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v && v !== 'today' && v !== 'all')).toString(); return `/ops/payments${s ? `?${s}` : ''}`; };

// 결제 · 환불 대사: 결제사 기록과 주문이 맞는지. 맞지 않는 결제의 주문은 확인할 때까지 발주하지 않는다
export default function OpsPayments() {
  const { range, only, rows, paidToday, refundedToday, look } = useLoaderData<typeof clientLoader>();
  const [checking, setChecking] = useState<Row | null>(null);
  const first = look.differs[0];
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <section className="ops-panel" aria-label="Today">
        <div className="ops-stats ops-stats--3">
          <Stat label="Paid today" n={krw(paidToday.krw)} sub={`${paidToday.n} ${paidToday.n === 1 ? 'payment' : 'payments'}`} />
          <Stat label="Refunded today" n={krw(refundedToday.krw || 0)} sub={`${refundedToday.n} ${refundedToday.n === 1 ? 'refund' : 'refunds'}`} />
          <Stat label="Needs a look" n={look.n} sub={look.n ? [look.differs.length && `${look.differs.length} amount ${look.differs.length === 1 ? 'differs' : 'differ'}`, look.failed && `${look.failed} refund${look.failed === 1 ? '' : 's'} failed`].filter(Boolean).join(' · ') : 'all clear'} tone={look.n ? 'danger' : ''} />
        </div>
      </section>
      {first && (
        <div className="lf-cm-mismatch" role="alert">
          <CircleX size={16} aria-hidden />
          <div><b>{look.differs.length === 1 ? '1 payment doesn’t match' : `${look.differs.length} payments don’t match`}</b>
            <p>{first.orderNo}: the payment provider reports {krw(first.providerKrw ?? 0)}, the order says {krw(first.orderKrw)}. The order stays on hold until you resolve it.</p></div>
          <Button size="sm" variant="secondary" onClick={() => setChecking(first)}>Check</Button>
        </div>
      )}
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-cm-filterchips" role="list">
          {([['today', 'Today'], ['7d', '7 days'], ['30d', '30 days']] as const).map(([r, label]) => <Link key={r} role="listitem" href={q({ range: r })} className="lf-cm-fchip" aria-current={only === 'all' && range === r ? 'page' : undefined}>{only === 'all' && range === r && <Check size={14} aria-hidden />}{label}</Link>)}
          <Link role="listitem" href={q({ only: 'look' })} className="lf-cm-fchip" aria-current={only === 'look' ? 'page' : undefined}>{only === 'look' && <Check size={14} aria-hidden />}Needs a look<span>· {look.n}</span></Link>
        </div>
        <span className="ops-meta">Sandbox provider — test mode</span>
      </div>
      {rows.length ? (
        <div className="ops-panel ops-panel--flush"><div className="ops-tblwrap"><table className="lf-table ops-tbl">
          <thead><tr><th>Time</th><th>Order</th><th>Event</th><th className="lf-num">Amount</th><th>Idempotency key</th><th>Match</th></tr></thead>
          <tbody>{rows.map((r) => { const [label, tone] = MATCH[r.match]; return (
            <tr key={`${r.kind}:${r.id}`}>
              <td className="lf-nowrap">{time(r.at, only === 'look' ? '30d' : range)}</td>
              <td data-label="Order"><Link href={`/ops/orders/${r.orderId}`} className="lf-partname">{r.orderNo}</Link></td>
              <td data-label="Event">{r.event}{r.kind === 'refund' && r.reason && <div className="lf-caption lf-clamp1">{r.reason}</div>}</td>
              <td className="lf-num" data-label="Amount">{r.amountKrw < 0 ? <span className="lf-money">−{krw(-r.amountKrw)}</span> : <Money v={r.amountKrw} />}</td>
              <td className="lf-caption lf-mono" data-label="Key">{r.key}</td>
              <td data-label="Match"><span className="lf-row" style={{ gap: 8 }}><Tag color={tone} dot>{label}</Tag>
                {r.match === 'differs' && <Button size="sm" variant="secondary" onClick={() => setChecking(r)}>Check</Button>}
                {r.match === 'failed' && r.refundId && <ActionButton action={retryRefund.bind(null, r.refundId)} size="sm" variant="secondary">Retry</ActionButton>}</span></td>
            </tr>
          ); })}</tbody>
        </table></div></div>
      ) : <EmptyState title={only === 'look' ? 'Nothing needs a look' : 'No payments or refunds yet'} description={only === 'look' ? 'Every payment matches its order and every refund went through.' : range === 'today' ? 'Try a longer range.' : undefined} />}
      {checking && (
        <Dialog open onOpenChange={(o) => !o && setChecking(null)} title={`Check ${checking.orderNo}`} description="Compare the provider’s record with the order, then record what you did.">
          <div className="lf-stack" style={{ gap: 8, marginBottom: 16 }}>
            <div className="lf-sumrow"><span className="lf-caption">Payment provider reports</span><Money v={checking.providerKrw ?? 0} /></div>
            <div className="lf-sumrow"><span className="lf-caption">Order total</span><Money v={checking.orderKrw} /></div>
            <div className="lf-sumrow lf-sumrow--total"><span>Difference</span><span className="lf-money">{krw((checking.providerKrw ?? 0) - checking.orderKrw)}</span></div>
          </div>
          <CommerceForm action={resolvePayment.bind(null, checking.orderId)} submit="Mark as checked" onDone={() => setChecking(null)}>
            {(checking.providerKrw ?? 0) > checking.orderKrw && <Checkbox name="refund" defaultChecked label={`Refund the ${krw((checking.providerKrw ?? 0) - checking.orderKrw)} the buyer was overcharged`} />}
            <Field label="Note" helper="Kept on the order’s events, for the next person."><Textarea name="note" rows={2} maxLength={300} placeholder="e.g. Confirmed with the provider dashboard" /></Field>
          </CommerceForm>
        </Dialog>
      )}
    </div>
  );
}
