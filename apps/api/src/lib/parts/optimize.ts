// 부품 구매 최적화 (docs: ~/Downloads/LEFA-부품구매-최적화-설계.md, 층 1~3 · 4-c). LEFA는 사지도 팔지도 않는다 — 무엇을 어떤 조건으로 사면 좋은지만 계산하고
// BrickLink Wanted List로 넘긴다. 파일 · 네트워크를 읽지 않는 순수 함수 (시세는 Market으로 받는다) — 그래서 테스트할 수 있다.
//
// 순서가 중요하다: 앞 단계가 살 양을 줄일수록 뒤 단계가 싸진다.
//  1. 식별: LDraw → BrickLink 번호 · 색, 확실한지. 같은 부품의 다른 몰드(3023 · 3023b)는 한 줄의 후보로 묶는다
//  2. 살 양 줄이기: 내 부품(같은 색)을 보이는 자리에 먼저 쓰고, 안 보이는 자리는 남는 내 부품을 색과 상관없이 쓴다. 그래도 남은 안 보이는 자리는 "아무 색"
//  3. 시세: 후보(몰드 × 색 × 새것/중고)마다 판매 중인 값 · 수량으로 고른다 — 충분히 있는 것 중 가장 싼 것. 희소도 · 비용 집중
//  4. BrickLink용 줄: MAXPRICE(어림값 × 여유), CONDITION, 이유(REMARKS)
import type { Catalog } from '@lefa/pipeline/catalog';
import { BRICKLINK_TO_LDRAW } from './colors';
import { family } from './compare';
import { colorInfo, partInfo, toBrickLink } from './lookup';

export type Cond = 'N' | 'U';
/** 판매 중인 재고(stock) 시세 한 칸 — 계획의 통화로. null이면 물어봤는데 파는 곳이 없다 */
export type Quote = { unit: number; min: number | null; qty: number; lots: number };
export type Market = {
  /** undefined = 아직 모른다(안 물어봤다), null = 파는 곳 없음 */
  quote(itemId: string, blColor: number, cond: Cond): Quote | null | undefined;
  /** BrickLink에 알려진 이 부품의 색 (흔한 순). undefined = 모른다 */
  colors(itemId: string): { color: number; qty: number }[] | undefined;
};
export const NO_MARKET: Market = { quote: () => undefined, colors: () => undefined };

export type PlanPrefs = {
  /** 보이는 부품: 새것만 · 중고도 (더 싸고 충분하면) */
  visible: 'new' | 'any';
  /** 안 보이는 부품을 아무 색으로 */
  hiddenAnyColor: boolean;
  /** 내 부품 쓰기 (같은 색 → 보이는 자리, 남는 것 → 안 보이는 자리에 색 상관없이) */
  useMyParts: boolean;
  /** MAXPRICE 여유 */
  strictness: 'tight' | 'normal' | 'loose';
  /** 다른 몰드도 (3023 ↔ 3023b) */
  moulds: boolean;
};
export const DEFAULT_PREFS: PlanPrefs = { visible: 'new', hiddenAnyColor: true, useMyParts: true, strictness: 'normal', moulds: true };
export const MAX_FACTOR: Record<PlanPrefs['strictness'], number> = { tight: 1.2, normal: 1.5, loose: 2.5 };

export type WantLine = { part: string; color: number; qty: number };
/** 모델에서 이 부품 · 색이 몇 개 쓰이고 그중 몇 개가 밖에서 안 보이는지 (리비전의 analysis.json) */
export type Usage = Map<string, { total: number; hidden: number }>;
export type Owned = { part: string; color: number; qty: number; needsCheck?: string | null }[];

export type PlanInput = {
  lines: WantLine[];
  /** 내 부품 (needsCheck가 있는 것은 쓰지 않는다) */
  owned: Owned;
  /** 목록을 만들 때 이미 내 부품을 뺐는지 ("missing parts" 목록) — 그러면 같은 색 부품은 다시 빼지 않는다 */
  ownedSubtracted: boolean;
  /**
   * 내 부품 중 모델의 다른 자리가 이미 쓰는 양 (부품:색 → 개수). 리비전이 있으면 모델 전체의 개수, 없으면 목록의 개수.
   * 남는 내 부품만 안 보이는 자리에 돌려 쓴다
   */
  demand: Map<string, number>;
  usage: Usage | null;
  prefs: PlanPrefs;
  cat: Catalog;
};

