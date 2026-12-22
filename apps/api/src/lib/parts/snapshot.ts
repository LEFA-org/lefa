// 구매 계획의 입력 (09-10): 사용자가 Wanted List에서 고친 것(줄 빼기 · 수량 · 조건)을 반영해, 계획을 누른 순간의 입력을 그대로 계획에 저장한다.
// 그래서 결과 · 내보내기는 늘 그때의 편집과 맞고, 그 뒤에 고치면 "계획이 오래됐다"고 말할 수 있다 (해시가 달라진다). 원래 Wanted List 줄은 바꾸지 않는다
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { inventoryItems, wantedLineEdits, wantedLines, wantedLists, type PlanSnapshotJson } from '@lefa/db';
import { db } from '../db';
import { lineCondOf } from './price-cond';
import { PRICE_BASIS } from './estimate-basis-config';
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
  return new Map(rows.map((r) => [`${r.part}:${r.color}`, { excluded: r.excluded, qty: r.qty, condition: lineCondOf(r.condition) }]));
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
    const e = edits.get(`${r.part}:${r.color}`);
    const x = effectiveLine(r, e);
    if (x.left) { if (x.qty > 0) left.push({ part: r.part, color: r.color, qty: x.qty, why: x.left }); continue; }
    // Studio에서 이어 받은 것: 줄의 새것/중고 · 확인한 번호 · 색 · 원래 필요한 수량. 사용자가 이 목록에서 직접 고친 조건 · 수량이 먼저다 (옛 목록은 아무것도 없다)
    lines.push({ part: r.part, color: r.color, qty: x.qty, cond: lineCondOf(x.cond ?? r.cond ?? null),
      ...(r.blItem ? { bl: { itemId: r.blItem, color: r.blColor } } : {}), ...(r.required != null && e?.qty == null && r.required - r.received > x.qty ? { full: r.required - r.received } : {}) }); // 받은 수량은 이미 산 것: 내 부품으로 세지 않는다
  }
  const order = (a: { part: string; color: number }, b: { part: string; color: number }) => a.part.localeCompare(b.part) || a.color - b.color;
  lines.sort(order); left.sort(order);
  // 계획이 쓰는 내 부품은 같은 계열의 것뿐 (남는 것을 안 보이는 자리에 돌려 쓴다)
  const fams = new Set(lines.map((l) => family(l.part)));
  const owned = have.filter((h) => h.qty > 0 && fams.has(family(h.part))).map((h) => ({ part: h.part, color: h.color, qty: h.qty, needsCheck: h.needsCheck })).sort(order);
  const ownedSubtracted = list?.ownedSubtracted ?? false; const revisionId = list?.revisionId ?? null;
  // 기준이 비어 있는 목록(직접 만든 목록)도 기본 기준(PRICE_BASIS.default = 가장 싼 쪽)으로 계산한다 — 작품에서 만든 목록은 0070이 이미 lowest로 바꿨다
  const basis = list?.basis ?? PRICE_BASIS.default;
  // 내 부품의 지문 (재고 버전): 부품 · 색 · 수량 · 확인 필요 표시가 하나라도 바뀌면 달라진다 — 계획이 그 재고로 만들어졌는지 안다
  const inventoryVersion = createHash('sha256').update(JSON.stringify(owned)).digest('hex').slice(0, 12);
  // 가격 기준은 항상 해시에 넣는다. 기본이 평균에서 lowest로 바뀌며(2026-12-22) 이미 만든 계획은 한 번 "오래됨"으로 보이고, 다시 계산하면 새 기본으로 나온다. 옛 스냅샷은 기준 칸이 없어 해시가 달라질 뿐 에러는 없다
  const hash = createHash('sha256').update(JSON.stringify({ lines, owned, ownedSubtracted, revisionId, basis })).digest('hex').slice(0, 16);
  return { hash, ownedSubtracted, revisionId, basis, inventoryVersion, lines, left, owned };
}

/** 최근 계획이 지금의 입력과 같은 것으로 만들어졌나. 옛 계획(스냅샷 없음)은 알 수 없다 → null */
export async function planIsCurrent(listId: string, ownerId: string, snapshot: PlanSnapshotJson | null): Promise<boolean | null> {
  if (!snapshot) return null;
  return (await currentSnapshot(listId, ownerId)).hash === snapshot.hash;
}

/** 견적 계산의 입력 해시(lib/parts/estimate-hash의 extra)에 더할 구매 계획 쪽 입력: 재고 버전 · 재고 차감 여부 · 가격 기준 — 이 필드들만 여기서 정한다 */
export const planHashExtra = (s: Pick<PlanSnapshotJson, 'ownedSubtracted' | 'basis' | 'inventoryVersion'>) =>
  ({ ownedSubtracted: s.ownedSubtracted, inventoryVersion: s.inventoryVersion ?? null, planBasis: s.basis ?? PRICE_BASIS.default });
