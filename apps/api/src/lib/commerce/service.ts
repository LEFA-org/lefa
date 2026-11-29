// 부품 직접판매: 견적 → 주문 · 결제 → 조달 → 검수 → 배송 → 내 부품. 상태가 바뀔 때마다 order_events에 덧붙인다
import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import {
  customerOrders, inventoryItems, notifications, orderEvents, orderLines, paymentEvents, payments, procurementLines, procurementOrders, purchaseQuotes,
  quoteAllocations, quoteLines, quoteOptionLines, quoteOptions, refunds, shipmentLines, shipments, supplierOffers, suppliers, wantedLines, wantedLists,
} from '@lefa/db';
import { db } from '../db';
import { catalog } from '../parts/catalog';
import { partInfo, toBrickLink } from '../parts/lookup';
import { allocate, type Need, type Offer, type Plan } from './allocate';
import { paymentProvider, SELLER } from './payments';
import { PRICING, quoteMoney, sellUnit, type QuoteMoney } from './pricing';

export class CommerceError extends Error {}
function fail(m: string): never { throw new CommerceError(m); }
const TERMS = 'parts-sale-v1-draft';
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type State = (typeof customerOrders.$inferSelect)['state'];

async function event(tx: Tx | typeof db, orderId: string, type: string, actorId: string | null, from: State | null, to: State | null, data: Record<string, unknown> = {}) {
  await tx.insert(orderEvents).values({ orderId, type, actorId, fromState: from, toState: to, data });
}
async function setState(tx: Tx, orderId: string, to: State, type: string, actorId: string | null, data: Record<string, unknown> = {}) {
  const [o] = await tx.select({ state: customerOrders.state }).from(customerOrders).where(eq(customerOrders.id, orderId)).for('update');
  if (o!.state !== to) await tx.update(customerOrders).set({ state: to }).where(eq(customerOrders.id, orderId));
  await event(tx, orderId, type, actorId, o!.state, to, data);
}

// ── 견적
export async function requestQuote(userId: string, listId: string, opts: { conditionPref: 'new' | 'any'; allowPartial: boolean; note: string }): Promise<string> {
  const [list] = await db.select().from(wantedLists).where(and(eq(wantedLists.id, listId), eq(wantedLists.ownerId, userId)));
  if (!list) fail('That Wanted List is gone.');
  const lines = (await db.select().from(wantedLines).where(eq(wantedLines.listId, listId))).filter((l) => l.qty > l.received);
  if (!lines.length) fail('Nothing left to buy on this list.');
  const cat = await catalog();
  // 부품 확인: LDraw에 없는 부품 · 색을 모르는 줄은 견적에 넣지 않는다 (PRD §5.1)
  const checked = lines.map((l) => {
    const reason = !partInfo(cat, l.part).known ? `Part ${l.part} isn’t in the catalog` : l.color === 16 || !cat.colors[String(l.color)] ? 'Colour unknown' : null;
    return { ...l, reason };
  });
  if (checked.every((l) => l.reason)) fail('None of these parts can be quoted yet — check the part numbers and colours first.');
  return db.transaction(async (tx) => {
    await tx.update(purchaseQuotes).set({ status: 'withdrawn' }).where(and(eq(purchaseQuotes.wantedListId, listId), eq(purchaseQuotes.userId, userId), inArray(purchaseQuotes.status, ['reviewing', 'firm'])));
    const [q] = await tx.insert(purchaseQuotes).values({ userId, wantedListId: listId, projectId: list!.projectId, revisionId: list!.revisionId, conditionPref: opts.conditionPref, allowPartial: opts.allowPartial, buyerNote: opts.note.slice(0, 500) }).returning();
    await tx.insert(quoteLines).values(checked.map((l) => ({ quoteId: q!.id, part: l.part, color: l.color, condition: 'new' as const, qtyRequested: l.qty - l.received, status: l.reason ? 'blocked' : 'pending', blockReason: l.reason })));
    return q!.id;
  });
}

/** 지금 쓸 수 있는 공급 제안: 확정 · 유효기간 안 · 공급업체 활성 */
async function liveOffers(): Promise<{ offers: Offer[]; inbound: Record<string, number> }> {
  const rows = await db.select({ o: supplierOffers, s: suppliers }).from(supplierOffers).innerJoin(suppliers, eq(suppliers.id, supplierOffers.supplierId))
    .where(and(eq(supplierOffers.certainty, 'confirmed'), gt(supplierOffers.validUntil, new Date()), eq(suppliers.status, 'active'), gt(supplierOffers.qtyAvailable, 0)));
  const inbound: Record<string, number> = {};
  for (const r of rows) inbound[r.s.id] = r.s.inboundShippingKrw;
  return { offers: rows.map(({ o }) => ({ id: o.id, supplierId: o.supplierId, sku: o.supplierSku, part: o.part, color: o.color, condition: o.condition, qty: o.qtyAvailable, costKrw: o.costKrw, leadDays: o.leadDays })), inbound };
}

export type QuotePlan = { plan: Plan; lines: { id: string; qty: number; offered: number; sellUnitKrw: number | null }[]; money: QuoteMoney; leadDays: number };
export async function planQuote(quoteId: string): Promise<QuotePlan> {
  const [q] = await db.select().from(purchaseQuotes).where(eq(purchaseQuotes.id, quoteId)); if (!q) fail('Quote not found.');
  const lines = await db.select().from(quoteLines).where(and(eq(quoteLines.quoteId, quoteId), ne(quoteLines.status, 'blocked')));
  const needs: Need[] = lines.map((l) => ({ key: l.id, part: l.part, color: l.color, condition: q!.conditionPref === 'any' ? 'any' : 'new', qty: l.qtyRequested }));
  const { offers, inbound } = await liveOffers();
  const plan = allocate(needs, offers, inbound);
  // 판매 단가는 그 줄에서 가장 비싼 매입 단가 기준 — 공급처가 섞여도 손해 보지 않게
  const out = lines.map((l) => { const a = plan.allocations.filter((x) => x.key === l.id); const offered = a.reduce((s, x) => s + x.qty, 0); return { id: l.id, qty: l.qtyRequested, offered, sellUnitKrw: offered ? sellUnit(Math.max(...a.map((x) => x.unitCostKrw))) : null }; });
  const money = quoteMoney(out.filter((l) => l.offered).map((l) => ({ qty: l.offered, sellUnitKrw: l.sellUnitKrw! })), plan.partsCostKrw + plan.inboundKrw);
  return { plan, lines: out, money, leadDays: Math.max(0, ...plan.allocations.map((a) => a.leadDays)) };
}