export type Rarity = 'common' | 'scarce' | 'rare' | 'unavailable' | 'unknown';
export type Reason = { kind: 'mould' | 'condition' | 'hidden_color' | 'own_any_color' | 'owned' | 'scarce' | 'check' | 'no_price'; text: string };
export type Buy = {
  itemId: string; blColor: number | null; color: number | null; colorName: string; qty: number; condition: Cond | 'X';
  hidden: boolean; unit: number | null; maxPrice: number | null; supply: number | null; lots: number | null; rarity: Rarity; reasons: Reason[];
};
export type PlanLine = {
  part: string; color: number; name: string; colorName: string; need: number;
  /** 내 부품으로 채운 것: 같은 색 · 다른 색(안 보이는 자리) */
  ownSame: number; ownOther: { part: string; color: number; qty: number }[];
  hidden: number; buys: Buy[]; confidence: 'sure' | 'check'; check: string | null;
  /** 이 줄을 손대지 않고 산다면 (원래 번호 · 색, 기본 조건) */
  naive: number | null; cost: number | null;
};
export type Savings = { owned: number; ownAnyColor: number; hiddenColor: number; condition: number; mould: number };
export type Plan = {
  lines: PlanLine[];
  totals: { naive: number | null; cost: number | null; priced: number; unpriced: number; pieces: number; buyPieces: number; hiddenPieces: number; ownedPieces: number };
  savings: Savings;
  /** 먼저 볼 줄 — 확인 필요 · 못 구함 · 희소 · 비용이 몰린 줄 */
  review: { part: string; color: number; why: 'check' | 'unavailable' | 'rare' | 'scarce' | 'costly'; share?: number }[];
  /**
   * 보이는 자리를 새것만으로 계획했을 때: 중고도 허용하면 얼마나 줄어드는지 (비싼 줄 몇 개만 중고 시세를 본다 — USED_CHECK_LINES).
   * lines: 중고가 훨씬 싼 줄, onlyUsed: 새것은 팔지 않고 중고만 있는 줄, checked: 중고 시세를 본 줄
   */
  used?: { saving: number; lines: number; onlyUsed: number; checked: number };
};

const key = (part: string, color: number) => `${part.toLowerCase()}:${color}`;
const COND_ORDER: Cond[] = ['N', 'U'];
/** 새것만일 때 중고 시세를 견줘 볼 줄 수 — 비용이 큰 줄부터 (BrickLink 호출을 계획 하나에 이만큼만 더 쓴다) */
export const USED_CHECK_LINES = 40;
/** 안 보이는 자리에 볼 색 후보 수 (많이 나온 색부터, 충분히 있는 것이 나오면 멈춘다) */
export const HIDDEN_COLOR_CANDIDATES = 4;

export function rarityOf(q: Quote | null | undefined, need: number): Rarity {
  if (q === undefined) return 'unknown';
  if (!q || q.qty <= 0) return 'unavailable';
  if (q.qty < need * 2) return 'rare';
  if (q.qty < need * 5 || q.lots < 3) return 'scarce';
  return 'common';
}

const families = new WeakMap<Catalog, Map<string, [string, string][]>>();
/** 계열(3023 · 3023b → 3023)마다 [LDraw 번호, BrickLink 번호] — 카탈로그마다 한 번 만든다 */
function familyIndex(cat: Catalog): Map<string, [string, string][]> {
  let f = families.get(cat); if (f) return f;
  f = new Map();
  for (const [id, [name, bl]] of Object.entries(cat.parts)) if (bl && !name.startsWith('~')) { const k = family(id); f.set(k, [...(f.get(k) ?? []), [id, bl]]); }
  families.set(cat, f); return f;
}

