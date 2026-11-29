// 부품 직접판매 — 구매자 · 운영자 액션. 서비스(lib/commerce/service)가 규칙을 지키고, 여기서는 권한 확인과 화면 갱신만
import { eq } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { redirect } from '@api/request';
import { projects, wantedLines, wantedLists } from '@lefa/db';
import { getViewer, requireStaff } from '@api/lib/auth';
import { db } from '@api/lib/db';
import * as svc from '@api/lib/commerce/service';
import * as opts from '@api/lib/commerce/quote-options';
import { lastShipping } from '@api/lib/commerce/queries';
import { OPTION_KEYS } from '@api/lib/commerce/options';
import { buildThis } from '@api/lib/queries/parts';
import { revisionAccess } from '@api/lib/queries/revisions';

export type CommerceState = { ok?: boolean; error?: string; message?: string } | undefined;
const str = (f: FormData, k: string, n = 500) => String(f.get(k) ?? '').trim().slice(0, n);
async function run(fn: () => Promise<string | void>, paths: string[]): Promise<CommerceState> {
  try { const m = await fn(); for (const p of paths) revalidatePath(p); return { ok: true, message: m || undefined }; }
  catch (e) { if (e instanceof svc.CommerceError) return { error: e.message }; throw e; }
}
const me = async () => { const v = await getViewer(); if (!v) throw new svc.CommerceError('Log in first.'); return v; };

/** Build this → 모자란 부품으로 Wanted List를 만들고 LEFA 견적 화면으로 */
export async function getPartsForProject(projectId: string, revisionId: string): Promise<CommerceState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const acc = await revisionAccess(v.id, revisionId); if (!acc?.canParts || acc.projectId !== projectId) return { error: 'The parts list isn’t shared.' };
  const b = await buildThis(v.id, revisionId); if (!b) return { error: 'The parts list isn’t ready.' };
  const missing = [...b.rows.values()].filter((r) => r.missing > 0);
  if (!missing.length) return { ok: true, message: 'You already have every part.' };
  const [p] = await db.select({ title: projects.title }).from(projects).where(eq(projects.id, projectId));
  const [list] = await db.insert(wantedLists).values({ ownerId: v.id, name: `${p?.title ?? 'Project'} — missing parts (v${acc.number})`, projectId, revisionId }).returning();
  await db.insert(wantedLines).values(missing.map((r) => ({ listId: list!.id, part: r.part, color: r.color, qty: r.missing })));
  redirect(`/get-parts/${list!.id}`);
}

export async function requestQuote(listId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => { const v = await me(); await svc.requestQuote(v.id, listId, { conditionPref: form.get('condition') === 'any' ? 'any' : 'new', allowPartial: form.get('partial') === 'yes', note: str(form, 'note') }); return 'Quote requested — we’ll check stock with our suppliers.'; }, [`/get-parts/${listId}`]);
}

export async function checkout(quoteId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  let id = '';
  const r = await run(async () => {
    const v = await me();
    // 받는 곳: "지난 주문 주소로"를 골랐으면 그 주문의 것을 이 주문에 복사한다 (서버가 다시 읽는다), 아니면 적은 칸
    let ship = { name: str(form, 'name', 60), phone: str(form, 'phone', 30), address: str(form, 'address', 300) };
    if (form.get('shipTo') === 'last') {
      const last = await lastShipping(v.id);
      if (!last) throw new svc.CommerceError('There’s no earlier order to copy the address from. Enter one.');
      ship = { name: last.name, phone: last.phone, address: last.address };
    }
    if (!ship.name || !ship.phone || !ship.address) throw new svc.CommerceError('Fill in the name, phone and address.');
    if (form.get('terms') !== 'on') throw new svc.CommerceError('Agree to the sale terms to continue.');
    id = await svc.checkout(v.id, quoteId, ship, form.get('acceptPartial') === 'on', str(form, 'option', 10) || undefined);
  }, []);
  if (r?.error) return r;
  // 결제창 자리 (지금은 sandbox): 주문을 만들고 바로 결제한다. 실패하면 주문 화면에서 다시 낸다
  const method = ['card', 'toss', 'kakao', 'naver'].includes(String(form.get('method'))) ? String(form.get('method')) : 'card';
  const paid = await run(async () => { const v = await me(); await svc.pay(v.id, id, method); }, []);
  redirect(paid?.error ? `/orders/${id}?pay=1` : `/orders/${id}`);
}

