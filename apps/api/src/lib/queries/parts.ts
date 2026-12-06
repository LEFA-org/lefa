import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { inventoryItems, projects, wantedLines, wantedLists } from '@lefa/db';
import { db } from '../db';
import { candidatesFor, catalog, colorInfo, partInfo } from '../parts/catalog';
import { compareLines, type LineRow } from '../parts/build-compare';
import { lineKey } from '../parts/colour-choice';
import { compare, type CompareSummary } from '../parts/compare';
import { choicesOf, issuesOf } from './part-colors';
import { bom } from './project';
import { revisionAccess } from './revisions';
import { studioWork } from '../visibility';

export type InventoryRow = { id: string; part: string; name: string; known: boolean; color: number; colorName: string; rgb: string; condition: 'new' | 'used'; qty: number; source: string; sourceRef: string | null; needsCheck: string | null; candidates: string[] };

export async function myParts(userId: string): Promise<{ rows: InventoryRow[]; pieces: number; kinds: number; checks: number }> {
  const [cat, rows] = await Promise.all([catalog(), db.select().from(inventoryItems).where(eq(inventoryItems.userId, userId)).orderBy(desc(inventoryItems.updatedAt))]);
  const out = rows.map((r) => { const p = partInfo(cat, r.part); const c = colorInfo(cat, r.color);
    const cands = r.needsCheck ? candidatesFor(cat, r.sourceRef ?? r.part).filter((x) => partInfo(cat, x).known).slice(0, 4) : [];
    // 모르는 번호면 첫 후보의 이름을 "?"와 함께 보여 준다
    const name = p.known ? p.name : cands[0] ? `${partInfo(cat, cands[0]).name}?` : p.name;
    return { id: r.id, part: r.part, name, known: p.known, color: r.color, colorName: c.name, rgb: c.rgb, condition: r.condition, qty: r.qty, source: r.source, sourceRef: r.sourceRef, needsCheck: r.needsCheck, candidates: cands }; });
  // 확인이 필요한 줄이 먼저
  out.sort((a, b) => Number(!!b.needsCheck) - Number(!!a.needsCheck));
  return { rows: out, pieces: out.reduce((s, r) => s + r.qty, 0), kinds: new Set(out.map((r) => `${r.part}:${r.color}`)).size, checks: out.filter((r) => r.needsCheck).length };
}

const haves = (userId: string) => db.select({ part: inventoryItems.part, color: inventoryItems.color, qty: inventoryItems.qty, needsCheck: inventoryItems.needsCheck }).from(inventoryItems).where(eq(inventoryItems.userId, userId));

export type BuildThis = { rows: Map<string, LineRow>; summary: CompareSummary; owned: number };
/** 이 리비전을 만들려면: 내 부품과 견준 결과 (줄 키 = `${designation}:${원래 color}`). 내가 고른 색(09-06)은 견줄 때만 쓴다 — row.color가 견준 색 */
export async function buildThis(userId: string, revisionId: string): Promise<BuildThis | null> {
  const parts = await bom(revisionId); if (!parts) return null;
  const [have, choices, issues] = await Promise.all([haves(userId), choicesOf(userId, revisionId), issuesOf(parts.lines)]);
  const { rows, summary } = compareLines(parts.lines.map((l) => ({ part: l.designation, color: l.color.code, qty: l.count, issue: issues.get(lineKey(l.designation, l.color.code)) ?? null })), have, choices);
  return { rows, summary, owned: summary.needPieces ? Math.round((summary.havePieces / summary.needPieces) * 100) : 0 };
}

