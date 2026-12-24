// 구매 계획 3종 (A 최저가 · B 판매자 최소 · C 균형)을 푸는 순수 함수. 네트워크 · DB 없음, 난수 없음 — 같은 입력이면 같은 결과.
// 비용(배송 · 수수료 · 세금)은 CostModel로 주입받는다 (seller-plans-cost.ts). 설계: ~/Downloads/LEFA-3plan-알고리즘-설계.md 1절.
// 핵심: 그룹(품목 · 색 · 상태)은 서로 독립이라서 판매자 집합 S가 정해지면 배정은 단가순 채우기로 정확히 풀린다. 탐색 대상은 S뿐이다.
import { SELLER_PLANS_LIMITS, type SellerPlansLimits } from './seller-plans-config';

export type PlanId = 'cheapest' | 'fewest' | 'balanced';
/** 정수 마이크로 (계획 통화, 1 = 1e-6). allocate.ts와 같다 */
export type Micro = number;
export type Cond = 'N' | 'U';

/** 수요 그룹: 같은 (품목 · 색 · 상태). lot은 한 그룹에만 속하므로 그룹끼리 독립이다 */
export type Group = {
  id: string; itemId: string; blColor: number; cond: Cond | 'X'; qty: number; lineIds: string[];
  /** 부품 1개의 무게(g). 있을 때만 쓴다 (배송 견적 공식) */
  weightG?: number;
};

export type SellerLot = {
  /** `${seller}:${lot ?? index}` — 정렬 · 동률 처리용. 한 그룹 안에서 유일해야 한다 */
  key: string;
  seller: string;
  lot?: number;
  cond: Cond;
  /** 단가 (계획 통화 마이크로) */
  unit: Micro;
  qty: number;
  countryCode: string;
  feedback: number | null;
};
export type GroupLots = {
  group: string;
  lots: SellerLot[];
  /** lots가 보여 준 수량. 없으면 lots의 합 */
  seenQty?: number;
  /** 이 그룹의 시장 전체 재고. seenQty보다 크면 K 너머에 더 있다 */
  marketQty: number | null;
};

/** 판매자가 준 배송 견적 모양. 금액은 currency의 일반 단위(예: 12.5달러)이고 비용 모델이 마이크로로 바꾼다 */
export type ShipQuoteInput = {
  kind: 'formula' | 'flat' | 'free_over' | 'rfq' | 'unknown';
  base?: number; per100g?: number; maxG?: number; freeOver?: number; currency: string;
};
export type SellerTerms = {
  seller: string;
  country: string;
  /** false = 도착국에 배송 불가(후보에서 뺀다), null = 모름 */
  shipsTo: boolean | null;
  minBuy?: { amount: number; currency: string };
  quote?: ShipQuoteInput;
};

/** 비용 모델에 넘기는 판매자 한 곳의 주문 */
export type SellerOrder = {
  seller: string; countryCode: string; parts: Micro;
  /** 이 주문의 총 무게(g). 무게를 모르는 부품이 섞이면 null */
  weightG: number | null;
  /** 무게를 아는 부품들의 무게 합(g)과 무게를 모르는 부품의 개수 — 추정 배송이 "개당 기본 무게 × 개수"로 무게를 어림한다. 없으면(옛 입력) weightG만 본다 */
  knownG?: number; unknownPieces?: number;
  terms: SellerTerms | null;
};
export type SellerCost = {
  seller: string; countryCode: string;
  parts: Micro;
  /** 최소 주문에 못 미쳐 채워 사는 금액 (parts' = parts + fill) */
  fill: Micro;
  ship: Micro; shipBasis: 'actual' | 'estimated';
  /** 추정 배송일 때 어느 경로표의 값인가 (verified · partial · unverified = 표의 상태, fallback = 표에 없어 기본값) */
  shipRoute?: 'verified' | 'partial' | 'unverified' | 'fallback';
  fee: Micro;
  /** null = 세금 미포함 (도착국 미지원 · 세율표 없음) */
  tax: Micro | null;
  /** origin_guess = 세금을 판매자 국가를 원산지로 어림해 계산했다 (근거가 약하다) */
  taxBasis?: 'origin_guess';
  total: Micro;
};
export interface CostModel {
  /** orders와 같은 순서로 판매자별 비용을 돌려준다. 같은 입력이면 같은 출력 */
  evaluate(orders: readonly SellerOrder[]): SellerCost[];
  /** 부품 합이 이 값 이하로 내려가면 비용이 뚝 떨어지는 문턱들 (면세 등). 없으면 생략 */
  breakpoints?(countryCode: string): readonly Micro[];
}

