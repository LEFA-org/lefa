// 내 부품 · Wanted List (M0 — 돈이 오가지 않는다)
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { redirect } from '@api/request';
import { inventoryItems, partsImports, projects, wantedLines, wantedLists } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { createWantedList, wantedPage } from '@api/lib/wanted';
import { catalog, colorInfo, fromBrickLink, partInfo } from '@api/lib/parts/catalog';
import { MAX_QTY, PART_ID, parseBrickLinkXml, parseRebrickableCsv } from '@api/lib/parts/io';
import { mergeRows, rowsFromBrickLink, rowsFromRebrickable, UNKNOWN_COLOR, type ImportRow } from '@api/lib/parts/import-rows';
import { buildThis, ownWanted } from '@api/lib/queries/parts';
import { checkedLines, condOf, pricePlanOf } from '@api/lib/queries/part-checks';
import { priceCondOf } from '@api/lib/parts/price-cond';
import { bom } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';

export type PartsState = { ok?: boolean; error?: string; message?: string; duplicate?: true } | undefined;
type Row = Omit<ImportRow, 'sourceRef' | 'needsCheck'> & { sourceRef?: string | null; needsCheck?: string | null };
const MAX_IMPORT = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; // 아이디가 uuid가 아니면 DB가 오류를 내니 먼저 거른다
/** 색 칸: 비었거나 정수가 아니면 NaN — 빈 칸이 검정(0)이 되지 않게 */
/** 고를 수 있는 진짜 색: 정수이고 카탈로그에 있고, 본색(16) · 외곽선색(24)이 아니다 */
const realColour = (cat: Awaited<ReturnType<typeof catalog>>, c: number) => Number.isInteger(c) && !!cat.colors[String(c)] && c !== UNKNOWN_COLOR && c !== 24;
const colourField = (v: FormDataEntryValue | null) => { const s = String(v ?? '').trim(); return s === '' ? NaN : Number(s); };

/** 같은 부품 · 색 · 상태가 있으면 수량을 더한다. 확인 필요 표시는 새 값이 있으면 덮어쓴다 */
async function addRows(userId: string, all: Row[]) {
  // 한 번의 insert에 같은 부품 · 색 · 상태가 둘이면 Postgres가 거부한다(BrickLink 목록에 같은 줄이 두 번 있을 때) — 먼저 합친다
  const rows = mergeRows(all);
  for (let i = 0; i < rows.length; i += 500) {
    await db.insert(inventoryItems).values(rows.slice(i, i + 500).map((r) => ({ userId, part: r.part.toLowerCase(), color: r.color, condition: r.condition, qty: r.qty, source: r.source, sourceRef: r.sourceRef ?? null, needsCheck: r.needsCheck ?? null })))
      .onConflictDoUpdate({ target: [inventoryItems.userId, inventoryItems.part, inventoryItems.color, inventoryItems.condition],
        set: { qty: sql`least(${inventoryItems.qty} + excluded.qty, 2000000000)`, needsCheck: sql`coalesce(excluded.needs_check, ${inventoryItems.needsCheck})`, updatedAt: new Date() } });
  }
}

async function readUpload(form: FormData): Promise<string> {
  const f = form.get('file');
  if (f instanceof File && f.size > 0) { if (f.size > 5_000_000) throw new Error('That file is over 5 MB.'); return await f.text(); }
  return String(form.get('text') ?? '');
}

