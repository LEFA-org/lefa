// 공통 배정 계산 (PRD R1 · R3): 같은 BrickLink 품목 · 색 · 허용 상태의 수요를 합쳐 시세의 싼 매물부터 한 번씩만 채운다.
// Studio 견적(quickEstimateRows)과 구매 계획(plan)이 같은 함수를 읽는다 — 화면마다 평균 단가로 다시 계산하지 않는다.
// 순수 함수 (밖에 묻지 않는다). 금액은 정수 마이크로 단위(1 = 1e-6 통화 단위)로만 더한다 — 반올림한 평균 단가에 수량을 다시 곱하지 않는다.
//
// 수량 검증식: qty = pricedQty + unpricedQty, unpricedQty = Σ missing[이유] (이유별로 한 번씩만 센다).
import type { Cond, Market, Quote } from './optimize';

/** 정수 마이크로 단위: 1 통화 단위 = 1_000_000 */
export const MICRO = 1_000_000;
export const toMicro = (v: number): number => Math.round(v * MICRO);

/** 이 줄이 허용하는 상태: 새것 전용 · 중고 전용 · 둘 다 */
export type CondWant = 'new' | 'used' | 'any';
/** 가격 기준: lowest = 수량 기준 부품가(싼 매물부터 채운 금액), average = 재고 평균가 기준 추정 */
export type AllocBasis = 'lowest' | 'average';
/**
 * 가격을 확인하지 못한 수량의 이유 (한 낱개는 이유 하나에만 속한다):
 *  out_of_stock: 시장 전체 재고가 모자라다(품절 · 지정 상태 없음 포함) · detail_unconfirmed: 재고는 있는데 단가별 수량을 보지 못했다(상세 없음 · 조회 상한 25개 너머)
 *  not_looked_up: 아직 시세를 묻지 않았다 · needs_mapping: BrickLink 번호 · 색이 정해지지 않았다
 */
export type MissingReason = 'out_of_stock' | 'detail_unconfirmed' | 'not_looked_up' | 'needs_mapping';
export const MISSING_REASONS: readonly MissingReason[] = ['out_of_stock', 'detail_unconfirmed', 'not_looked_up', 'needs_mapping'];
export type MissingByReason = Record<MissingReason, number>;
export const noMissing = (): MissingByReason => ({ out_of_stock: 0, detail_unconfirmed: 0, not_looked_up: 0, needs_mapping: 0 });
export const sumMissing = (m: MissingByReason): number => m.out_of_stock + m.detail_unconfirmed + m.not_looked_up + m.needs_mapping;

/** 수요 한 줄: id는 원본 줄(작품 줄 · 계획 줄)을 가리키는 열쇠 — 그대로 결과에 돌려준다. itemId · blColor가 null이면 매핑이 필요한 줄 */
export type AllocDemand = { id: string; itemId: string | null; blColor: number | null; cond: CondWant; qty: number };
/** 한 번의 배정: 한 매물(또는 평균 칸)에서 몇 개를 어느 단가로 가져왔나 */
export type Allocation = { cond: Cond; qty: number; unitMicro: number; costMicro: number; kind: 'lot' | 'average' };
/** 같은 (품목 · 색 · 허용 상태) 수요를 합친 묶음의 결과 */
export type AllocGroup = {
  id: string; itemId: string; blColor: number; cond: CondWant;
  demandQty: number; pricedQty: number; missing: MissingByReason; costMicro: number; allocations: Allocation[];
};
/** 원본 줄 하나의 몫: 묶음의 결과를 줄 수량 비례로 나눈 것 (합계 보존). costMicro: 값을 아는 수량이 없으면 null */
export type AllocLine = {
  id: string; groupId: string | null; qty: number; pricedQty: number; unpricedQty: number; missing: MissingByReason; costMicro: number | null;
};
export type AllocResult = {
  lines: AllocLine[]; groups: AllocGroup[];
  requiredQty: number; pricedQty: number; unpricedQty: number; missingByReason: MissingByReason;
  /** 값을 확인한 수량의 합계 (마이크로) — 확인한 것이 없으면 null (0이 아니다) */
  subtotalMicro: number | null;
  /** 전량을 확인했을 때만 (미확인이 남으면 null). 살 것이 없으면(requiredQty 0) 0 — 보유 완료와 미조회(null)를 가른다 */
  fullTotalMicro: number | null;
};

type Seg = { cond: Cond; qty: number; unitMicro: number; kind: 'lot' | 'average' };
type Pool = { cond: Cond; state: 'unlooked' | 'none' | 'ok'; lots: Seg[]; tail: number };

