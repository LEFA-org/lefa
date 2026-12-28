import { useT } from '@/lib/i18n';
import { ChevronRight, FlaskConical, Minus, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { krw } from '@api/lib/commerce/pricing';
import { timeAgo } from '@api/lib/view';
import Link from '@/components/Link';
import { useRoot } from '@/lib/root';
import { Stepper, Tag } from '@/ui';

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
const QUOTE: Record<string, [string, Tone]> = { to_review: ['To review', 'warning'], reviewing: ['Checking stock', 'info'], firm: ['Ready to buy', 'success'], converted: ['Ordered', 'neutral'], expired: ['Expired', 'neutral'], rejected: ['Couldn’t quote', 'danger'], withdrawn: ['Withdrawn', 'neutral'] };
export const QuoteStateTag = ({ s }: { s: string }) => <Tag color={QUOTE[s]?.[1] ?? 'neutral'} dot>{QUOTE[s]?.[0] ?? s}</Tag>;
const LINE: Record<string, [string, Tone]> = { ok: ['Available', 'success'], partial: ['Partly available', 'warning'], unavailable: ['Not available', 'danger'], blocked: ['Needs a check', 'warning'], pending: ['Checking', 'neutral'] };
/** 줄 상태. 일부만 되면 "5 of 8"처럼 수량을 보여 준다 */
export const LineTag = ({ s, label }: { s: string; label?: string }) => <Tag color={LINE[s]?.[1] ?? 'neutral'} dot>{label ?? LINE[s]?.[0] ?? s}</Tag>;

/** 기다린 시간: 40 m · 5 h · 2 d */
export function waited(from: Date, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - from.getTime()) / 60_000));
  return m < 60 ? `${m} m` : m < 60 * 24 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
}

/** "2h ago" · "just now" · "on Nov 28" */
export function ago(d: Date): string {
  const t = timeAgo(d.toISOString());
  return t === 'now' ? 'just now' : /^\d/.test(t) ? `${t} ago` : `on ${t}`;
}

/** 화면 위 경로: 앞의 것은 링크, 마지막은 지금 화면 */
export function Crumbs({ items }: { items: [string, string?][] }) {
  const t = useT();
  const longest = items.reduce((m, [l], i) => (l.length > items[m]![0].length ? i : m), 0); // 좁으면 이 칸만 줄임표
  return (
    <nav className="lf-cm-crumbs" aria-label={t('Breadcrumb')}>
      <ol>{items.map(([label, href], i) => (
        <li key={i} data-long={i === longest || undefined}>{i > 0 && <ChevronRight size={14} aria-hidden />}{href && i < items.length - 1 ? <Link href={href}>{label}</Link> : <span aria-current={i === items.length - 1 ? 'page' : undefined}>{label}</span>}</li>
      ))}</ol>
    </nav>
  );
}

/** 긴 목록은 처음 몇 줄만, 나머지는 "+ N more …" 한 번으로 펼친다 */
export function useMore<T>(rows: T[], first = 6): [T[], (noun: string) => ReactNode] {
  const [all, setAll] = useState(false);
  const rest = rows.length - first;
  const more = (noun: string) => (!all && rest > 0 ? <button type="button" className="lf-cm-more" onClick={() => setAll(true)}>+ {rest} more {noun}</button> : null);
  return [all || rest <= 0 ? rows : rows.slice(0, first), more];
}

/** 수량 입력: − 숫자 + (검수 화면) */
export function QtyStepper({ name, defaultValue, min = 0, max, label }: { name: string; defaultValue: number; min?: number; max?: number; label: string }) {
  const [v, setV] = useState(defaultValue);
  const set = (n: number) => setV(Math.max(min, max === undefined ? n : Math.min(max, n)));
  return (
    <span className="lf-cm-qty">
      <button type="button" aria-label={`Fewer — ${label}`} onClick={() => set(v - 1)} disabled={v <= min}><Minus size={14} /></button>
      <input name={name} type="number" inputMode="numeric" min={min} max={max} value={v} onChange={(e) => set(Number(e.target.value) || 0)} aria-label={label} />
      <button type="button" aria-label={`More — ${label}`} onClick={() => set(v + 1)} disabled={max !== undefined && v >= max}><Plus size={14} /></button>
    </span>
  );
}

/** 색 견본 + 이름 */
export const Colour = ({ rgb, name }: { rgb: string; name: string }) => <span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: rgb }} />{name}</span>;

const STEPS = ['Paid', 'Ordering parts', 'Checking parts', 'Shipped', 'Delivered'];
const AT: Record<string, number> = { awaiting_payment: 0, paid: 1, procuring: 1, receiving: 2, procurement_exception: 2, packing: 3, shipped: 4, delivered: 5, completed: 5 };
export function OrderSteps({ state }: { state: string }) {
  if (state === 'cancelled') return null;
  return <Stepper aria-label="Order progress" current={AT[state] ?? 0} steps={STEPS.map((label) => ({ label }))} />;
}