export async function approveQuote(staffId: string, quoteId: string, staffNote: string): Promise<void> {
  const p = await planQuote(quoteId);
  if (!p.money.partsKrw) fail('No part on this quote can be supplied — reject it with a note instead.');
  await db.transaction(async (tx) => {
    const [q] = await tx.select().from(purchaseQuotes).where(eq(purchaseQuotes.id, quoteId)).for('update');
    if (q!.status !== 'reviewing') fail('This quote isn’t waiting for review.');
    for (const l of p.lines) {
      await tx.update(quoteLines).set({ qtyOffered: l.offered, sellUnitKrw: l.sellUnitKrw, status: l.offered === 0 ? 'unavailable' : l.offered < l.qty ? 'partial' : 'ok' }).where(eq(quoteLines.id, l.id));
      await tx.delete(quoteAllocations).where(eq(quoteAllocations.quoteLineId, l.id));
    }
    if (p.plan.allocations.length) await tx.insert(quoteAllocations).values(p.plan.allocations.map((a) => ({ quoteLineId: a.key, offerId: a.offerId, supplierId: a.supplierId, supplierSku: a.sku, qty: a.qty, unitCostKrw: a.unitCostKrw, leadDays: a.leadDays })));
    await tx.update(purchaseQuotes).set({ status: 'firm', staffNote: staffNote.slice(0, 500), partsKrw: p.money.partsKrw, shippingKrw: p.money.shippingKrw, totalKrw: p.money.totalKrw, costKrw: p.money.costKrw,
      expiresAt: new Date(Date.now() + PRICING.quoteValidHours * 3600_000), reviewedBy: staffId, reviewedAt: new Date() }).where(eq(purchaseQuotes.id, quoteId));
    // 구매자에게 알림 — 견적이 확정될 때 한 번 (같은 트랜잭션이라 승인이 실패하면 알림도 없다)
    await tx.insert(notifications).values({ userId: q!.userId, kind: 'quote_ready', data: { ...(await quoteRef(tx, q!)), totalKrw: p.money.totalKrw, excerpt: staffNote.trim().slice(0, 140) || undefined } });
  });
}

/** 견적 알림에 담을 것: 견적 · Wanted List와 그 이름 */
export async function quoteRef(tx: Pick<typeof db, 'select'>, q: { id: string; wantedListId: string | null }) {
  const [l] = q.wantedListId ? await tx.select({ name: wantedLists.name }).from(wantedLists).where(eq(wantedLists.id, q.wantedListId)) : [];
  return { quoteId: q.id, listId: q.wantedListId ?? undefined, listName: l?.name };
}

export async function rejectQuote(staffId: string, quoteId: string, staffNote: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [q] = await tx.update(purchaseQuotes).set({ status: 'rejected', staffNote: staffNote.slice(0, 500), reviewedBy: staffId, reviewedAt: new Date() }).where(and(eq(purchaseQuotes.id, quoteId), eq(purchaseQuotes.status, 'reviewing'))).returning();
    if (!q) fail('This quote isn’t waiting for review.');
    await tx.insert(notifications).values({ userId: q.userId, kind: 'quote_rejected', data: { ...(await quoteRef(tx, q)), excerpt: staffNote.trim().slice(0, 140) || undefined } });
  });
}

/** 만료를 확인하고(지났으면 expired로 바꾼다) 견적을 돌려준다 */
export async function freshQuote(quoteId: string) {
  const [q] = await db.select().from(purchaseQuotes).where(eq(purchaseQuotes.id, quoteId)); if (!q) return null;
  if (q.status === 'firm' && q.expiresAt && q.expiresAt < new Date()) { await db.update(purchaseQuotes).set({ status: 'expired' }).where(eq(purchaseQuotes.id, q.id)); return { ...q, status: 'expired' as const }; }
  return q;
}

// ── 주문 · 결제
const orderNo = () => { const d = new Date(); const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; return `LF-${ymd}-${randomBytes(3).toString('hex').toUpperCase()}`; };

