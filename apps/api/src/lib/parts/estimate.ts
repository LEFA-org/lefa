// 빠른 어림값 (09-07 · 09-11): 계획을 돌리기 전에, 이미 캐시에 있는 시세만으로 지금 목록이 얼마쯤인지. 화면을 열 때 BrickLink에 묻지 않는다.
// 모르는 값은 0으로 치지 않는다 — "몇 줄 중 몇 줄의 값을 안다"와 모르는 개수를 같이 말한다. 견적이 아니라 어림값이다
import { desc, eq } from 'drizzle-orm';
import { wantedPlans } from '@lefa/db';
import { db } from '../db';
import { catalog, colorInfo, partInfo } from './catalog';
import { CURRENCIES, cachedMarket, marketSource, type Currency, type Source } from './market';
import { toBrickLink } from './lookup';
import { rarityOf, type Rarity } from './optimize';
import { PRICE_BASIS, type PriceBasis } from './estimate-basis-config';

export type { PriceBasis };

/** bl: 창작자가 정한 BrickLink 번호 · 색 (부품 확인, PT02) — 있으면 카탈로그로 맞추지 않고 그것으로 값을 본다 */
export type EstimateLine = { part: string; color: number; qty: number; cond?: 'new' | 'used' | 'any' | null; bl?: { itemId: string; color: number | null } };
/** 구하기 어려운 줄 (09-08): 캐시에 있는 판매 중 재고에서만 나온다 — 재고가 적거나 없다는 뜻이지 단종이라는 뜻이 아니다 */
export type HardLine = { part: string; name: string; color: number; colorName: string; qty: number; rarity: Extract<Rarity, 'scarce' | 'rare' | 'unavailable'>; supply: number | null; lots: number | null; checkedAt: string | null };
export type Estimate = {
  currency: Currency; source: Source | null;
  /** 단가를 무엇으로 쳤는지: 평균(qty_avg_price) · 최저가(min_price). 최저가는 값이 없는 줄만 평균으로 대신한다(basisFallback) */
  basis: PriceBasis; basisFallback: number;
  /** 값을 아는 줄의 합. 아는 줄이 없으면 null (0이 아니다) */
  total: number | null;
  lines: number; pieces: number;
  /** 값을 아는 줄 · 지금 파는 곳이 없는 줄 · 아직 시세를 못 본 줄 (BrickLink 색이 없는 줄 포함) */
  priced: number; noStock: number; unknown: number;
  pricedPieces: number; noStockPieces: number; unknownPieces: number;
  /** 캐시에서 읽은 시세 중 가장 오래된 · 가장 새 시각 (ISO) */
  oldest: string | null; newest: string | null;
  fx: { rate: number; date: string | null; from: 'ecb' | 'builtin' } | null;
  /** 구하기 어려운 줄: 없는 것 → 아주 적은 것 → 적은 것 순 */
  hard: HardLine[];
};

/** 줄 하나의 시세 (Parts 탭 표): 값을 아는 줄 · 지금 파는 곳이 없는 줄 · 아직 시세를 못 본 줄. 값이 없으면 0이 아니라 null */
export type LinePrice = {
  state: 'priced' | 'nostock' | 'unknown';
  unit: number | null; subtotal: number | null;
  hard: HardLine['rarity'] | null; supply: number | null; lots: number | null; at: string | null;
};

export const isCurrency = (c: unknown): c is Currency => (CURRENCIES as readonly string[]).includes(c as string);

/** 이 사람이 마지막에 계획한 통화 (없으면 KRW) */
export async function preferredCurrency(userId: string): Promise<Currency> {
  const [p] = await db.select({ c: wantedPlans.currency }).from(wantedPlans).where(eq(wantedPlans.ownerId, userId)).orderBy(desc(wantedPlans.createdAt)).limit(1);
  return isCurrency(p?.c) ? p.c : 'KRW';
}