export const EVENT: Record<string, string> = {
  created: 'Order placed', paid: 'Payment approved', procurement_created: 'We’re ordering your parts', po_placed: 'Parts ordered from a supplier', po_acknowledged: 'Supplier confirmed',
  po_rejected: 'A supplier couldn’t fill part of the order', po_received: 'Parts arrived at Lefa and were checked', inspected: 'Every part checked — packing your box', shortfall: 'Some parts didn’t arrive',
  shortfall_cancelled: 'Missing parts cancelled and refunded', shipped: 'Shipped', box_delivered: 'A box was delivered', delivered: 'Delivered', added_to_parts: 'Added to My parts',
  cancel_requested: 'Cancellation requested', cancelled: 'Order cancelled', refunded: 'Refund sent', refund_failed: 'Refund failed — we’re retrying',
  reordered: 'Missing parts re-ordered from another supplier', payment_checked: 'Payment amount checked',
};
// 구매자에게는 공급업체별 발주 · 확인 같은 내부 단계와 원가를 보이지 않는다 (여러 공급처 조달은 내부 업무)
const BUYER_EVENTS = new Set(['created', 'paid', 'procurement_created', 'inspected', 'shortfall', 'shortfall_cancelled', 'refunded', 'refund_failed', 'shipped', 'box_delivered', 'delivered', 'added_to_parts', 'cancel_requested', 'cancelled']);
type Ev = { id: string; type: string; createdAt: Date; data: Record<string, unknown> };
/** 이벤트 한 줄 설명에 쓰는 주문 정보 (발주 공급처 · 품목 이름 · 결제 키) */
export type EventCtx = {
  pos?: { id: string; supplier: string; lines: { orderLineId: string; name: string; qty: number; receivedQty: number; defectQty: number; inspected: boolean }[] }[];
  lines?: { id: string; name: string }[];
  shipments?: { id: string; carrier: string; trackingNo: string }[];
  payKey?: string | null; method?: string | null;
};
const METHOD: Record<string, string> = { card: 'Card', toss: 'Toss Pay', kakao: 'Kakao Pay', naver: 'Naver Pay' };
const n = (v: unknown) => Number(v) || 0;
const pieces = (v: number) => `${v.toLocaleString('en')} ${v === 1 ? 'piece' : 'pieces'}`;

/** 이벤트 아래 한 줄 — 원시 JSON 대신 사람이 읽는 말로 */
export function describeEvent(e: Ev, ctx: EventCtx, staff: boolean): string | null {
  const po = ctx.pos?.find((p) => p.id === e.data.poId);
  const lineName = (id: unknown) => ctx.lines?.find((l) => l.id === id)?.name ?? 'Part';
  const missing = (Array.isArray(e.data.missing) ? e.data.missing : []) as { orderLineId: string; qty: number }[];
  switch (e.type) {
    case 'created': return staff && e.data.partial ? 'Buys only the parts Lefa can supply' : null;
    case 'paid': return [staff ? ctx.payKey && `${ctx.payKey.slice(0, 8)}…` : METHOD[ctx.method ?? ''] ?? (ctx.method ? ctx.method : 'Card'), krw(n(e.data.amountKrw))].filter(Boolean).join(' · ');
    case 'procurement_created': return staff ? `${n(e.data.purchaseOrders)} ${n(e.data.purchaseOrders) === 1 ? 'supplier' : 'suppliers'}` : null;
    case 'reordered': return staff ? `${n(e.data.purchaseOrders)} new purchase ${n(e.data.purchaseOrders) === 1 ? 'order' : 'orders'} · ${pieces(n(e.data.pieces))}${n(e.data.left) ? ` · ${n(e.data.left)} still missing` : ''}` : null;
    case 'po_placed': return po ? [po.supplier, e.data.supplierRef ? String(e.data.supplierRef) : null].filter(Boolean).join(' · ') : null;
    case 'po_acknowledged': case 'po_rejected': return po ? [po.supplier, e.data.note ? String(e.data.note) : null].filter(Boolean).join(' · ') : null;
    case 'po_received': {
      if (!po) return null;
      const passed = po.lines.reduce((t, l) => t + l.receivedQty, 0); const defect = po.lines.reduce((t, l) => t + l.defectQty, 0);
      return staff ? `${po.supplier} · ${passed.toLocaleString('en')} passed${defect ? ` · ${defect} defect` : ''}` : null;
    }
    case 'inspected': return null;
    case 'shortfall': case 'shortfall_cancelled': {
      const parts = missing.map((m) => `${lineName(m.orderLineId)} × ${m.qty}`).slice(0, 3).join(', ');
      const defect = staff ? ctx.pos?.flatMap((p) => p.lines).filter((l) => missing.some((m) => m.orderLineId === l.orderLineId) && l.defectQty).reduce((t, l) => t + l.defectQty, 0) : 0;
      return [parts || null, e.type === 'shortfall_cancelled' ? krw(n(e.data.amountKrw)) : defect ? `${defect} defect` : null].filter(Boolean).join(' · ') || null;
    }
    case 'shipped': return `${String(e.data.carrier)} ${String(e.data.trackingNo)}`;
    case 'box_delivered': case 'delivered': { const s = ctx.shipments?.find((x) => x.id === e.data.shipmentId); return s ? `${s.carrier} ${s.trackingNo}` : null; }
    case 'added_to_parts': return e.data.pieces ? pieces(n(e.data.pieces)) : null;
    case 'refunded': case 'refund_failed': return `${krw(n(e.data.amountKrw))}${staff && e.data.reason ? ` · ${String(e.data.reason)}` : ''}`;
    case 'cancel_requested': case 'cancelled': return e.data.reason ? String(e.data.reason) : null;
    case 'payment_checked': return `Provider ${krw(n(e.data.providerKrw))} · order ${krw(n(e.data.orderKrw))}${n(e.data.refundedKrw) ? ` · refunded ${krw(n(e.data.refundedKrw))}` : ''}${e.data.note ? ` · ${String(e.data.note)}` : ''}`;
    default: return null;
  }
}