/** 확정 견적으로 결제 대기 주문을 만든다. 같은 견적으로 여러 번 눌러도 주문은 하나 (PRD T06). 제안 견적이면 고른 제안(optionKey)으로 */
export async function checkout(userId: string, quoteId: string, ship: { name: string; phone: string; address: string }, acceptPartial: boolean, optionKey?: string): Promise<string> {
  const q = await freshQuote(quoteId);
  if (!q || q.userId !== userId) fail('Quote not found.');
  const [existing] = await db.select().from(customerOrders).where(eq(customerOrders.quoteId, quoteId));
  if (existing) return existing.id;
  if (q!.status === 'expired') fail('This quote has expired. Ask for a new one — prices and stock may have changed.');
  if (q!.status !== 'firm') fail('This quote isn’t ready to buy yet.');
  if (q!.sourcing === 'bricklink') return checkoutOption(userId, quoteId, ship, acceptPartial, optionKey);
  const lines = await db.select().from(quoteLines).where(eq(quoteLines.quoteId, quoteId));
  const partial = lines.some((l) => l.status !== 'ok');
  if (partial && !acceptPartial) fail('Some parts can’t be supplied. Confirm that you want to buy only the parts we can supply.');
  const sold = lines.filter((l) => l.qtyOffered > 0);
  const parts = sold.reduce((s, l) => s + l.qtyOffered * l.sellUnitKrw!, 0);
  if (parts !== q!.partsKrw || parts + q!.shippingKrw! !== q!.totalKrw) fail('Quote totals don’t add up — ask for a new quote.');
  return db.transaction(async (tx) => {
    const [o] = await tx.insert(customerOrders).values({ orderNo: orderNo(), buyerId: userId, quoteId, partsKrw: parts, shippingKrw: q!.shippingKrw!, totalKrw: q!.totalKrw!, termsVersion: TERMS, seller: SELLER,
      shipName: ship.name, shipPhone: ship.phone, shipAddress: ship.address }).onConflictDoNothing().returning();
    if (!o) { const [again] = await tx.select().from(customerOrders).where(eq(customerOrders.quoteId, quoteId)); return again!.id; }
    await tx.insert(orderLines).values(sold.map((l) => ({ orderId: o.id, part: l.part, color: l.color, condition: l.condition, qty: l.qtyOffered, unitKrw: l.sellUnitKrw! })));
    const pay = paymentProvider();
    await tx.insert(payments).values({ orderId: o.id, provider: pay.name, providerKey: pay.newKey(), idempotencyKey: `order:${o.id}:1`, amountKrw: o.totalKrw });
    await event(tx, o.id, 'created', userId, null, 'awaiting_payment', { quoteId, partial });
    return o.id;
  });
}

/** 제안 견적의 주문: 고른 제안의 줄 · 금액으로. 견적 줄에도 고른 값을 적어 둔다(주문한 견적 화면용) */
async function checkoutOption(userId: string, quoteId: string, ship: { name: string; phone: string; address: string }, acceptPartial: boolean, optionKey?: string): Promise<string> {
  const [opt] = optionKey ? await db.select().from(quoteOptions).where(and(eq(quoteOptions.quoteId, quoteId), sql`${quoteOptions.key}::text = ${optionKey}`)) : [];
  if (!opt || !opt.included || opt.totalKrw === null) fail('Choose one of the options first.');
  const lines = await db.select().from(quoteLines).where(eq(quoteLines.quoteId, quoteId));
  const picked = await db.select().from(quoteOptionLines).where(eq(quoteOptionLines.optionId, opt!.id));
  const sold = lines.flatMap((l) => { const p = picked.find((x) => x.quoteLineId === l.id); return p && p.sellUnitKrw ? [{ l, p }] : []; });
  const partial = sold.length < lines.length;
  if (partial && !acceptPartial) fail('Some parts aren’t in this option. Confirm that you want to buy only the parts it includes.');
  const parts = sold.reduce((s, { l, p }) => s + l.qtyRequested * p.sellUnitKrw!, 0);
  if (!sold.length || parts !== opt!.partsKrw || parts + opt!.shippingKrw! !== opt!.totalKrw) fail('Quote totals don’t add up — ask for a new quote.');
  return db.transaction(async (tx) => {
    const [o] = await tx.insert(customerOrders).values({ orderNo: orderNo(), buyerId: userId, quoteId, partsKrw: parts, shippingKrw: opt!.shippingKrw!, totalKrw: opt!.totalKrw!, termsVersion: TERMS, seller: SELLER,
      shipName: ship.name, shipPhone: ship.phone, shipAddress: ship.address, optionKey: opt!.key, leadDays: opt!.leadDays }).onConflictDoNothing().returning();
    if (!o) { const [again] = await tx.select().from(customerOrders).where(eq(customerOrders.quoteId, quoteId)); return again!.id; }
    await tx.insert(orderLines).values(sold.map(({ l, p }) => ({ orderId: o.id, part: l.part, color: l.color, condition: p.condition, qty: l.qtyRequested, unitKrw: p.sellUnitKrw! })));
    for (const l of lines) {
      if (l.status === 'blocked') continue;
      const p = picked.find((x) => x.quoteLineId === l.id);
      await tx.update(quoteLines).set(p?.sellUnitKrw ? { qtyOffered: l.qtyRequested, sellUnitKrw: p.sellUnitKrw, condition: p.condition, status: 'ok' } : { qtyOffered: 0, sellUnitKrw: null, status: 'unavailable' }).where(eq(quoteLines.id, l.id));
    }
    await tx.update(purchaseQuotes).set({ partsKrw: parts, shippingKrw: opt!.shippingKrw, totalKrw: opt!.totalKrw, costKrw: opt!.costKrw }).where(eq(purchaseQuotes.id, quoteId));
    const pay = paymentProvider();
    await tx.insert(payments).values({ orderId: o.id, provider: pay.name, providerKey: pay.newKey(), idempotencyKey: `order:${o.id}:1`, amountKrw: o.totalKrw });
    await event(tx, o.id, 'created', userId, null, 'awaiting_payment', { quoteId, partial, option: opt!.key });
    return o.id;
  });
}

/** BrickLink에서 사는 경로의 공급처 (하나만 둔다). 운영자가 BrickLink 상점들에서 직접 주문한다 */
async function bricklinkSupplier(tx: Tx): Promise<string> {
  const [s] = await tx.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.kind, 'bricklink')).limit(1);
  if (s) return s.id;
  const [row] = await tx.insert(suppliers).values({ name: 'BrickLink', kind: 'bricklink', contact: 'bricklink.com', leadDays: 14, note: 'Bought by staff on BrickLink for quote options' }).returning({ id: suppliers.id });
  return row!.id;
}