export async function importParts(_: PartsState, form: FormData): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const format = String(form.get('format'));
  let text: string; try { text = await readUpload(form); } catch (e) { return { error: (e as Error).message }; }
  if (!text.trim()) return { error: 'Choose a file or paste the list.' };
  const cat = await catalog();
  let rows: Row[] = []; let skipped = 0;
  if (format === 'bricklink') {
    const r = parseBrickLinkXml(text); skipped = r.skipped;
    if (!r.items.length) return { error: 'No parts found. Use a BrickLink Wanted List or Inventory XML.' };
    skipped += Math.max(0, r.items.length - MAX_IMPORT); // 한도 밖의 줄도 건너뛴 것으로 센다
    rows = rowsFromBrickLink(cat, r.items.slice(0, MAX_IMPORT));
  } else if (format === 'rebrickable') {
    let r; try { r = parseRebrickableCsv(text); } catch (e) { return { error: (e as Error).message }; }
    skipped = r.skipped; if (!r.items.length) return { error: 'No parts found in that CSV.' };
    skipped += Math.max(0, r.items.length - MAX_IMPORT);
    rows = rowsFromRebrickable(cat, r.items.slice(0, MAX_IMPORT));
  } else return { error: 'Pick a format.' };
  rows = mergeRows(rows); // 같은 줄이 여러 번이면 한 줄로 — 가져온 줄 수 · 지문이 파일 모양이 아니라 내용을 따른다
  // 같은 목록(부품 · 색 · 상태 · 수량이 모두 같은)을 전에 가져왔으면 한 번 더 묻는다 — 그대로 더하면 수량이 두 배가 된다
  const hash = createHash('sha256').update(rows.map((r) => `${r.part}|${r.color}|${r.condition}|${r.qty}`).sort().join('\n')).digest('hex');
  const [before] = await db.select().from(partsImports).where(and(eq(partsImports.userId, v.id), eq(partsImports.hash, hash))).limit(1);
  if (before && form.get('again') !== 'on') {
    return { duplicate: true, error: `You already imported this list on ${before.createdAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Importing it again adds the same ${before.pieces.toLocaleString('en')} pieces a second time.` };
  }
  await addRows(v.id, rows);
  await db.insert(partsImports).values({ userId: v.id, hash, lines: rows.length, pieces: rows.reduce((s, r) => s + r.qty, 0) });
  revalidatePath('/library');
  const checks = rows.filter((r) => r.needsCheck).length;
  return { ok: true, message: `Added ${rows.reduce((s, r) => s + r.qty, 0).toLocaleString('en')} pieces in ${rows.length} lines${checks ? ` — ${checks} ${checks === 1 ? 'needs' : 'need'} a check` : ''}${skipped ? ` · ${skipped} skipped` : ''}.` };
}

export async function addPart(_: PartsState, form: FormData): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const raw = String(form.get('part') ?? '').trim().toLowerCase().replace(/\.dat$/, '');
  const color = colourField(form.get('color')); const qty = Math.floor(Number(form.get('qty')));
  const condition = form.get('condition') === 'used' ? 'used' : 'new';
  if (!raw || !PART_ID.test(raw)) return { error: 'Enter a part number.' };
  if (!Number.isFinite(qty) || qty < 1 || qty > MAX_QTY) return { error: `Enter a quantity from 1 to ${MAX_QTY.toLocaleString('en')}.` };
  const cat = await catalog();
  if (!realColour(cat, color)) return { error: 'Pick a colour.' };
  let part = raw; let needsCheck: string | null = null;
  if (!partInfo(cat, raw).known) { const m = fromBrickLink(cat, raw, null); part = m.part; needsCheck = partInfo(cat, part).known ? (m.needsCheck?.replace(/; no colour given|no colour given/, '') || null) : `part ${raw} isn’t in the LDraw library`; }
  await addRows(v.id, [{ part, color, qty, condition, source: 'manual', needsCheck }]);
  revalidatePath('/library');
  return { ok: true, message: `Added ${qty} × ${partInfo(cat, part).name} · ${colorInfo(cat, color).name}${needsCheck ? ' — needs a check' : ''}.` };
}

export async function setPartQty(id: string, qty: number): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  // 숫자가 아닌 값(null · 글자)은 Math.floor가 0으로 읽어 줄을 지워 버린다 — 먼저 거른다
  if (!UUID.test(String(id))) return { error: 'That line is gone.' };
  if (typeof qty !== 'number') return { error: 'Enter a quantity from 0.' };
  const q = Math.floor(qty);
  if (!Number.isFinite(q) || q < 0 || q > MAX_QTY) return { error: `Enter a quantity from 0 to ${MAX_QTY.toLocaleString('en')}.` };
  if (q === 0) await db.delete(inventoryItems).where(and(eq(inventoryItems.id, id), eq(inventoryItems.userId, v.id)));
  else await db.update(inventoryItems).set({ qty: q, updatedAt: new Date() }).where(and(eq(inventoryItems.id, id), eq(inventoryItems.userId, v.id)));
  revalidatePath('/library');
}

export async function removePart(id: string): Promise<PartsState> { return setPartQty(id, 0); }

