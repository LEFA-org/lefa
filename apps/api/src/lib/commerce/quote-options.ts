// 견적 제안 (운영자): BrickLink에서 제안마다 장바구니를 맞춰 보고 금액을 넣는다 → 줄 가격을 매겨 구매자에게 보낸다
import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import { marketPrices, notifications, purchaseQuotes, quoteLines, quoteOptionLines, quoteOptions, supplierOffers } from '@lefa/db';
import { bricklinkConfigured, priceGuide } from '../bricklink';
import { db } from '../db';
import { catalog } from '../parts/catalog';
import { toBrickLink } from '../parts/lookup';
import { OPTION_DEFAULT_DAYS, OPTION_KEYS, priceOption, type OptionKey } from './options';
import { PRICING } from './pricing';
import { CommerceError, quoteRef } from './service';

function fail(m: string): never { throw new CommerceError(m); }
type Cond = 'new' | 'used';
export type OptionInput = { key: OptionKey; included: boolean; cartKrw: number; inboundKrw: number; leadDays: number };
export type CellInput = { lineId: string; key: OptionKey; cond: Cond | 'none' };

/** 제안 편집 화면에 쓸 값: 저장한 것이 있으면 그것, 없으면 처음 값 (중고 제안은 구매자가 중고도 괜찮다고 했을 때만 켠다) */
export async function optionsDraft(quoteId: string) {
  const [q] = await db.select().from(purchaseQuotes).where(eq(purchaseQuotes.id, quoteId)); if (!q) fail('Quote not found.');
  const lines = await db.select().from(quoteLines).where(and(eq(quoteLines.quoteId, quoteId), ne(quoteLines.status, 'blocked')));
  const saved = await db.select().from(quoteOptions).where(eq(quoteOptions.quoteId, quoteId));
  const savedLines = saved.length ? await db.select().from(quoteOptionLines).where(inArray(quoteOptionLines.optionId, saved.map((o) => o.id))) : [];
  const options = OPTION_KEYS.map((key) => {
    const o = saved.find((x) => x.key === key);
    const cells = Object.fromEntries(lines.map((l) => {
      if (!o) return [l.id, { cond: (key === 'used' ? 'used' : 'new') as Cond | 'none', sellUnitKrw: null as number | null }];
      const c = savedLines.find((x) => x.optionId === o.id && x.quoteLineId === l.id);
      return [l.id, { cond: (c?.condition ?? 'none') as Cond | 'none', sellUnitKrw: c?.sellUnitKrw ?? null }];
    }));
    return { key, saved: !!o, included: o ? o.included : key !== 'used' || q!.conditionPref === 'any', cartKrw: o?.cartKrw ?? 0, inboundKrw: o?.inboundKrw ?? 0, leadDays: o?.leadDays ?? OPTION_DEFAULT_DAYS[key],
      partsKrw: o?.partsKrw ?? null, totalKrw: o?.totalKrw ?? null, costKrw: o?.costKrw ?? null, cells };
  });
  return { options, lineIds: lines.map((l) => l.id) };
}

/** 한 개당 상대 가격: BrickLink 시세 → 계약 공급처 단가 → 모르면 아는 것들의 가운데 값 (아무것도 모르면 1) */
async function weights(lines: { id: string; part: string; color: number }[]): Promise<(id: string, c: Cond) => number> {
  if (!lines.length) return () => 1;
  const parts = [...new Set(lines.map((l) => l.part))];
  const [mp, offers] = await Promise.all([
    db.select().from(marketPrices).where(inArray(marketPrices.part, parts)),
    db.select({ part: supplierOffers.part, color: supplierOffers.color, condition: supplierOffers.condition, cost: sql<number>`min(${supplierOffers.costKrw})::int` }).from(supplierOffers).where(inArray(supplierOffers.part, parts)).groupBy(supplierOffers.part, supplierOffers.color, supplierOffers.condition),
  ]);
  const known = new Map<string, number>();
  for (const l of lines) for (const c of ['new', 'used'] as const) {
    const m = mp.find((x) => x.part === l.part && x.color === l.color && x.condition === c)?.avgKrw ?? offers.find((x) => x.part === l.part && x.color === l.color && x.condition === c)?.cost;
    if (m && m > 0) known.set(`${l.id}:${c}`, m);
  }
  const vals = [...known.values()].sort((a, b) => a - b); const mid = vals.length ? vals[Math.floor(vals.length / 2)]! : 1;
  return (id, c) => known.get(`${id}:${c}`) ?? (c === 'used' ? known.get(`${id}:new`) : undefined) ?? mid;
}