/** 한 줄의 BrickLink 품목 후보: 원래 번호 + (moulds면) 같은 계열의 다른 몰드 */
export function itemCandidates(cat: Catalog, part: string, color: number, moulds: boolean): { itemId: string; ldraw: string }[] {
  const base = toBrickLink(cat, part, color).itemId;
  const out = new Map<string, { itemId: string; ldraw: string }>([[base.toLowerCase(), { itemId: base, ldraw: part }]]);
  if (moulds) for (const [id, bl] of familyIndex(cat).get(family(part)) ?? []) if (!out.has(bl.toLowerCase())) out.set(bl.toLowerCase(), { itemId: bl, ldraw: id });
  return [...out.values()];
}

type Option = { itemId: string; blColor: number; cond: Cond; q: Quote | null | undefined };
/** 충분히 있는 것(필요의 2배 이상) 중 가장 싼 것. 없으면 가장 많이 있는 것. 시세를 모르면 null */
function pick(options: Option[], need: number): Option | null {
  const priced = options.filter((o) => o.q);
  if (!priced.length) return null;
  const enough = priced.filter((o) => o.q!.qty >= need * 2);
  const pool = enough.length ? enough : priced;
  return pool.reduce((a, b) => {
    const pa = enough.length ? a.q!.unit : -a.q!.qty; const pb = enough.length ? b.q!.unit : -b.q!.qty;
    return pb < pa ? b : a;
  });
}

/**
 * 시세를 물어야 할 것 — 워커가 이것을 채운 뒤 다시 부르고, 더 물을 것이 없을 때 optimize한다. BrickLink 호출을 아끼려고 조금씩 묻는다:
 *  - 보이는 자리: 원래 몰드만 먼저. 거기서 충분히 살 수 없을 때만 다른 몰드
 *  - 안 보이는 자리: 색 목록 → 가장 많이 나온 색의 중고 → (모자라면) 새것 → 다음 색 … 충분히 있는 것이 나오면 멈춘다
 *  - 견줄 값: 원래 번호 · 색 · 새것
 *  - 새것만일 때: 새것 시세를 다 안 뒤, 비용이 큰 줄(새것이 없는 줄 먼저)의 중고 — "중고를 허용하면" 안내용
 */
export function marketNeeds(input: PlanInput, market: Market): { colors: string[]; quotes: { itemId: string; blColor: number; cond: Cond }[] } {
  const colors = new Set<string>(); const quotes = new Map<string, { itemId: string; blColor: number; cond: Cond }>();
  const want = (itemId: string, blColor: number, cond: Cond) => { if (market.quote(itemId, blColor, cond) === undefined) quotes.set(`${itemId}:${blColor}:${cond}`, { itemId, blColor, cond }); };
  const enough = (q: Quote | null | undefined, need: number) => !!q && q.qty >= need * 2;
  for (const a of allocate(input)) {
    const cands = itemCandidates(input.cat, a.line.part, a.line.color, input.prefs.moulds);
    const bl = toBrickLink(input.cat, a.line.part, a.line.color).color;
    if (a.visible > 0 && bl !== null) {
      const conds: Cond[] = input.prefs.visible === 'any' ? COND_ORDER : ['N'];
      for (const c of cands) {
        for (const cond of conds) want(c.itemId, bl, cond);
        const qs = conds.map((cond) => market.quote(c.itemId, bl, cond));
        if (qs.some((q) => q === undefined) || qs.some((q) => enough(q, a.visible))) break; // 아직 모르거나 이 몰드로 충분하다
      }
    }
    if (a.hidden > 0) {
      hidden: for (const c of cands) {
        let cols: number[];
        if (input.prefs.hiddenAnyColor) {
          const known = market.colors(c.itemId);
          if (known === undefined) { colors.add(c.itemId); break; }
          cols = known.slice(0, HIDDEN_COLOR_CANDIDATES).map((k) => k.color);
          if (!cols.length && bl !== null) cols = [bl];
        } else cols = bl === null ? [] : [bl];
        for (const col of cols) for (const cond of ['U', 'N'] as const) {
          const q = market.quote(c.itemId, col, cond);
          if (q === undefined) { want(c.itemId, col, cond); break hidden; }
          if (enough(q, a.hidden)) break hidden;
        }
      }
    }
    if (bl !== null) want(cands[0]!.itemId, bl, 'N');
  }
  if (input.prefs.visible === 'new') for (const x of usedCheckLines(input, market) ?? []) want(x.itemId, x.blColor, 'U');
  return { colors: [...colors], quotes: [...quotes.values()] };
}