export async function withdrawQuote(quoteId: string, listId: string): Promise<CommerceState> {
  return run(async () => { const v = await me(); await svc.withdrawQuote(v.id, quoteId); return 'Quote request withdrawn.'; }, [`/get-parts/${listId}`]);
}

export async function payOrder(orderId: string): Promise<CommerceState> { return run(async () => { const v = await me(); await svc.pay(v.id, orderId); return 'Paid — we’re ordering your parts.'; }, [`/orders/${orderId}`, '/orders']); }
export async function cancelOrder(orderId: string, reason: string): Promise<CommerceState> {
  return run(async () => { const v = await me(); const r = await svc.cancelOrder(v.id, orderId, reason || 'Changed my mind'); return r === 'cancelled' ? 'Order cancelled.' : 'Cancellation requested — we’ll get back to you.'; }, [`/orders/${orderId}`, '/orders']);
}
export async function addToParts(orderId: string): Promise<CommerceState> {
  return run(async () => { const v = await me(); const n = await svc.addDeliveredToParts(v.id, orderId); return n ? `Added ${n.toLocaleString('en')} pieces to My parts.` : 'Everything delivered is already in My parts.'; }, [`/orders/${orderId}`, '/library']);
}

// ── 운영 (staff)
export async function approveQuote(quoteId: string, _: CommerceState, form: FormData): Promise<CommerceState> { return run(async () => { const s = await requireStaff(); await svc.approveQuote(s.id, quoteId, str(form, 'note')); return 'Quote sent to the buyer.'; }, [`/ops/quotes/${quoteId}`, '/ops/quotes']); }
/** 견적 제안 저장 · 보내기 (intent=send). 금액 칸은 숫자만 읽는다 (₩ · 쉼표 허용) */
export async function saveQuoteOptions(quoteId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => {
    const s = await requireStaff(); const send = form.get('intent') === 'send';
    const num = (k: string) => { const t = str(form, k, 20).replace(/[₩,\s]/g, ''); return t === '' ? 0 : /^\d+$/.test(t) ? Number(t) : NaN; };
    const options = OPTION_KEYS.map((key) => ({ key, included: form.get(`inc_${key}`) === 'on', cartKrw: num(`cart_${key}`), inboundKrw: num(`in_${key}`), leadDays: num(`days_${key}`) }));
    const cells = [...form.keys()].filter((k) => k.startsWith('c_')).map((k) => { const [, key, lineId] = k.split('_'); const v = String(form.get(k)); return { key: key as (typeof OPTION_KEYS)[number], lineId: lineId!, cond: (v === 'new' || v === 'used' ? v : 'none') as 'new' | 'used' | 'none' }; }).filter((c) => OPTION_KEYS.includes(c.key));
    await opts.saveOptions(s.id, quoteId, { options, cells, note: str(form, 'note') }, send);
    return send ? 'Options sent to the buyer.' : 'Saved — prices recalculated.';
  }, [`/ops/quotes/${quoteId}`, '/ops/quotes']);
}
export async function refreshMarketPrices(quoteId: string): Promise<CommerceState> {
  return run(async () => { await requireStaff(); const r = await opts.refreshMarketPrices(quoteId); return `Market prices: ${r.fetched} read${r.failed ? `, ${r.failed} failed` : ''}${r.skipped ? `, ${r.skipped} up to date or not on BrickLink` : ''}.`; }, [`/ops/quotes/${quoteId}`]);
}
export async function rejectQuote(quoteId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => { const s = await requireStaff(); const note = str(form, 'note'); if (!note) throw new svc.CommerceError('Tell the buyer why.'); await svc.rejectQuote(s.id, quoteId, note); return 'Quote rejected.'; }, [`/ops/quotes/${quoteId}`, '/ops/quotes']);
}
export async function createProcurement(orderId: string): Promise<CommerceState> { return run(async () => { const s = await requireStaff(); const n = await svc.createProcurement(s.id, orderId); return `${n} purchase order${n === 1 ? '' : 's'} drafted.`; }, [`/ops/orders/${orderId}`]); }
export async function placePO(orderId: string, poId: string, _: CommerceState, form: FormData): Promise<CommerceState> { return run(async () => { const s = await requireStaff(); await svc.placePO(s.id, poId, str(form, 'ref', 80)); }, [`/ops/orders/${orderId}`]); }
export async function answerPO(orderId: string, poId: string, accepted: boolean): Promise<CommerceState> { return run(async () => { const s = await requireStaff(); await svc.answerPO(s.id, poId, accepted, ''); }, [`/ops/orders/${orderId}`]); }
export async function inspectPO(orderId: string, poId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => {
    const s = await requireStaff(); const ids = form.getAll('line').map(String);
    await svc.inspectPO(s.id, poId, ids.map((id) => ({ lineId: id, received: Number(form.get(`received:${id}`)), defect: Number(form.get(`defect:${id}`) || 0) })));
    return 'Inspection saved.';
  }, [`/ops/orders/${orderId}`]);
}
export async function cancelShortfall(orderId: string): Promise<CommerceState> { return run(async () => { const s = await requireStaff(); const amt = await svc.cancelShortfall(s.id, orderId); return `Refunded ₩${amt.toLocaleString('en')} for parts we couldn’t supply.`; }, [`/ops/orders/${orderId}`]); }
export async function ship(orderId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => { const s = await requireStaff(); const carrier = str(form, 'carrier', 40); const tracking = str(form, 'tracking', 60); if (!tracking) throw new svc.CommerceError('Enter the tracking number.'); await svc.ship(s.id, orderId, carrier || 'CJ Logistics', tracking); return 'Marked as shipped.'; }, [`/ops/orders/${orderId}`]);
}
export async function reorderShortfall(orderId: string): Promise<CommerceState> {
  return run(async () => { const s = await requireStaff(); const r = await svc.reorderShortfall(s.id, orderId); return `Drafted ${r.purchaseOrders} purchase order${r.purchaseOrders === 1 ? '' : 's'} for ${r.pieces} pieces${r.left ? ` — ${r.left} still have no supplier` : ''}.`; }, [`/ops/orders/${orderId}`]);
}
export async function markDelivered(orderId: string, shipmentId: string): Promise<CommerceState> { return run(async () => { const s = await requireStaff(); await svc.markDelivered(s.id, shipmentId); }, [`/ops/orders/${orderId}`]); }
export async function importOffers(supplierId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => {
    await requireStaff(); const f = form.get('file'); const text = f instanceof File && f.size ? await f.text() : str(form, 'text', 2_000_000);
    if (!text) throw new svc.CommerceError('Choose a CSV file or paste it.');
    const r = await svc.importOffers(supplierId, text);
    return `Saved ${r.saved} offers${r.errors.length ? ` — ${r.errors.length} lines skipped (${r.errors.slice(0, 3).join('; ')})` : ''}.`;
  }, ['/ops/suppliers']);
}

