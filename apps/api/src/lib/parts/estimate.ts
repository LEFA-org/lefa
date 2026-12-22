// 빠른 어림값 (09-07 · 09-11): 계획을 돌리기 전에, 이미 캐시에 있는 시세만으로 지금 목록이 얼마쯤인지. 화면을 열 때 BrickLink에 묻지 않는다.
// 모르는 값은 0으로 치지 않는다 — "몇 줄 중 몇 줄의 값을 안다"와 모르는 개수를 같이 말한다. 견적이 아니라 어림값이다
import { desc, eq } from 'drizzle-orm';
import { wantedPlans } from '@lefa/db';
import { db } from '../db';
import { catalog, colorInfo, partInfo } from './catalog';
import { CURRENCIES, cachedMarket, marketSource, type Currency, type Source } from './market';
import { toBrickLink } from './lookup';
import { fillUnit, fillUnitAny } from './fill-price';
import { allocateFromLots, MICRO, settleMoney, type AllocDemand, type MissingByReason } from './allocate';
import { ESTIMATE_ENGINE_VERSION, estimateInputHash, estimateSelectionHash } from './estimate-hash';
import { detailRetryable } from './quote-detail';
import { rarityOf, type Quote, type Rarity } from './optimize';
import { PRICE_BASIS, type PriceBasis } from './estimate-basis-config';

export type { PriceBasis };

/** bl: 창작자가 정한 BrickLink 번호 · 색 (부품 확인, PT02) — 있으면 카탈로그로 맞추지 않고 그것으로 값을 본다 */
export type EstimateLine = { part: string; color: number; qty: number; cond?: 'new' | 'used' | 'any' | null; bl?: { itemId: string; color: number | null } };
/** 구하기 어려운 줄 (09-08): 캐시에 있는 판매 중 재고에서만 나온다 — 재고가 적거나 없다는 뜻이지 단종이라는 뜻이 아니다 */
export type HardLine = { part: string; name: string; color: number; colorName: string; qty: number; rarity: Extract<Rarity, 'scarce' | 'rare' | 'unavailable'>; supply: number | null; lots: number | null; checkedAt: string | null };
/** 계산 결과의 식별 · 수량 · 가격 (PRD §5.1). 화면은 금액을 다시 계산하지 않고 이것을 읽는다 */
export type CalcInfo = {
  estimateId: string; revisionId: string | null; inputHash: string; /** 시세 시각 없이 고른 것만의 해시 (늦은 응답 가드용) */ selectionHash: string; engineVersion: number; scope: 'work' | 'plan' | 'lines';
  basis: PriceBasis; currency: Currency;
  /** 낱개 수: 원본 요구 = 보유 사용 + 구매 필요, 구매 필요 = 가격 확인 + 미확인 (미확인은 이유별로 한 번씩만) */
  requiredQty: number; ownedQty: number; buyQty: number; pricedQty: number; unpricedQty: number; missingByReason: MissingByReason;
  /** 줄(부품 종류) 수: 전체 · 전량 확인 · 아직 다 못 본 */
  kinds: { total: number; priced: number; unpriced: number };
  /** 확인한 수량의 합 (확인한 것이 없으면 null) · 전량 합계 (미확인이 남으면 null — 이 값이 있어야 "전체 예상 부품가"로 보인다) */
  pricedSubtotal: number | null; fullPartsTotal: number | null;
  /** 확인한 수량의 합 (정수 마이크로 단위, 반올림하기 전). 다른 통화로 바꿀 때 이것을 곱한다 */
  pricedSubtotalMicro: number | null;
  /** 배송비는 이번 범위에서 계산하지 않는다: 합계는 늘 null */
  shippingStatus: 'not_included'; landedTotal: null;
  /** 가장 이르게 · 가장 늦게 본 시세 시각, 환율 (내장 환율이면 참고 환율) */
  quoteOldestAt: string | null; quoteNewestAt: string | null;
  fxRate: number | null; fxDate: string | null; fxSource: 'ecb' | 'builtin' | null;
  /** 평균가 기준이면 금액은 "평균가 기준 추정"이다 */
  priceKind: 'quantity_fill' | 'average_estimate';
  /** 단가별 수량을 못 본 칸의 가장 이른 재시도 시각 (실패 · 하루 한도) */
  detailRetryAt: string | null;
};
export type CalcContext = { scope?: CalcInfo['scope']; revisionId?: string | null; ownedQty?: number; /** 해시 입력 확장 (재고 버전 · ownedSubtracted 등) */ hashExtra?: Record<string, unknown> };

