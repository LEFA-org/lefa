import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  customerOrders, orderEvents, orderLines, payments, procurementLines, procurementOrders, purchaseQuotes, quoteAllocations, quoteLines, quoteOptionLines, quoteOptions, refunds,
  shipmentLines, shipments, supplierOffers, suppliers, users, wantedLists,
} from '@lefa/db';
import { db } from '../db';
import { catalog } from '../parts/catalog';
import { colorInfo, partInfo } from '../parts/lookup';
import { arrival, OPTION_KEYS, OPTION_LABEL, type OptionKey } from './options';
import { freshQuote } from './service';

type Cat = Awaited<ReturnType<typeof catalog>>;
const named = (cat: Cat, part: string, color: number) => { const c = colorInfo(cat, color); return { name: partInfo(cat, part).name, colorName: c.name, rgb: c.rgb }; };

export type QuoteLineView = { id: string; part: string; color: number; name: string; colorName: string; rgb: string; condition: string; qtyRequested: number; qtyOffered: number; sellUnitKrw: number | null; status: string; blockReason: string | null };
export type QuoteView = Awaited<ReturnType<typeof quoteView>>;
/**
 * 지난 주문의 받는 곳 — 체크아웃에서 "지난 주문 주소로 보내기"를 고를 때만 이 주문에 복사한다 (주소록은 두지 않는다, 02-08).
 * 탈퇴로 가려진 주문은 건너뛴다
 */
export async function lastShipping(userId: string): Promise<{ name: string; phone: string; address: string; orderNo: string; at: Date } | null> {
  const [o] = await db.select({ name: customerOrders.shipName, phone: customerOrders.shipPhone, address: customerOrders.shipAddress, orderNo: customerOrders.orderNo, at: customerOrders.createdAt })
    .from(customerOrders).where(and(eq(customerOrders.buyerId, userId), ne(customerOrders.shipAddress, ''))).orderBy(desc(customerOrders.createdAt)).limit(1);
  return o ?? null;
}

export async function quoteView(quoteId: string) {
  const q = await freshQuote(quoteId); if (!q) return null;
  const [cat, lines, list] = await Promise.all([catalog(), db.select().from(quoteLines).where(eq(quoteLines.quoteId, quoteId)), q.wantedListId ? db.select({ name: wantedLists.name }).from(wantedLists).where(eq(wantedLists.id, q.wantedListId)) : []]);
  const view: QuoteLineView[] = lines.map((l) => ({ ...l, ...named(cat, l.part, l.color) })).sort((a, b) => order(a.status) - order(b.status));
  return { ...q, listName: list[0]?.name ?? null, lines: view, partial: view.some((l) => l.status !== 'ok'), options: q.sourcing === 'bricklink' && q.status !== 'reviewing' ? await buyerOptions(q.id, q.reviewedAt ?? q.createdAt) : [] };
}

export type BuyerOption = { key: OptionKey; label: string; partsKrw: number; shippingKrw: number; totalKrw: number; leadDays: number; arrives: { from: Date; to: Date; text: string }; used: boolean; kinds: number; pieces: number;
  lines: Record<string, { condition: 'new' | 'used'; sellUnitKrw: number }> };
/** 구매자에게 보낸 제안 (켠 것만, 정해진 순서) */
async function buyerOptions(quoteId: string, sentAt: Date): Promise<BuyerOption[]> {
  const opts = (await db.select().from(quoteOptions).where(and(eq(quoteOptions.quoteId, quoteId), eq(quoteOptions.included, true)))).filter((o) => o.totalKrw !== null);
  const rows = opts.length ? await db.select({ p: quoteOptionLines, qty: quoteLines.qtyRequested }).from(quoteOptionLines).innerJoin(quoteLines, eq(quoteLines.id, quoteOptionLines.quoteLineId)).where(inArray(quoteOptionLines.optionId, opts.map((o) => o.id))) : [];
  return opts.sort((a, b) => OPTION_KEYS.indexOf(a.key) - OPTION_KEYS.indexOf(b.key)).map((o) => {
    const mine = rows.filter((r) => r.p.optionId === o.id && r.p.sellUnitKrw);
    return { key: o.key, label: OPTION_LABEL[o.key], partsKrw: o.partsKrw!, shippingKrw: o.shippingKrw!, totalKrw: o.totalKrw!, leadDays: o.leadDays, arrives: arrival(o.leadDays, sentAt), used: mine.some((r) => r.p.condition === 'used'),
      kinds: mine.length, pieces: mine.reduce((s, r) => s + r.qty, 0), lines: Object.fromEntries(mine.map((r) => [r.p.quoteLineId, { condition: r.p.condition, sellUnitKrw: r.p.sellUnitKrw! }])) };
  });
}
const order = (s: string) => ['blocked', 'unavailable', 'partial', 'pending', 'ok'].indexOf(s);