/** 결제 승인. 금액은 서버의 주문 금액만 쓴다. 이미 승인됐으면 아무것도 하지 않는다 (PRD T06 · T08) */
export async function pay(userId: string, orderId: string, method = 'card'): Promise<void> {
  const [o] = await db.select().from(customerOrders).where(and(eq(customerOrders.id, orderId), eq(customerOrders.buyerId, userId))); if (!o) fail('Order not found.');
  if (o!.state !== 'awaiting_payment') return;
  const [p] = await db.select().from(payments).where(eq(payments.orderId, orderId)); if (!p) fail('No payment for this order.');
  const q = await freshQuote(o!.quoteId);
  if (q?.status === 'expired') fail('The quote expired before payment. Ask for a new quote.');
  const res = await paymentProvider().approve({ providerKey: p!.providerKey!, orderNo: o!.orderNo, amountKrw: o!.totalKrw });
  if (!res.ok) { await db.update(payments).set({ state: 'failed' }).where(eq(payments.id, p!.id)); fail(`Payment failed: ${res.reason}`); }
  await db.transaction(async (tx) => {
    const ev = await tx.insert(paymentEvents).values({ providerEventId: `${p!.providerKey}:approved`, orderId, kind: 'approved', payload: { amountKrw: o!.totalKrw, method }, occurredAt: res.approvedAt, processedAt: new Date() }).onConflictDoNothing().returning();
    if (!ev.length) return; // 같은 승인을 두 번 처리하지 않는다
    await tx.update(payments).set({ state: 'approved', approvedAt: res.approvedAt }).where(eq(payments.id, p!.id));
    await tx.update(customerOrders).set({ paidAt: res.approvedAt }).where(eq(customerOrders.id, orderId));
    await tx.update(purchaseQuotes).set({ status: 'converted' }).where(eq(purchaseQuotes.id, o!.quoteId));
    await setState(tx, orderId, 'paid', 'paid', userId, { amountKrw: o!.totalKrw, provider: p!.provider });
  });
}

async function refund(tx: Tx, orderId: string, amountKrw: number, reason: string, key: string, lines: { orderLineId: string; qty: number }[], actorId: string | null) {
  if (amountKrw <= 0) return;
  const [p] = await tx.select().from(payments).where(and(eq(payments.orderId, orderId), eq(payments.state, 'approved')));
  if (!p) fail('No approved payment to refund.');
  const [r] = await tx.insert(refunds).values({ orderId, paymentId: p!.id, amountKrw, reason, lines, idempotencyKey: key }).onConflictDoNothing().returning();
  if (!r) return; // 이미 처리한 환불 (PRD T12)
  const res = await paymentProvider().refund({ providerKey: p!.providerKey!, amountKrw, idempotencyKey: key });
  await tx.update(refunds).set(res.ok ? { state: 'done', providerRefundId: res.refundId } : { state: 'failed' }).where(eq(refunds.id, r.id));
  await event(tx, orderId, res.ok ? 'refunded' : 'refund_failed', actorId, null, null, { amountKrw, reason });
}

/** 구매자 취소: 결제 전이면 바로, 발주 전이면 전액 환불, 그 뒤면 운영 검토로 */
export async function cancelOrder(userId: string, orderId: string, reason: string): Promise<'cancelled' | 'requested'> {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(customerOrders).where(and(eq(customerOrders.id, orderId), eq(customerOrders.buyerId, userId))).for('update'); if (!o) fail('Order not found.');
    if (o!.state === 'awaiting_payment') { await setState(tx, orderId, 'cancelled', 'cancelled', userId, { reason }); return 'cancelled' as const; }
    const placed = await tx.select({ id: procurementOrders.id }).from(procurementOrders).where(and(eq(procurementOrders.orderId, orderId), ne(procurementOrders.status, 'draft')));
    if (o!.state === 'paid' || (o!.state === 'procuring' && !placed.length)) {
      const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
      for (const l of lines) await tx.update(orderLines).set({ qtyCancelled: l.qty }).where(eq(orderLines.id, l.id));
      await tx.update(procurementOrders).set({ status: 'cancelled' }).where(eq(procurementOrders.orderId, orderId));
      await refund(tx, orderId, o!.totalKrw, `Cancelled by buyer: ${reason}`, `refund:${orderId}:cancel`, lines.map((l) => ({ orderLineId: l.id, qty: l.qty })), userId);
      await setState(tx, orderId, 'cancelled', 'cancelled', userId, { reason });
      return 'cancelled' as const;
    }
    if (['cancelled', 'completed', 'delivered'].includes(o!.state)) fail('This order can’t be cancelled here — contact support for returns.');
    await event(tx, orderId, 'cancel_requested', userId, null, null, { reason });
    return 'requested' as const;
  });
}