/** 내 프로젝트 · 저장한 프로젝트 중 몇 %를 만들 수 있나 (부품 목록을 볼 수 있는 것만) */
export async function canBuild(userId: string, limit = 5): Promise<{ id: string; title: string; owned: number; missing: number }[]> {
  const rows = await db.execute(sql`
    select pr.id, pr.title, pr.current_revision_id from projects pr
    where pr.current_revision_id is not null and ((pr.owner_id = ${userId} and ${studioWork()}) or exists (select 1 from saves s where s.target_kind = 'project' and s.target_id = pr.id and s.user_id = ${userId}))
    order by pr.updated_at desc limit 12`) as unknown as { id: string; title: string; current_revision_id: string }[];
  const have = await haves(userId); const out = [];
  for (const r of rows) {
    const acc = await revisionAccess(userId, r.current_revision_id); if (!acc?.canParts) continue;
    const parts = await bom(r.current_revision_id); if (!parts) continue;
    const issues = await issuesOf(parts.lines); // 색을 모르는 줄은 가진 것으로 세지 않는다 (09-04)
    const { summary } = compare(parts.lines.map((l) => ({ part: l.designation, color: l.color.code, qty: l.count, colour: issues.get(lineKey(l.designation, l.color.code)) ?? null })), have);
    out.push({ id: r.id, title: r.title, owned: summary.needPieces ? Math.round((summary.havePieces / summary.needPieces) * 100) : 0, missing: summary.missingPieces });
  }
  return out.sort((a, b) => b.owned - a.owned).slice(0, limit);
}

export type WantedSummary = { id: string; name: string; projectId: string | null; projectTitle: string | null; kinds: number; pieces: number; received: number; updatedAt: string };
export async function wantedListsOf(userId: string): Promise<WantedSummary[]> {
  const rows = await db.select({ id: wantedLists.id, name: wantedLists.name, projectId: wantedLists.projectId, projectTitle: projects.title, updatedAt: wantedLists.updatedAt,
    kinds: sql<number>`(select count(*)::int from wanted_lines l where l.list_id = wanted_lists.id)`, pieces: sql<number>`(select coalesce(sum(qty),0)::int from wanted_lines l where l.list_id = wanted_lists.id)`,
    received: sql<number>`(select coalesce(sum(least(received, qty)),0)::int from wanted_lines l where l.list_id = wanted_lists.id)` })
    .from(wantedLists).leftJoin(projects, eq(projects.id, wantedLists.projectId)).where(eq(wantedLists.ownerId, userId)).orderBy(desc(wantedLists.updatedAt));
  return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
}

export type WantedLineRow = { part: string; name: string; color: number; colorName: string; rgb: string; qty: number; received: number; haveNow: number };
export async function wantedList(userId: string, id: string): Promise<(WantedSummary & { lines: WantedLineRow[] }) | null> {
  const [l] = (await wantedListsOf(userId)).filter((x) => x.id === id); if (!l) return null;
  const [cat, lines, have] = await Promise.all([catalog(), db.select().from(wantedLines).where(eq(wantedLines.listId, id)), haves(userId)]);
  const owned = new Map<string, number>(); for (const h of have) if (!h.needsCheck) owned.set(`${h.part}:${h.color}`, (owned.get(`${h.part}:${h.color}`) ?? 0) + h.qty);
  return { ...l, lines: lines.map((x) => { const p = partInfo(cat, x.part); const c = colorInfo(cat, x.color); return { part: x.part, name: p.name, color: x.color, colorName: c.name, rgb: c.rgb, qty: x.qty, received: x.received, haveNow: owned.get(`${x.part}:${x.color}`) ?? 0 }; })
    .sort((a, b) => (b.qty - b.received) - (a.qty - a.received)) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; // uuid가 아닌 아이디는 DB 오류 대신 "없음"
export async function ownWanted(userId: string, id: string) { if (!UUID.test(String(id))) return null; const [l] = await db.select().from(wantedLists).where(and(eq(wantedLists.id, id), eq(wantedLists.ownerId, userId))); return l ?? null; }
export async function inventoryOwned(userId: string, ids: string[]) { ids = ids.filter((i) => UUID.test(String(i))); return ids.length ? db.select().from(inventoryItems).where(and(eq(inventoryItems.userId, userId), inArray(inventoryItems.id, ids))) : []; }

export async function inventoryPieces(userId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`coalesce(sum(${inventoryItems.qty}), 0)::int` }).from(inventoryItems).where(eq(inventoryItems.userId, userId));
  return r?.n ?? 0;
}
