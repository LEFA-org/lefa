import { FlaskConical } from 'lucide-react';
import { krw } from '@api/lib/commerce/pricing';
import { timeAgo } from '@api/lib/view';
import { useRoot } from '@/lib/root';
import { Stepper, Tag, Timeline, TimelineItem } from '@/ui';

/** 실결제가 꺼져 있다는 표시 — 출시 게이트 전에는 늘 보인다 */
export function TestModeBanner() {
  if (!useRoot().testMode) return null;
  return <div className="lf-testmode" role="note"><FlaskConical size={16} aria-hidden /><span><b>Test mode.</b> Payments are simulated and no parts are shipped. Real sales start after Lefa’s business and payment checks are done.</span></div>;
}

export const Money = ({ v }: { v: number }) => <span className="lf-money">{krw(v)}</span>;

type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';
const ORDER: Record<string, [string, Tone]> = {
  awaiting_payment: ['Waiting for payment', 'warning'], paid: ['Paid', 'info'], procuring: ['Ordering parts', 'info'], receiving: ['Receiving', 'info'],
  packing: ['Packing', 'info'], shipped: ['Shipped', 'info'], delivered: ['Delivered', 'success'], completed: ['Completed', 'success'],
  cancelled: ['Cancelled', 'neutral'], procurement_exception: ['Some parts delayed', 'warning'],
};
export const OrderStateTag = ({ s }: { s: string }) => <Tag color={ORDER[s]?.[1] ?? 'neutral'} dot>{ORDER[s]?.[0] ?? s}</Tag>;
const QUOTE: Record<string, [string, Tone]> = { reviewing: ['Checking stock', 'info'], firm: ['Ready to buy', 'success'], converted: ['Ordered', 'neutral'], expired: ['Expired', 'neutral'], rejected: ['Couldn’t quote', 'danger'], withdrawn: ['Withdrawn', 'neutral'] };
export const QuoteStateTag = ({ s }: { s: string }) => <Tag color={QUOTE[s]?.[1] ?? 'neutral'} dot>{QUOTE[s]?.[0] ?? s}</Tag>;
const LINE: Record<string, [string, Tone]> = { ok: ['Available', 'success'], partial: ['Partly available', 'warning'], unavailable: ['Not available', 'danger'], blocked: ['Needs a check', 'warning'], pending: ['Checking', 'neutral'] };
export const LineTag = ({ s }: { s: string }) => <Tag color={LINE[s]?.[1] ?? 'neutral'} dot>{LINE[s]?.[0] ?? s}</Tag>;

const STEPS = ['Paid', 'Ordering parts', 'Checking parts', 'Shipped', 'Delivered'];
const AT: Record<string, number> = { awaiting_payment: 0, paid: 1, procuring: 1, receiving: 2, procurement_exception: 2, packing: 3, shipped: 4, delivered: 5, completed: 5 };
export function OrderSteps({ state }: { state: string }) {
  if (state === 'cancelled') return null;
  return <Stepper aria-label="Order progress" current={AT[state] ?? 0} steps={STEPS.map((label) => ({ label }))} />;
}

const EVENT: Record<string, string> = {
  created: 'Order placed', paid: 'Payment approved', procurement_created: 'We’re ordering your parts', po_placed: 'Parts ordered from a supplier', po_acknowledged: 'Supplier confirmed',
  po_rejected: 'A supplier couldn’t fill part of the order', po_received: 'Parts arrived at Lefa and were checked', inspected: 'Every part checked — packing your box', shortfall: 'Some parts didn’t arrive',
  shortfall_cancelled: 'Missing parts cancelled and refunded', shipped: 'Shipped', box_delivered: 'A box was delivered', delivered: 'Delivered', added_to_parts: 'Added to My parts',
  cancel_requested: 'Cancellation requested', cancelled: 'Order cancelled', refunded: 'Refund sent', refund_failed: 'Refund failed — we’re retrying',
};
// 구매자에게는 공급업체별 발주 · 확인 같은 내부 단계와 원가를 보이지 않는다 (여러 공급처 조달은 내부 업무)
const BUYER_EVENTS = new Set(['created', 'paid', 'procurement_created', 'inspected', 'shortfall', 'shortfall_cancelled', 'refunded', 'refund_failed', 'shipped', 'box_delivered', 'delivered', 'added_to_parts', 'cancel_requested', 'cancelled']);
export function EventTimeline({ events, staff = false }: { events: { id: string; type: string; createdAt: Date; data: Record<string, unknown> }[]; staff?: boolean }) {
  const shown = staff ? events : events.filter((e) => BUYER_EVENTS.has(e.type));
  const detail = (e: (typeof events)[number]) => {
    if (e.type === 'shipped') return `${String(e.data.carrier)} ${String(e.data.trackingNo)}`;
    if (e.type === 'refunded') return `${krw(Number(e.data.amountKrw))}${staff ? ` · ${String(e.data.reason)}` : ''}`;
    if (staff && Object.keys(e.data).length) return JSON.stringify(e.data);
    return null;
  };
  return (
    <Timeline>
      {[...shown].reverse().map((e) => { const d = detail(e); return (
        <TimelineItem key={e.id} title={EVENT[e.type] ?? e.type} time={timeAgo(e.createdAt.toISOString())} dateTime={e.createdAt.toISOString()} tone={/rejected|shortfall$|failed/.test(e.type) ? 'danger' : /delivered|added|paid/.test(e.type) ? 'success' : 'neutral'}>
          {d ? <span className={staff && !['shipped', 'refunded'].includes(e.type) ? 'lf-caption lf-mono' : 'lf-caption'}>{d}</span> : undefined}
        </TimelineItem>
      ); })}
    </Timeline>
  );
}

/** LEFA에서 사는 방식 — 견적 · 결제 화면 옆에 늘 보이는 고지 (PRD §3.4) */
export function HowItWorks() {
  const items: [string, string][] = [
    ['Lefa is the seller', 'You buy from Lefa. We order the parts from our suppliers after you pay, so you deal with us for delivery, returns and refunds.'],
    ['Exact parts only', 'Genuine LEGO® parts in the exact part, colour and condition shown. We never swap in a similar part without asking.'],
    ['Checked and packed by us', 'Every part arrives at Lefa first, gets counted and checked, and ships to you in one box.'],
    ['If something can’t be supplied', 'We tell you right away and refund those parts. You never pay more than the price you agreed to.'],
    ['Your parts list updates when you say so', 'Delivered parts go into My parts when you confirm — not when you pay.'],
  ];
  return <ul className="lf-notes" style={{ listStyle: 'none', margin: 0, padding: 0 }}>{items.map(([t, d]) => <li key={t}><span><b style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{t}.</b> {d}</span></li>)}</ul>;
}