/** 주문 기록: 점 · 제목 · 시간, 아래에 한 줄 설명 (새것이 위) */
export function EventTimeline({ events, staff = false, ctx = {} }: { events: Ev[]; staff?: boolean; ctx?: EventCtx }) {
  const shown = staff ? events : events.filter((e) => BUYER_EVENTS.has(e.type));
  return (
    <ol className="lf-cm-hist">
      {[...shown].reverse().map((e) => { const d = describeEvent(e, ctx, staff); const iso = e.createdAt.toISOString(); return (
        <li key={e.id} data-tone={/rejected|shortfall$|failed/.test(e.type) ? 'danger' : /delivered|added|paid/.test(e.type) ? 'success' : undefined}>
          <span className="lf-cm-hist__dot" aria-hidden />
          <div className="lf-cm-hist__body"><div className="lf-cm-hist__row"><span className="lf-cm-hist__title">{EVENT[e.type] ?? e.type}</span><time dateTime={iso} className="lf-caption">{timeAgo(iso)}</time></div>{d && <div className="lf-caption">{d}</div>}</div>
        </li>
      ); })}
    </ol>
  );
}

/** 결제 카드: 결제 · 환불 · 실제로 낸 금액 */
export function PaymentCard({ partsKrw, shippingKrw, totalKrw, refundedKrw, paid, children }: { partsKrw: number; shippingKrw: number; totalKrw: number; refundedKrw: number; paid: boolean; children?: ReactNode }) {
  return (
    <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label="Payment">
      <h2 className="lf-h2">Payment</h2>
      {refundedKrw ? <>
        <div className="lf-sumrow"><span className="lf-caption">Paid</span><Money v={totalKrw} /></div>
        <div className="lf-sumrow"><span className="lf-caption">Refunded</span><span className="lf-money lf-cm-pos">−{krw(refundedKrw)}</span></div>
        <div className="lf-sumrow lf-sumrow--total"><span>You paid</span><Money v={totalKrw - refundedKrw} /></div>
      </> : <>
        <div className="lf-sumrow"><span className="lf-caption">Parts</span><Money v={partsKrw} /></div>
        <div className="lf-sumrow"><span className="lf-caption">Shipping · one box</span>{shippingKrw ? <Money v={shippingKrw} /> : <span>Free</span>}</div>
        <div className="lf-sumrow lf-sumrow--total"><span>{paid ? 'Paid' : 'To pay'}</span><Money v={totalKrw} /></div>
      </>}
      {children}
    </section>
  );
}

/** 같은 줄을 좁은 화면에서는 표 대신 목록으로 (이름 · 부가 정보 · 오른쪽 값) */
export function MobileLines({ rows }: { rows: { key: string; name: string; sub: string; right?: ReactNode; tag?: ReactNode }[] }) {
  return <ul className="lf-cm-mlines">{rows.map((r) => <li key={r.key}><div className="lf-cm-mlines__main"><div className="lf-cm-mlines__name">{r.name}</div><div className="lf-caption">{r.sub}</div></div><div className="lf-cm-mlines__side">{r.right}{r.tag}</div></li>)}</ul>;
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