/** 중고 시세를 견줘 볼 보이는 줄: 새것 비용이 큰 줄부터 USED_CHECK_LINES개 (새것이 없는 줄이 맨 앞). 새것 시세를 아직 다 모르면 null */
function usedCheckLines(input: PlanInput, market: Market): { itemId: string; blColor: number }[] | null {
  const rows: { itemId: string; blColor: number; weight: number }[] = [];
  for (const a of allocate(input)) {
    if (a.visible <= 0) continue;
    const bl = toBrickLink(input.cat, a.line.part, a.line.color).color; if (bl === null) continue;
    const itemId = itemCandidates(input.cat, a.line.part, a.line.color, false)[0]!.itemId;
    const n = market.quote(itemId, bl, 'N');
    if (n === undefined) return null;
    rows.push({ itemId, blColor: bl, weight: n ? n.unit * a.visible : Infinity });
  }
  return rows.sort((x, y) => y.weight - x.weight).slice(0, USED_CHECK_LINES);
}

type Alloc = { line: WantLine; need: number; hiddenTotal: number; ownSame: number; ownOther: { part: string; color: number; qty: number }[]; visible: number; hidden: number };
/**
 * 층 2: 줄마다 보이는 · 안 보이는 개수를 나누고 내 부품을 나눠 준다.
 * 같은 색 내 부품은 보이는 자리부터 (안 보이는 자리는 다른 색으로도 채울 수 있으니까), 남는 내 부품은 같은 계열이면 색과 상관없이 안 보이는 자리에
 */
function allocate(input: PlanInput): Alloc[] {
  const { prefs } = input;
  const pool = new Map<string, number>(); // 부품:색 → 쓸 수 있는 내 부품
  if (prefs.useMyParts) for (const o of input.owned) if (!o.needsCheck && o.qty > 0) pool.set(key(o.part, o.color), (pool.get(key(o.part, o.color)) ?? 0) + o.qty);
  // 모델의 다른 자리 · 목록의 다른 줄이 쓰는 같은 색 부품은 먼저 잡아 둔다 (이 계획이 돌려 쓰지 않게)
  const reserved = new Map<string, number>();
  for (const [k, n] of input.demand) { const have = pool.get(k) ?? 0; const r = Math.min(have, n); if (r) { reserved.set(k, r); pool.set(k, have - r); } }
  const out: Alloc[] = [];
  for (const line of input.lines) {
    const need = line.qty; if (need <= 0) continue;
    const k = key(line.part, line.color);
    const u = input.usage?.get(k);
    const hiddenTotal = u && u.total > 0 ? Math.min(need, Math.round((need * u.hidden) / u.total)) : 0;
    let visible = need - hiddenTotal; let hidden = hiddenTotal;
    let ownSame = 0;
    if (!input.ownedSubtracted) {
      // 잡아 둔 것 중 이 줄의 몫 = 이 줄이 바로 그 수요다
      const mine = Math.min(reserved.get(k) ?? 0, need);
      reserved.set(k, (reserved.get(k) ?? 0) - mine);
      ownSame = mine;
      const v = Math.min(visible, mine); visible -= v; hidden -= Math.min(hidden, mine - v);
    }
    out.push({ line, need, hiddenTotal, ownSame, ownOther: [], visible, hidden });
  }
  // 남는 내 부품을 안 보이는 자리에 — 정확히 같은 번호 먼저, 그다음 같은 계열. 수요가 많은 줄부터
  if (prefs.useMyParts && prefs.hiddenAnyColor) {
    for (const a of [...out].sort((x, y) => y.hidden - x.hidden)) {
      if (a.hidden <= 0) continue;
      const fam = family(a.line.part);
      const sources = [...pool].filter(([k2, n]) => n > 0 && family(k2.split(':')[0]!) === fam)
        .sort(([k1, n1], [k2, n2]) => Number(k2.startsWith(`${a.line.part.toLowerCase()}:`)) - Number(k1.startsWith(`${a.line.part.toLowerCase()}:`)) || n2 - n1);
      for (const [k2, n] of sources) {
        if (a.hidden <= 0) break;
        const take = Math.min(n, a.hidden); const [part, color] = k2.split(':');
        pool.set(k2, n - take); a.hidden -= take; a.ownOther.push({ part: part!, color: Number(color), qty: take });
      }
    }
  }
  return out;
}