// ── 조달 (운영자)
/** 견적 배분대로 공급처별 발주서를 만든다. 다시 눌러도 공급처마다 한 번 (PRD T20) */
export async function createProcurement(staffId: string, orderId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(customerOrders).where(eq(customerOrders.id, orderId)).for('update'); if (!o) fail('Order not found.');
    if (o!.state !== 'paid') fail('Only paid orders can be sent to suppliers.');
    if (await paymentOnHold(tx, orderId)) fail('The payment amount doesn’t match the order. Resolve it in Ops → Payments first.');
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
    const bySupplier = new Map<string, { orderLineId: string; sku: string; qty: number; unit: number }[]>();
    if (o!.optionKey) {
      // 제안 견적: BrickLink 발주 하나. 매입 단가는 장바구니 금액을 나눈 값, SKU는 BrickLink 부품 번호
      const [opt] = await tx.select().from(quoteOptions).where(and(eq(quoteOptions.quoteId, o!.quoteId), eq(quoteOptions.key, o!.optionKey)));
      const picked = await tx.select({ p: quoteOptionLines, l: quoteLines }).from(quoteOptionLines).innerJoin(quoteLines, eq(quoteLines.id, quoteOptionLines.quoteLineId)).where(eq(quoteOptionLines.optionId, opt!.id));
      const cat = await catalog(); const sid = await bricklinkSupplier(tx);
      bySupplier.set(sid, picked.flatMap(({ p, l }) => { const ol = lines.find((x) => x.part === l.part && x.color === l.color && x.condition === p.condition); return ol ? [{ orderLineId: ol.id, sku: toBrickLink(cat, l.part, l.color).itemId, qty: ol.qty, unit: p.unitCostKrw ?? 0 }] : []; }));
    }
    const allocs = o!.optionKey ? [] : await tx.select({ a: quoteAllocations, l: quoteLines }).from(quoteAllocations).innerJoin(quoteLines, eq(quoteLines.id, quoteAllocations.quoteLineId)).where(eq(quoteLines.quoteId, o!.quoteId));
    for (const { a, l } of allocs) {
      const ol = lines.find((x) => x.part === l.part && x.color === l.color && x.condition === l.condition); if (!ol) continue;
      bySupplier.set(a.supplierId, [...(bySupplier.get(a.supplierId) ?? []), { orderLineId: ol.id, sku: a.supplierSku, qty: a.qty, unit: a.unitCostKrw }]);
    }
    let n = 0;
    for (const [supplierId, ls] of bySupplier) {
      const [po] = await tx.insert(procurementOrders).values({ orderId, supplierId, costKrw: ls.reduce((s, x) => s + x.qty * x.unit, 0) }).onConflictDoNothing().returning();
      if (!po) continue; n++;
      await tx.insert(procurementLines).values(ls.map((x) => ({ procurementOrderId: po.id, orderLineId: x.orderLineId, supplierSku: x.sku, qty: x.qty, unitCostKrw: x.unit })));
    }
    await setState(tx, orderId, 'procuring', 'procurement_created', staffId, { purchaseOrders: n });
    return n;
  });
}

async function poOf(tx: Tx, poId: string) { const [po] = await tx.select().from(procurementOrders).where(eq(procurementOrders.id, poId)).for('update'); if (!po) fail('Purchase order not found.'); return po!; }

export async function placePO(staffId: string, poId: string, supplierRef: string) {
  await db.transaction(async (tx) => {
    const po = await poOf(tx, poId); if (po.status !== 'draft') fail('Already placed.');
    await tx.update(procurementOrders).set({ status: 'placed', supplierRef: supplierRef || null, placedAt: new Date() }).where(eq(procurementOrders.id, poId));
    await event(tx, po.orderId, 'po_placed', staffId, null, null, { poId, supplierRef });
  });
}

export async function answerPO(staffId: string, poId: string, accepted: boolean, note: string) {
  await db.transaction(async (tx) => {
    const po = await poOf(tx, poId); if (po.status !== 'placed') fail('Place the order with the supplier first.');
    await tx.update(procurementOrders).set({ status: accepted ? 'acknowledged' : 'rejected' }).where(eq(procurementOrders.id, poId));
    if (accepted) await event(tx, po.orderId, 'po_acknowledged', staffId, null, null, { poId, note });
    else await setState(tx, po.orderId, 'procurement_exception', 'po_rejected', staffId, { poId, note });
  });
}

/** 입고 검수: 검수를 통과한 수량만 receivedQty. 모든 발주가 들어오면 다 찼는지 보고 포장 또는 결품 예외로 (PRD T09 · T18) */
export async function inspectPO(staffId: string, poId: string, results: { lineId: string; received: number; defect: number }[]) {
  await db.transaction(async (tx) => {
    const po = await poOf(tx, poId); if (!['acknowledged', 'placed'].includes(po.status)) fail('This purchase order isn’t waiting for delivery.');
    const lines = await tx.select().from(procurementLines).where(eq(procurementLines.procurementOrderId, poId));
    for (const l of lines) {
      const r = results.find((x) => x.lineId === l.id); const received = Math.max(0, Math.min(l.qty, Math.floor(r?.received ?? 0))); const defect = Math.max(0, Math.floor(r?.defect ?? 0));
      await tx.update(procurementLines).set({ receivedQty: received, defectQty: defect, inspected: true }).where(eq(procurementLines.id, l.id));
    }
    await tx.update(procurementOrders).set({ status: 'received' }).where(eq(procurementOrders.id, poId));
    const short = lines.reduce((s, l) => s + (l.qty - Math.min(l.qty, Math.floor(results.find((x) => x.lineId === l.id)?.received ?? 0))), 0);
    await event(tx, po.orderId, 'po_received', staffId, null, null, { poId, shortQty: short });
    const open = await tx.select({ id: procurementOrders.id }).from(procurementOrders).where(and(eq(procurementOrders.orderId, po.orderId), inArray(procurementOrders.status, ['draft', 'placed', 'acknowledged'])));
    if (open.length) return;
    const gap = await shortfall(tx, po.orderId);
    await setState(tx, po.orderId, gap.some((g) => g.missing > 0) ? 'procurement_exception' : 'packing', gap.some((g) => g.missing > 0) ? 'shortfall' : 'inspected', staffId, { missing: gap.filter((g) => g.missing).map((g) => ({ orderLineId: g.lineId, qty: g.missing })) });
  });
}

/** 줄마다 아직 검수를 통과하지 못한(그리고 취소되지 않은) 수량 */
async function shortfall(tx: Tx | typeof db, orderId: string) {
  const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
  const rec = await tx.select({ id: procurementLines.orderLineId, n: sql<number>`sum(${procurementLines.receivedQty})::int` }).from(procurementLines)
    .innerJoin(procurementOrders, eq(procurementOrders.id, procurementLines.procurementOrderId)).where(and(eq(procurementOrders.orderId, orderId), ne(procurementOrders.status, 'cancelled'))).groupBy(procurementLines.orderLineId);
  const got = new Map(rec.map((r) => [r.id, r.n]));
  return lines.map((l) => ({ lineId: l.id, unitKrw: l.unitKrw, missing: Math.max(0, l.qty - l.qtyCancelled - (got.get(l.id) ?? 0)) }));
}

