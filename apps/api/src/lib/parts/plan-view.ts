// 구매 계획 화면이 읽는 것 (09-08~11): 최근 계획에 승인한 대체를 적용하고, 입력 스냅샷이 지금과 같은지 본다
import { eq } from 'drizzle-orm';
import { wantedSubstitutions } from '@lefa/db';
import { db } from '../db';
import type { Plan } from './optimize';
import { latestPlan } from './plan';
import { planIsCurrent } from './snapshot';
import { applyApprovals, substituteSummary, type Approval } from './substitutes';

export async function approvalsOf(listId: string): Promise<Approval[]> {
  return (await db.select().from(wantedSubstitutions).where(eq(wantedSubstitutions.listId, listId))).map((r) => ({ part: r.part, color: r.color, hidden: r.hidden, altId: r.altId }));
}

/** 최근 계획 + 승인 적용본 + 제안 요약 + 계획이 최신인지 */
export async function planView(listId: string, ownerId: string) {
  const p = await latestPlan(listId);
  const raw = (p?.status === 'ready' ? p.plan : null) as Plan | null;
  const approvals = await approvalsOf(listId);
  const plan = raw ? applyApprovals(raw, approvals) : null;
  const current = p ? await planIsCurrent(listId, ownerId, p.snapshot).catch(() => null) : null; // 내 재고를 못 읽으면 오래됐는지는 모른다 (null)
  return { row: p, plan, summary: plan ? substituteSummary(plan) : null, current };
}
