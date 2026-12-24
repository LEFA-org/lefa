// seller-plans 테스트용 생성기 · 보조. 시드 고정 난수로 lot · 판매자를 만든다 (DB · 네트워크 없음)
import type { CostModel, Group, GroupLots, SellerCost, SellerLot, SellerOrder, SellerTerms } from '../src/lib/parts/seller-plans';

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!,
    shuffle<T>(xs: readonly T[]): T[] {
      const a2 = [...xs];
      for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a2[i], a2[j]] = [a2[j]!, a2[i]!]; }
      return a2;
    },
  };
}

export type Instance = { groups: Group[]; lots: Map<string, GroupLots>; sellers: Map<string, SellerTerms> };
export type Size = { groups: number; sellers: number; lotsPerGroup: number; maxDemand: number; maxLotQty: number };
export const SMALL: Size = { groups: 4, sellers: 6, lotsPerGroup: 4, maxDemand: 10, maxLotQty: 8 };
export const MEDIUM: Size = { groups: 12, sellers: 15, lotsPerGroup: 8, maxDemand: 30, maxLotQty: 15 };
export const LARGE: Size = { groups: 40, sellers: 50, lotsPerGroup: 15, maxDemand: 60, maxLotQty: 30 };

const COUNTRIES = ['KR', 'JP', 'US', 'DE', 'CN', 'PL'] as const;

export function genInstance(seed: number, size: Size, o: { terms?: boolean } = {}): Instance {
  const r = rng(seed);
  const withTerms = o.terms ?? true;
  const sellerIds = Array.from({ length: size.sellers }, (_, i) => `s${String(i).padStart(3, '0')}`);
  const sellers = new Map<string, SellerTerms>();
  for (const id of sellerIds) {
    const t: SellerTerms = { seller: id, country: r.pick(COUNTRIES), shipsTo: true };
    if (withTerms) {
      const x = r.next();
      t.shipsTo = x < 0.05 ? false : x < 0.15 ? null : true;
      if (r.next() < 0.2) t.minBuy = { amount: r.int(5, 40), currency: 'USD' };
      if (r.next() < 0.25) t.quote = { kind: 'formula', base: r.int(2, 8), per100g: r.int(1, 4), maxG: r.int(800, 3000), currency: 'USD' };
    }
    sellers.set(id, t);
  }
  const groups: Group[] = [];
  const lots = new Map<string, GroupLots>();
  for (let g = 0; g < size.groups; g++) {
    const id = `g${String(g).padStart(3, '0')}`;
    groups.push({ id, itemId: `p${g}`, blColor: r.int(1, 20), cond: 'N', qty: r.int(1, size.maxDemand), lineIds: [`l${g}`], ...(r.next() < 0.6 ? { weightG: r.int(1, 12) } : {}) });
    const n = Math.min(size.lotsPerGroup, size.sellers);
    const ls: SellerLot[] = r.shuffle(sellerIds).slice(0, r.int(Math.max(1, n - 2), n)).map((s, i) => ({
      key: `${s}:${g}-${i}`, seller: s, lot: 1000 * g + i, cond: 'N' as const,
      unit: r.int(20, 2000) * 1000, qty: r.int(1, size.maxLotQty), countryCode: sellers.get(s)!.country, feedback: null,
    }));
    lots.set(id, { group: id, lots: ls, marketQty: r.next() < 0.5 ? null : ls.reduce((a, l) => a + l.qty, 0) + r.int(0, 20) });
  }
  return { groups, lots, sellers };
}

/** 입력 순서만 섞은 같은 문제 */
export function shuffled(inst: Instance, seed: number): Instance {
  const r = rng(seed);
  const lots = new Map<string, GroupLots>();
  for (const k of r.shuffle([...inst.lots.keys()])) { const v = inst.lots.get(k)!; lots.set(k, { ...v, lots: r.shuffle(v.lots) }); }
  const sellers = new Map<string, SellerTerms>();
  for (const k of r.shuffle([...inst.sellers.keys()])) sellers.set(k, inst.sellers.get(k)!);
  return { groups: r.shuffle(inst.groups), lots, sellers };
}

/** 배송 3달러 · 수수료 3% · 세금 없음인 단순 비용 모델 (풀이기만 따로 검증할 때) */
export const stubCost: CostModel = {
  evaluate(orders: readonly SellerOrder[]): SellerCost[] {
    return orders.map((o) => {
      const ship = 3_000_000, fee = Math.round(0.03 * (o.parts + ship));
      return { seller: o.seller, countryCode: o.countryCode, parts: o.parts, fill: 0, ship, shipBasis: 'estimated', fee, tax: null, total: o.parts + ship + fee };
    });
  },
};

/** 판매자 무관 하한: 그룹마다 배송 가능한 판매자의 lot을 단가순으로 채운 부품 합 (풀이기와 독립 구현) */
export function partsLowerBound(inst: Instance): number {
  let sum = 0;
  for (const g of inst.groups) {
    const ls = (inst.lots.get(g.id)?.lots ?? []).filter((l) => inst.sellers.get(l.seller)?.shipsTo !== false).sort((a, b) => a.unit - b.unit);
    let rem = g.qty;
    for (const l of ls) { const t = Math.min(rem, l.qty); sum += t * l.unit; rem -= t; }
  }
  return sum;
}
