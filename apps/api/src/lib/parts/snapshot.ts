// 구매 계획의 입력 (09-10): 사용자가 Wanted List에서 고친 것(줄 빼기 · 수량 · 조건)을 반영해, 계획을 누른 순간의 입력을 그대로 계획에 저장한다.
// 그래서 결과 · 내보내기는 늘 그때의 편집과 맞고, 그 뒤에 고치면 "계획이 오래됐다"고 말할 수 있다 (해시가 달라진다). 원래 Wanted List 줄은 바꾸지 않는다
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { inventoryItems, wantedLineEdits, wantedLines, wantedLists, type PlanSnapshotJson } from '@lefa/db';
import { db } from '../db';
import { family } from './compare';

export type LineEdit = { excluded: boolean; qty: number | null; condition: 'new' | 'used' | 'any' | null };
export const MAX_QTY = 99999;

/** 줄 하나가 계획에 들어가는 모양: 편집 · 받은 수량을 반영한다. null이면 계획에 넣지 않는다 (이유와 함께) */
export function effectiveLine(l: { part: string; color: number; qty: number; received: number }, e?: LineEdit | null): { qty: number; cond: LineEdit['condition']; left: 'excluded' | 'received' | null } {
  const remaining = Math.max(0, l.qty - l.received);
  if (e?.excluded) return { qty: remaining, cond: null, left: 'excluded' };
  if (remaining <= 0 && e?.qty == null) return { qty: 0, cond: null, left: 'received' };
  const qty = e?.qty != null ? Math.max(0, Math.min(MAX_QTY, e.qty)) : remaining;
  if (qty === 0) return { qty: remaining, cond: null, left: 'excluded' };
  return { qty, cond: e?.condition ?? null, left: null };
}

export async function lineEdits(listId: string): Promise<Map<string, LineEdit>> {
  const rows = await db.select().from(wantedLineEdits).where(eq(wantedLineEdits.listId, listId));
  return new Map(rows.map((r) => [`${r.part}:${r.color}`, { excluded: r.excluded, qty: r.qty, condition: r.condition }]));
}

export type Snapshot = Omit<PlanSnapshotJson, 'takenAt'>;

/** 지금의 입력 (계획을 누를 때 · 계획이 오래됐는지 볼 때) */
export async function currentSnapshot(listId: string, ownerId: string): Promise<Snapshot> {
  const [list] = await db.select().from(wantedLists).where(eq(wantedLists.id, listId));
  const [rows, edits, have] = await Promise.all([
    db.select().from(wantedLines).where(eq(wantedLines.listId, listId)), lineEdits(listId),
    db.select({ part: inventoryItems.part, color: inventoryItems.color, qty: inventoryItems.qty, needsCheck: inventoryItems.needsCheck }).from(inventoryItems).where(eq(inventoryItems.userId, ownerId)),
  ]);
  const lines: Snapshot['lines'] = []; const left: Snapshot['left'] = [];
  for (const r of rows) {
    const x = effectiveLine(r, edits.get(`${r.part}:${r.color}`));
    if (x.left) { if (x.qty > 0) left.push({ part: r.part, color: r.color, qty: x.qty, why: x.left }); } else lines.push({ part: r.part, color: r.color, qty: x.qty, cond: x.cond });
  }
  const order = (a: { part: string; color: number }, b: { part: string; color: number }) => a.part.localeCompare(b.part) || a.color - b.color;
  lines.sort(order); left.sort(order);
  // 계획이 쓰는 내 부품은 같은 계열의 것뿐 (남는 것을 안 보이는 자리에 돌려 쓴다)
  const fams = new Set(lines.map((l) => family(l.part)));
  const owned = have.filter((h) => h.qty > 0 && fams.has(family(h.part))).map((h) => ({ part: h.part, color: h.color, qty: h.qty, needsCheck: h.needsCheck })).sort(order);
  const ownedSubtracted = list?.ownedSubtracted ?? false; const revisionId = list?.revisionId ?? null;
  const hash = createHash('sha256').update(JSON.stringify({ lines, owned, ownedSubtracted, revisionId })).digest('hex').slice(0, 16);
  return { hash, ownedSubtracted, revisionId, lines, left, owned };
}

/** 최근 계획이 지금의 입력과 같은 것으로 만들어졌나. 옛 계획(스냅샷 없음)은 알 수 없다 → null */
export async function planIsCurrent(listId: string, ownerId: string, snapshot: PlanSnapshotJson | null): Promise<boolean | null> {
  if (!snapshot) return null;
  return (await currentSnapshot(listId, ownerId)).hash === snapshot.hash;
}