/** 이 Wanted List의 가장 최근 견적(철회된 것 제외) */
export async function latestQuote(userId: string, listId: string) {
  const [q] = await db.select({ id: purchaseQuotes.id }).from(purchaseQuotes).where(and(eq(purchaseQuotes.userId, userId), eq(purchaseQuotes.wantedListId, listId), sql`${purchaseQuotes.status} <> 'withdrawn'`)).orderBy(desc(purchaseQuotes.createdAt)).limit(1);
  return q ? quoteView(q.id) : null;
}

export async function ordersOf(userId: string) {
  return db.select({ id: customerOrders.id, orderNo: customerOrders.orderNo, state: customerOrders.state, totalKrw: customerOrders.totalKrw, createdAt: customerOrders.createdAt,
    pieces: sql<number>`(select coalesce(sum(qty - qty_cancelled),0)::int from order_lines l where l.order_id = customer_orders.id)`,
    // 배달됐지만 아직 내 부품에 더하지 않은 수량
    toAdd: sql<number>`(select coalesce(sum(sl.qty),0)::int from shipment_lines sl join shipments sh on sh.id = sl.shipment_id where sh.order_id = customer_orders.id and sh.status = 'delivered') - (select coalesce(sum(qty_added_to_parts),0)::int from order_lines l where l.order_id = customer_orders.id)`,
    what: sql<string | null>`(select coalesce(p.title, w.name) from purchase_quotes q left join projects p on p.id = q.project_id left join wanted_lists w on w.id = q.wanted_list_id where q.id = customer_orders.quote_id)` })
    .from(customerOrders).where(eq(customerOrders.buyerId, userId)).orderBy(desc(customerOrders.createdAt));
}

export type OrderLineView = { id: string; part: string; color: number; name: string; colorName: string; rgb: string; condition: string; qty: number; unitKrw: number; cancelled: number; received: number; shipped: number; delivered: number; added: number };
/** 주문 상세. buyerId를 주면 그 사람 주문만(남의 주문은 null — PRD T13) */
export async function orderView(orderId: string, buyerId: string | null) {
  const [o] = await db.select().from(customerOrders).where(buyerId ? and(eq(customerOrders.id, orderId), eq(customerOrders.buyerId, buyerId)) : eq(customerOrders.id, orderId));
  if (!o) return null;
  const [cat, lines, rec, ships, shipLines, events, refundRows, pay, pos] = await Promise.all([
    catalog(), db.select().from(orderLines).where(eq(orderLines.orderId, orderId)),
    db.select({ id: procurementLines.orderLineId, n: sql<number>`sum(${procurementLines.receivedQty})::int` }).from(procurementLines).innerJoin(procurementOrders, eq(procurementOrders.id, procurementLines.procurementOrderId)).where(eq(procurementOrders.orderId, orderId)).groupBy(procurementLines.orderLineId),
    db.select().from(shipments).where(eq(shipments.orderId, orderId)).orderBy(asc(shipments.shippedAt)),
    db.select({ l: shipmentLines, status: shipments.status }).from(shipmentLines).innerJoin(shipments, eq(shipments.id, shipmentLines.shipmentId)).where(eq(shipments.orderId, orderId)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.createdAt)),
    db.select().from(refunds).where(eq(refunds.orderId, orderId)).orderBy(asc(refunds.createdAt)),
    db.select().from(payments).where(eq(payments.orderId, orderId)),
    db.select({ po: procurementOrders, supplier: suppliers.name, supplierKind: suppliers.kind }).from(procurementOrders).innerJoin(suppliers, eq(suppliers.id, procurementOrders.supplierId)).where(eq(procurementOrders.orderId, orderId)).orderBy(asc(procurementOrders.createdAt)),
  ]);
  const sum = (rows: { l: { orderLineId: string; qty: number }; status: string }[], id: string, delivered?: boolean) => rows.filter((r) => r.l.orderLineId === id && (!delivered || r.status === 'delivered')).reduce((s, r) => s + r.l.qty, 0);
  const view: OrderLineView[] = lines.map((l) => ({ id: l.id, part: l.part, color: l.color, ...named(cat, l.part, l.color), condition: l.condition, qty: l.qty, unitKrw: l.unitKrw, cancelled: l.qtyCancelled,
    received: rec.find((r) => r.id === l.id)?.n ?? 0, shipped: sum(shipLines, l.id), delivered: sum(shipLines, l.id, true), added: l.qtyAddedToParts }));
  const refunded = refundRows.filter((r) => r.state === 'done').reduce((s, r) => s + r.amountKrw, 0);
  const poLines = pos.length ? await db.select().from(procurementLines).where(inArray(procurementLines.procurementOrderId, pos.map((p) => p.po.id))) : [];
  return { ...o, lines: view, shipments: ships, events, refunds: refundRows, refundedKrw: refunded, payment: pay[0] ?? null,
    purchaseOrders: pos.map((p) => ({ ...p.po, supplier: p.supplier, supplierKind: p.supplierKind, lines: poLines.filter((l) => l.procurementOrderId === p.po.id).map((l) => { const ol = view.find((v) => v.id === l.orderLineId)!; return { ...l, name: ol.name, part: ol.part, colorName: ol.colorName, rgb: ol.rgb }; }) })),
    canAdd: view.some((l) => l.delivered > l.added) };
}