export type Estimate = {
  currency: Currency; source: Source | null;
  /** 단가를 무엇으로 쳤는지: 평균(qty_avg_price, 평균가 기준 추정) · 최저가(수량 기준 부품가: 필요한 수량을 싼 매물부터 채운 금액, D37). 못 채우는 수량은 평균으로 대신하지 않고 미확인으로 남긴다 */
  basis: PriceBasis;
  /** 옛 필드 (호환): 이제 평균 · 새것으로 대신 계산하는 줄은 없다 — 늘 0 */
  basisFallback: number; usedFallback: number;
  /** 확인한 수량의 합 (pricedSubtotal과 같다). 확인한 것이 없으면 null (0이 아니다). 미확인 수량이 남았는지는 calc.fullPartsTotal로 */
  total: number | null;
  lines: number; pieces: number;
  /** 줄 수: 값을 아는 줄(일부만 알아도) · 지금 파는 곳이 없는 줄 · 아직 시세를 못 본 줄 (BrickLink 색이 없는 줄 포함) · 낱개 수 */
  priced: number; noStock: number; unknown: number;
  pricedPieces: number; noStockPieces: number; unknownPieces: number;
  /** 캐시에서 읽은 시세 중 가장 오래된 · 가장 새 시각 (ISO) */
  oldest: string | null; newest: string | null;
  fx: { rate: number; date: string | null; from: 'ecb' | 'builtin' } | null;
  /** 구하기 어려운 줄: 없는 것 → 아주 적은 것 → 적은 것 순 */
  hard: HardLine[];
  calc: CalcInfo;
};

/** 줄 하나의 시세 (Parts 탭 표). 값이 없으면 0이 아니라 null */
export type LinePrice = {
  /** priced: 전량 확인 · partial: 일부만 확인 · nostock: 지금 파는 곳이 없다 · unknown: 아직 못 봤다 / 상세를 못 봤다 / 번호가 없다 */
  state: 'priced' | 'partial' | 'nostock' | 'unknown';
  /** 확인한 수량의 가중 평균 단가 (소수 6자리까지) · 확인한 수량의 금액. 확인한 것이 없으면 null */
  unit: number | null; subtotal: number | null;
  /** 낱개: 확인한 수 · 못 본 수 · 못 본 이유별 수 */
  pricedQty: number; unpricedQty: number; missing: MissingByReason;
  /** 어느 상태로 쳤나: 'used' = "새것과 중고 포함"(저장값 그대로. 새것과 중고 매물 중 싼 것부터 채운다 — lib/parts/price-cond) · 옛 필드(늘 false: 대신 계산하지 않는다) · 시장 전체 수량이 필요한 수량보다 적다 */
  cond: 'new' | 'used'; basisFell: boolean; usedFell: boolean; short: { have: number; need: number } | null;
  /** 두 상태의 단가를 나란히 (지금 가격 기준으로 이 줄만 볼 때): new = 새것만 · used = 새것과 중고 포함(싼 매물부터). null = 모른다(아직 안 봤거나 파는 곳이 없다) */
  alt: { new: number | null; used: number | null };
  /** alt 단가가 필요 수량 전부를 채운 값인가 (아니면 확인된 수량만의 평균이라 단가 × 수량을 소계로 쓰지 않는다) */
  altFull: { new: boolean; used: boolean };
  hard: HardLine['rarity'] | null; supply: number | null; lots: number | null; at: string | null;
  /** 단가별 수량을 못 봤을 때의 참고값: 가장 싼 매물의 단가 (소계에 쓰지 않는다) */
  referenceMin: number | null;
  /** 단가별 수량을 못 봤을 때 다시 조회하면 채워질 수 있나 (옛 캐시 · 실패 · 한도). 빈 응답이나 조회 상한 25개 너머는 다시 물어도 같다 */
  detailRetryable: boolean;
};