export type Take = { group: string; lotKey: string; lot?: number; seller: string; qty: number; unit: Micro };
export type ShortLine = { group: string; qty: number; why: 'no_stock' | 'beyond_lookup' | 'unreached' };
export type Assignment = { takes: Take[]; short: ShortLine[] };
export type Landed = {
  /** 실제 부품 금액 (채움 제외) */
  parts: Micro;
  fill: Micro; ship: Micro; fee: Micro;
  /** null = 모든 판매자가 세금 미포함 */
  tax: Micro | null;
  /** parts + fill + ship + fee + (tax ?? 0) */
  total: Micro;
  sellers: number;
  /** 배송비가 추정인 판매자 수 */
  shipEstimated: number;
  /** not_included = 세금 미포함인 판매자가 있다, estimated = 세금이 추정값, estimated_origin = 추정값이고 판매자 국가를 원산지로 어림했다(근거가 약하다) */
  taxNote: 'not_included' | 'estimated' | 'estimated_origin' | null;
};
export type SellerPlanCost = SellerCost & { lines: number; pieces: number };
export type PlanResult = { assignment: Assignment; landed: Landed; perSeller: SellerPlanCost[] };
export type SolveResult = Record<PlanId, PlanResult>;

export type SolveInput = {
  groups: readonly Group[];
  lots: ReadonlyMap<string, GroupLots>;
  sellers: ReadonlyMap<string, SellerTerms>;
  cost: CostModel;
  limits?: Partial<SellerPlansLimits>;
};

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 판매자 인지 구매 계획 3종을 푼다. 순서를 섞어도 같은 결과 */
export function solve(input: SolveInput): SolveResult {
  const lim = { ...SELLER_PLANS_LIMITS, ...input.limits };
  const { cost } = input;
  const groups = [...input.groups].sort((a, b) => cmp(a.id, b.id));
  const G = groups.length;

  // ── 후보 판매자 · lot을 평평한 배열로 (단가순, 동률은 key 순) ──
  const shipsOk = (s: string) => input.sellers.get(s)?.shipsTo !== false;
  const sellerSet = new Set<string>();
  const perGroup: SellerLot[][] = [];
  const need = new Float64Array(G); // 이 그룹에서 채울 수 있는 최대 수량 = min(수요, 후보 lot 합)
  const short: ShortLine[] = [];
  for (let gi = 0; gi < G; gi++) {
    const g = groups[gi]!;
    const entry = input.lots.get(g.id);
    if (!entry) { perGroup.push([]); if (g.qty > 0) short.push({ group: g.id, qty: g.qty, why: 'unreached' }); continue; }
    const ls = entry.lots
      .filter((l) => l.qty > 0 && l.unit >= 0 && shipsOk(l.seller))
      .sort((a, b) => a.unit - b.unit || cmp(a.key, b.key) || cmp(a.seller, b.seller));
    perGroup.push(ls);
    for (const l of ls) sellerSet.add(l.seller);
    const avail = ls.reduce((n, l) => n + l.qty, 0);
    need[gi] = Math.max(0, Math.min(g.qty, avail));
    const lack = g.qty - need[gi]!;
    if (lack > 0) {
      const seen = entry.seenQty ?? entry.lots.reduce((n, l) => n + l.qty, 0);
      short.push({ group: g.id, qty: lack, why: entry.marketQty != null && entry.marketQty > seen ? 'beyond_lookup' : 'no_stock' });
    }
  }
  const sellerIds = [...sellerSet].sort(cmp);
  const NS = sellerIds.length;
  const sidx = new Map(sellerIds.map((s, i) => [s, i]));
  const country: string[] = new Array(NS).fill('');
  const gStart = new Int32Array(G + 1);
  const lotRef: SellerLot[] = [];
  const lSeller: number[] = [];
  for (let gi = 0; gi < G; gi++) {
    for (const l of perGroup[gi]!) {
      const si = sidx.get(l.seller)!;
      lotRef.push(l); lSeller.push(si);
      if (!country[si]!) country[si] = input.sellers.get(l.seller)?.country || l.countryCode || '';
    }
    gStart[gi + 1] = lotRef.length;
  }
  const L = lotRef.length;
  const lS = Int32Array.from(lSeller);
  const lQty = Float64Array.from(lotRef, (l) => l.qty);
  const lUnit = Float64Array.from(lotRef, (l) => l.unit);
  const gW = Float64Array.from(groups, (g) => (g.weightG != null && g.weightG >= 0 ? g.weightG : -1));

  // ── 한 판매자 집합 S의 채우기 + 판매자별 집계 (재사용 버퍼) ──
  const parts = new Float64Array(NS), usage = new Float64Array(NS), wt = new Float64Array(NS);
  const wUnk = new Uint8Array(NS), unkP = new Float64Array(NS), lines = new Int32Array(NS), lastG = new Int32Array(NS);
  const reset = () => { parts.fill(0); usage.fill(0); wt.fill(0); wUnk.fill(0); unkP.fill(0); lines.fill(0); lastG.fill(-1); };
  const acc = (g: number, l: number, s: number, t: number) => {
    parts[s]! += t * lUnit[l]!; usage[s]! += t;
    if (gW[g]! < 0) { wUnk[s] = 1; unkP[s]! += t; } else wt[s]! += t * gW[g]!;
    if (lastG[s]! !== g) { lastG[s] = g; lines[s]!++; }
  };
  /** S의 lot을 단가순으로 채운다. 못 채우면 false. out이 있으면 lot별 수량을 적는다 */
  const fill = (inS: Uint8Array, out?: Float64Array): boolean => {
    reset(); out?.fill(0);
    for (let g = 0; g < G; g++) {
      let rem = need[g]!;
      for (let l = gStart[g]!; rem > 0 && l < gStart[g + 1]!; l++) {
        const s = lS[l]!;
        if (!inS[s]!) continue;
        const t = rem < lQty[l]! ? rem : lQty[l]!;
        acc(g, l, s, t); if (out) out[l] = t; rem -= t;
      }
      if (rem > 0) return false;
    }
    return true;
  };
  const accumulate = (taken: Float64Array) => {
    reset();
    for (let g = 0; g < G; g++) for (let l = gStart[g]!; l < gStart[g + 1]!; l++) if (taken[l]! > 0) acc(g, l, lS[l]!, taken[l]!);
  };
  /** S가 모든 그룹의 need를 덮는가 (집계 없이) */
  const covers = (inS: Uint8Array): boolean => {
    for (let g = 0; g < G; g++) {
      let rem = need[g]!;
      for (let l = gStart[g]!; rem > 0 && l < gStart[g + 1]!; l++) if (inS[lS[l]!]!) rem -= lQty[l]!;
      if (rem > 0) return false;
    }
    return true;
  };
  /** 지금 집계된 상태의 판매자별 비용 */
  const evaluate = (): { per: SellerCost[]; total: number } => {
    const orders: SellerOrder[] = [];
    for (let s = 0; s < NS; s++) {
      if (usage[s]! > 0) orders.push({
        seller: sellerIds[s]!, countryCode: country[s]!, parts: Math.round(parts[s]!),
        weightG: wUnk[s]! ? null : wt[s]!, knownG: wt[s]!, unknownPieces: unkP[s]!, terms: input.sellers.get(sellerIds[s]!) ?? null,
      });
    }
    const per = cost.evaluate(orders);
    let total = 0;
    for (const p of per) total += p.total;
    return { per, total };
  };
  const usedMask = (): Uint8Array => { const m = new Uint8Array(NS); for (let s = 0; s < NS; s++) if (usage[s]! > 0) m[s] = 1; return m; };
  const usedCount = () => { let n = 0; for (let s = 0; s < NS; s++) if (usage[s]! > 0) n++; return n; };
  const partsTotal = () => { let n = 0; for (let s = 0; s < NS; s++) n += parts[s]!; return n; };
  const count = (m: Uint8Array) => { let n = 0; for (let s = 0; s < NS; s++) n += m[s]!; return n; };

  // ── A: 모든 후보 판매자 ──
  const all = new Uint8Array(NS).fill(1);
  const takenA = new Float64Array(L);
  fill(all, takenA);
  const usedA = usedMask();

  // ── B: 탐욕 집합 덮개 + 역삭제 ──
  /** 쓰임이 적은 판매자부터 빼 보고 여전히 다 채우면 뺀다. 입력 m을 고친다 */
  const prune = (m: Uint8Array): Uint8Array => {
    fill(m);
    const order: number[] = [];
    for (let s = 0; s < NS; s++) if (m[s]!) order.push(s);
    const u = Float64Array.from(usage);
    order.sort((a, b) => u[a]! - u[b]! || a - b);
    for (const s of order) { m[s] = 0; if (!covers(m)) m[s] = 1; }
    return m;
  };
  /** 아직 못 채운 수요를 가장 많이 덮는 판매자부터 더해 다 채운다. init의 판매자는 이미 있는 것으로 보고, banned는 넣지 않는다 */
  const greedyCover = (init?: Uint8Array, banned = -1): Uint8Array => {
    const rem = Float64Array.from(need);
    const m = init ? Uint8Array.from(init) : new Uint8Array(NS);
    if (init) {
      for (let g = 0; g < G; g++) {
        for (let l = gStart[g]!; l < gStart[g + 1]!; l++) if (m[lS[l]!]!) rem[g] = rem[g]! - Math.min(rem[g]!, lQty[l]!);
      }
    }
    const gain = new Float64Array(NS), gcost = new Float64Array(NS), tg = new Float64Array(NS);
    for (;;) {
      gain.fill(0); gcost.fill(0);
      let open = false;
      for (let g = 0; g < G; g++) {
        if (rem[g]! <= 0) continue;
        open = true;
        const touched: number[] = [];
        for (let l = gStart[g]!; l < gStart[g + 1]!; l++) {
          const s = lS[l]!;
          if (m[s]! || s === banned) continue;
          const room = rem[g]! - tg[s]!;
          if (room <= 0) continue;
          if (tg[s]! === 0) touched.push(s);
          const t = room < lQty[l]! ? room : lQty[l]!;
          tg[s]! += t; gain[s]! += t; gcost[s]! += t * lUnit[l]!;
        }
        for (const s of touched) tg[s] = 0;
      }
      if (!open) return m;
      let best = -1;
      for (let s = 0; s < NS; s++) {
        if (m[s]! || s === banned || gain[s]! <= 0) continue;
        if (best < 0 || gain[s]! > gain[best]! || (gain[s]! === gain[best]! && gcost[s]! < gcost[best]!)) best = s;
      }
      if (best < 0) return m; // need가 후보 lot 합으로 정해지므로 오지 않는다
      m[best] = 1;
      for (let g = 0; g < G; g++) {
        for (let l = gStart[g]!; rem[g]! > 0 && l < gStart[g + 1]!; l++) {
          if (lS[l]! !== best) continue;
          rem[g]! -= rem[g]! < lQty[l]! ? rem[g]! : lQty[l]!;
        }
      }
    }
  };
  /** 집합을 평가한다: 쓴 판매자 수, 부품 합, 비용 합 (못 채우면 null) */
  const score = (m: Uint8Array) => {
    if (!fill(m)) return null;
    return { used: usedCount(), parts: partsTotal(), total: evaluate().total, mask: usedMask() };
  };
  const bSets = [prune(greedyCover()), prune(Uint8Array.from(usedA))];
  const pickB = (sets: Uint8Array[]): Uint8Array => {
    let best: Uint8Array | null = null; let bs: ReturnType<typeof score> = null;
    for (const m of sets) {
      const s = score(m);
      if (!s) continue;
      if (!bs || s.used < bs.used || (s.used === bs.used && s.parts < bs.parts)) { best = m; bs = s; }
    }
    return best ?? new Uint8Array(NS);
  };
  const setB0 = pickB(bSets);

  // ── C: 지역 탐색 (더 낮아질 때만 채택) ──
  const totalOf = (m: Uint8Array): number => (fill(m) ? evaluate().total : Infinity);
  // add 후보: 수요를 많이 덮는 순
  const cover = new Float64Array(NS);
  for (let g = 0; g < G; g++) {
    const t = new Map<number, number>();
    for (let l = gStart[g]!; l < gStart[g + 1]!; l++) t.set(lS[l]!, (t.get(lS[l]!) ?? 0) + lQty[l]!);
    for (const [s, q] of t) cover[s]! += Math.min(q, need[g]!);
  }
  const ranking = Array.from({ length: NS }, (_, i) => i).sort((a, b) => cover[b]! - cover[a]! || a - b);

  const startOf = (): Uint8Array => {
    const a = score(Uint8Array.from(usedA));
    const b = score(Uint8Array.from(setB0));
    if (!a) return new Uint8Array(NS);
    if (!b || a.total < b.total) return a.mask;
    return b.mask;
  };
  /** T에서 판매자를 쓰임 적은 순으로 하나씩, 여전히 다 채우면 (비용이 잠깐 늘어도) 빼 가며 가장 싼 중간 집합을 찾는다. keep은 빼지 않는다.
   *  하나씩 빼면 손해지만 둘을 같이 빼면 이득인 경우(새 판매자 하나가 둘을 대신할 때)를 잡는다 */
  const trimByCost = (T: Uint8Array, keep: number, startTotal: number): { set: Uint8Array; total: number } => {
    fill(T);
    const order: number[] = [];
    for (let s = 0; s < NS; s++) if (T[s]! && s !== keep) order.push(s);
    const u = Float64Array.from(usage);
    order.sort((a, b) => u[a]! - u[b]! || a - b);
    let best = { set: Uint8Array.from(T), total: startTotal };
    for (const d of order) {
      T[d] = 0;
      const t = totalOf(T);
      if (t === Infinity) { T[d] = 1; continue; }
      if (t < best.total) best = { set: Uint8Array.from(T), total: t };
    }
    return best;
  };
  const localSearch = (start: Uint8Array): Uint8Array => {
    let S = Uint8Array.from(start);
    if (count(S) === 0) return S;
    let cur = totalOf(S);
    for (let pass = 0; pass < lim.maxPasses; pass++) {
      const pool: number[] = [];
      for (const s of ranking) { if (pool.length >= lim.addCandidates) break; if (!S[s]!) pool.push(s); }
      fill(S);
      const members: number[] = [];
      for (let s = 0; s < NS; s++) if (S[s]!) members.push(s);
      const byUse = [...members].sort((a, b) => usage[a]! - usage[b]! || a - b);
      let bestTotal = cur; let bestSet: Uint8Array | null = null;
      const consider = (T: Uint8Array, t: number) => { if (t < bestTotal) { bestTotal = t; bestSet = Uint8Array.from(T); } };
      // add (+ 새 판매자가 대신할 수 있게 된 다른 판매자 정리: 둘 이상을 한 번에 줄이는 이동)
      for (const a of pool) {
        const T = Uint8Array.from(S); T[a] = 1;
        const trimmed = trimByCost(T, a, totalOf(T));
        consider(trimmed.set, trimmed.total);
      }
      for (const d of members) { S[d] = 0; consider(S, totalOf(S)); S[d] = 1; }
      for (const d of byUse.slice(0, lim.swapDropCandidates)) {
        S[d] = 0;
        for (const a of pool) { S[a] = 1; consider(S, totalOf(S)); S[a] = 0; }
        S[d] = 1;
      }
      // drop + 수리: 하나를 빼면 못 채우는 경우 다른 판매자를 (여럿) 더해 다시 채운 뒤 정리 — 하나를 둘이 대신하는 이동
      for (const d of byUse.slice(0, lim.swapDropCandidates)) {
        const T = Uint8Array.from(S); T[d] = 0;
        const R = greedyCover(T, d);
        if (!covers(R)) continue;
        const trimmed = trimByCost(R, -1, totalOf(R));
        consider(trimmed.set, trimmed.total);
      }
      // 값싼 이동으로 더 못 줄이면 마지막 수단: 하나를 빼고 둘을 넣는 이동 (하나를 둘이 대신하는데 수리 탐욕이 못 찾는 경우)
      if (!bestSet) {
        for (const d of byUse.slice(0, lim.swapDropCandidates)) {
          S[d] = 0;
          for (let i = 0; i < pool.length; i++) {
            S[pool[i]!] = 1;
            for (let j = i + 1; j < pool.length; j++) { S[pool[j]!] = 1; consider(S, totalOf(S)); S[pool[j]!] = 0; }
            S[pool[i]!] = 0;
          }
          S[d] = 1;
        }
      }
      if (!bestSet) break;
      S = bestSet;
      fill(S); S.set(usedMask()); // 안 쓰는 판매자는 집합에서 뺀다 (배정은 같다)
      cur = bestTotal;
    }
    return S;
  };

  /** 문턱 바로 위 판매자의 lot을 같은 그룹의 다른 판매자로 옮겨 문턱 아래로 (단가순 가정을 그 판매자 한정으로 깨는 유일한 이동) */
  const cliffRepair = (taken: Float64Array): void => {
    for (let iter = 0; iter < lim.cliffMoves; iter++) {
      accumulate(taken);
      const base = evaluate().total;
      const partsNow = Float64Array.from(parts), usageNow = Float64Array.from(usage); // 시도마다 집계 버퍼가 덮이므로 복사해 둔다
      let best: { total: number; trial: Float64Array } | null = null;
      for (let s = 0; s < NS; s++) {
        if (!(usageNow[s]! > 0)) continue;
        let thr = -1;
        for (const t of cost.breakpoints?.(country[s]!) ?? []) if (t < partsNow[s]! && t > thr) thr = t;
        if (thr < 0 || partsNow[s]! - thr > thr * lim.cliffWindowRatio) continue;
        const trial = Float64Array.from(taken);
        if (!shave(trial, s, partsNow[s]! - thr)) continue;
        accumulate(trial);
        const t = evaluate().total;
        if (t < base && (!best || t < best.total)) best = { total: t, trial };
      }
      if (!best) return;
      taken.set(best.trial);
    }
  };
  /** 판매자 s의 부품을 value만큼 줄이도록 같은 그룹의 다른 판매자 lot으로 옮긴다 (여유 있는 곳 중 추가 비용 비율이 낮은 순). 새 판매자로 옮기는 비용(배송 등)은 평가가 가른다 */
  const shave = (trial: Float64Array, s: number, value: number): boolean => {
    const moves: { l: number; l2: number; ratio: number }[] = [];
    for (let g = 0; g < G; g++) {
      for (let l = gStart[g]!; l < gStart[g + 1]!; l++) {
        if (lS[l]! !== s || trial[l]! <= 0 || lUnit[l]! <= 0) continue;
        for (let l2 = gStart[g]!; l2 < gStart[g + 1]!; l2++) {
          if (lS[l2]! === s || trial[l2]! >= lQty[l2]!) continue;
          moves.push({ l, l2, ratio: (lUnit[l2]! - lUnit[l]!) / lUnit[l]! });
        }
      }
    }
    moves.sort((a, b) => a.ratio - b.ratio || a.l - b.l || a.l2 - b.l2);
    let left = value;
    for (const mv of moves) {
      if (left <= 0) break;
      const m = Math.min(trial[mv.l]!, lQty[mv.l2]! - trial[mv.l2]!, Math.ceil(left / lUnit[mv.l]!));
      if (m <= 0) continue;
      trial[mv.l]! -= m; trial[mv.l2]! += m; left -= m * lUnit[mv.l]!;
    }
    return left <= 0;
  };

  // 시작점을 여럿 두고(가장 싼 쪽 · A의 판매자 전부 · B · A를 역삭제한 것) 각각 지역 탐색해 가장 싼 결과를 쓴다. 한 곳에서만 시작하면 "판매자를 늘려 부품값을 아끼는" 쪽을 놓친다 (부품값이 큰 장바구니)
  const sC = (() => {
    const starts: Uint8Array[] = [];
    const seen = new Set<string>();
    for (const m of [startOf(), Uint8Array.from(usedA), Uint8Array.from(setB0), prune(Uint8Array.from(usedA))]) {
      const k = m.join('');
      if (seen.has(k) || count(m) === 0) continue;
      seen.add(k); starts.push(m);
    }
    if (!starts.length) return new Uint8Array(NS);
    let best: Uint8Array | null = null, bestT = Infinity;
    for (const st of starts) {
      const r = localSearch(st); const t = totalOf(r);
      if (t < bestT) { bestT = t; best = r; }
    }
    return best ?? starts[0]!;
  })();
  const takenC = new Float64Array(L);
  fill(sC, takenC);
  cliffRepair(takenC);
  accumulate(takenC);
  const cEval = evaluate();
  const usedC = usedMask();

  // B의 후보에 C가 쓴 판매자 집합의 역삭제도 넣는다 — "B의 판매자 수 ≤ C"가 구조적으로 보장된다
  const setB = pickB([setB0, prune(Uint8Array.from(usedC))]);
  const takenB = new Float64Array(L);
  fill(setB, takenB);
  accumulate(takenB);
  const bTotal = evaluate().total;
  accumulate(takenA);
  const aTotal = evaluate().total;
  // C = C 탐색 결과 · B · A 중 가장 싼 것 (동률이면 앞의 것) → "C ≤ A, B"가 구조적으로 보장된다
  let takenFinalC = takenC; let cTotal = cEval.total;
  if (bTotal < cTotal) { takenFinalC = takenB; cTotal = bTotal; }
  if (aTotal < cTotal) { takenFinalC = takenA; cTotal = aTotal; }

  // ── 결과 만들기 ──
  const build = (taken: Float64Array): PlanResult => {
    accumulate(taken);
    const { per } = evaluate();
    const perSeller: SellerPlanCost[] = per.map((p) => {
      const s = sidx.get(p.seller)!;
      return { ...p, lines: lines[s]!, pieces: usage[s]! };
    });
    const takes: Take[] = [];
    for (let g = 0; g < G; g++) {
      for (let l = gStart[g]!; l < gStart[g + 1]!; l++) {
        if (taken[l]! > 0) takes.push({ group: groups[g]!.id, lotKey: lotRef[l]!.key, lot: lotRef[l]!.lot, seller: lotRef[l]!.seller, qty: taken[l]!, unit: lotRef[l]!.unit });
      }
    }
    return { assignment: { takes, short: short.map((x) => ({ ...x })) }, landed: landedOf(per), perSeller };
  };
  return { cheapest: build(takenA), fewest: build(takenB), balanced: build(takenFinalC) };
}

/** 판매자별 비용을 계획 하나의 합계로 모은다 */
export function landedOf(per: readonly SellerCost[]): Landed {
  let parts = 0, fill = 0, ship = 0, fee = 0, total = 0, shipEstimated = 0;
  let tax = 0, taxKnown = 0, taxNull = 0, originGuess = 0;
  for (const p of per) {
    parts += p.parts; fill += p.fill; ship += p.ship; fee += p.fee; total += p.total;
    if (p.shipBasis === 'estimated') shipEstimated++;
    if (p.tax == null) taxNull++; else { tax += p.tax; taxKnown++; if (p.taxBasis === 'origin_guess') originGuess++; }
  }
  return {
    parts, fill, ship, fee, tax: taxKnown ? tax : null, total, sellers: per.length, shipEstimated,
    taxNote: taxNull ? 'not_included' : originGuess ? 'estimated_origin' : taxKnown ? 'estimated' : null,
  };
}