/** 확인이 필요한 줄: 사용자가 맞는 LDraw 부품을 고르거나(빈 값이면 그대로 맞다고) 확정한다 */
export async function confirmPart(id: string, part: string | null): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!UUID.test(String(id))) return { error: 'That line is gone.' };
  const [row] = await db.select().from(inventoryItems).where(and(eq(inventoryItems.id, id), eq(inventoryItems.userId, v.id))); if (!row) return { error: 'That line is gone.' };
  const cat = await catalog(); const target = (part ?? row.part).toLowerCase();
  if (!partInfo(cat, target).known) return { error: `${target} isn’t in the LDraw library.` };
  if (row.color === UNKNOWN_COLOR && !part) return { error: 'This line has no colour — remove it and add it again with a colour.' };
  await db.delete(inventoryItems).where(eq(inventoryItems.id, id));
  await addRows(v.id, [{ part: target, color: row.color, qty: row.qty, condition: row.condition, source: row.source, sourceRef: row.sourceRef, needsCheck: null }]);
  await db.update(inventoryItems).set({ needsCheck: null }).where(and(eq(inventoryItems.userId, v.id), eq(inventoryItems.part, target), eq(inventoryItems.color, row.color), eq(inventoryItems.condition, row.condition)));
  revalidatePath('/library');
  return { ok: true, message: `Marked as ${partInfo(cat, target).name}.` };
}

/** 이 프로젝트를 만들었어요 — 현재 리비전의 부품을 내 부품에 더한다 */
export async function addProjectParts(projectId: string): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const [p] = await db.select({ title: projects.title, rev: projects.currentRevisionId }).from(projects).where(eq(projects.id, projectId));
  if (!p?.rev) return { error: 'This project has no model yet.' };
  const acc = await revisionAccess(v.id, p.rev); if (!acc?.canParts) return { error: 'The parts list isn’t shared.' };
  const { bom } = await import('@api/lib/queries/project'); const parts = await bom(p.rev); if (!parts) return { error: 'The parts list isn’t ready.' };
  await addRows(v.id, parts.lines.map((l) => ({ part: l.designation, color: l.color.code, qty: l.count, condition: 'new' as const, source: 'project', sourceRef: p.title })));
  revalidatePath('/library'); revalidatePath(`/projects/${projectId}`);
  return { ok: true, message: `Added ${parts.total.toLocaleString('en')} pieces from ${p.title}.` };
}

/** 모자란 부품으로 Wanted List 만들기. 확인이 필요한 줄도 넣는다(사기 전에 직접 본다) */
/** then: 'plan'이면 만든 뒤 바로 구매 계획으로 */
export async function createWantedFromProject(projectId: string, revisionId: string, then?: 'plan'): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const acc = await revisionAccess(v.id, revisionId); if (!acc?.canParts || acc.projectId !== projectId) return { error: 'The parts list isn’t shared.' };
  const b = await buildThis(v.id, revisionId); if (!b) return { error: 'The parts list isn’t ready.' };
  const rows = [...b.rows].filter(([, r]) => r.missing > 0);
  if (!rows.length) return { ok: true, message: 'You already have every part.' };
  const [p] = await db.select({ title: projects.title }).from(projects).where(eq(projects.id, projectId));
  // Studio에서 정한 것을 함께 넘긴다: 줄별 새것/중고(없으면 작품 전체가 중고일 때만 중고) · 창작자가 확인한 번호 · 색 · 가격 기준 · 보유를 빼기 전 수량(보유 사용을 끄면 복원)
  const [price, parts] = await Promise.all([pricePlanOf(projectId), bom(revisionId)]);
  const checked = parts ? new Map((await checkedLines(projectId, parts.lines)).lines.map((l) => [l.key, l])) : new Map();
  const lines = rows.map(([key, r]) => {
    const c = checked.get(key);
    const sameColour = c && c.color === r.color; // 내가 색을 바꿔 골랐으면 창작자가 확인한 번호 · 색은 맞지 않는다
    // 줄에 정한 것이 먼저, 없으면 작품 전체가 "새것과 중고 포함"일 때만 'any' (정하지 않은 줄은 null = 계획의 기본). 저장된 'used'는 중고만이 아니라 새것과 중고를 뜻한다 (lib/parts/price-cond)
    const own = price.own.get(key); const cond = own ? priceCondOf(own) : price.cond === 'used' ? 'any' as const : null;
    return { part: r.part, color: r.color, qty: r.missing, required: r.need, cond, ...(sameColour && c.status === 'checked' && c.item ? { blItem: c.item, blColor: c.blColor } : {}) };
  });
  const listId = await createWantedList(v.id, { name: `${p?.title ?? 'Project'} — missing parts (v${acc.number})`, projectId, revisionId, ownedSubtracted: true, basis: price.basis }, lines);
  redirect(then === 'plan' ? `${wantedPage(listId)}/plan` : wantedPage(listId));
}