/** 저장 (send=true면 구매자에게 보낸다). 금액 · 줄은 매번 다시 매긴다 */
export async function saveOptions(staffId: string, quoteId: string, input: { options: OptionInput[]; cells: CellInput[]; note: string }, send: boolean): Promise<void> {
  for (const o of input.options) if (![o.cartKrw, o.inboundKrw, o.leadDays].every((n) => Number.isInteger(n) && n >= 0 && n <= 100_000_000)) fail('Amounts and days must be whole numbers.');
  await db.transaction(async (tx) => {
    const [q] = await tx.select().from(purchaseQuotes).where(eq(purchaseQuotes.id, quoteId)).for('update');
    if (!q || q.status !== 'reviewing') fail('This quote isn’t waiting for review.');
    const lines = await tx.select().from(quoteLines).where(and(eq(quoteLines.quoteId, quoteId), ne(quoteLines.status, 'blocked')));
    const w = await weights(lines);
    const sent: { key: OptionKey; totalKrw: number; partsKrw: number; shippingKrw: number; costKrw: number }[] = [];
    for (const o of input.options) {
      const [row] = await tx.insert(quoteOptions).values({ quoteId, key: o.key, included: o.included, cartKrw: o.cartKrw, inboundKrw: o.inboundKrw, leadDays: o.leadDays })
        .onConflictDoUpdate({ target: [quoteOptions.quoteId, quoteOptions.key], set: { included: o.included, cartKrw: o.cartKrw, inboundKrw: o.inboundKrw, leadDays: o.leadDays } }).returning();
      await tx.delete(quoteOptionLines).where(eq(quoteOptionLines.optionId, row!.id));
      const inOpt = lines.flatMap((l) => { const c = input.cells.find((x) => x.lineId === l.id && x.key === o.key)?.cond ?? 'none'; return c === 'none' ? [] : [{ l, c }]; });
      const priced = inOpt.length && o.cartKrw > 0 ? priceOption(inOpt.map(({ l, c }) => ({ lineId: l.id, qty: l.qtyRequested, weight: w(l.id, c) })), o.cartKrw, o.inboundKrw) : null;
      if (inOpt.length) await tx.insert(quoteOptionLines).values(inOpt.map(({ l, c }) => { const p = priced?.lines.find((x) => x.lineId === l.id); return { optionId: row!.id, quoteLineId: l.id, condition: c, sellUnitKrw: p?.sellUnitKrw ?? null, unitCostKrw: p?.unitCostKrw ?? null }; }));
      const m = priced?.money;
      await tx.update(quoteOptions).set({ partsKrw: m?.partsKrw ?? null, shippingKrw: m?.shippingKrw ?? null, totalKrw: m?.totalKrw ?? null, costKrw: m?.costKrw ?? null }).where(eq(quoteOptions.id, row!.id));
      if (send && o.included) {
        if (!inOpt.length) fail(`${label(o.key)} has no parts. Turn it off or pick parts for it.`);
        if (!m) fail(`Enter the BrickLink cart total for ${label(o.key)}.`);
        sent.push({ key: o.key, ...m! });
      }
    }
    if (!send) return;
    if (!sent.length) fail('Turn on at least one option to send.');
    // 목록 · 알림에는 가장 싼 제안 금액을 쓴다 ("₩X부터")
    const low = sent.reduce((a, b) => (b.totalKrw < a.totalKrw ? b : a));
    await tx.update(purchaseQuotes).set({ status: 'firm', sourcing: 'bricklink', staffNote: input.note.slice(0, 500), partsKrw: low.partsKrw, shippingKrw: low.shippingKrw, totalKrw: low.totalKrw, costKrw: low.costKrw,
      expiresAt: new Date(Date.now() + PRICING.quoteValidHours * 3600_000), reviewedBy: staffId, reviewedAt: new Date() }).where(eq(purchaseQuotes.id, quoteId));
    await tx.insert(notifications).values({ userId: q.userId, kind: 'quote_ready', data: { ...(await quoteRef(tx, q)), totalKrw: low.totalKrw, options: sent.length, excerpt: input.note.trim().slice(0, 140) || undefined } });
  });
}
const label = (k: OptionKey) => ({ cheap: 'Lowest price', fast: 'Fastest', used: 'Used parts OK' })[k];

/** 시세를 BrickLink에서 다시 읽는다 (7일 안에 읽은 것은 건너뛴다). 키가 없으면 하지 않는다 */
export async function refreshMarketPrices(quoteId: string, max = 150): Promise<{ fetched: number; skipped: number; failed: number }> {
  if (!bricklinkConfigured()) fail('BrickLink API keys aren’t set, so market prices can’t be read.');
  const lines = await db.select().from(quoteLines).where(and(eq(quoteLines.quoteId, quoteId), ne(quoteLines.status, 'blocked')));
  const recent = await db.select().from(marketPrices).where(and(inArray(marketPrices.part, [...new Set(lines.map((l) => l.part))].concat('')), gt(marketPrices.fetchedAt, new Date(Date.now() - 7 * 86_400_000))));
  const cat = await catalog(); let fetched = 0, skipped = 0, failed = 0;
  for (const l of lines) for (const c of ['new', 'used'] as const) {
    if (recent.some((m) => m.part === l.part && m.color === l.color && m.condition === c)) { skipped++; continue; }
    const b = toBrickLink(cat, l.part, l.color); if (b.color === null || fetched + failed >= max) { skipped++; continue; }
    try {
      const g = await priceGuide(b.itemId, b.color, c); fetched++;
      await db.insert(marketPrices).values({ part: l.part, color: l.color, condition: c, avgKrw: g.avgKrw, lots: g.lots, qty: g.qty })
        .onConflictDoUpdate({ target: [marketPrices.part, marketPrices.color, marketPrices.condition], set: { avgKrw: g.avgKrw, lots: g.lots, qty: g.qty, fetchedAt: new Date() } });
    } catch { failed++; }
  }
  return { fetched, skipped, failed };
}

/** 줄마다 시세 (화면용) */
export async function marketFor(lines: { id: string; part: string; color: number }[]) {
  if (!lines.length) return { rows: new Map<string, { new: number | null; used: number | null }>(), fetchedAt: null as Date | null };
  const mp = await db.select().from(marketPrices).where(inArray(marketPrices.part, [...new Set(lines.map((l) => l.part))]));
  const rows = new Map(lines.map((l) => [l.id, { new: mp.find((m) => m.part === l.part && m.color === l.color && m.condition === 'new')?.avgKrw ?? null, used: mp.find((m) => m.part === l.part && m.color === l.color && m.condition === 'used')?.avgKrw ?? null }]));
  const times = mp.filter((m) => lines.some((l) => l.part === m.part && l.color === m.color)).map((m) => m.fetchedAt.getTime());
  return { rows, fetchedAt: times.length ? new Date(Math.min(...times)) : null };
}