// ── 운영
export async function opsQuotes(status: 'reviewing' | 'firm' | 'all' = 'reviewing') {
  return db.select({ id: purchaseQuotes.id, status: purchaseQuotes.status, createdAt: purchaseQuotes.createdAt, totalKrw: purchaseQuotes.totalKrw, buyer: users.email,
    listName: sql<string | null>`(select name from wanted_lists w where w.id = purchase_quotes.wanted_list_id)`,
    kinds: sql<number>`(select count(*)::int from quote_lines l where l.quote_id = purchase_quotes.id)`, pieces: sql<number>`(select coalesce(sum(qty_requested),0)::int from quote_lines l where l.quote_id = purchase_quotes.id)` })
    .from(purchaseQuotes).innerJoin(users, eq(users.id, purchaseQuotes.userId)).where(status === 'all' ? sql`${purchaseQuotes.status} <> 'withdrawn'` : eq(purchaseQuotes.status, status))
    // 처리할 목록은 오래된 것부터, 전체 기록은 새것부터 (100개)
    .orderBy(status === 'all' ? desc(purchaseQuotes.createdAt) : asc(purchaseQuotes.createdAt)).limit(100);
}
export async function opsQuoteCounts() {
  const rows = await db.select({ status: purchaseQuotes.status, n: sql<number>`count(*)::int` }).from(purchaseQuotes).groupBy(purchaseQuotes.status);
  const n = (st: string) => rows.find((r) => r.status === st)?.n ?? 0;
  return { reviewing: n('reviewing'), firm: n('firm'), all: rows.filter((r) => r.status !== 'withdrawn').reduce((t, r) => t + r.n, 0) };
}

import { nextStep } from './ops';
export { nextStep, type OpsGroup } from './ops';
export async function opsOrders() {
  const rows = await db.select({ id: customerOrders.id, orderNo: customerOrders.orderNo, state: customerOrders.state, totalKrw: customerOrders.totalKrw, createdAt: customerOrders.createdAt, buyer: users.email,
    cancelRequested: sql<boolean>`exists (select 1 from order_events e where e.order_id = customer_orders.id and e.type = 'cancel_requested')`,
    drafts: sql<number>`(select count(*)::int from procurement_orders p where p.order_id = customer_orders.id and p.status = 'draft')`,
    placed: sql<number>`(select count(*)::int from procurement_orders p where p.order_id = customer_orders.id and p.status = 'placed')`,
    acked: sql<number>`(select count(*)::int from procurement_orders p where p.order_id = customer_orders.id and p.status = 'acknowledged')`,
    missing: sql<number>`(select coalesce(sum(l.qty - l.qty_cancelled),0)::int from order_lines l where l.order_id = customer_orders.id) - (select coalesce(sum(pl.received_qty),0)::int from procurement_lines pl join procurement_orders p on p.id = pl.procurement_order_id where p.order_id = customer_orders.id and p.status <> 'cancelled')` })
    .from(customerOrders).innerJoin(users, eq(users.id, customerOrders.buyerId)).orderBy(desc(customerOrders.createdAt)).limit(200);
  return rows.map((r) => ({ ...r, ...nextStep(r) }));
}
export async function opsSuppliers() {
  return db.select({ s: suppliers, offers: sql<number>`(select count(*)::int from supplier_offers o where o.supplier_id = suppliers.id)`,
    live: sql<number>`(select count(*)::int from supplier_offers o where o.supplier_id = suppliers.id and o.certainty = 'confirmed' and o.valid_until > now())`,
    checkedAt: sql<string | null>`(select max(checked_at) from supplier_offers o where o.supplier_id = suppliers.id)` }).from(suppliers).where(eq(suppliers.kind, 'direct')).orderBy(asc(suppliers.name));
}
export async function allocationsOf(quoteId: string) {
  return db.select({ a: quoteAllocations, supplier: suppliers.name }).from(quoteAllocations).innerJoin(quoteLines, eq(quoteLines.id, quoteAllocations.quoteLineId)).innerJoin(suppliers, eq(suppliers.id, quoteAllocations.supplierId)).where(eq(quoteLines.quoteId, quoteId));
}
export { supplierOffers };

