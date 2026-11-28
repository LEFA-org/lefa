// 필요한 부품(BOM)과 내 부품을 견준다. 확인이 필요한 내 부품은 갖고 있는 것으로 세지 않는다(G5).
export type Need = { part: string; color: number; qty: number };
export type Have = { part: string; color: number; qty: number; needsCheck?: string | null };
export type Status = 'have' | 'missing' | 'check';
export type CompareRow = { part: string; color: number; need: number; have: number; missing: number; similar: number; status: Status };
export type CompareSummary = { needPieces: number; havePieces: number; missingPieces: number; kinds: number; haveKinds: number; missingKinds: number; checkKinds: number };

/** 같은 부품의 변형(홈 있음 · 없음 등)을 묶는 번호: 3023b → 3023. 조립품(3829c01) · 인쇄(3001pr01)는 그대로 */
export const family = (id: string) => id.toLowerCase().replace(/^(\d+)[a-z]$/, '$1');
const key = (part: string, color: number) => `${part.toLowerCase()}:${color}`;

export function compare(needs: Need[], have: Have[]): { rows: CompareRow[]; summary: CompareSummary } {
  const exact = new Map<string, number>(); const near = new Map<string, number>();
  for (const h of have) {
    if (h.qty <= 0) continue;
    if (!h.needsCheck) exact.set(key(h.part, h.color), (exact.get(key(h.part, h.color)) ?? 0) + h.qty);
    near.set(key(family(h.part), h.color), (near.get(key(family(h.part), h.color)) ?? 0) + h.qty);
  }
  const merged = new Map<string, Need>();
  for (const n of needs) { const k = key(n.part, n.color); const e = merged.get(k); if (e) e.qty += n.qty; else merged.set(k, { part: n.part.toLowerCase(), color: n.color, qty: n.qty }); }
  const rows: CompareRow[] = [];
  for (const n of merged.values()) {
    const have = Math.min(exact.get(key(n.part, n.color)) ?? 0, n.qty);
    const missing = n.qty - have;
    // 비슷한 것: 같은 계열 · 같은 색인데 정확히 같은 번호는 아니거나 확인이 필요한 것
    const similar = missing > 0 ? Math.max(0, (near.get(key(family(n.part), n.color)) ?? 0) - (exact.get(key(n.part, n.color)) ?? 0)) : 0;
    rows.push({ part: n.part, color: n.color, need: n.qty, have, missing, similar, status: missing === 0 ? 'have' : similar > 0 ? 'check' : 'missing' });
  }
  const sum = (f: (r: CompareRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  return { rows, summary: { needPieces: sum((r) => r.need), havePieces: sum((r) => r.have), missingPieces: sum((r) => r.missing), kinds: rows.length,
    haveKinds: rows.filter((r) => r.status === 'have').length, missingKinds: rows.filter((r) => r.status === 'missing').length, checkKinds: rows.filter((r) => r.status === 'check').length } };
}