/** 결품 처리: 채우지 못한 수량을 취소하고 그만큼 환불. 남은 게 있으면 포장으로, 없으면 주문 취소 (PRD §10.4) */
export async function cancelShortfall(staffId: string, orderId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(customerOrders).where(eq(customerOrders.id, orderId)).for('update'); if (!o) fail('Order not found.');
    if (o!.state !== 'procurement_exception') fail('This order has no shortfall to settle.');
    // 아직 다른 발주로 오고 있는 수량은 결품이 아니다
    const gap = (await unfilled(tx, orderId)).filter((g) => g.missing > 0).map((g) => ({ lineId: g.line.id, unitKrw: g.line.unitKrw, missing: g.missing }));
    if (!gap.length) fail('Nothing is missing.');
    for (const g of gap) await tx.update(orderLines).set({ qtyCancelled: sql`${orderLines.qtyCancelled} + ${g.missing}` }).where(eq(orderLines.id, g.lineId));
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
    const nothingLeft = lines.every((l) => l.qtyCancelled >= l.qty);
    const amount = gap.reduce((s, g) => s + g.missing * g.unitKrw, 0) + (nothingLeft ? o!.shippingKrw : 0);
    const n = (await tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.orderId, orderId))).length + 1;
    await refund(tx, orderId, amount, 'Parts we couldn’t supply', `refund:${orderId}:short:${n}`, gap.map((g) => ({ orderLineId: g.lineId, qty: g.missing })), staffId);
    const open = await tx.select({ id: procurementOrders.id }).from(procurementOrders).where(and(eq(procurementOrders.orderId, orderId), inArray(procurementOrders.status, ['draft', 'placed', 'acknowledged'])));
    await setState(tx, orderId, nothingLeft ? 'cancelled' : open.length ? 'procuring' : 'packing', 'shortfall_cancelled', staffId, { amountKrw: amount, missing: gap.map((g) => ({ orderLineId: g.lineId, qty: g.missing })) });
    return amount;
  });
}

// ── 배송 (운영자)
/** 검수를 통과했지만 아직 보내지 않은 수량을 한 상자로 보낸다 */
export async function ship(staffId: string, orderId: string, carrier: string, trackingNo: string) {
  await db.transaction(async (tx) => {
    const [o] = await tx.select().from(customerOrders).where(eq(customerOrders.id, orderId)).for('update'); if (!o) fail('Order not found.');
    if (o!.state !== 'packing') fail('Only inspected orders can ship.');
    const rec = await tx.select({ id: procurementLines.orderLineId, n: sql<number>`sum(${procurementLines.receivedQty})::int` }).from(procurementLines)
      .innerJoin(procurementOrders, eq(procurementOrders.id, procurementLines.procurementOrderId)).where(eq(procurementOrders.orderId, orderId)).groupBy(procurementLines.orderLineId);
    const sent = await tx.select({ id: shipmentLines.orderLineId, n: sql<number>`sum(${shipmentLines.qty})::int` }).from(shipmentLines).innerJoin(shipments, eq(shipments.id, shipmentLines.shipmentId)).where(eq(shipments.orderId, orderId)).groupBy(shipmentLines.orderLineId);
    const sentBy = new Map(sent.map((s) => [s.id, s.n]));
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
    const box = lines.map((l) => ({ orderLineId: l.id, qty: Math.min(rec.find((r) => r.id === l.id)?.n ?? 0, l.qty - l.qtyCancelled) - (sentBy.get(l.id) ?? 0) })).filter((x) => x.qty > 0);
    if (!box.length) fail('Nothing inspected is waiting to ship.');
    const [s] = await tx.insert(shipments).values({ orderId, carrier, trackingNo }).returning();
    await tx.insert(shipmentLines).values(box.map((b) => ({ shipmentId: s!.id, ...b })));
    await setState(tx, orderId, 'shipped', 'shipped', staffId, { carrier, trackingNo, pieces: box.reduce((n, b) => n + b.qty, 0) });
  });
}

export async function markDelivered(staffId: string, shipmentId: string) {
  await db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for('update'); if (!s) fail('Shipment not found.');
    if (s.status === 'delivered') return;
    await tx.update(shipments).set({ status: 'delivered', deliveredAt: new Date() }).where(eq(shipments.id, shipmentId));
    const open = await tx.select({ id: shipments.id }).from(shipments).where(and(eq(shipments.orderId, s.orderId), eq(shipments.status, 'shipped')));
    if (!open.length) await setState(tx, s.orderId, 'delivered', 'delivered', staffId, { shipmentId });
    else await event(tx, s.orderId, 'box_delivered', staffId, null, null, { shipmentId });
  });
}

/** 받은 부품을 내 부품에: 배달된 수량 중 아직 더하지 않은 것만 (PRD T15 — 두 번 눌러도 한 번) */
export async function addDeliveredToParts(userId: string, orderId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(customerOrders).where(and(eq(customerOrders.id, orderId), eq(customerOrders.buyerId, userId))).for('update'); if (!o) fail('Order not found.');
    const got = await tx.select({ id: shipmentLines.orderLineId, n: sql<number>`sum(${shipmentLines.qty})::int` }).from(shipmentLines).innerJoin(shipments, eq(shipments.id, shipmentLines.shipmentId))
      .where(and(eq(shipments.orderId, orderId), eq(shipments.status, 'delivered'))).groupBy(shipmentLines.orderLineId);
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
    let added = 0;
    for (const l of lines) {
      const add = (got.find((g) => g.id === l.id)?.n ?? 0) - l.qtyAddedToParts; if (add <= 0) continue;
      await tx.insert(inventoryItems).values({ userId, part: l.part, color: l.color, condition: l.condition, qty: add, source: 'order', sourceRef: o!.orderNo })
        .onConflictDoUpdate({ target: [inventoryItems.userId, inventoryItems.part, inventoryItems.color, inventoryItems.condition], set: { qty: sql`${inventoryItems.qty} + excluded.qty`, updatedAt: new Date() } });
      await tx.update(orderLines).set({ qtyAddedToParts: l.qtyAddedToParts + add }).where(eq(orderLines.id, l.id)); added += add;
    }
    if (!added) return 0;
    const done = (await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId))).every((l) => l.qtyAddedToParts >= l.qty - l.qtyCancelled);
    if (done && o!.state === 'delivered') await setState(tx, orderId, 'completed', 'added_to_parts', userId, { pieces: added });
    else await event(tx, orderId, 'added_to_parts', userId, null, null, { pieces: added });
    return added;
  });
}

