// 부품 자세히 보기의 가격 칸: 지금 가장 싼 값(시세) + 가장 싼 판매자 몇 곳(국가 · 가게 · 수량 · 값).
// 시세는 구매 계획과 같은 캐시(market_quotes, 7일)와 같은 하루 호출 한도를 쓴다. 판매자 목록은 15분 메모리 캐시 — 한 부품 · 색 · 상태 · 배송지마다 한 번만 묻는다
import { and, desc, eq } from 'drizzle-orm';
import { marketQuotes } from '@lefa/db';
import { stockLots, type SellerLot } from '../bricklink';
import { fakeSellerLots } from './seller-plans-fake';
import { db } from '../db';
import { singleFlight } from '../shared-state';
import { cachedMarket, convertQuote, fakeMarket, fetchMarket, fxRates, takeCall, unCall, type Currency, type Source } from './market';
import type { Cond } from './optimize';

export const LOTS_SHOWN = 5;
const LOTS_TTL_MS = 15 * 60_000;
const LOTS_MAX = 500;

export type PriceView =
  | { state: 'ok'; currency: Currency; min: number | null; avg: number; lots: number; qty: number; at: string | null; stale: boolean }
  | { state: 'none' }  // 물어봤는데 이 색은 파는 곳이 없다
  | { state: 'limit' } // 오늘 BrickLink에 물을 수 있는 횟수(하루 한도)를 다 썼고 저장된 값도 없다 — 내일 다시
  | { state: 'off' };   // 시세를 읽지 못했다 (BrickLink가 답하지 않음) — 마지막 값도 없다
export type SellersView = { state: 'ok'; currency: Currency; total: number; lots: SellerLot[] } | { state: 'none' } | { state: 'limit' } | { state: 'off' };
/** 하루 호출 한도를 다 써서 묻지 못했다 */
export class BudgetUsedUp extends Error { constructor() { super('market call budget used up'); } }

/** 지금 가장 싼 값 (판매 중 재고의 최저가 · 수량 가중 평균). 캐시 → 물어보기 → 못 물어봤으면 오래된 값이라도 */
export async function partPrice(source: Source, currency: Currency, itemId: string, blColor: number, cond: Cond): Promise<PriceView> {
  const read = async () => { const m = await cachedMarket(source, currency, [itemId]); return { q: m.quote(itemId, blColor, cond), at: m.at?.(itemId, blColor, cond) }; };
  let { q, at } = await read();
  let skipped = 0;
  if (q === undefined) { // fetchMarket이 하루 호출 한도를 센다 (한도를 넘으면 묻지 않는다)
    skipped = (await fetchMarket(source, { colors: [], quotes: [{ itemId, blColor, cond }] }).catch(() => undefined))?.skipped ?? 0;
    ({ q, at } = await read());
  }
  if (q === undefined) { // 못 물어봤다 — 7일이 지난 마지막 값이라도
    const [old] = await db.select().from(marketQuotes).where(and(eq(marketQuotes.source, source), eq(marketQuotes.itemId, itemId), eq(marketQuotes.color, blColor), eq(marketQuotes.condition, cond))).orderBy(desc(marketQuotes.fetchedAt)).limit(1);
    if (!old || !old.quote) return skipped ? { state: 'limit' } : { state: 'off' };
    const fx = await fxRates(source, true); const c = convertQuote(old.quote, old.currency, currency, fx);
    return { state: 'ok', currency, min: c.min, avg: c.unit, lots: c.lots, qty: c.qty, at: old.fetchedAt.toISOString(), stale: true };
  }
  if (q === null) return { state: 'none' };
  return { state: 'ok', currency, min: q.min, avg: q.unit, lots: q.lots, qty: q.qty, at: at ?? null, stale: false };
}

type Lots = { total: number; lots: SellerLot[] } | null;
const lotsCache = new Map<string, { at: number; value: Lots }>(); // 값만 둔다 — 도는 중인 Promise는 요청 사이에 나누지 않는다 (Workers)
const lotsFlight = singleFlight<Lots>('part-sellers');
const FAKE_SELLERS: [string, string][] = [['JP', 'Japan'], ['KR', 'South Korea'], ['DE', 'Germany'], ['US', 'United States'], ['AU', 'Australia']];
/** 개발 · E2E: 밖에 묻지 않는 같은 대답. 한국으로 배송을 거르면 멀리(미국 · 호주) 있는 가게는 빠진다 */
function fakeLots(itemId: string, blColor: number, cond: Cond, currency: Currency, shipTo: string | null): { total: number; lots: SellerLot[] } | null {
  const base = fakeMarket.quote(itemId, blColor, cond, currency); if (!base || base.min === null) return null;
  const lots = FAKE_SELLERS.filter(([c]) => !(shipTo === 'KR' && (c === 'US' || c === 'AU')))
    .map(([c, name], i) => ({ qty: 400 >> i || 5, unit: Math.round(base.min! * (1 + i * 0.12) * 100) / 100, store: `${name.toLowerCase().replace(/\W+/g, '_')}_shop`, seller: `${name.toLowerCase().replace(/\W+/g, '_')}_shop`, lot: 700_000_000 + i, countryCode: c, country: name, feedback: 1000 - i * 90 }));
  return { total: lots.length * 40, lots };
}

/** 가장 싼 판매자 몇 곳. null = 파는 곳 없음, 던지면 판매자 정보를 못 읽은 것 (실제 API에는 이 경로가 없다) */
export function partSellers(source: Source, currency: Currency, itemId: string, blColor: number, cond: Cond, shipTo: string | null, limit = LOTS_SHOWN): Promise<{ total: number; lots: SellerLot[] } | null> {
  // limit이 기본(5)보다 크면 판매자 인지 구매 계획이 K개를 묻는 것 — 가짜 소스도 판매자 11곳으로 답한다 (기본 호출자는 그대로)
  if (source === 'fake') return Promise.resolve(limit > LOTS_SHOWN ? fakeSellerLots(itemId, blColor, cond, currency, limit) : fakeLots(itemId, blColor, cond, currency, shipTo));
  const key = `${itemId}:${blColor}:${cond}:${currency}:${shipTo ?? ''}${limit === LOTS_SHOWN ? '' : `:${limit}`}`; const hit = lotsCache.get(key);
  if (hit && Date.now() - hit.at < LOTS_TTL_MS) return Promise.resolve(hit.value);
  return lotsFlight(key, async () => {
    const value = await (async () => { if (!(await takeCall(source))) throw new BudgetUsedUp(); try { return await stockLots(itemId, blColor, cond, currency, shipTo, limit); } catch (e) { await unCall(source).catch(() => {}); throw e; } })(); // 못 읽었으면 오늘 호출 셈에서 거둔다 (망가진 상대가 예산을 태우지 않게)
    lotsCache.set(key, { at: Date.now(), value }); // 못 읽었으면 던져서 여기까지 오지 않는다 — 실패는 다음에 다시 묻는다
    if (lotsCache.size > LOTS_MAX) lotsCache.delete(lotsCache.keys().next().value!);
    return value;
  });
}
/** 테스트용 */
export const clearLotsCache = () => lotsCache.clear();
