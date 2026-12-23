// 구매 계획 준비 (09-09 · 09-10): Wanted List의 줄 편집(빼기 · 수량 · 조건)과 대체 부품 승인. 사용자별 · 목록별로 따로 저장한다 —
// 원래 Wanted List 줄과 크리에이터의 BOM은 바꾸지 않는다. 계획은 누르는 순간의 편집을 스냅샷으로 가져간다 (lib/parts/snapshot)
import { and, eq, notLike } from 'drizzle-orm';
import { wantedLineEdits, wantedLines, wantedSubstitutions } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import type { Plan } from '@api/lib/parts/optimize';
import { latestPlan } from '@api/lib/parts/plan';
import { planView } from '@api/lib/parts/plan-view';
import { bestPerSlot } from '@api/lib/parts/savings';
import { MAX_QTY } from '@api/lib/parts/snapshot';
import { approvalsForKind } from '@api/lib/parts/substitutes';
import type { AltKind } from '@api/lib/parts/sub-diff';
import { ownWanted } from '@api/lib/queries/parts';

export type EditState = { ok?: true; error?: string; message?: string } | undefined;
export type LineEditPatch = { excluded?: boolean; qty?: number | null; condition?: 'new' | 'used' | 'any' | null };

/** 줄 하나의 계획용 편집. 값이 모두 기본으로 돌아오면 편집 기록을 지운다 */
export async function setLineEdit(listId: string, part: string, color: number, patch: LineEditPatch): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  const [line] = await db.select().from(wantedLines).where(and(eq(wantedLines.listId, listId), eq(wantedLines.part, part), eq(wantedLines.color, color)));
  if (!line) return { error: 'That line is gone.' };
  const where = and(eq(wantedLineEdits.listId, listId), eq(wantedLineEdits.part, part), eq(wantedLineEdits.color, color));
  const [was] = await db.select().from(wantedLineEdits).where(where);
  const next = { excluded: was?.excluded ?? false, qty: was?.qty ?? null as number | null, condition: was?.condition ?? null as 'new' | 'used' | 'any' | null };
  if (patch.excluded !== undefined) next.excluded = !!patch.excluded;
  if (patch.qty !== undefined) {
    if (patch.qty === null) next.qty = null;
    else if (!Number.isFinite(patch.qty) || patch.qty < 0 || patch.qty > MAX_QTY) return { error: `Use a quantity from 0 to ${MAX_QTY}.` };
    else next.qty = Math.floor(patch.qty) === Math.max(0, line.qty - line.received) ? null : Math.floor(patch.qty);
  }
  if (patch.condition !== undefined) next.condition = patch.condition === 'new' ? 'new' : patch.condition === 'used' || patch.condition === 'any' ? 'any' : null; // 중고만은 없다: used로 와도 새것과 중고 포함으로 저장한다
  if (!next.excluded && next.qty === null && next.condition === null) await db.delete(wantedLineEdits).where(where);
  else await db.insert(wantedLineEdits).values({ listId, part, color, ...next }).onConflictDoUpdate({ target: [wantedLineEdits.listId, wantedLineEdits.part, wantedLineEdits.color], set: { ...next, updatedAt: new Date() } });
  return { ok: true };
}

/** 모든 줄 편집을 지운다 (Wanted List 그대로) */
export async function resetLineEdits(listId: string): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  await db.delete(wantedLineEdits).where(eq(wantedLineEdits.listId, listId));
  return { ok: true, message: 'Every line is back as listed.' };
}

/** 줄 하나(보이는 · 안 보이는 자리)의 대체 부품을 승인한다. altId가 null이면 원래 것으로 되돌린다. 계획이 낸 제안만 승인할 수 있다 */
export async function setSubstitution(listId: string, part: string, color: number, hidden: boolean, altId: string | null): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  const where = and(eq(wantedSubstitutions.listId, listId), eq(wantedSubstitutions.part, part), eq(wantedSubstitutions.color, color), eq(wantedSubstitutions.hidden, hidden));
  if (altId === null) { await db.delete(wantedSubstitutions).where(where); return { ok: true }; }
  const p = await latestPlan(listId); const plan = (p?.status === 'ready' ? p.plan : null) as Plan | null;
  const alt = plan?.lines.find((l) => l.part === part && l.color === color)?.buys.find((b) => b.hidden === hidden)?.alts.find((a) => a.id === altId);
  if (!alt) return { error: 'That suggestion is no longer offered. Plan again.' };
  await db.insert(wantedSubstitutions).values({ listId, ownerId: v.id, part, color, hidden, altId, kind: alt.kind })
    .onConflictDoUpdate({ target: [wantedSubstitutions.listId, wantedSubstitutions.part, wantedSubstitutions.color, wantedSubstitutions.hidden], set: { altId, kind: alt.kind, approvedAt: new Date() } });
  return { ok: true };
}

