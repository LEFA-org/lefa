// 구매 계획 화면이 읽는 것 (09-08~11 · D38 S3): 최근 계획에 승인한 변경을 적용하고, 입력 스냅샷이 지금과 같은지 본다.
// 계획이 읽은 시세를 함께 저장해 둔 계획(market.snap)은 승인한 변경을 "같은 시세로 다시 계산"해서 적용하고 절약 제안을 낸다. 옛 계획(시세를 저장하지 않았다)은 예전 방식(저장된 계획에 대체만 덧씌움)이다.
import { eq } from 'drizzle-orm';
import { wantedSubstitutions } from '@lefa/db';
import { db } from '../db';
import { catalog } from './catalog';
import { replayMarket, type MarketSnap } from './market-snap';
import type { Change, Plan } from './optimize';
import { inputOfRow, latestPlan, modelOfSnapshot, type ModelUsage, type PlanRow } from './plan';
import { savingsOf, proposalId, type ProposalKind, type SavingsView } from './savings';
import { SAVINGS } from './savings-config';
import { planIsCurrent } from './snapshot';
import { applyApprovals, substituteSummary, type Approval } from './substitutes';

type Row = typeof wantedSubstitutions.$inferSelect;
const KEEP = 'keep:';
async function rowsOf(listId: string): Promise<Row[]> { return db.select().from(wantedSubstitutions).where(eq(wantedSubstitutions.listId, listId)); }

/** 예전 방식의 승인 (대체 부품만 — 중고 · "원본 유지" 줄은 새 방식에서만 쓴다) */
export async function approvalsOf(listId: string): Promise<Approval[]> {
  return (await rowsOf(listId)).filter((r) => r.kind !== 'condition' && !r.altId.startsWith(KEEP)).map((r) => ({ part: r.part, color: r.color, hidden: r.hidden, altId: r.altId }));
}

/** 승인한 변경(Change)과 "원본 유지"로 내려 둔 제안의 id. 승인 순서는 상관없다 — 같은 입력이면 같은 계획이다 */
export function changesOfRows(rows: Pick<Row, 'part' | 'color' | 'hidden' | 'altId' | 'kind'>[]): { approved: Change[]; kept: string[] } {
  const approved: Change[] = []; const kept: string[] = [];
  for (const r of rows) {
    if (r.altId.startsWith(KEEP)) { kept.push(proposalId(r.kind as ProposalKind, r.part, r.color, r.hidden, r.altId.slice(KEEP.length))); continue; }
    if (r.kind === 'condition') { if (!r.hidden) approved.push({ kind: 'condition', part: r.part, color: r.color, hidden: false }); continue; }
    const at = r.altId.lastIndexOf(':'); const blColor = Number(r.altId.slice(at + 1));
    if (at > 0 && Number.isInteger(blColor)) approved.push({ kind: r.kind, part: r.part, color: r.color, hidden: r.hidden, itemId: r.altId.slice(0, at), blColor });
  }
  return { approved, kept };
}

// 같은 계획 · 같은 승인이면 같은 결과다 — 화면을 다시 읽을 때마다 계획을 다시 계산하지 않는다
const cache = new Map<string, SavingsView>();
async function savingsOfRow(p: PlanRow, rows: Row[]): Promise<SavingsView | null> {
  const snap = (p.market as { snap?: MarketSnap } | null)?.snap;
  if (!snap || !p.snapshot || !p.plan) return null;
  const { approved, kept } = changesOfRows(rows);
  const key = `${p.id}:${p.updatedAt.getTime()}:${JSON.stringify([approved, kept.sort()])}`;
  const hit = cache.get(key); if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const [cat, model] = await Promise.all([catalog(), modelOfSnapshot(p.snapshot.revisionId)]);
  const digits = p.currency === 'KRW' || p.currency === 'JPY' ? 0 : 2;
  const input = inputOfRow(p, p.snapshot, cat, model);
  const idsOf = (m: ModelUsage | null) => (part: string, color: number, hidden: boolean, qty: number) => { const g = m?.ids.get(`${part.toLowerCase()}:${color}`); return (hidden ? g?.hidden : g?.visible)?.slice(0, qty) ?? []; };
  const v = savingsOf(input, replayMarket(snap), approved, { kept, digits, ids: idsOf(model) });
  // 금액 내역(steps)은 저장된 계획의 것이다 (보유 차감까지 — 승인한 변경은 그 뒤의 차이로 잡힌다)
  const stored = p.plan as Plan; if (stored.steps) v.plan = { ...v.plan, steps: stored.steps };
  cache.set(key, v); while (cache.size > SAVINGS.cacheSize) cache.delete(cache.keys().next().value!);
  return v;
}

/** 최근 계획 + 승인 적용본 + 제안 요약 + 계획이 최신인지 (+ 절약 제안) */
export async function planView(listId: string, ownerId: string) {
  const p = await latestPlan(listId);
  const raw = (p?.status === 'ready' ? p.plan : null) as Plan | null;
  const rows = await rowsOf(listId);
  // 절약 제안 계산이 어떤 이유로든 실패해도 계획 화면 · 내보내기 · 승인 액션이 막히면 안 된다 — 로그만 남기고 옛 방식(저장된 계획에 대체만 덧씌움)으로 돌아간다
  let savings: SavingsView | null = null;
  if (p?.status === 'ready') { try { savings = await savingsOfRow(p, rows); } catch (e) { console.error('[plan] savings', p.id, e instanceof Error ? e.message : String(e)); } }
  const plan = savings ? savings.plan : raw ? applyApprovals(raw, await approvalsOf(listId)) : null;
  const current = p ? await planIsCurrent(listId, ownerId, p.snapshot).catch(() => null) : null; // 내 재고를 못 읽으면 오래됐는지는 모른다 (null)
  return { row: p, plan, summary: plan ? substituteSummary(plan) : null, current, savings };
}
