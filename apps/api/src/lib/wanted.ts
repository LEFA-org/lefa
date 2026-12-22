// Wanted List 만들기 — 웹(모자란 부품으로 만들기)과 Litor API가 같이 쓴다. 주인 확인은 부르는 쪽이 한다
import { wantedLines, wantedLists } from '@lefa/db';
import { db } from './db';

/** required · cond · blItem · blColor: 작품에서 만든 목록이 Studio에서 이어 받은 것 (보유를 빼기 전 수량 · 줄의 새것/중고 · 창작자가 확인한 BrickLink 번호 · 색) */
export type WantedLine = { part: string; color: number; qty: number; required?: number | null; cond?: 'new' | 'used' | 'any' | null; blItem?: string | null; blColor?: number | null };

/** 같은 부품 · 색은 한 줄로 더한다 (wanted_lines의 기본 키가 목록 · 부품 · 색). 부품 번호는 소문자로 */
export function sumLines(lines: WantedLine[]): WantedLine[] {
  const m = new Map<string, WantedLine>();
  for (const l of lines) {
    const part = l.part.toLowerCase();
    const k = `${part}\u0000${l.color}`;
    const had = m.get(k);
    if (had) { had.qty += l.qty; if (l.required != null) had.required = (had.required ?? 0) + l.required; had.cond ??= l.cond; } else m.set(k, { ...l, part });
  }
  return [...m.values()];
}

/** 새 목록과 줄. 목록 id를 돌려준다. 웹 주소는 wantedPage(id) */
export async function createWantedList(ownerId: string, list: { name: string; projectId?: string | null; revisionId?: string | null; ownedSubtracted?: boolean; basis?: 'average' | 'lowest' | null }, lines: WantedLine[]): Promise<string> {
  const rows = sumLines(lines);
  return db.transaction(async (tx) => {
    const [l] = await tx.insert(wantedLists).values({ ownerId, name: list.name.slice(0, 120), projectId: list.projectId ?? null, revisionId: list.revisionId ?? null, ownedSubtracted: list.ownedSubtracted ?? false, basis: list.basis ?? null }).returning({ id: wantedLists.id });
    for (let i = 0; i < rows.length; i += 500) await tx.insert(wantedLines).values(rows.slice(i, i + 500).map((r) => ({ listId: l!.id, part: r.part, color: r.color, qty: r.qty, required: r.required ?? null, cond: r.cond ?? null, blItem: r.blItem ?? null, blColor: r.blItem ? (r.blColor ?? null) : null })));
    return l!.id;
  });
}

export const wantedPage = (id: string) => `/library/wanted/${id}`;