/** 이 종류의 제안을 모두 승인한다 (편의 — 줄마다 무엇이 바뀌는지는 계획에 그대로 보인다). approve=false면 이 종류의 승인을 모두 거둔다 */
export async function setSubstitutionsOfKind(listId: string, kind: AltKind, approve: boolean): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  if (!approve) { await db.delete(wantedSubstitutions).where(and(eq(wantedSubstitutions.listId, listId), eq(wantedSubstitutions.kind, kind), notLike(wantedSubstitutions.altId, 'keep:%'))); return { ok: true }; } // "원본 유지" 표시는 승인이 아니다 — 지우지 않는다
  const p = await latestPlan(listId); const plan = (p?.status === 'ready' ? p.plan : null) as Plan | null;
  if (!plan) return { error: 'Make a plan first.' };
  const rows = approvalsForKind(plan, kind);
  for (const a of rows) {
    await db.insert(wantedSubstitutions).values({ listId, ownerId: v.id, part: a.part, color: a.color, hidden: a.hidden, altId: a.altId, kind })
      .onConflictDoUpdate({ target: [wantedSubstitutions.listId, wantedSubstitutions.part, wantedSubstitutions.color, wantedSubstitutions.hidden], set: { altId: a.altId, kind, approvedAt: new Date() } });
  }
  return { ok: true, message: rows.length ? `Approved ${rows.length}.` : 'Nothing to approve.' };
}

// ───────── 절약 제안 (D38 S3): 제안을 승인한 것만 계획에 들어간다. 승인 · 되돌리기 · "원본 유지"는 모두 줄(자리)마다 한 칸(wanted_substitutions)이고, 계획은 그 칸을 읽어 같은 시세로 다시 계산한다.
// 제안은 서버가 지금 계산한 목록에서만 고른다 — 화면이 보낸 번호가 지금 계획의 제안이 아니면(오래된 화면 · 남의 것) 거절한다

async function proposalOf(listId: string, ownerId: string, id: string) {
  const { savings } = await planView(listId, ownerId);
  return savings?.proposals.find((p) => p.id === id) ?? null;
}
const slotOf = (listId: string, p: { part: string; color: number; hidden: boolean }) => and(eq(wantedSubstitutions.listId, listId), eq(wantedSubstitutions.part, p.part), eq(wantedSubstitutions.color, p.color), eq(wantedSubstitutions.hidden, p.hidden));
const GONE = 'That suggestion is no longer offered. Plan again.';

async function saveSlot(listId: string, ownerId: string, p: { part: string; color: number; hidden: boolean; kind: 'colour' | 'condition' | 'alias' }, altId: string) {
  await db.insert(wantedSubstitutions).values({ listId, ownerId, part: p.part, color: p.color, hidden: p.hidden, altId, kind: p.kind })
    .onConflictDoUpdate({ target: [wantedSubstitutions.listId, wantedSubstitutions.part, wantedSubstitutions.color, wantedSubstitutions.hidden], set: { altId, kind: p.kind, approvedAt: new Date() } });
}

/** 제안 하나를 승인한다 (구매 목록에만 적용 — 원래 Wanted List · 3D 파일 · 공개 작품은 그대로). 이미 승인했다면 그대로 둔다 */
export async function applyProposal(listId: string, proposalId: string): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  const p = await proposalOf(listId, v.id, proposalId);
  if (!p || p.status === 'applied') return p ? { ok: true } : { error: GONE };
  await saveSlot(listId, v.id, p, p.target);
  return { ok: true };
}

/** 아직 적용하지 않은 제안을 한꺼번에 승인한다. 같은 자리를 겹쳐 바꾸는 제안은 절감액이 큰 하나만 (화면의 "모두 적용하면"과 같은 묶음). 승인한 제안 번호를 돌려줘서 한 번에 실행 취소할 수 있다 */
export async function applyAllProposals(listId: string): Promise<{ ok?: true; error?: string; ids?: string[] }> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  const { savings } = await planView(listId, v.id);
  const picked = bestPerSlot((savings?.proposals ?? []).filter((p) => p.status === 'offered'));
  if (!picked.length) return { error: GONE };
  for (const p of picked) await saveSlot(listId, v.id, p, p.target);
  return { ok: true, ids: picked.map((p) => p.id) };
}

/** 승인을 거둔다 (실행 취소) — 승인했던 제안 · "원본 유지"로 내려 둔 제안 모두 */
export async function undoProposal(listId: string, proposalId: string): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  const p = await proposalOf(listId, v.id, proposalId);
  if (!p) return { error: GONE };
  if (p.status !== 'offered') await db.delete(wantedSubstitutions).where(slotOf(listId, p));
  return { ok: true };
}

/** 이 제안은 쓰지 않는다 ("원본 유지"): 처음 목록에서 내려 "모두 보기"에만 남는다. 아무것도 적용하지 않는다 */
export async function keepOriginal(listId: string, proposalId: string): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  const p = await proposalOf(listId, v.id, proposalId);
  if (!p) return { error: GONE };
  if (p.status === 'offered') await saveSlot(listId, v.id, p, `keep:${p.target}`);
  return { ok: true };
}

/** 원본 조건으로 돌아가기: 승인한 변경을 모두 거둔다 ("원본 유지"로 내려 둔 것은 그대로) */
export async function resetChanges(listId: string): Promise<EditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWanted(v.id, listId))) return { error: 'That list is gone.' };
  await db.delete(wantedSubstitutions).where(and(eq(wantedSubstitutions.listId, listId), notLike(wantedSubstitutions.altId, 'keep:%')));
  return { ok: true };
}