// ── 결제 대사 (OPS06): 결제 승인 · 환불마다 결제사 기록과 주문이 맞는지
export type PaymentMatch = 'matches' | 'differs' | 'checked' | 'pending' | 'failed' | 'declined';
export type PaymentRow = { id: string; kind: 'payment' | 'refund'; at: Date; orderId: string; orderNo: string; event: string; amountKrw: number; key: string; match: PaymentMatch;
  providerKrw: number | null; orderKrw: number; method: string | null; reason: string | null; refundId: string | null };
/** 키 안의 uuid는 앞 6자만 (화면용) */
const shortKey = (k: string) => k.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (m) => m.slice(0, 6));

export async function opsPayments(range: 'today' | '7d' | '30d', only: 'all' | 'look') {
  const [pays, refs] = await Promise.all([
    db.select({ p: payments, orderNo: customerOrders.orderNo, total: customerOrders.totalKrw,
      reported: sql<number | null>`(select (e.payload->>'amountKrw')::int from payment_events e where e.order_id = payments.order_id and e.kind = 'approved' limit 1)`,
      method: sql<string | null>`(select e.payload->>'method' from payment_events e where e.order_id = payments.order_id and e.kind = 'approved' limit 1)`,
      checked: sql<boolean>`exists (select 1 from order_events e where e.order_id = payments.order_id and e.type = 'payment_checked')` })
      .from(payments).innerJoin(customerOrders, eq(customerOrders.id, payments.orderId)).where(inArray(payments.state, ['approved', 'failed'])).orderBy(desc(payments.createdAt)).limit(500),
    db.select({ r: refunds, orderNo: customerOrders.orderNo, total: customerOrders.totalKrw }).from(refunds).innerJoin(customerOrders, eq(customerOrders.id, refunds.orderId)).orderBy(desc(refunds.createdAt)).limit(500),
  ]);
  const rows: PaymentRow[] = [
    ...pays.map(({ p, orderNo, total, reported, method, checked }): PaymentRow => ({ id: p.id, kind: 'payment', at: p.approvedAt ?? p.createdAt, orderId: p.orderId, orderNo, event: p.state === 'approved' ? 'Payment approved' : 'Payment declined',
      amountKrw: p.amountKrw, key: shortKey(p.idempotencyKey), providerKrw: reported, orderKrw: total, method, reason: null, refundId: null,
      match: p.state === 'failed' ? 'declined' : reported === null || reported === total ? 'matches' : checked ? 'checked' : 'differs' })),
    ...refs.map(({ r, orderNo, total }): PaymentRow => ({ id: r.id, kind: 'refund', at: r.createdAt, orderId: r.orderId, orderNo, event: 'Refund', amountKrw: -r.amountKrw, key: shortKey(r.idempotencyKey),
      providerKrw: null, orderKrw: total, method: null, reason: r.reason, refundId: r.id, match: r.state === 'done' ? 'matches' : r.state === 'failed' ? 'failed' : 'pending' })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const since = range === 'today' ? day : new Date(Date.now() - (range === '7d' ? 7 : 30) * 86400_000);
  const today = rows.filter((r) => r.at >= day);
  const look = rows.filter((r) => r.match === 'differs' || r.match === 'failed');
  return {
    rows: (only === 'look' ? look : rows.filter((r) => r.at >= since)),
    paidToday: { krw: today.filter((r) => r.kind === 'payment' && r.match !== 'declined').reduce((n, r) => n + r.amountKrw, 0), n: today.filter((r) => r.kind === 'payment' && r.match !== 'declined').length },
    refundedToday: { krw: -today.filter((r) => r.kind === 'refund' && r.match === 'matches').reduce((n, r) => n + r.amountKrw, 0), n: today.filter((r) => r.kind === 'refund').length },
    look: { n: look.length, differs: look.filter((r) => r.match === 'differs'), failed: look.filter((r) => r.match === 'failed').length },
  };
}