export async function quickEstimate(lines: EstimateLine[], currency: Currency, basis: PriceBasis = PRICE_BASIS.default): Promise<Estimate> {
  return (await quickEstimateRows(lines, currency, basis)).estimate;
}

/** quickEstimate + 줄마다의 시세 (lines와 같은 순서). 캐시만 읽는다 */
/** 줄의 단가: 최저가 기준이면 가장 싼 판매자의 값(min), 그 값이 없으면 평균(unit)으로 대신한다 */
export const unitFor = (q: { unit: number; min: number | null }, basis: PriceBasis): { unit: number; fellBack: boolean } =>
  basis === 'lowest' && q.min !== null ? { unit: q.min, fellBack: false } : { unit: q.unit, fellBack: basis === 'lowest' };

export async function quickEstimateRows(lines: EstimateLine[], currency: Currency, basis: PriceBasis = PRICE_BASIS.default): Promise<{ estimate: Estimate; rows: LinePrice[] }> {
  const source = marketSource(); const cat = await catalog();
  const e: Estimate = { currency, source, basis, basisFallback: 0, total: null, lines: lines.length, pieces: lines.reduce((s, l) => s + l.qty, 0), priced: 0, noStock: 0, unknown: 0, pricedPieces: 0, noStockPieces: 0, unknownPieces: 0, oldest: null, newest: null, fx: null, hard: [] };
  const none = (): LinePrice => ({ state: 'unknown', unit: null, subtotal: null, hard: null, supply: null, lots: null, at: null });
  const rows: LinePrice[] = [];
  if (!source) { e.unknown = lines.length; e.unknownPieces = e.pieces; return { estimate: e, rows: lines.map(none) }; }
  const keyed = lines.map((l) => ({ l, bl: l.bl ?? toBrickLink(cat, l.part, l.color) }));
  const m = await cachedMarket(source, currency, keyed.map((x) => x.bl.itemId), true);
  let total = 0; const seen: number[] = [];
  for (const { l, bl } of keyed) {
    const cond = l.cond === 'used' ? 'U' : 'N';
    const q = bl.color === null ? undefined : m.quote(bl.itemId, bl.color, cond);
    if (q === undefined) { e.unknown++; e.unknownPieces += l.qty; rows.push(none()); continue; }
    const at = m.at?.(bl.itemId, bl.color!, cond); if (at) seen.push(Date.parse(at));
    const rarity = rarityOf(q, l.qty);
    const hard = rarity === 'scarce' || rarity === 'rare' || rarity === 'unavailable' ? rarity : null;
    const u = q === null ? null : unitFor(q, basis);
    rows.push({ state: q === null ? 'nostock' : 'priced', unit: u?.unit ?? null, subtotal: u ? Math.round(u.unit * l.qty * 100) / 100 : null, hard, supply: q?.qty ?? null, lots: q?.lots ?? null, at: at ?? null });
    if (rarity === 'scarce' || rarity === 'rare' || rarity === 'unavailable') e.hard.push({ part: l.part, name: partInfo(cat, l.part).name, color: l.color, colorName: colorInfo(cat, l.color).name, qty: l.qty, rarity, supply: q?.qty ?? null, lots: q?.lots ?? null, checkedAt: at ?? null });
    if (q === null) { e.noStock++; e.noStockPieces += l.qty; continue; }
    e.priced++; e.pricedPieces += l.qty; total += u!.unit * l.qty; if (u!.fellBack) e.basisFallback++;
  }
  const order = { unavailable: 0, rare: 1, scarce: 2 } as const; e.hard.sort((a, b) => order[a.rarity] - order[b.rarity]);
  e.total = e.priced ? Math.round(total * 100) / 100 : null;
  if (seen.length) { e.oldest = new Date(Math.min(...seen)).toISOString(); e.newest = new Date(Math.max(...seen)).toISOString(); }
  e.fx = { rate: m.fx.rates[currency], date: m.fx.date, from: m.fx.from };
  return { estimate: e, rows };
}
