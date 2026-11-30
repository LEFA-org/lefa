// 운영자: 신고 맡기 · 처리 · 되돌리기 · 이의 제기 결정 (13-03 · 04). 주인: 이의 제기. 모두 lib/moderation
import { getViewer, requireStaff } from '@api/lib/auth';
import { appeal, assignReports, decide, decideAppeal, MOD_KINDS, restore, type Decision, type ModKind } from '@api/lib/moderation';
import { revalidatePath } from '@api/request';

export type ModState = { ok?: true; error?: string } | undefined;
const kindOf = (k: string): ModKind | null => (MOD_KINDS.includes(k as ModKind) ? (k as ModKind) : null);

export async function assignToMe(kind: string, id: string): Promise<ModState> {
  const s = await requireStaff(); const k = kindOf(kind); if (!k) return { error: 'Unknown item.' };
  await assignReports(s.id, k, id); revalidatePath('/ops/reports');
  return { ok: true };
}

export async function decideReports(kind: string, id: string, d: Decision): Promise<ModState> {
  const s = await requireStaff(); const k = kindOf(kind); if (!k) return { error: 'Unknown item.' };
  if (!['dismiss', 'hide', 'suspend'].includes(d?.action)) return { error: 'Choose what to do.' };
  const days = d.suspendDays === null || d.suspendDays === undefined ? null : Math.max(1, Math.min(3650, Math.round(Number(d.suspendDays)) || 7));
  const r = await decide(s.id, k, id, { action: d.action, reason: d.reason, message: d.message, suspendDays: days });
  revalidatePath('/ops/reports');
  return 'error' in r ? r : { ok: true };
}

export async function restoreItem(kind: string, id: string): Promise<ModState> {
  const s = await requireStaff(); const k = kindOf(kind); if (!k) return { error: 'Unknown item.' };
  const r = await restore(s.id, k, id); revalidatePath('/ops/reports');
  return 'error' in r ? r : { ok: true };
}

export async function decideAppealAs(appealId: string, accept: boolean): Promise<ModState> {
  const s = await requireStaff();
  const r = await decideAppeal(s.id, appealId, !!accept); revalidatePath('/ops/reports');
  return 'error' in r ? r : { ok: true };
}

/** 주인의 이의 제기: 숨겨진 내 게시물 · 프로젝트 · 댓글 */
export async function appealDecision(kind: string, id: string, body: string): Promise<ModState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const k = kindOf(kind); if (!k || k === 'user') return { error: 'Unknown item.' };
  const r = await appeal(v.id, k, id, String(body ?? ''));
  return 'error' in r ? r : { ok: true };
}
