import 'server-only';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  customerOrders, orderEvents, orderLines, payments, procurementLines, procurementOrders, purchaseQuotes, quoteAllocations, quoteLines, refunds,
  shipmentLines, shipments, supplierOffers, suppliers, users, wantedLists,
} from '@lefa/db';
import { db } from '../db';
import { catalog } from '../parts/catalog';
import { colorInfo, partInfo } from '../parts/lookup';
import { freshQuote } from './service';

type Cat = Awaited<ReturnType<typeof catalog>>;
const named = (cat: Cat, part: string, color: number) => { const c = colorInfo(cat, color); return { name: partInfo(cat, part).name, colorName: c.name, rgb: c.rgb }; };

export type QuoteLineView = { id: string; part: string; color: number; name: string; colorName: string; rgb: string; condition: string; qtyRequested: number; qtyOffered: number; sellUnitKrw: number | null; status: string; blockReason: string | null };
export type QuoteView = Awaited<ReturnType<typeof quoteView>>;
export async function quoteView(quoteId: string) {
  const q = await freshQuote(quoteId); if (!q) return null;
  const [cat, lines, list] = await Promise.all([catalog(), db.select().from(quoteLines).where(eq(quoteLines.quoteId, quoteId)), q.wantedListId ? db.select({ name: wantedLists.name }).from(wantedLists).where(eq(wantedLists.id, q.wantedListId)) : []]);
  const view: QuoteLineView[] = lines.map((l) => ({ ...l, ...named(cat, l.part, l.color) })).sort((a, b) => order(a.status) - order(b.status));
  return { ...q, listName: list[0]?.name ?? null, lines: view, partial: view.some((l) => l.status !== 'ok') };
}
const order = (s: string) => ['blocked', 'unavailable', 'partial', 'pending', 'ok'].indexOf(s);

/** 이 Wanted List의 가장 최근 견적(철회된 것 제외) */
export async function latestQuote(userId: string, listId: string) {
  const [q] = await db.select({ id: purchaseQuotes.id }).from(purchaseQuotes).where(and(eq(purchaseQuotes.userId, userId), eq(purchaseQuotes.wantedListId, listId), sql`${purchaseQuotes.status} <> 'withdrawn'`)).orderBy(desc(purchaseQuotes.createdAt)).limit(1);
  return q ? quoteView(q.id) : null;
}

export async function ordersOf(userId: string) {
  return db.select({ id: customerOrders.id, orderNo: customerOrders.orderNo, state: customerOrders.state, totalKrw: customerOrders.totalKrw, createdAt: customerOrders.createdAt,
    pieces: sql<number>`(select coalesce(sum(qty - qty_cancelled),0)::int from order_lines l where l.order_id = customer_orders.id)` })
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
    db.select({ po: procurementOrders, supplier: suppliers.name }).from(procurementOrders).innerJoin(suppliers, eq(suppliers.id, procurementOrders.supplierId)).where(eq(procurementOrders.orderId, orderId)).orderBy(asc(procurementOrders.createdAt)),
  ]);
  const sum = (rows: { l: { orderLineId: string; qty: number }; status: string }[], id: string, delivered?: boolean) => rows.filter((r) => r.l.orderLineId === id && (!delivered || r.status === 'delivered')).reduce((s, r) => s + r.l.qty, 0);
  const view: OrderLineView[] = lines.map((l) => ({ id: l.id, part: l.part, color: l.color, ...named(cat, l.part, l.color), condition: l.condition, qty: l.qty, unitKrw: l.unitKrw, cancelled: l.qtyCancelled,
    received: rec.find((r) => r.id === l.id)?.n ?? 0, shipped: sum(shipLines, l.id), delivered: sum(shipLines, l.id, true), added: l.qtyAddedToParts }));
  const refunded = refundRows.filter((r) => r.state === 'done').reduce((s, r) => s + r.amountKrw, 0);
  const poLines = pos.length ? await db.select().from(procurementLines).where(inArray(procurementLines.procurementOrderId, pos.map((p) => p.po.id))) : [];
  return { ...o, lines: view, shipments: ships, events, refunds: refundRows, refundedKrw: refunded, payment: pay[0] ?? null,
    purchaseOrders: pos.map((p) => ({ ...p.po, supplier: p.supplier, lines: poLines.filter((l) => l.procurementOrderId === p.po.id).map((l) => { const ol = view.find((v) => v.id === l.orderLineId)!; return { ...l, name: ol.name, part: ol.part, colorName: ol.colorName, rgb: ol.rgb }; }) })),
    canAdd: view.some((l) => l.delivered > l.added) };
}

// ── 운영
export async function opsQuotes(status: 'reviewing' | 'firm' | 'all' = 'reviewing') {
  return db.select({ id: purchaseQuotes.id, status: purchaseQuotes.status, createdAt: purchaseQuotes.createdAt, totalKrw: purchaseQuotes.totalKrw, buyer: users.email,
    kinds: sql<number>`(select count(*)::int from quote_lines l where l.quote_id = purchase_quotes.id)`, pieces: sql<number>`(select coalesce(sum(qty_requested),0)::int from quote_lines l where l.quote_id = purchase_quotes.id)` })
    .from(purchaseQuotes).innerJoin(users, eq(users.id, purchaseQuotes.userId)).where(status === 'all' ? sql`${purchaseQuotes.status} <> 'withdrawn'` : eq(purchaseQuotes.status, status)).orderBy(asc(purchaseQuotes.createdAt)).limit(100);
}
export async function opsOrders() {
  return db.select({ id: customerOrders.id, orderNo: customerOrders.orderNo, state: customerOrders.state, totalKrw: customerOrders.totalKrw, createdAt: customerOrders.createdAt, buyer: users.email,
    cancelRequested: sql<boolean>`exists (select 1 from order_events e where e.order_id = customer_orders.id and e.type = 'cancel_requested')` })
    .from(customerOrders).innerJoin(users, eq(users.id, customerOrders.buyerId)).orderBy(desc(customerOrders.createdAt)).limit(200);
}
export async function opsSuppliers() {
  return db.select({ s: suppliers, offers: sql<number>`(select count(*)::int from supplier_offers o where o.supplier_id = suppliers.id)`,
    live: sql<number>`(select count(*)::int from supplier_offers o where o.supplier_id = suppliers.id and o.certainty = 'confirmed' and o.valid_until > now())`,
    checkedAt: sql<string | null>`(select max(checked_at) from supplier_offers o where o.supplier_id = suppliers.id)` }).from(suppliers).orderBy(asc(suppliers.name));
}
export async function allocationsOf(quoteId: string) {
  return db.select({ a: quoteAllocations, supplier: suppliers.name }).from(quoteAllocations).innerJoin(quoteLines, eq(quoteLines.id, quoteAllocations.quoteLineId)).innerJoin(suppliers, eq(suppliers.id, quoteAllocations.supplierId)).where(eq(quoteLines.quoteId, quoteId));
}
export { supplierOffers };