export async function receiveWanted(listId: string): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const l = await ownWanted(v.id, listId); if (!l) return { error: 'That list is gone.' };
  const lines = await db.select().from(wantedLines).where(eq(wantedLines.listId, listId));
  const rows = lines.filter((x) => x.qty > x.received).map((x) => ({ part: x.part, color: x.color, qty: x.qty - x.received, condition: 'new' as const, source: 'wanted', sourceRef: l.name }));
  if (!rows.length) return { ok: true, message: 'Everything on this list is already in My parts.' };
  await addRows(v.id, rows);
  await db.update(wantedLines).set({ received: sql`${wantedLines.qty}` }).where(eq(wantedLines.listId, listId));
  await db.update(wantedLists).set({ updatedAt: new Date() }).where(eq(wantedLists.id, listId));
  revalidatePath('/library'); revalidatePath(`/library/wanted/${listId}`);
  return { ok: true, message: `Added ${rows.reduce((s, r) => s + r.qty, 0).toLocaleString('en')} pieces to My parts.` };
}

export async function deleteWanted(listId: string): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!UUID.test(String(listId))) return { error: 'That list is gone.' };
  await db.delete(wantedLists).where(and(eq(wantedLists.id, listId), eq(wantedLists.ownerId, v.id)));
  redirect('/library?tab=wanted');
}

/** 부품 페이지에서 Wanted List에 더하기 — listId가 비면 "My wanted parts" 목록을 만든다 */
export async function addToWanted(_: PartsState, form: FormData): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const part = String(form.get('part') ?? '').toLowerCase(); const color = colourField(form.get('color')); const qty = Math.floor(Number(form.get('qty')));
  const cat = await catalog();
  if (!partInfo(cat, part).known) return { error: 'Unknown part.' };
  if (!realColour(cat, color)) return { error: 'Pick a colour.' };
  if (!Number.isFinite(qty) || qty < 1 || qty > MAX_QTY) return { error: `Enter a quantity from 1 to ${MAX_QTY.toLocaleString('en')}.` };
  let listId = String(form.get('list') ?? '');
  if (listId) { if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' }; }
  else { const [l] = await db.insert(wantedLists).values({ ownerId: v.id, name: 'My wanted parts' }).returning(); listId = l!.id; }
  await db.insert(wantedLines).values({ listId, part, color, qty }).onConflictDoUpdate({ target: [wantedLines.listId, wantedLines.part, wantedLines.color], set: { qty: sql`${wantedLines.qty} + excluded.qty` } });
  await db.update(wantedLists).set({ updatedAt: new Date() }).where(eq(wantedLists.id, listId));
  revalidatePath('/library');
  return { ok: true, message: `Added ${qty} × ${partInfo(cat, part).name} · ${colorInfo(cat, color).name} to your Wanted List.` };
}

/** Wanted List 한 줄의 받은 수량. 늘면 내 부품에 더하고, 줄면 그만큼 뺀다(받은 줄로 들어간 새 부품에서) */
export async function setReceived(listId: string, part: string, color: number, received: number): Promise<PartsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  const [line] = await db.select().from(wantedLines).where(and(eq(wantedLines.listId, listId), eq(wantedLines.part, part), eq(wantedLines.color, color)));
  if (!line) return { error: 'That line is gone.' };
  const next = Math.max(0, Math.min(line.qty, Math.floor(received))); const delta = next - line.received;
  if (!delta) return;
  await db.update(wantedLines).set({ received: next }).where(and(eq(wantedLines.listId, listId), eq(wantedLines.part, part), eq(wantedLines.color, color)));
  if (delta > 0) await addRows(v.id, [{ part, color, qty: delta, condition: 'new', source: 'wanted' }]);
  else {
    const [row] = await db.select().from(inventoryItems).where(and(eq(inventoryItems.userId, v.id), eq(inventoryItems.part, part), eq(inventoryItems.color, color), eq(inventoryItems.condition, 'new')));
    if (row) { const left = row.qty + delta; if (left > 0) await db.update(inventoryItems).set({ qty: left, updatedAt: new Date() }).where(eq(inventoryItems.id, row.id)); else await db.delete(inventoryItems).where(eq(inventoryItems.id, row.id)); }
  }
  await db.update(wantedLists).set({ updatedAt: new Date() }).where(eq(wantedLists.id, listId));
  revalidatePath(`/library/wanted/${listId}`); revalidatePath('/library');
}
