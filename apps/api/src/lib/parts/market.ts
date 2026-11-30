// 구매 계획의 시세 — 출처(MARKET_PROVIDER): bricklink(키가 있으면 기본) · fake(개발 · E2E, 밖으로 묻지 않는다) · none.
// 품목 · 색 · 조건 · 통화마다 24시간 캐시(사용자끼리 같이 쓴다), 하루 호출 한도(MARKET_DAILY_BUDGET, 기본 4,500 — BrickLink 하루 5,000회 안쪽)
import { createHash } from 'node:crypto';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { marketCalls, marketColors, marketQuotes } from '@lefa/db';
import { bricklinkConfigured, knownColors, stockQuote } from '../bricklink';
import { db } from '../db';
import type { Cond, Market, Quote } from './optimize';

export type Source = 'bricklink' | 'fake';
export const FRESH_MS = 24 * 3600_000;
export const CURRENCIES = ['KRW', 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export function marketSource(env: Record<string, string | undefined> = process.env): Source | null {
  const p = env.MARKET_PROVIDER;
  if (p === 'none') return null;
  if (p === 'fake') return 'fake';
  return bricklinkConfigured() ? 'bricklink' : null;
}
const budget = () => Number(process.env.MARKET_DAILY_BUDGET ?? 4500);

// ── 가짜 시세: 같은 질문에는 늘 같은 대답. 흔한 색(LBG · 검정 · 흰색)은 싸고 많고, 몇 가지는 판매가 없다
const RATE: Record<Currency, number> = { KRW: 1, USD: 1 / 1380, EUR: 1 / 1500, GBP: 1 / 1750, JPY: 0.108, CAD: 1 / 1000, AUD: 1 / 900 };
const COMMON_BL = [86, 11, 1, 85, 5, 7, 3, 2];
function seeded(s: string) { return createHash('sha256').update(s).digest().readUInt32BE(0) / 0xffffffff; }
export const fakeMarket = {
  quote(itemId: string, color: number, cond: Cond, currency: Currency): Quote | null {
    const r = seeded(`${itemId}:${color}:${cond}`);
    if (r < 0.04) return null;
    const common = COMMON_BL.indexOf(color);
    const krw = (60 + seeded(itemId) * 400) * (common >= 0 ? 0.6 + common * 0.08 : 1.3) * (cond === 'U' ? 0.7 : 1) * (0.85 + r * 0.3);
    const qty = Math.round((common >= 0 ? 4000 : 300) * (0.2 + r * 2));
    const unit = Math.round(krw * RATE[currency] * 100) / 100;
    return { unit: currency === 'KRW' || currency === 'JPY' ? Math.round(unit) : unit, min: Math.round(unit * 0.6 * 100) / 100, qty, lots: Math.max(1, Math.round(qty / 40)) };
  },
  colors(itemId: string): { color: number; qty: number }[] { return COMMON_BL.map((c, i) => ({ color: c, qty: Math.round(1000 * (1 - i * 0.1) * (0.5 + seeded(`${itemId}:${c}`))) })).sort((a, b) => b.qty - a.qty); },
};

/** 캐시에서 읽은 시세 (fresh한 것만). 계획 하나가 쓰는 것을 한 번에 읽는다 */
export async function cachedMarket(source: Source, currency: Currency, items: string[]): Promise<Market & { oldest: Date | null }> {
  const since = new Date(Date.now() - FRESH_MS);
  const ids = [...new Set(items)];
  const [qs, cs] = ids.length ? await Promise.all([
    db.select().from(marketQuotes).where(and(eq(marketQuotes.source, source), eq(marketQuotes.currency, currency), inArray(marketQuotes.itemId, ids), gt(marketQuotes.fetchedAt, since))),
    db.select().from(marketColors).where(and(eq(marketColors.source, source), inArray(marketColors.itemId, ids), gt(marketColors.fetchedAt, since))),
  ]) : [[], []];
  const q = new Map(qs.map((r) => [`${r.itemId}:${r.color}:${r.condition}`, r.quote]));
  const c = new Map(cs.map((r) => [r.itemId, r.colors]));
  const oldest = qs.reduce<Date | null>((o, r) => (!o || r.fetchedAt < o ? r.fetchedAt : o), null);
  return { quote: (i, col, cond) => q.get(`${i}:${col}:${cond}`), colors: (i) => c.get(i), oldest };
}

/** 오늘(UTC) 남은 호출을 n개까지 잡는다. 잡은 수를 돌려준다 */
async function reserve(source: Source, n: number): Promise<number> {
  if (source === 'fake') return n;
  const day = new Date().toISOString().slice(0, 10);
  const [r] = await db.insert(marketCalls).values({ source, day, calls: 0 }).onConflictDoUpdate({ target: [marketCalls.source, marketCalls.day], set: { calls: sql`${marketCalls.calls}` } }).returning();
  const take = Math.max(0, Math.min(n, budget() - (r?.calls ?? 0)));
  if (take) await db.update(marketCalls).set({ calls: sql`${marketCalls.calls} + ${take}` }).where(and(eq(marketCalls.source, source), eq(marketCalls.day, day)));
  return take;
}

/**
 * 모자란 시세를 물어 캐시에 넣는다. 한도를 넘는 것은 묻지 않는다(skipped). 하나가 실패해도 나머지는 계속한다.
 * onProgress: 물을 때마다 (화면의 "n / m")
 */
export async function fetchMarket(source: Source, currency: Currency, need: { colors: string[]; quotes: { itemId: string; blColor: number; cond: Cond }[] }, onProgress?: (done: number) => Promise<void>): Promise<{ asked: number; skipped: number; failed: number }> {
  const jobs: (() => Promise<void>)[] = [
    ...need.colors.map((itemId) => async () => {
      const colors = source === 'fake' ? fakeMarket.colors(itemId) : await knownColors(itemId);
      await db.insert(marketColors).values({ source, itemId, colors }).onConflictDoUpdate({ target: [marketColors.source, marketColors.itemId], set: { colors, fetchedAt: new Date() } });
    }),
    ...need.quotes.map(({ itemId, blColor, cond }) => async () => {
      const quote = source === 'fake' ? fakeMarket.quote(itemId, blColor, cond, currency) : await stockQuote(itemId, blColor, cond, currency);
      await db.insert(marketQuotes).values({ source, itemId, color: blColor, condition: cond, currency, quote })
        .onConflictDoUpdate({ target: [marketQuotes.source, marketQuotes.itemId, marketQuotes.color, marketQuotes.condition, marketQuotes.currency], set: { quote, fetchedAt: new Date() } });
    }),
  ];
  const allowed = await reserve(source, jobs.length);
  let done = 0; let failed = 0;
  const queue = jobs.slice(0, allowed);
  // BrickLink에 한 번에 4개까지
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      try { await j(); } catch (e) { failed++; if (failed === 1) console.error('[market]', (e as Error).message); }
      done++; if (onProgress && (done % 10 === 0 || done === allowed)) await onProgress(done);
    }
  }));
  return { asked: done, skipped: jobs.length - allowed, failed };
}
