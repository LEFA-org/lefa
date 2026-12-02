// 필요한 부품(BOM)과 내 부품을 견준다. 확인이 필요한 내 부품은 갖고 있는 것으로 세지 않는다(G5).
// 색을 모르는 BOM 줄(본색 16 등)은 가진 것과 견줄 수 없으니 missing이 아니라 check다(09-04).
import type { ColourIssue } from './colour-choice';

/** colour: 이 줄의 색을 정해야 하는 이유 (colour-choice.ts). 사용자가 색을 골랐으면 비운다 */
export type Need = { part: string; color: number; qty: number; colour?: ColourIssue | null };
export type Have = { part: string; color: number; qty: number; needsCheck?: string | null };
export type Status = 'have' | 'missing' | 'check';
export type CompareRow = { part: string; color: number; need: number; have: number; missing: number; similar: number; status: Status; colour: ColourIssue | null };
export type CompareSummary = { needPieces: number; havePieces: number; missingPieces: number; kinds: number; haveKinds: number; missingKinds: number; checkKinds: number };

/** 같은 부품의 변형(홈 있음 · 없음 등)을 묶는 번호: 3023b → 3023. 조립품(3829c01) · 인쇄(3001pr01)는 그대로 */
export const family = (id: string) => id.toLowerCase().replace(/^(\d+)[a-z]$/, '$1');
const key = (part: string, color: number) => `${part.toLowerCase()}:${color}`;
/** 색을 모르고 가져온 내 부품(Rebrickable · BrickLink에서 짝을 못 찾은 색)은 이 색 코드로 들어와 있다 */
const UNKNOWN_HAVE_COLOR = 16;

export function summarize(rows: Pick<CompareRow, 'need' | 'have' | 'missing' | 'status'>[]): CompareSummary {
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0);
  return { needPieces: sum((r) => r.need), havePieces: sum((r) => r.have), missingPieces: sum((r) => r.missing), kinds: rows.length,
    haveKinds: rows.filter((r) => r.status === 'have').length, missingKinds: rows.filter((r) => r.status === 'missing').length, checkKinds: rows.filter((r) => r.status === 'check').length };
}

export function compare(needs: Need[], have: Have[]): { rows: CompareRow[]; summary: CompareSummary } {
  const exact = new Map<string, number>(); const near = new Map<string, number>();
  // anyColour: 같은 계열 부품을 어떤 색으로든 가진 수 (색을 모르는 줄을 견줄 때) · unknownColour: 색을 모르고 가진 수
  const anyColour = new Map<string, number>(); const unknownColour = new Map<string, number>();
  for (const h of have) {
    if (h.qty <= 0) continue;
    if (!h.needsCheck) exact.set(key(h.part, h.color), (exact.get(key(h.part, h.color)) ?? 0) + h.qty);
    near.set(key(family(h.part), h.color), (near.get(key(family(h.part), h.color)) ?? 0) + h.qty);
    anyColour.set(family(h.part), (anyColour.get(family(h.part)) ?? 0) + h.qty);
    if (h.color === UNKNOWN_HAVE_COLOR) unknownColour.set(family(h.part), (unknownColour.get(family(h.part)) ?? 0) + h.qty);
  }
  const merged = new Map<string, Need>();
  for (const n of needs) {
    const k = key(n.part, n.color); const e = merged.get(k);
    if (e) { e.qty += n.qty; e.colour = e.colour ?? n.colour; } else merged.set(k, { part: n.part.toLowerCase(), color: n.color, qty: n.qty, colour: n.colour ?? null });
  }
  const rows: CompareRow[] = [];
  for (const n of merged.values()) {
    const colour = n.colour ?? null;
    // 색을 모르면 가진 것으로 세지 않는다 — 같은 부품을 아무 색으로든 가졌으면 그만큼을 "비슷한 것"으로만 알려 준다
    const haveQty = colour === 'unknown' ? 0 : Math.min(exact.get(key(n.part, n.color)) ?? 0, n.qty);
    const missing = n.qty - haveQty;
    // 비슷한 것: 같은 계열 · 같은 색인데 정확히 같은 번호는 아니거나 확인이 필요한 것, 색을 모르고 가져온 같은 계열
    const same = Math.max(0, (near.get(key(family(n.part), n.color)) ?? 0) - (exact.get(key(n.part, n.color)) ?? 0));
    const similar = missing > 0 ? Math.min(missing, colour === 'unknown' ? (anyColour.get(family(n.part)) ?? 0) : same + (unknownColour.get(family(n.part)) ?? 0)) : 0;
    // 색을 모르면 늘 check. BrickLink에 짝이 없는 색은 더 가져야 할 때만(다 있으면 살 것이 없다)
    const status: Status = colour === 'unknown' ? 'check' : missing === 0 ? 'have' : similar > 0 || colour === 'nomatch' ? 'check' : 'missing';
    rows.push({ part: n.part, color: n.color, need: n.qty, have: haveQty, missing, similar, status, colour });
  }
  return { rows, summary: summarize(rows) };
}