export async function addSupplier(_: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => {
    await requireStaff(); const int = (k: string) => Number(str(form, k, 12).replace(/[,₩\s]/g, '') || 0);
    await svc.addSupplier({ name: str(form, 'name', 80), contact: str(form, 'contact', 120), leadDays: int('leadDays'), inboundShippingKrw: int('inbound'), minOrderKrw: int('minOrder'), note: str(form, 'note', 300) });
    return 'Supplier added — import their offers next.';
  }, ['/ops/suppliers']);
}
export async function setSupplierStatus(supplierId: string, status: 'active' | 'suspended'): Promise<CommerceState> {
  return run(async () => { await requireStaff(); await svc.setSupplierStatus(supplierId, status === 'suspended' ? 'suspended' : 'active'); return status === 'suspended' ? 'Supplier paused — their offers aren’t used for quotes.' : 'Supplier active again.'; }, ['/ops/suppliers']);
}

// ── 결제 대사
export async function resolvePayment(orderId: string, _: CommerceState, form: FormData): Promise<CommerceState> {
  return run(async () => {
    const s = await requireStaff(); const refunded = await svc.resolvePayment(s.id, orderId, str(form, 'note', 300), form.get('refund') === 'on');
    return refunded ? `Refunded the ₩${refunded.toLocaleString('en')} difference. The order can go to suppliers.` : 'Marked as checked. The order can go to suppliers.';
  }, ['/ops/payments', `/ops/orders/${orderId}`]);
}
export async function retryRefund(refundId: string): Promise<CommerceState> {
  return run(async () => { const s = await requireStaff(); await svc.retryRefund(s.id, refundId); return 'Refund sent.'; }, ['/ops/payments']);
}