export const MAX_OFFER_LINES = 20_000;
// ── 공급 제안 가져오기 (운영자) — CSV: sku,part,color,condition,qty,cost_krw,lead_days,valid_hours
export async function importOffers(supplierId: string, csv: string): Promise<{ saved: number; errors: string[] }> {
  const cat = await catalog(); const rows = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (rows.length > MAX_OFFER_LINES + 1) fail(`Up to ${MAX_OFFER_LINES.toLocaleString('en')} lines per file — split it and import each part.`);
  const head = rows.shift()?.toLowerCase().split(',').map((h) => h.trim()) ?? [];
  const need = ['sku', 'part', 'color', 'condition', 'qty', 'cost_krw', 'lead_days', 'valid_hours'];
  if (need.some((h) => !head.includes(h))) fail(`Expected columns: ${need.join(', ')}`);
  const at = (c: string[], h: string) => (c[head.indexOf(h)] ?? '').trim();
  const errors: string[] = []; const ok: (typeof supplierOffers.$inferInsert)[] = [];
  rows.forEach((r, i) => {
    if (/^[=+\-@]/.test(r)) { errors.push(`line ${i + 2}: starts with a formula character`); return; }
    const c = r.split(','); const part = at(c, 'part').toLowerCase(); const color = Number(at(c, 'color')); const cond = at(c, 'condition').toLowerCase();
    const qty = Number(at(c, 'qty')); const cost = Number(at(c, 'cost_krw')); const lead = Number(at(c, 'lead_days')); const hours = Number(at(c, 'valid_hours'));
    if (!partInfo(cat, part).known) return void errors.push(`line ${i + 2}: unknown part ${part}`);
    if (!cat.colors[String(color)] || color === 16) return void errors.push(`line ${i + 2}: unknown colour ${at(c, 'color')}`);
    if (cond !== 'new' && cond !== 'used') return void errors.push(`line ${i + 2}: condition must be new or used`);
    if (![qty, cost, lead, hours].every((n) => Number.isInteger(n) && n >= 0) || hours === 0) return void errors.push(`line ${i + 2}: qty, cost_krw, lead_days and valid_hours must be whole numbers`);
    ok.push({ supplierId, supplierSku: at(c, 'sku') || `${part}-${color}`, part, color, condition: cond, qtyAvailable: qty, costKrw: cost, leadDays: lead, certainty: 'confirmed', checkedAt: new Date(), validUntil: new Date(Date.now() + hours * 3600_000) });
  });
  for (let i = 0; i < ok.length; i += 500) await db.insert(supplierOffers).values(ok.slice(i, i + 500)).onConflictDoUpdate({ target: [supplierOffers.supplierId, supplierOffers.supplierSku, supplierOffers.part, supplierOffers.color, supplierOffers.condition],
    set: { qtyAvailable: sql`excluded.qty_available`, costKrw: sql`excluded.cost_krw`, leadDays: sql`excluded.lead_days`, certainty: sql`excluded.certainty`, checkedAt: sql`excluded.checked_at`, validUntil: sql`excluded.valid_until` } });
  return { saved: ok.length, errors };
}

// ── 견적 철회 (구매자) — 확인 중이거나 확정된 견적만. 주문한 견적은 철회할 수 없다
export async function withdrawQuote(userId: string, quoteId: string): Promise<void> {
  const [q] = await db.update(purchaseQuotes).set({ status: 'withdrawn' }).where(and(eq(purchaseQuotes.id, quoteId), eq(purchaseQuotes.userId, userId), inArray(purchaseQuotes.status, ['reviewing', 'firm']))).returning({ id: purchaseQuotes.id });
  if (!q) fail('This quote can’t be withdrawn.');
}

// ── 결품 재발주 (운영자): 모자란 수량을 이 주문에 아직 쓰지 않은 공급처의 확정 제안으로 다시 발주한다
/** 줄마다 아직 채워지지 않았고 열린 발주에도 걸려 있지 않은 수량 */
async function unfilled(tx: Tx, orderId: string) {
  const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
  const rows = await tx.select({ id: procurementLines.orderLineId, status: procurementOrders.status, qty: procurementLines.qty, received: procurementLines.receivedQty })
    .from(procurementLines).innerJoin(procurementOrders, eq(procurementOrders.id, procurementLines.procurementOrderId)).where(eq(procurementOrders.orderId, orderId));
  return lines.map((l) => {
    const mine = rows.filter((r) => r.id === l.id);
    const covered = mine.reduce((n, r) => n + (['draft', 'placed', 'acknowledged'].includes(r.status) ? r.qty : r.status === 'cancelled' ? 0 : r.received), 0);
    return { line: l, missing: Math.max(0, l.qty - l.qtyCancelled - covered) };
  });
}

