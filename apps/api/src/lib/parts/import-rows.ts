// 가져온 부품 목록(BrickLink XML · Rebrickable CSV)을 내 부품 줄로 바꾼다 — 파일을 읽지 않는 순수 함수 (09-02 · 09-05).
// 원칙: 애매한 것은 고르지 않고 needsCheck에 이유를 남긴다. 확인이 필요한 줄은 갖고 있는 것으로 세지 않는다(compare.ts)
import type { Catalog } from '@lefa/pipeline/catalog';
import { fromBrickLink, partInfo } from './lookup';
import type { BrickLinkItem } from './io';
import { REBRICKABLE_TO_LDRAW, REBRICKABLE_UNMATCHED } from './rebrickable-colors';

export type ImportRow = { part: string; color: number; qty: number; condition: 'new' | 'used'; source: string; sourceRef: string | null; needsCheck: string | null };
/** LDraw "Main colour" — 색을 모를 때 자리만 잡고 확인 필요로 둔다 */
export const UNKNOWN_COLOR = 16;
const UNMATCHED = new Set(REBRICKABLE_UNMATCHED);

/** BrickLink의 "any"(X · 상태 칸 없음)는 우리 재고에 없는 값이다 — new로 말없이 바꾸지 않고, new로 두되 확인 필요로 남긴다 */
export const ANY_CONDITION_CHECK = 'BrickLink condition is “any” (not new or used) — saved as new, confirm it';

export function rowsFromBrickLink(cat: Catalog, items: BrickLinkItem[]): ImportRow[] {
  return items.map((it) => {
    const m = fromBrickLink(cat, it.itemId, it.color);
    // 색 칸이 깨져 있으면 "no colour given"과 겹치지 않게 깨진 쪽 이유만 남긴다
    const reasons = [it.badColor !== undefined ? noColourNote(m.needsCheck) : m.needsCheck, it.badColor !== undefined ? `colour “${it.badColor.slice(0, 20)}” isn’t a colour number` : null, it.condition === 'any' ? ANY_CONDITION_CHECK : null];
    return { part: m.part, color: m.color ?? UNKNOWN_COLOR, qty: it.qty, condition: it.condition === 'used' ? 'used' as const : 'new' as const, source: 'bricklink', sourceRef: it.itemId, needsCheck: join(reasons) };
  });
}

export function rowsFromRebrickable(cat: Catalog, items: { part: string; color: number; qty: number }[]): ImportRow[] {
  return items.map((it) => {
    const known = partInfo(cat, it.part).known;
    // Rebrickable 색 번호 → LDraw 코드 (대부분 같지만 다른 것이 있다). 짝을 못 찾은 번호는 LDraw에 같은 코드가 있어도 확인 필요
    const color = REBRICKABLE_TO_LDRAW[it.color] ?? it.color;
    const colorKnown = !UNMATCHED.has(it.color) && !!cat.colors[String(color)];
    // Rebrickable 번호는 대부분 BrickLink와 같다 — LDraw에 없으면 BrickLink 번호로 찾아본다
    const m = known ? { part: it.part, needsCheck: null } : fromBrickLink(cat, it.part, null);
    const checks = [known ? null : noColourNote(m.needsCheck), colorKnown ? null : `Rebrickable colour ${it.color} has no LDraw match`];
    return { part: m.part, color: colorKnown ? color : UNKNOWN_COLOR, qty: it.qty, condition: 'new' as const, source: 'rebrickable', sourceRef: it.part, needsCheck: join(checks) };
  });
}

const join = (reasons: (string | null)[]) => { const r = reasons.filter((x): x is string => !!x); return r.length ? r.join('; ') : null; };
/** fromBrickLink는 색을 안 줬을 때 "no colour given"을 붙인다 — 색 칸이 따로 있는 쪽(깨진 색 · Rebrickable)에서는 그 말을 뺀다 */
const noColourNote = (s: string | null) => (s ? s.replace(/(^|; )no colour given$/, '').replace(/^; /, '') || null : null);

/** 같은 부품 · 색 · 상태 줄을 하나로 합친다(수량은 더하고 확인 이유는 모은다). 한 번의 insert에 같은 키가 둘 있으면 Postgres가 거부한다 */
export function mergeRows<T extends { part: string; color: number; condition: string; qty: number; needsCheck?: string | null }>(rows: T[]): T[] {
  const m = new Map<string, T>();
  for (const r of rows) {
    const k = `${r.part.toLowerCase()}|${r.color}|${r.condition}`; const e = m.get(k);
    if (!e) { m.set(k, { ...r, part: r.part.toLowerCase() }); continue; }
    e.qty += r.qty;
    if (r.needsCheck && !e.needsCheck?.includes(r.needsCheck)) e.needsCheck = e.needsCheck ? `${e.needsCheck}; ${r.needsCheck}` : r.needsCheck;
  }
  return [...m.values()];
}
