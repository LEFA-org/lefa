// 빠른 어림값 (09-07 · 09-11): 계획을 돌리기 전에, 이미 캐시에 있는 시세만으로 지금 목록이 얼마쯤인지. 화면을 열 때 BrickLink에 묻지 않는다.
// 모르는 값은 0으로 치지 않는다 — "몇 줄 중 몇 줄의 값을 안다"와 모르는 개수를 같이 말한다. 견적이 아니라 어림값이다
import { desc, eq } from 'drizzle-orm';
import { wantedPlans } from '@lefa/db';
import { db } from '../db';
import { catalog, colorInfo, partInfo } from './catalog';
import { CURRENCIES, cachedMarket, marketSource, type Currency, type Source } from './market';
import { toBrickLink } from './lookup';
import { fillUnit } from './fill-price';
import { rarityOf, type Quote, type Rarity } from './optimize';
import { PRICE_BASIS, type PriceBasis } from './estimate-basis-config';

export type { PriceBasis };

/** bl: 창작자가 정한 BrickLink 번호 · 색 (부품 확인, PT02) — 있으면 카탈로그로 맞추지 않고 그것으로 값을 본다 */
export type EstimateLine = { part: string; color: number; qty: number; cond?: 'new' | 'used' | 'any' | null; bl?: { itemId: string; color: number | null } };
/** 구하기 어려운 줄 (09-08): 캐시에 있는 판매 중 재고에서만 나온다 — 재고가 적거나 없다는 뜻이지 단종이라는 뜻이 아니다 */
export type HardLine = { part: string; name: string; color: number; colorName: string; qty: number; rarity: Extract<Rarity, 'scarce' | 'rare' | 'unavailable'>; supply: number | null; lots: number | null; checkedAt: string | null };
export type Estimate = {
  currency: Currency; source: Source | null;
  /** 단가를 무엇으로 쳤는지: 평균(qty_avg_price) · 최저가(필요한 수량을 싼 매물부터 채운 평균 단가, D37). 채우지 못하는 줄(전체 재고가 모자람 · 값이 없음)은 평균으로 대신한다(basisFallback) */
  basis: PriceBasis; basisFallback: number;
  /** 중고로 쳐야 하는데 중고 값이 없어서(아직 안 봤거나 파는 곳이 없음) 새것으로 대신 계산한 줄 수 */
  usedFallback: number;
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
  /** 어느 상태의 값으로 쳤나 (중고 값이 없으면 새것) · 가격 기준 대신 평균으로 쳤나 · 중고 대신 새것으로 쳤나 · 시장 전체 수량이 필요한 수량보다 적다 */
  cond: 'new' | 'used'; basisFell: boolean; usedFell: boolean; short: { have: number; need: number } | null;
  /** 두 상태의 단가를 나란히 (지금 가격 기준으로). null = 모른다(아직 안 봤거나 파는 곳이 없다) */
  alt: { new: number | null; used: number | null };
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

type Unit = { unit: number; fellBack: boolean; short: { have: number; need: number } | null };
/**
 * 줄의 단가 (D37): 평균이면 q.unit. 최저가면 필요한 수량을 싼 매물부터 채운 평균 단가(fillUnit). 전체 재고가 모자라면 평균으로 대신하고(short),
 * lot 목록이 없으면(옛 캐시 · 운영에서 목록을 못 받음) 옛 방식(최저가 한 건, unitFor)으로 떨어진다
 */
export function unitOfLine(q: Quote, basis: PriceBasis, need: number): Unit {
  if (basis === 'average') return { unit: q.unit, fellBack: false, short: null };
  const f = fillUnit(q, need);
  if (f.state === 'none') return { ...unitFor(q, 'lowest'), short: null };
  if (f.state === 'short') return { unit: f.unit, fellBack: true, short: { have: f.have, need: f.need } };
  return { unit: f.unit, fellBack: false, short: null };
}

const altUnit = (q: Quote | null | undefined, basis: PriceBasis, need: number) => (q ? unitOfLine(q, basis, need).unit : null);

export async function quickEstimateRows(lines: EstimateLine[], currency: Currency, basis: PriceBasis = PRICE_BASIS.default): Promise<{ estimate: Estimate; rows: LinePrice[] }> {
  const source = marketSource(); const cat = await catalog();
  const e: Estimate = { currency, source, basis, basisFallback: 0, usedFallback: 0, total: null, lines: lines.length, pieces: lines.reduce((s, l) => s + l.qty, 0), priced: 0, noStock: 0, unknown: 0, pricedPieces: 0, noStockPieces: 0, unknownPieces: 0, oldest: null, newest: null, fx: null, hard: [] };
  const none = (alt: LinePrice['alt'] = { new: null, used: null }): LinePrice => ({ state: 'unknown', unit: null, subtotal: null, cond: 'new', basisFell: false, usedFell: false, short: null, alt, hard: null, supply: null, lots: null, at: null });
  const rows: LinePrice[] = [];
  if (!source) { e.unknown = lines.length; e.unknownPieces = e.pieces; return { estimate: e, rows: lines.map(() => none()) }; }
  const keyed = lines.map((l) => ({ l, bl: l.bl ?? toBrickLink(cat, l.part, l.color) }));
  const m = await cachedMarket(source, currency, keyed.map((x) => x.bl.itemId), true);
  let total = 0; const seen: number[] = [];
  for (const { l, bl } of keyed) {
    let cond: 'N' | 'U' = l.cond === 'used' ? 'U' : 'N'; let usedFell = false;
    let q = bl.color === null ? undefined : m.quote(bl.itemId, bl.color, cond);
    // 중고 값이 없으면(아직 안 봤거나 중고로 파는 곳이 없다) 새것으로 대신 쳐서 줄에 알린다 — 값을 지어내지 않는다
    if (cond === 'U' && !q && bl.color !== null) { const n = m.quote(bl.itemId, bl.color, 'N'); if (n) { q = n; cond = 'N'; usedFell = true; } }
    const alt = bl.color === null ? { new: null, used: null } : { new: altUnit(m.quote(bl.itemId, bl.color, 'N'), basis, l.qty), used: altUnit(m.quote(bl.itemId, bl.color, 'U'), basis, l.qty) };
    if (q === undefined) { e.unknown++; e.unknownPieces += l.qty; rows.push(none(alt)); continue; }
    const at = m.at?.(bl.itemId, bl.color!, cond); if (at) seen.push(Date.parse(at));
    const rarity = rarityOf(q, l.qty);
    const hard = rarity === 'scarce' || rarity === 'rare' || rarity === 'unavailable' ? rarity : null;
    const u = q === null ? null : unitOfLine(q, basis, l.qty);
    rows.push({ state: q === null ? 'nostock' : 'priced', unit: u?.unit ?? null, subtotal: u ? Math.round(u.unit * l.qty * 100) / 100 : null, cond: cond === 'U' ? 'used' : 'new', basisFell: !!u?.fellBack, usedFell, short: u?.short ?? null, alt, hard, supply: q?.qty ?? null, lots: q?.lots ?? null, at: at ?? null });
    if (rarity === 'scarce' || rarity === 'rare' || rarity === 'unavailable') e.hard.push({ part: l.part, name: partInfo(cat, l.part).name, color: l.color, colorName: colorInfo(cat, l.color).name, qty: l.qty, rarity, supply: q?.qty ?? null, lots: q?.lots ?? null, checkedAt: at ?? null });
    if (q === null) { e.noStock++; e.noStockPieces += l.qty; continue; }
    e.priced++; e.pricedPieces += l.qty; total += u!.unit * l.qty; if (u!.fellBack) e.basisFallback++; if (usedFell) e.usedFallback++;
  }
  const order = { unavailable: 0, rare: 1, scarce: 2 } as const; e.hard.sort((a, b) => order[a.rarity] - order[b.rarity]);
  e.total = e.priced ? Math.round(total * 100) / 100 : null;
  if (seen.length) { e.oldest = new Date(Math.min(...seen)).toISOString(); e.newest = new Date(Math.max(...seen)).toISOString(); }
  e.fx = { rate: m.fx.rates[currency], date: m.fx.date, from: m.fx.from };
  return { estimate: e, rows };
}
