// 구매 계획의 시세 — 출처(MARKET_PROVIDER): bricklink(키가 있으면 기본) · fake(개발 · E2E, 밖으로 묻지 않는다) · none.
// BrickLink 호출을 아낀다: 품목 · 색 · 조건마다 14일 캐시(사용자끼리 같이 쓴다), USD로만 묻고 계획의 통화로는 환율로 바꾼다(통화끼리도 캐시를 같이 쓴다),
// 하루 호출 한도(MARKET_DAILY_BUDGET, 기본 4,500 — BrickLink 공식 API 하루 5,000회 안쪽)는 실제로 물을 때마다 하나씩 센다 — 실패한 것은 거둬서(unCall) 망가진 상대가 예산을 태우지 않게 한다
import { createHash } from 'node:crypto';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { marketCalls, marketColors, marketFx, marketQuotes } from '@lefa/db';
import { bricklinkConfigured, knownColors, stockQuote } from '../bricklink';
import { db } from '../db';
import { LADDER_MAX, type Cond, type Market, type Quote } from './optimize';

export type Source = 'bricklink' | 'fake';
/** 시세를 다시 묻기까지 — 부품 시세는 하루 단위로 거의 움직이지 않는다 (화면은 몇 일 전 값인지 보여 준다). 프록시의 익명 할당량을 아끼려 14일까지 쓴다 */
export const FRESH_MS = 14 * 24 * 3600_000;
export const CURRENCIES = ['KRW', 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD'] as const;
export type Currency = (typeof CURRENCIES)[number];
/** BrickLink에 묻는 통화 */
export const BASE: Currency = 'USD';

export function marketSource(env: Record<string, string | undefined> = process.env): Source | null {
  const p = env.MARKET_PROVIDER;
  if (p === 'none') return null;
  if (p === 'fake') return 'fake';
  return bricklinkConfigured() ? 'bricklink' : null;
}
const budget = () => Number(process.env.MARKET_DAILY_BUDGET ?? 4500);

// ── 환율: 1 USD = rates[통화]. ECB 기준(Frankfurter, 키 없음)을 하루 한 번 받아 둔다. 못 받으면 마지막 값, 그것도 없으면 대략값
export type Fx = { rates: Record<Currency, number>; date: string | null; from: 'ecb' | 'builtin' };
const BUILTIN: Record<Currency, number> = { USD: 1, KRW: 1380, EUR: 0.92, GBP: 0.79, JPY: 150, CAD: 1.38, AUD: 1.53 };
const FX_URL = `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${CURRENCIES.filter((c) => c !== 'USD').join(',')}`;
type Fetch = typeof fetch;
let fxFetch: Fetch = (...a) => fetch(...a);
/** 테스트에서 네트워크 대신 */
export function setFxFetch(f: Fetch | null) { fxFetch = f ?? ((...a) => fetch(...a)); }
const fullRates = (r: Record<string, number>) => Object.fromEntries(CURRENCIES.map((c) => [c, c === 'USD' ? 1 : Number(r[c]) > 0 ? Number(r[c]) : BUILTIN[c]])) as Record<Currency, number>;

/** offline: 화면을 열 때처럼 밖에 묻지 않는다 — 저장된 환율이 오래됐어도 그것을 쓰고, 없으면 대략값 */
export async function fxRates(source: Source, offline = false): Promise<Fx> {
  if (source === 'fake') return { rates: BUILTIN, date: null, from: 'builtin' };
  const [row] = await db.select().from(marketFx).where(eq(marketFx.base, 'USD'));
  if (row && (offline || Date.now() - row.fetchedAt.getTime() < 24 * 3600_000)) return { rates: fullRates(row.rates), date: row.date, from: 'ecb' };
  if (offline) return { rates: BUILTIN, date: null, from: 'builtin' };
  try {
    const res = await fxFetch(FX_URL, { signal: AbortSignal.timeout(5_000) });
    const body = await res.json() as { date?: string; rates?: Record<string, number> };
    if (!res.ok || !body.rates || !body.date) throw new Error(`rates ${res.status}`);
    await db.insert(marketFx).values({ base: 'USD', date: body.date, rates: body.rates }).onConflictDoUpdate({ target: marketFx.base, set: { date: body.date, rates: body.rates, fetchedAt: new Date() } });
    return { rates: fullRates(body.rates), date: body.date, from: 'ecb' };
  } catch (e) {
    console.error('[fx]', (e as Error).message);
    return row ? { rates: fullRates(row.rates), date: row.date, from: 'ecb' } : { rates: BUILTIN, date: null, from: 'builtin' };
  }
}
const money = (v: number, cur: Currency) => (cur === 'KRW' || cur === 'JPY' ? (v < 100 ? Math.round(v * 100) / 100 : Math.round(v)) : v < 1 ? Math.round(v * 1e4) / 1e4 : Math.round(v * 100) / 100); // 한 개에 1원 아래인 부품이 0으로 사라지지 않게 소수를 남긴다
/** 저장된 시세(어느 통화든)를 계획의 통화로 */
export function convertQuote(q: Quote, from: string, to: Currency, fx: Fx): Quote {
  if (from === to) return q;
  const k = fx.rates[to] / (fx.rates[from as Currency] ?? BUILTIN[from as Currency] ?? 1);
  // lot 목록의 단가도 같이 곱한다 (안 그러면 채우기 단가가 다른 통화로 남는다). 소수는 넷째 자리까지 — 줄 합계를 곱하기 전에 줄이면 1원 아래 부품이 틀어진다
  return { ...q, unit: money(q.unit * k, to), min: q.min === null ? null : money(q.min * k, to), ...(q.ladder ? { ladder: q.ladder.map(([n, u]) => [n, Math.round(u * k * 1e4) / 1e4] as [number, number]) } : {}) };
}

// ── 가짜 시세: 같은 질문에는 늘 같은 대답. 흔한 색(LBG · 검정 · 흰색)은 싸고 많고, 몇 가지는 판매가 없다
const RATE: Record<Currency, number> = { KRW: 1, USD: 1 / 1380, EUR: 1 / 1500, GBP: 1 / 1750, JPY: 0.108, CAD: 1 / 1000, AUD: 1 / 900 };
const COMMON_BL = [86, 11, 1, 85, 5, 7, 3, 2];
function seeded(s: string) { return createHash('sha256').update(s).digest().readUInt32BE(0) / 0xffffffff; }
/** 가짜 lot 목록: 가장 싼 값(min)에서 평균의 0.95배까지 늘어나는 lot들 — 본 lot의 평균이 전체 평균 아래라 꼬리 평균은 늘 본 lot보다 비싸다 (진짜 시세와 같은 모양) */
function fakeLadder(q: Quote, itemId: string, color: number, cond: Cond): [number, number][] {
  if (q.min === null) return [];
  const n = Math.min(LADDER_MAX, q.lots); const per = Math.max(1, Math.floor(q.qty / (n + 3)));
  const top = Math.max(q.min, q.unit * 0.95);
  return Array.from({ length: n }, (_, i) => [Math.max(1, Math.round(per * (0.5 + seeded(`${itemId}:${color}:${cond}:${i}`)))), Math.round((q.min! + (top - q.min!) * (n > 1 ? i / (n - 1) : 0)) * 1e4) / 1e4] as [number, number])
    .map(([c, u]) => [Math.min(c, per), u]);
}
export const fakeMarket = {
  quote(itemId: string, color: number, cond: Cond, currency: Currency): Quote | null {
    const r = seeded(`${itemId}:${color}:${cond}`);
    if (r < 0.04) return null;
    const common = COMMON_BL.indexOf(color);
    const krw = (60 + seeded(itemId) * 400) * (common >= 0 ? 0.6 + common * 0.08 : 1.3) * (cond === 'U' ? 0.7 : 1) * (0.85 + r * 0.3);
    const qty = Math.round((common >= 0 ? 4000 : 300) * (0.2 + r * 2));
    const unit = Math.round(krw * RATE[currency] * 100) / 100;
    const lots = Math.max(1, Math.round(qty / 40));
    const out: Quote = { unit: currency === 'KRW' || currency === 'JPY' ? Math.round(unit) : unit, min: Math.round(unit * 0.6 * 100) / 100, qty, lots };
    const ladder = fakeLadder(out, itemId, color, cond);
    return { ...out, ladder, detail: { status: ladder.length ? 'ok' : 'empty' } };
  },
  colors(itemId: string): { color: number; qty: number }[] { return COMMON_BL.map((c, i) => ({ color: c, qty: Math.round(1000 * (1 - i * 0.1) * (0.5 + seeded(`${itemId}:${c}`))) })).sort((a, b) => b.qty - a.qty); },
};

/** 캐시에서 읽은 시세 (fresh한 것만, 어느 통화로 받았든 — 같은 칸이 여럿이면 가장 새것), 계획의 통화로 바꿔서. 계획 하나가 쓰는 것을 한 번에 읽는다 */
export async function cachedMarket(source: Source, currency: Currency, items: string[], offline = false): Promise<Market & { oldest: Date | null; newest: Date | null; fx: Fx }> {
  const since = new Date(Date.now() - FRESH_MS);
  const ids = [...new Set(items)];
  const [qs, cs, fx] = await Promise.all([
    ids.length ? db.select().from(marketQuotes).where(and(eq(marketQuotes.source, source), inArray(marketQuotes.itemId, ids), gt(marketQuotes.fetchedAt, since))) : [],
    ids.length ? db.select().from(marketColors).where(and(eq(marketColors.source, source), inArray(marketColors.itemId, ids), gt(marketColors.fetchedAt, since))) : [],
    fxRates(source, offline),
  ]);
  const latest = new Map<string, (typeof qs)[number]>();
  for (const r of qs) { const k = `${r.itemId}:${r.color}:${r.condition}`; const was = latest.get(k); if (!was || r.fetchedAt > was.fetchedAt) latest.set(k, r); }
  const q = new Map([...latest].map(([k, r]) => [k, r.quote && convertQuote(r.quote, r.currency, currency, fx)]));
  const c = new Map(cs.map((r) => [r.itemId, r.colors]));
  const oldest = [...latest.values()].reduce<Date | null>((o, r) => (!o || r.fetchedAt < o ? r.fetchedAt : o), null);
  const newest = [...latest.values()].reduce<Date | null>((o, r) => (!o || r.fetchedAt > o ? r.fetchedAt : o), null);
  // 물어봤는데 파는 곳이 없는 칸(null)도 본 때는 안다
  const at = (i: string, col: number, cond: Cond) => latest.get(`${i}:${col}:${cond}`)?.fetchedAt.toISOString();
  return { quote: (i, col, cond) => q.get(`${i}:${col}:${cond}`), colors: (i) => c.get(i), at, oldest, newest, fx };
}

/** 오늘(UTC) 한도 안이면 호출 하나를 센다 — 실제로 물을 때마다 (멈춰도 묻지 않은 것은 세지 않는다) */
export async function takeCall(source: Source): Promise<boolean> {
  if (source === 'fake') return true;
  const day = new Date().toISOString().slice(0, 10);
  await db.insert(marketCalls).values({ source, day, calls: 0 }).onConflictDoNothing();
  const r = await db.update(marketCalls).set({ calls: sql`${marketCalls.calls} + 1` })
    .where(and(eq(marketCalls.source, source), eq(marketCalls.day, day), sql`${marketCalls.calls} < ${budget()}`)).returning({ calls: marketCalls.calls });
  return r.length > 0;
}

/** 물어봤는데 실패했으면 오늘 셈에서 거둔다 — 망가진 업스트림(프록시 잠김 · 공식 401)이 하루 예산을 태우지 않게 */
export async function unCall(source: Source): Promise<void> {
  if (source === 'fake') return;
  const day = new Date().toISOString().slice(0, 10);
  await db.update(marketCalls).set({ calls: sql`greatest(${marketCalls.calls} - 1, 0)` })
    .where(and(eq(marketCalls.source, source), eq(marketCalls.day, day)));
}

/**
 * 모자란 시세를 USD로 물어 캐시에 넣는다. 한도를 넘는 것은 묻지 않는다(skipped). 하나가 실패해도 나머지는 계속한다.
 * onProgress: 물을 때마다 (화면의 "n / m")
 */
export async function fetchMarket(source: Source, need: { colors: string[]; quotes: { itemId: string; blColor: number; cond: Cond }[]; /** 싼 lot 목록도 받는다 ("수량 기준 부품가" 계산용). 호출이 시세마다 하나 더 든다 */ ladder?: boolean }, onProgress?: (done: number) => Promise<void>): Promise<{ asked: number; skipped: number; failed: number; /** 시세는 받았지만 싼 매물 목록을 못 받은 칸 (오류 · 하루 한도) 과 가장 이른 재시도 시각 */ detailFailed: number; detailLimited: number; retryAt: string | null }> {
  let detailFailed = 0; let detailLimited = 0; let retryAt: string | null = null;
  const jobs: (() => Promise<void>)[] = [
    ...need.colors.map((itemId) => async () => {
      const colors = source === 'fake' ? fakeMarket.colors(itemId) : await knownColors(itemId);
      await db.insert(marketColors).values({ source, itemId, colors }).onConflictDoUpdate({ target: [marketColors.source, marketColors.itemId], set: { colors, fetchedAt: new Date() } });
    }),
    ...need.quotes.map(({ itemId, blColor, cond }) => async () => {
      const quote = source === 'fake' ? fakeMarket.quote(itemId, blColor, cond, BASE) : await stockQuote(itemId, blColor, cond, BASE, need.ladder ? { ladder: { take: () => takeCall(source), refund: () => unCall(source) } } : {});
      const status = quote?.detail?.status;
      if (status === 'failed' || status === 'limited') {
        if (status === 'failed') detailFailed++; else detailLimited++;
        const at = quote?.detail?.retryAt; if (at && (!retryAt || at < retryAt)) retryAt = at;
        // 목록을 못 받았을 때 전에 받아 둔 (아직 신선한) 목록이 있으면 그것을 지우지 않는다 — 이전 견적 유지
        const [was] = await db.select({ quote: marketQuotes.quote }).from(marketQuotes).where(and(eq(marketQuotes.source, source), eq(marketQuotes.itemId, itemId), eq(marketQuotes.color, blColor), eq(marketQuotes.condition, cond), eq(marketQuotes.currency, BASE), gt(marketQuotes.fetchedAt, new Date(Date.now() - FRESH_MS))));
        if (was?.quote?.ladder?.length) {
          // 지킨 목록에도 다시 물을 수 있는 시각을 남긴다 — 안 그러면 시세가 24시간보다 오래된 칸을 "가격 계산"마다 다시 부른다
          const keep = { ...was.quote, detail: { status: was.quote.detail?.status ?? 'ok' as const, retryAt: at } };
          await db.update(marketQuotes).set({ quote: keep }).where(and(eq(marketQuotes.source, source), eq(marketQuotes.itemId, itemId), eq(marketQuotes.color, blColor), eq(marketQuotes.condition, cond), eq(marketQuotes.currency, BASE)));
          return;
        }
      }
      await db.insert(marketQuotes).values({ source, itemId, color: blColor, condition: cond, currency: BASE, quote })
        .onConflictDoUpdate({ target: [marketQuotes.source, marketQuotes.itemId, marketQuotes.color, marketQuotes.condition, marketQuotes.currency], set: { quote, fetchedAt: new Date() } });
    }),
  ];
  let done = 0; let failed = 0; let skipped = 0; let out = false;
  const queue = [...jobs];
  // BrickLink에 한 번에 4개까지
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      if (out || !(await takeCall(source))) { out = true; skipped++; continue; }
      try { await j(); } catch (e) { failed++; await unCall(source); if (failed === 1) console.error('[market]', (e as Error).message); }
      done++; if (onProgress && (done % 10 === 0 || done === jobs.length)) await onProgress(done);
    }
  }));
  return { asked: done, skipped, failed, detailFailed, detailLimited, retryAt };
}