export async function reorderShortfall(staffId: string, orderId: string): Promise<{ purchaseOrders: number; pieces: number; left: number }> {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(customerOrders).where(eq(customerOrders.id, orderId)).for('update'); if (!o) fail('Order not found.');
    if (o!.state !== 'procurement_exception') fail('This order has no shortfall to re-order.');
    const gap = (await unfilled(tx, orderId)).filter((g) => g.missing > 0);
    if (!gap.length) fail('Nothing is missing.');
    const used = new Set((await tx.select({ s: procurementOrders.supplierId }).from(procurementOrders).where(eq(procurementOrders.orderId, orderId))).map((r) => r.s));
    const { offers, inbound } = await liveOffers();
    const plan = allocate(gap.map((g) => ({ key: g.line.id, part: g.line.part, color: g.line.color, condition: g.line.condition === 'used' ? 'any' as const : 'new' as const, qty: g.missing })), offers.filter((x) => !used.has(x.supplierId)), inbound);
    if (!plan.allocations.length) fail('No other supplier has these parts right now — refund them instead.');
    let n = 0;
    for (const supplierId of plan.suppliers) {
      const ls = plan.allocations.filter((a) => a.supplierId === supplierId);
      const [po] = await tx.insert(procurementOrders).values({ orderId, supplierId, costKrw: ls.reduce((s, x) => s + x.qty * x.unitCostKrw, 0) }).returning();
      await tx.insert(procurementLines).values(ls.map((x) => ({ procurementOrderId: po!.id, orderLineId: x.key, supplierSku: x.sku, qty: x.qty, unitCostKrw: x.unitCostKrw })));
      n++;
    }
    const pieces = plan.allocations.reduce((s, a) => s + a.qty, 0);
    const left = Object.values(plan.unfilled).reduce((s, q) => s + q, 0);
    await setState(tx, orderId, 'procuring', 'reordered', staffId, { purchaseOrders: n, pieces, left });
    return { purchaseOrders: n, pieces, left };
  });
}

// ── 공급업체 (운영자)
export async function addSupplier(input: { name: string; contact: string; leadDays: number; inboundShippingKrw: number; minOrderKrw: number; note: string }): Promise<string> {
  const name = input.name.trim().slice(0, 80); if (!name) fail('Give the supplier a name.');
  if (![input.leadDays, input.inboundShippingKrw, input.minOrderKrw].every((n) => Number.isInteger(n) && n >= 0)) fail('Lead time and amounts must be whole numbers.');
  const [taken] = await db.select({ id: suppliers.id }).from(suppliers).where(sql`lower(${suppliers.name}) = ${name.toLowerCase()}`);
  if (taken) fail('A supplier with this name already exists.');
  const [row] = await db.insert(suppliers).values({ name, contact: input.contact.trim().slice(0, 120), leadDays: input.leadDays, inboundShippingKrw: input.inboundShippingKrw, minOrderKrw: input.minOrderKrw, note: input.note.trim().slice(0, 300) }).returning({ id: suppliers.id });
  return row!.id;
}
/** 멈춘 공급업체의 제안은 견적에 쓰지 않는다 (liveOffers) */
export async function setSupplierStatus(supplierId: string, status: 'active' | 'suspended'): Promise<void> {
  const [row] = await db.update(suppliers).set({ status }).where(eq(suppliers.id, supplierId)).returning({ id: suppliers.id }); if (!row) fail('Supplier not found.');
}

// ── 결제 대사 (운영자): 결제사가 알려준 금액과 주문 금액이 다르면 확인하기 전까지 발주하지 않는다
/** 맞지 않는 결제가 있고 아직 확인하지 않았으면 그 금액 차이 */
export async function paymentOnHold(tx: Tx | typeof db, orderId: string): Promise<{ providerKrw: number; orderKrw: number } | null> {
  const [o] = await tx.select({ total: customerOrders.totalKrw }).from(customerOrders).where(eq(customerOrders.id, orderId)); if (!o) return null;
  const [e] = await tx.select({ payload: paymentEvents.payload }).from(paymentEvents).where(and(eq(paymentEvents.orderId, orderId), eq(paymentEvents.kind, 'approved')));
  const reported = Number(e?.payload.amountKrw);
  if (!e || !Number.isFinite(reported) || reported === o.total) return null;
  const [checked] = await tx.select({ id: orderEvents.id }).from(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, 'payment_checked')));
  return checked ? null : { providerKrw: reported, orderKrw: o.total };
}

/** 확인 끝: 결제사보다 더 받았으면 차액을 돌려주고, 메모와 함께 기록한다 */
export async function resolvePayment(staffId: string, orderId: string, note: string, refundDifference: boolean): Promise<number> {
  return db.transaction(async (tx) => {
    const hold = await paymentOnHold(tx, orderId); if (!hold) fail('This payment already matches.');
    let refunded = 0;
    if (refundDifference) {
      if (hold!.providerKrw <= hold!.orderKrw) fail('The provider charged less than the order — there’s nothing to refund.');
      refunded = hold!.providerKrw - hold!.orderKrw;
      await refund(tx, orderId, refunded, 'Payment amount differed from the order', `refund:${orderId}:payment-diff`, [], staffId);
    }
    await event(tx, orderId, 'payment_checked', staffId, null, null, { providerKrw: hold!.providerKrw, orderKrw: hold!.orderKrw, refundedKrw: refunded, note: note.slice(0, 300) });
    return refunded;
  });
}

/** 실패한 환불을 같은 멱등 키로 다시 요청한다 (결제사가 같은 환불을 두 번 하지 않는다) */
export async function retryRefund(staffId: string, refundId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).for('update'); if (!r) fail('Refund not found.');
    if (r!.state === 'done') return;
    const [p] = await tx.select().from(payments).where(eq(payments.id, r!.paymentId));
    const res = await paymentProvider().refund({ providerKey: p!.providerKey!, amountKrw: r!.amountKrw, idempotencyKey: r!.idempotencyKey });
    await tx.update(refunds).set(res.ok ? { state: 'done', providerRefundId: res.refundId } : { state: 'failed' }).where(eq(refunds.id, r!.id));
    await event(tx, r!.orderId, res.ok ? 'refunded' : 'refund_failed', staffId, null, null, { amountKrw: r!.amountKrw, reason: r!.reason, retry: true });
    if (!res.ok) fail(`The provider refused the refund: ${res.reason}`);
  });
}