/** 층 1~4: 계획. 시세를 모르는 줄도 계획에 들어간다 (값만 비고, 이유에 적는다) */
export function optimize(input: PlanInput, market: Market): Plan {
  const { cat, prefs } = input;
  const savings: Savings = { owned: 0, ownAnyColor: 0, hiddenColor: 0, condition: 0, mould: 0 };
  const lines: PlanLine[] = [];
  for (const a of allocate(input)) {
    const { line } = a;
    const base = toBrickLink(cat, line.part, line.color);
    const cands = itemCandidates(cat, line.part, line.color, prefs.moulds);
    const naiveQ = base.color === null ? undefined : market.quote(base.itemId, base.color, 'N');
    const naiveUnit = naiveQ ? naiveQ.unit : null;
    const buys: Buy[] = [];
    const ldrawOf = (bl: number) => BRICKLINK_TO_LDRAW[bl] ?? null;
    const buyFrom = (o: Option | null, qty: number, hidden: boolean, fallbackReasons: Reason[]): Buy => {
      if (!o) {
        return { itemId: base.itemId, blColor: base.color, color: line.color, colorName: colorInfo(cat, line.color).name, qty, condition: hidden || prefs.visible === 'any' ? 'X' : 'N', hidden,
          unit: null, maxPrice: null, supply: null, lots: null, rarity: 'unknown', reasons: fallbackReasons };
      }
      const reasons: Reason[] = [];
      const ld = ldrawOf(o.blColor);
      if (o.itemId.toLowerCase() !== base.itemId.toLowerCase()) reasons.push({ kind: 'mould', text: `Same part, other mould (${o.itemId} instead of ${base.itemId}) — cheaper or easier to find` });
      if (hidden && o.blColor !== base.color) reasons.push({ kind: 'hidden_color', text: `Hidden inside the model, so any colour works — ${ld !== null ? colorInfo(cat, ld).name : `BrickLink colour ${o.blColor}`} is the best value` });
      if (o.cond === 'U') reasons.push({ kind: 'condition', text: hidden ? 'Hidden, so used is fine' : 'Used is clearly cheaper and there is plenty' });
      const rarity = rarityOf(o.q, qty);
      if (rarity === 'rare' || rarity === 'scarce' || rarity === 'unavailable') reasons.push({ kind: 'scarce', text: rarity === 'unavailable' ? 'Nobody is selling this right now' : `Only ${o.q!.qty.toLocaleString('en')} for sale in ${o.q!.lots} lots` });
      const unit = o.q ? o.q.unit : null;
      return {
        itemId: o.itemId, blColor: o.blColor, color: ld, colorName: ld !== null ? colorInfo(cat, ld).name : `BrickLink colour ${o.blColor}`, qty, condition: o.cond, hidden,
        unit, maxPrice: unit === null ? null : Math.max(unit, Math.round(unit * MAX_FACTOR[prefs.strictness] * 100) / 100), supply: o.q?.qty ?? null, lots: o.q?.lots ?? null, rarity, reasons,
      };
    };
    const checkReasons: Reason[] = base.check ? [{ kind: 'check', text: `Check: ${base.check}` }] : [];
    const noPrice: Reason[] = [...checkReasons, { kind: 'no_price', text: 'No price yet' }];
    // 보이는 자리: 같은 색, 몰드 · 조건만 고른다
    if (a.visible > 0) {
      const opts: Option[] = base.color === null ? [] : cands.flatMap((c) => (prefs.visible === 'any' ? COND_ORDER : ['N' as const]).map((cond) => ({ itemId: c.itemId, blColor: base.color!, cond, q: market.quote(c.itemId, base.color!, cond) })));
      // 중고는 15% 넘게 싸야 고른다 (새것을 기본으로)
      let o = pick(opts, a.visible);
      if (o?.cond === 'U') { const n = pick(opts.filter((x) => x.cond === 'N' && x.itemId === o!.itemId), a.visible); if (n && n.q && o.q && o.q.unit > n.q.unit * 0.85) o = n; }
      const b = buyFrom(o, a.visible, false, noPrice);
      if (o) b.reasons.unshift(...checkReasons);
      buys.push(b);
    }
    // 안 보이는 자리: 몰드 × (원래 색 + 흔한 색) × 새것 · 중고
    if (a.hidden > 0) {
      const colorsOf = (itemId: string) => {
        const list = base.color === null ? [] : [base.color];
        if (prefs.hiddenAnyColor) for (const k of market.colors(itemId)?.slice(0, HIDDEN_COLOR_CANDIDATES) ?? []) if (!list.includes(k.color)) list.push(k.color);
        return list;
      };
      const opts: Option[] = cands.flatMap((c) => colorsOf(c.itemId).flatMap((blColor) => COND_ORDER.map((cond) => ({ itemId: c.itemId, blColor, cond, q: market.quote(c.itemId, blColor, cond) }))));
      const o = pick(opts, a.hidden);
      const b = buyFrom(o, a.hidden, true, prefs.hiddenAnyColor ? [...noPrice, { kind: 'hidden_color', text: 'Hidden inside the model — any colour works' }] : noPrice);
      if (o) b.reasons.unshift(...checkReasons);
      buys.push(b);
    }
    const cost = buys.every((b) => b.unit !== null) ? buys.reduce((s, b) => s + b.unit! * b.qty, 0) : null;
    const naive = naiveUnit === null ? null : naiveUnit * a.need;
    // 절감 내역 (같은 단위값으로): 내 부품 · 남는 내 부품 · 안 보이는 자리의 색 · 조건 · 몰드
    if (naiveUnit !== null) {
      savings.owned += a.ownSame * naiveUnit;
      savings.ownAnyColor += a.ownOther.reduce((s, x) => s + x.qty, 0) * naiveUnit;
      for (const b of buys) {
        if (b.unit === null) continue;
        const d = (naiveUnit - b.unit) * b.qty;
        const kind = b.hidden && b.blColor !== base.color ? 'hiddenColor' : b.itemId.toLowerCase() !== base.itemId.toLowerCase() ? 'mould' : b.condition === 'U' ? 'condition' : null;
        if (kind) savings[kind] += d;
      }
    }
    lines.push({
      part: line.part, color: line.color, name: partInfo(cat, line.part).name, colorName: colorInfo(cat, line.color).name, need: a.need, ownSame: a.ownSame, ownOther: a.ownOther,
      hidden: a.hiddenTotal, buys: buys.filter((b) => b.qty > 0), confidence: base.check ? 'check' : 'sure', check: base.check, naive, cost,
    });
  }
  const priced = lines.filter((l) => l.cost !== null);
  const sum = (f: (l: PlanLine) => number) => lines.reduce((s, l) => s + f(l), 0);
  const cost = priced.length === lines.length && lines.length ? sum((l) => l.cost!) : priced.length ? priced.reduce((s, l) => s + l.cost!, 0) : null;
  const naiveAll = lines.every((l) => l.naive !== null) && lines.length ? sum((l) => l.naive!) : null;
  // 먼저 볼 줄: 확인 필요 → 못 구함 → 희소 → 비용이 몰린 줄 (값이 큰 순으로 더해 절반이 될 때까지, 최대 8줄)
  const review: Plan['review'] = [];
  for (const l of lines) if (l.confidence === 'check') review.push({ part: l.part, color: l.color, why: 'check' });
  for (const l of lines) {
    const worst = l.buys.map((b) => b.rarity).find((r) => r === 'unavailable') ?? l.buys.map((b) => b.rarity).find((r) => r === 'rare') ?? l.buys.map((b) => b.rarity).find((r) => r === 'scarce');
    if (worst === 'unavailable' || worst === 'rare' || worst === 'scarce') review.push({ part: l.part, color: l.color, why: worst });
  }
  const total = priced.reduce((s, l) => s + l.cost!, 0);
  if (total > 0) {
    let run = 0;
    for (const l of [...priced].sort((x, y) => y.cost! - x.cost!).slice(0, 8)) {
      if (run >= total / 2) break;
      const share = l.cost! / total;
      if (share < 0.05) break;
      run += l.cost!;
      if (!review.some((r) => r.part === l.part && r.color === l.color)) review.push({ part: l.part, color: l.color, why: 'costly', share: Math.round(share * 1000) / 1000 });
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  // 새것만이면: 같은 시세로 중고도 허용한 계획과 줄마다 견준다
  let used: Plan['used'];
  if (prefs.visible === 'new') {
    const alt = optimize({ ...input, prefs: { ...prefs, visible: 'any' } }, market);
    used = { saving: 0, lines: 0, onlyUsed: 0, checked: 0 };
    const checked = new Set((usedCheckLines(input, market) ?? []).filter((x) => market.quote(x.itemId, x.blColor, 'U') !== undefined).map((x) => `${x.itemId}:${x.blColor}`));
    used.checked = checked.size;
    lines.forEach((l, i) => {
      const b = alt.lines[i]!;
      if (!b.buys.some((x) => !x.hidden && x.condition === 'U')) return;
      if (l.cost === null && b.cost !== null) used!.onlyUsed++;
      else if (l.cost !== null && b.cost !== null && b.cost < l.cost) { used!.saving += l.cost - b.cost; used!.lines++; }
    });
    used.saving = round(used.saving);
  }
  return {
    used,
    lines,
    totals: {
      naive: naiveAll === null ? null : round(naiveAll), cost: cost === null ? null : round(cost), priced: priced.length, unpriced: lines.length - priced.length,
      pieces: sum((l) => l.need), buyPieces: sum((l) => l.buys.reduce((s, b) => s + b.qty, 0)), hiddenPieces: sum((l) => l.hidden),
      ownedPieces: sum((l) => l.ownSame + l.ownOther.reduce((s, x) => s + x.qty, 0)),
    },
    savings: { owned: round(savings.owned), ownAnyColor: round(savings.ownAnyColor), hiddenColor: round(savings.hiddenColor), condition: round(savings.condition), mould: round(savings.mould) },
    review,
  };
}

/** 계획 → BrickLink Wanted List 줄. which: 전부 · 희소한 줄만(먼저 채울 것) · 나머지(Easy Buy에) */
export function planItems(plan: Plan, which: 'all' | 'rare' | 'rest' = 'all'): { itemId: string; color: number | null; qty: number; condition: 'new' | 'used' | 'any'; maxPrice: number | null; remarks: string }[] {
  const hard = (b: Buy) => b.rarity === 'rare' || b.rarity === 'unavailable' || b.rarity === 'scarce';
  return plan.lines.flatMap((l) => l.buys.filter((b) => which === 'all' || (which === 'rare') === hard(b)).map((b) => ({
    itemId: b.itemId, color: b.blColor, qty: b.qty, condition: b.condition === 'N' ? 'new' as const : b.condition === 'U' ? 'used' as const : 'any' as const, maxPrice: b.maxPrice,
    remarks: [`LEFA: LDraw ${l.part}/${l.color}`, ...b.reasons.map((r) => r.text)].join(' · ').slice(0, 250),
  })));
}