export const isCurrency = (c: unknown): c is Currency => (CURRENCIES as readonly string[]).includes(c as string);

/** 이 사람이 마지막에 계획한 통화 (없으면 KRW) */
export async function preferredCurrency(userId: string): Promise<Currency> {
  const [p] = await db.select({ c: wantedPlans.currency }).from(wantedPlans).where(eq(wantedPlans.ownerId, userId)).orderBy(desc(wantedPlans.createdAt)).limit(1);
  return isCurrency(p?.c) ? p.c : 'KRW';
}

export async function quickEstimate(lines: EstimateLine[], currency: Currency, basis: PriceBasis = PRICE_BASIS.default, ctx?: CalcContext): Promise<Estimate> {
  return (await quickEstimateRows(lines, currency, basis, ctx)).estimate;
}

const decimalsOf = (c: Currency) => (c === 'KRW' || c === 'JPY' ? 0 : 2);
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** 허용한 상태의 시세 칸들을 하나로 (희소도 · 재고 수 표시용). 칸이 하나면 그대로, 둘이면 파는 칸만 합친다 — 파는 칸이 없을 때 모르는 칸이 있으면 undefined, 모두 "파는 곳 없음"이면 null */
function askedQuote(quotes: (Quote | null | undefined)[]): Quote | null | undefined {
  if (quotes.length === 1) return quotes[0];
  const known = quotes.filter((x): x is Quote => !!x && x.qty > 0);
  if (!known.length) return quotes.some((x) => x === undefined) ? undefined : null;
  if (known.length === 1) return known[0];
  const qty = known.reduce((t, x) => t + x.qty, 0);
  const mins = known.map((x) => x.min).filter((x): x is number => x !== null);
  return { unit: known.reduce((t, x) => t + x.unit * x.qty, 0) / qty, min: mins.length ? Math.min(...mins) : null, qty, lots: known.reduce((t, x) => t + x.lots, 0) };
}

/**
 * quickEstimate + 줄마다의 시세 (lines와 같은 순서). 캐시만 읽는다.
 * 같은 BrickLink 품목 · 색 · 허용 상태의 줄은 합쳐서 매물을 한 번씩만 배정한다 (allocateFromLots) — 줄마다 같은 매물을 다시 쓰지 않는다.
 * 줄의 cond: 'new' 새것만 · 'any' 새것과 중고 중 싼 매물부터("새것과 중고 포함", 작품의 가격 상태 'used'가 이것이다 — lib/parts/price-cond) · 'used' 중고만(구매 계획의 옛 줄).
 * 새것으로 대신 쳐서 합계에 넣지 않는다: 허용한 상태에 매물이 모자라면 그 수량은 미확인(재고 부족)으로 남는다
 */