/** 시세 한 칸을 매물 풀로: 상세(싼 매물 목록)가 있으면 그 매물들 + 못 본 꼬리 수량(tail), 평균 기준이면 평균 단가 한 칸 */
function poolOf(q: Quote | null | undefined, cond: Cond, basis: AllocBasis): Pool {
  if (q === undefined) return { cond, state: 'unlooked', lots: [], tail: 0 };
  if (q === null || !(q.qty > 0)) return { cond, state: 'none', lots: [], tail: 0 };
  if (basis === 'average') return { cond, state: 'ok', lots: q.unit > 0 ? [{ cond, qty: q.qty, unitMicro: toMicro(q.unit), kind: 'average' }] : [], tail: q.unit > 0 ? 0 : q.qty };
  const lots = (q.ladder ?? []).filter(([n, u]) => n > 0 && u > 0).map(([n, u]): Seg => ({ cond, qty: n, unitMicro: toMicro(u), kind: 'lot' })).sort((a, b) => a.unitMicro - b.unitMicro);
  const seen = lots.reduce((s, l) => s + l.qty, 0);
  return { cond, state: 'ok', lots, tail: Math.max(0, q.qty - seen) };
}

/** 가장 큰 소수 잔량 순으로 total을 weights 비례로 정수 분배 (합 = total 보존, caps를 넘지 않는다) */
export function apportion(total: number, weights: number[], caps?: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map((r, i) => Math.min(Math.floor(r + 1e-9), caps?.[i] ?? Infinity));
  let left = total - out.reduce((s, v) => s + v, 0);
  const order = raw.map((r, i) => [r - Math.floor(r + 1e-9), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let pass = 0; left > 0 && pass < 3; pass++) for (const [, i] of order) { if (left <= 0) break; if (out[i]! < (caps?.[i] ?? Infinity) && weights[i]! > 0) { out[i]!++; left--; } }
  return out;
}

/** 전체 합을 표시 정밀도(decimals)로 한 번 반올림하고, 줄마다의 몫은 같은 단위로 내림한 뒤 남는 단위를 큰 소수 잔량 순으로 나눈다 → 줄 합 = 총액 */
export function settleMoney(microValues: number[], decimals: number): { rows: number[]; total: number } {
  const unit = MICRO / 10 ** decimals; // 표시 한 칸이 마이크로로 몇인가
  const totalMicro = microValues.reduce((s, v) => s + v, 0);
  const totalUnits = Math.round(totalMicro / unit);
  const raw = microValues.map((v) => v / unit);
  const floors = raw.map((r) => Math.floor(r + 1e-9));
  let left = totalUnits - floors.reduce((s, v) => s + v, 0);
  const order = raw.map((r, i) => [r - Math.floor(r + 1e-9), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left <= 0) break; floors[i]!++; left--; }
  const k = 10 ** decimals;
  return { rows: floors.map((u) => u / k), total: totalUnits / k };
}

/**
 * 수요를 시세의 매물로 한 번씩만 배정한다.
 *  1. 같은 (품목 · 색) 안에서 새것 전용 → 중고 전용 → 둘 다 허용 순으로 배정한다 (둘 다 허용은 남은 매물만 쓴다).
 *  2. 매물은 단가 오름차순으로 채우고, 각 매물의 남은 수량은 한 번만 깎인다. 평균 기준(basis 'average')이면 평균 단가 한 칸을 같은 방식으로 쓴다.
 *  3. 모자란 수량은 이유별로 한 번씩만 센다 (AllocGroup.missing). 상세 없이 재고만 아는 수량(detail_unconfirmed)을 평균으로 이어 채우지 않는다.
 * quote: 시세 읽기 (undefined = 아직 안 물어봤다, null = 파는 곳이 없다). 통화는 부르는 쪽이 맞춰 둔다.
 */
export function allocateFromLots(demands: AllocDemand[], quote: Market['quote'], basis: AllocBasis = 'lowest'): AllocResult {
  type Sub = { id: string; itemId: string; blColor: number; cond: CondWant; idx: number[] };
  const subs = new Map<string, Sub>();
  const lineOf: (string | null)[] = demands.map(() => null);
  demands.forEach((d, i) => {
    if (d.itemId === null || d.blColor === null || !(d.qty > 0)) return;
    const id = `${d.itemId}:${d.blColor}:${d.cond}`;
    let s = subs.get(id); if (!s) { s = { id, itemId: d.itemId, blColor: d.blColor, cond: d.cond, idx: [] }; subs.set(id, s); }
    s.idx.push(i); lineOf[i] = id;
  });
  const pools = new Map<string, { N: Pool; U: Pool }>();
  const poolsFor = (itemId: string, blColor: number) => {
    const k = `${itemId}:${blColor}`; let p = pools.get(k);
    if (!p) { p = { N: poolOf(quote(itemId, blColor, 'N'), 'N', basis), U: poolOf(quote(itemId, blColor, 'U'), 'U', basis) }; pools.set(k, p); }
    return p;
  };
  const rank = { new: 0, used: 1, any: 2 } as const;
  const ordered = [...subs.values()].sort((a, b) => rank[a.cond] - rank[b.cond]); // 전용 수요가 먼저
  const groups = new Map<string, AllocGroup>();
  for (const s of ordered) {
    const demandQty = s.idx.reduce((t, i) => t + demands[i]!.qty, 0);
    const p = poolsFor(s.itemId, s.blColor);
    const allowed: Pool[] = s.cond === 'new' ? [p.N] : s.cond === 'used' ? [p.U] : [p.N, p.U];
    const segs: Seg[] = []; let left = demandQty;
    // 허용한 풀의 매물을 단가순으로 합쳐 가장 싼 것부터 (같은 값이면 새것 먼저)
    const cand = allowed.flatMap((pl) => pl.lots.map((lot) => ({ pl, lot }))).sort((a, b) => a.lot.unitMicro - b.lot.unitMicro || (a.pl.cond === 'N' ? -1 : 1));
    for (const { lot } of cand) {
      if (left <= 0) break;
      const take = Math.min(lot.qty, left); if (take <= 0) continue;
      lot.qty -= take; left -= take;
      const was = segs.find((x) => x.cond === lot.cond && x.unitMicro === lot.unitMicro && x.kind === lot.kind);
      if (was) was.qty += take; else segs.push({ cond: lot.cond, qty: take, unitMicro: lot.unitMicro, kind: lot.kind });
    }
    const missing = noMissing();
    if (left > 0) {
      let detail = Math.min(left, allowed.reduce((t, pl) => t + pl.tail, 0));
      missing.detail_unconfirmed = detail; left -= detail;
      for (const pl of allowed) { const t = Math.min(pl.tail, detail); pl.tail -= t; detail -= t; }
      if (left > 0) { if (allowed.some((pl) => pl.state === 'unlooked')) missing.not_looked_up = left; else missing.out_of_stock = left; }
    }
    const allocations: Allocation[] = segs.map((x) => ({ cond: x.cond, qty: x.qty, unitMicro: x.unitMicro, costMicro: x.qty * x.unitMicro, kind: x.kind }));
    groups.set(s.id, { id: s.id, itemId: s.itemId, blColor: s.blColor, cond: s.cond, demandQty, pricedQty: allocations.reduce((t, a) => t + a.qty, 0), missing, costMicro: allocations.reduce((t, a) => t + a.costMicro, 0), allocations });
  }

  // 묶음의 몫을 원본 줄에 수량 비례로 (큰 잔량 순) — 합계 보존
  const lines: AllocLine[] = demands.map((d, i) => ({ id: d.id, groupId: lineOf[i] ?? null, qty: d.qty, pricedQty: 0, unpricedQty: d.qty, missing: noMissing(), costMicro: null }));
  demands.forEach((d, i) => { if (lineOf[i] === null && d.qty > 0) lines[i]!.missing = { ...noMissing(), needs_mapping: d.qty }; });
  for (const s of subs.values()) {
    const g = groups.get(s.id)!; const idx = s.idx; const w = idx.map((i) => demands[i]!.qty);
    const priced = apportion(g.pricedQty, w, w);
    const cap = w.map((q, k) => q - priced[k]!);
    const per = Object.fromEntries(MISSING_REASONS.map((r) => [r, apportion(g.missing[r], cap, cap)])) as Record<MissingReason, number[]>;
    // 줄마다 이유 몫이 남은 용량을 넘지 않게 순서대로 깎는다 (apportion이 cap으로 이미 막지만 합이 어긋나면 남는 쪽에 보탠다)
    const left = cap.slice();
    const share = idx.map(() => noMissing());
    for (const r of MISSING_REASONS) {
      let rest = g.missing[r];
      idx.forEach((_, k) => { const v = Math.min(per[r][k]!, left[k]!, rest); share[k]![r] = v; left[k]! -= v; rest -= v; });
      for (let k = 0; rest > 0 && k < idx.length; k++) { const v = Math.min(left[k]!, rest); share[k]![r] += v; left[k]! -= v; rest -= v; }
    }
    const costs = priced.map((p) => (g.pricedQty > 0 ? p : 0));
    const cost = apportionExact(g.costMicro, costs);
    idx.forEach((i, k) => {
      const pq = priced[k]!;
      lines[i] = { id: demands[i]!.id, groupId: s.id, qty: demands[i]!.qty, pricedQty: pq, unpricedQty: demands[i]!.qty - pq, missing: share[k]!, costMicro: pq > 0 ? cost[k]! : null };
    });
  }
  const missingByReason = noMissing();
  for (const l of lines) for (const r of MISSING_REASONS) missingByReason[r] += l.missing[r];
  const requiredQty = lines.reduce((t, l) => t + l.qty, 0);
  const pricedQty = lines.reduce((t, l) => t + l.pricedQty, 0);
  const unpricedQty = requiredQty - pricedQty;
  const subtotal = lines.reduce((t, l) => t + (l.costMicro ?? 0), 0);
  return { lines, groups: [...groups.values()], requiredQty, pricedQty, unpricedQty, missingByReason, subtotalMicro: pricedQty > 0 ? subtotal : null, fullTotalMicro: unpricedQty === 0 ? subtotal : null };
}

/** 정수 total을 weights 비례로 (합 = total 보존) — 큰 소수 잔량 순 */
function apportionExact(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map(Math.floor); let left = total - out.reduce((s, v) => s + v, 0);
  const order = exact.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left <= 0) break; if (weights[i]! > 0) { out[i]!++; left--; } }
  return out;
}
