// 공급처 배분 (PRD §5.4 P0): 줄마다 싼 공급 제안부터 채우고, 공급처 하나를 빼서 집하 배송비가 더 절약되면 다른 공급처로 옮긴다.
// 확정(confirmed) · 유효기간 안의 제안만 넘어온다고 가정한다. 모자라면 unfilled로 남긴다 — 절대 "모두 구매 가능"으로 부풀리지 않는다.
export type Need = { key: string; part: string; color: number; condition: 'new' | 'any'; qty: number };
export type Offer = { id: string; supplierId: string; sku: string; part: string; color: number; condition: 'new' | 'used'; qty: number; costKrw: number; leadDays: number };
export type Allocation = { key: string; offerId: string; supplierId: string; sku: string; condition: 'new' | 'used'; qty: number; unitCostKrw: number; leadDays: number };
export type Plan = { allocations: Allocation[]; unfilled: Record<string, number>; partsCostKrw: number; inboundKrw: number; suppliers: string[] };

const fits = (n: Need, o: Offer) => o.part === n.part.toLowerCase() && o.color === n.color && (n.condition === 'any' || o.condition === 'new');

export function allocate(needs: Need[], offers: Offer[], inboundKrw: Record<string, number>): Plan {
  const left = new Map(offers.map((o) => [o.id, o.qty]));
  let allocs: Allocation[] = [];
  const unfilled: Record<string, number> = {};
  for (const n of needs) {
    let want = n.qty;
    for (const o of offers.filter((o) => fits(n, o)).sort((a, b) => a.costKrw - b.costKrw || a.leadDays - b.leadDays)) {
      if (!want) break; const take = Math.min(want, left.get(o.id)!); if (!take) continue;
      allocs.push({ key: n.key, offerId: o.id, supplierId: o.supplierId, sku: o.sku, condition: o.condition, qty: take, unitCostKrw: o.costKrw, leadDays: o.leadDays });
      left.set(o.id, left.get(o.id)! - take); want -= take;
    }
    if (want) unfilled[n.key] = want;
  }
  // 공급처 줄이기: 쓰는 줄이 적은 공급처부터, 그 공급처의 배분을 이미 쓰는 다른 공급처로 옮길 수 있고 더 싸면 옮긴다
  const cost = (a: Allocation[]) => a.reduce((s, x) => s + x.qty * x.unitCostKrw, 0) + [...new Set(a.map((x) => x.supplierId))].reduce((s, id) => s + (inboundKrw[id] ?? 0), 0);
  for (let changed = true; changed;) {
    changed = false;
    const used = [...new Set(allocs.map((a) => a.supplierId))].sort((a, b) => allocs.filter((x) => x.supplierId === a).length - allocs.filter((x) => x.supplierId === b).length);
    for (const s of used) {
      if (used.length < 2) break;
      const others = used.filter((x) => x !== s); const avail = new Map(left);
      const moved: Allocation[] = []; let ok = true;
      for (const a of allocs.filter((x) => x.supplierId === s)) {
        const need = needs.find((n) => n.key === a.key)!; let want = a.qty;
        for (const o of offers.filter((o) => others.includes(o.supplierId) && fits(need, o)).sort((x, y) => x.costKrw - y.costKrw)) {
          const take = Math.min(want, avail.get(o.id)!); if (!take) continue;
          moved.push({ ...a, offerId: o.id, supplierId: o.supplierId, sku: o.sku, condition: o.condition, qty: take, unitCostKrw: o.costKrw, leadDays: o.leadDays });
          avail.set(o.id, avail.get(o.id)! - take); want -= take; if (!want) break;
        }
        if (want) { ok = false; break; }
      }
      if (!ok) continue;
      const next = [...allocs.filter((x) => x.supplierId !== s), ...moved];
      if (cost(next) < cost(allocs)) { for (const a of allocs.filter((x) => x.supplierId === s)) left.set(a.offerId, left.get(a.offerId)! + a.qty); for (const m of moved) left.set(m.offerId, left.get(m.offerId)! - m.qty); allocs = next; changed = true; break; }
    }
  }
  const suppliers = [...new Set(allocs.map((a) => a.supplierId))];
  return { allocations: allocs, unfilled, partsCostKrw: allocs.reduce((s, a) => s + a.qty * a.unitCostKrw, 0), inboundKrw: suppliers.reduce((s, id) => s + (inboundKrw[id] ?? 0), 0), suppliers };
}