export async function quickEstimateRows(lines: EstimateLine[], currency: Currency, basis: PriceBasis = PRICE_BASIS.default, ctx: CalcContext = {}): Promise<{ estimate: Estimate; rows: LinePrice[] }> {
  const source = marketSource(); const cat = await catalog();
  const pieces = lines.reduce((s, l) => s + l.qty, 0);
  const allocBasis = basis === 'average' ? 'average' as const : 'lowest' as const;
  // LDraw 라이브러리에 없는 부품(번호를 아직 안 정한 줄)은 BrickLink에서 찾을 수 없다 — 시세를 묻지 않으니 "미조회"가 아니라 "매핑 필요"다
  const keyed = lines.map((l) => { const bl: { itemId: string; color: number | null; check?: string | null } = l.bl ?? toBrickLink(cat, l.part, l.color); return { l, bl: { ...bl, color: bl.check?.includes('isn’t in the LDraw library') ? null : bl.color } }; });
  const m = source ? await cachedMarket(source, currency, keyed.map((x) => x.bl.itemId), true) : null;
  const quote = (i: string, c: number, cond: 'N' | 'U') => m?.quote(i, c, cond);
  const demands: AllocDemand[] = keyed.map(({ l, bl }, i) => ({ id: String(i), itemId: bl.color === null ? null : bl.itemId, blColor: bl.color, cond: l.cond === 'used' ? 'used' : l.cond === 'any' ? 'any' : 'new', qty: l.qty }));
  const r = allocateFromLots(demands, quote, allocBasis);
  const dec = decimalsOf(currency);
  const withCost = r.lines.map((x, i) => [x, i] as const).filter(([x]) => x.costMicro !== null);
  const settled = settleMoney(withCost.map(([x]) => x.costMicro!), dec);
  const subtotalAt = new Map(withCost.map(([, i], k) => [i, settled.rows[k]!]));

  const seen: number[] = []; const stamps: string[] = []; const hard: HardLine[] = [];
  const e: Estimate = { currency, source, basis, basisFallback: 0, usedFallback: 0, total: null, lines: lines.length, pieces, priced: 0, noStock: 0, unknown: 0, pricedPieces: 0, noStockPieces: 0, unknownPieces: 0, oldest: null, newest: null, fx: null, hard, calc: undefined as unknown as CalcInfo };
  let retryAt: string | null = null; let kindsPriced = 0;
  // "전체 매물이 이만큼뿐"은 줄이 아니라 같은 품목 · 색 · 상태 전체로 센다: 같은 부품 두 줄(각 100)에 재고가 100이면 줄마다 50이 아니라 "100개 필요 200개 · 재고 100"
  const groupKey = (i: number) => { const b = keyed[i]!.bl; return `${b.itemId}:${b.color}:${lines[i]!.cond ?? 'new'}`; };
  const tally = new Map<string, { have: number; need: number }>();
  keyed.forEach(({ l }, i) => { const g = tally.get(groupKey(i)) ?? { have: 0, need: 0 }; g.need += l.qty; g.have += l.qty - r.lines[i]!.missing.out_of_stock; tally.set(groupKey(i), g); });
  const rows: LinePrice[] = keyed.map(({ l, bl }, i) => {
    const a = r.lines[i]!;
    // 허용한 상태: 새것만(null · 'new') · 중고만('used', 구매 계획의 옛 줄) · 둘 다('any')
    const allowN = l.cond !== 'used'; const allowU = l.cond === 'used' || l.cond === 'any';
    const mapped = bl.color !== null;
    const qNew = mapped ? quote(bl.itemId, bl.color!, 'N') : undefined; const qUsed = mapped ? quote(bl.itemId, bl.color!, 'U') : undefined;
    const asked = [...(allowN ? [qNew] : []), ...(allowU ? [qUsed] : [])];
    const q = askedQuote(asked);
    const dateOf = (c: 'N' | 'U') => (mapped ? m?.at?.(bl.itemId, bl.color!, c) : undefined);
    const at = [allowN ? dateOf('N') : undefined, allowU ? dateOf('U') : undefined].filter((x): x is string => !!x).sort()[0];
    for (const c of ['N', 'U'] as const) { const when = dateOf(c); if (when && (c === 'N' ? allowN : allowU)) { seen.push(Date.parse(when)); stamps.push(`${bl.itemId}:${bl.color}:${c}:${when}`); } }
    for (const x of [allowN ? qNew : undefined, allowU ? qUsed : undefined]) { const detail = x?.detail; if (detail?.retryAt && a.missing.detail_unconfirmed > 0 && (!retryAt || detail.retryAt < retryAt)) retryAt = detail.retryAt; }
    const rarity = q === undefined ? 'unknown' : rarityOf(q, l.qty);
    const isHard = rarity === 'scarce' || rarity === 'rare' || rarity === 'unavailable' ? rarity : null;
    if (isHard) hard.push({ part: l.part, name: partInfo(cat, l.part).name, color: l.color, colorName: colorInfo(cat, l.color).name, qty: l.qty, rarity: isHard, supply: q?.qty ?? null, lots: q?.lots ?? null, checkedAt: at ?? null });
    // 새것과 중고 포함의 단가는 중고 시세를 본 뒤에만 안다 (아직 안 물었으면 null — 새것 값을 "중고 포함"이라고 보여 주지 않는다)
    const fNew = mapped ? fillUnit(qNew, l.qty, allocBasis) : null; const fAny = mapped && qUsed !== undefined ? fillUnitAny(qNew, qUsed, l.qty, allocBasis) : null;
    const priced = a.pricedQty > 0;
    const onlyStock = a.missing.out_of_stock === a.unpricedQty && a.unpricedQty > 0 && q !== undefined;
    const state: LinePrice['state'] = priced ? (a.unpricedQty === 0 ? 'priced' : 'partial') : onlyStock ? 'nostock' : 'unknown';
    if (priced) { e.priced++; if (a.unpricedQty === 0) kindsPriced++; } else if (state === 'nostock') e.noStock++; else e.unknown++;
    e.pricedPieces += a.pricedQty; e.noStockPieces += a.missing.out_of_stock; e.unknownPieces += a.missing.detail_unconfirmed + a.missing.not_looked_up + a.missing.needs_mapping;
    return {
      state, pricedQty: a.pricedQty, unpricedQty: a.unpricedQty, missing: a.missing,
      unit: priced ? r6(a.costMicro! / a.pricedQty / MICRO) : null, subtotal: subtotalAt.get(i) ?? null,
      cond: allowU ? 'used' : 'new', basisFell: false, usedFell: false, short: a.missing.out_of_stock > 0 ? { ...tally.get(groupKey(i))! } : null,
      alt: { new: fNew?.unit ?? null, used: fAny?.unit ?? null }, altFull: { new: fNew?.state === 'full', used: fAny?.state === 'full' },
      hard: isHard, supply: q?.qty ?? null, lots: q?.lots ?? null, at: at ?? null,
      referenceMin: q?.min ?? null, detailRetryable: asked.some((x) => !!x && detailRetryable(x)),
    };
  });
  const order = { unavailable: 0, rare: 1, scarce: 2 } as const; hard.sort((a, b) => order[a.rarity] - order[b.rarity]);
  // 살 것이 없고 보유로 채웠으면 0원(보유 완료). 줄도 보유도 없는 것(알 수 없음)과, 살 것이 있는데 값을 못 본 것은 null
  const allOwned = r.requiredQty === 0 && (ctx.ownedQty ?? 0) > 0;
  e.total = r.pricedQty > 0 ? settled.total : allOwned ? 0 : null;
  if (seen.length) { e.oldest = new Date(Math.min(...seen)).toISOString(); e.newest = new Date(Math.max(...seen)).toISOString(); }
  e.fx = m ? { rate: m.fx.rates[currency], date: m.fx.date, from: m.fx.from } : null;
  const scope = ctx.scope ?? 'lines'; const ownedQty = ctx.ownedQty ?? 0;
  const hashIn = {
    scope, revisionId: ctx.revisionId ?? null, basis: allocBasis, currency,
    lines: keyed.map(({ l, bl }) => ({ part: l.part, color: l.color, qty: l.qty, cond: l.cond ?? 'new', item: bl.itemId, blColor: bl.color })),
    quoteStamps: stamps, fx: e.fx ? { rate: e.fx.rate, date: e.fx.date, from: e.fx.from } : null,
  };
  const inputHash = estimateInputHash(hashIn, ctx.hashExtra); const selectionHash = estimateSelectionHash(hashIn, ctx.hashExtra);
  e.calc = {
    estimateId: `${scope}:${inputHash.slice(0, 16)}`, revisionId: ctx.revisionId ?? null, inputHash, selectionHash, engineVersion: ESTIMATE_ENGINE_VERSION, scope,
    basis, currency,
    requiredQty: r.requiredQty + ownedQty, ownedQty, buyQty: r.requiredQty, pricedQty: r.pricedQty, unpricedQty: r.unpricedQty, missingByReason: r.missingByReason,
    kinds: { total: lines.length, priced: kindsPriced, unpriced: lines.length - kindsPriced },
    pricedSubtotal: e.total, fullPartsTotal: allOwned ? 0 : r.unpricedQty === 0 && r.requiredQty > 0 ? e.total : null, pricedSubtotalMicro: allOwned ? 0 : r.subtotalMicro,
    shippingStatus: 'not_included', landedTotal: null,
    quoteOldestAt: e.oldest, quoteNewestAt: e.newest,
    fxRate: e.fx?.rate ?? null, fxDate: e.fx?.date ?? null, fxSource: e.fx?.from ?? null,
    priceKind: basis === 'average' ? 'average_estimate' : 'quantity_fill', detailRetryAt: retryAt,
  };
  return { estimate: e, rows };
}
