// 부품 확인 (S3 · PT02): 작품의 부품 줄마다 창작자가 BrickLink 번호 · 색을 정하거나 되돌린다. 작품의 주인만 — 모델 파일 · BOM은 건드리지 않는다
import { and, eq, sql } from 'drizzle-orm';
import { notFound, revalidatePath } from '@api/request';
import { partConditions, partOverrideEvents, partOverrides, projects, workPricePlans, type PartCondition } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { rateLimited, refundHit } from '@api/lib/limits';
import { refreshCooldownMs, refreshEndsAt, refreshKey } from '@api/lib/parts/estimate-refresh';
import { catalog } from '@api/lib/parts/catalog';
import { BL_COLOURS, BL_ITEM, catalogMatch } from '@api/lib/parts/check';
import { parseBasis } from '@api/lib/parts/estimate-basis-config';
import { quickEstimateRows } from '@api/lib/parts/estimate';
import { nextUtcMidnight } from '@api/lib/parts/quote-detail';
import { ESTIMATE_LOOKUP, PRICE_PLAN } from '@api/lib/parts/estimate-lookup-config';
import { lookupWorkPrices, type LookupResult } from '@api/lib/parts/estimate-lookup';
import type { EstimateLine } from '@api/lib/parts/estimate';
import { checkedLines, estimateLines, pricePlanOf } from '@api/lib/queries/part-checks';
import { bom } from '@api/lib/queries/project';
import { setWorkBasis } from '@api/lib/parts/work-basis';
import { isBasis } from '@api/lib/parts/estimate-basis-config';
import { dismissRefusedSync as dismissRefused } from '@api/lib/refused-syncs';

export type CheckState = { ok?: boolean; error?: string; message?: string } | undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 내 작품이면 지금 버전 id (없으면 null). 남의 작품 · 없는 작품이면 undefined */
async function ownWork(userId: string, projectId: string) {
  if (!UUID.test(String(projectId))) return undefined;
  const [p] = await db.select({ owner: projects.ownerId, rev: projects.currentRevisionId }).from(projects).where(eq(projects.id, projectId));
  return p && p.owner === userId ? { rev: p.rev } : undefined;
}
const done = (projectId: string) => { revalidatePath(`/studio/projects/${projectId}`); revalidatePath(`/projects/${projectId}`); };

/** 이 줄은 이 BrickLink 번호 · 색이다 (카탈로그가 맞춘 것을 그대로 확인해도 된다). 지금 모델에 있는 줄만 */
export async function checkPart(projectId: string, part: string, color: number, item: string, blColor: number): Promise<CheckState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const w = await ownWork(v.id, projectId); if (!w) return { error: 'Only the creator can check parts.' };
  const designation = String(part).toLowerCase(); const chosen = String(item ?? '').trim();
  if (!Number.isInteger(color)) return { error: 'That line is gone.' };
  if (!BL_ITEM.test(chosen)) return { error: 'Enter a BrickLink part number.' };
  if (!Number.isInteger(blColor) || !BL_COLOURS.has(blColor)) return { error: 'Pick a colour.' };
  const parts = w.rev ? await bom(w.rev).catch(() => null) : null;
  if (!parts) return { error: 'The parts list isn’t ready.' };
  const line = parts.lines.find((l) => l.designation.toLowerCase() === designation && l.color.code === color);
  if (!line) return { error: 'That line is no longer in the model.' };
  const m = catalogMatch(await catalog(), designation, color);
  const [before] = await db.select().from(partOverrides).where(and(eq(partOverrides.projectId, projectId), eq(partOverrides.part, designation), eq(partOverrides.color, color)));
  await db.transaction(async (tx) => {
    await tx.insert(partOverrides).values({ projectId, part: designation, color, originalItem: m.item, originalColor: m.blColor, item: chosen, blColor, decidedBy: v.id })
      .onConflictDoUpdate({ target: [partOverrides.projectId, partOverrides.part, partOverrides.color], set: { item: chosen, blColor, decidedBy: v.id, decidedAt: new Date() } });
    await tx.insert(partOverrideEvents).values({ projectId, part: designation, color, action: 'set', fromItem: before?.item ?? m.item, fromColor: before?.blColor ?? m.blColor, toItem: chosen, toColor: blColor, actorId: v.id });
  });
  done(projectId);
  return { ok: true, message: `Using ${chosen} for ${line.name}.` };
}

/** 고른 것을 지운다 — 그 줄은 다시 카탈로그가 맞춘 대로(확인이 필요하면 다시 Unconfirmed). 모델에서 사라진 줄도 지울 수 있다 */
export async function undoPart(projectId: string, part: string, color: number): Promise<CheckState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWork(v.id, projectId))) return { error: 'Only the creator can check parts.' };
  const designation = String(part).toLowerCase();
  if (!Number.isInteger(color)) return { error: 'That line is gone.' };
  const where = and(eq(partOverrides.projectId, projectId), eq(partOverrides.part, designation), eq(partOverrides.color, color));
  const [before] = await db.select().from(partOverrides).where(where);
  if (!before) return { ok: true, message: 'Nothing to undo.' };
  const m = catalogMatch(await catalog(), designation, color);
  await db.transaction(async (tx) => {
    await tx.delete(partOverrides).where(where);
    await tx.insert(partOverrideEvents).values({ projectId, part: designation, color, action: 'undo', fromItem: before.item, fromColor: before.blColor, toItem: m.item, toColor: m.blColor, actorId: v.id });
  });
  done(projectId);
  return { ok: true, message: 'Your choice was undone.' };
}

/** Parts 탭의 "Someone was ahead"(PT05)를 닫는다. 작품의 주인만, 자기가 보낸 것만 */
export async function dismissRefusedSync(projectId: string): Promise<CheckState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(await ownWork(v.id, projectId))) return { error: 'Only the creator can do this.' };
  await dismissRefused(v.id, projectId);
  revalidatePath(`/studio/projects/${projectId}`);
  return { ok: true };
}

/** 값을 아는 줄 · 값을 모르는 줄(파는 곳이 없거나 아직 못 본 줄) · 구하기 어려운 줄. asked = 이번에 BrickLink에 물은 수, left = 한 번에 묻는 수를 넘어 다음으로 미룬 줄 */
export type EstimateCounts = {
  priced: number; unpriced: number; hard: number; asked: number; left: number;
  /** 전량 가격을 확인한 줄 수 · 전체 줄 수 ("가격 확인 n/m종") 와, 아직 시세나 단가별 수량을 못 본 줄 수 (다시 조회하면 채워질 수 있는 것만) */
  confirmed: number; total: number; remaining: number;
  /** 단가별 수량을 못 봤지만 다시 조회해도 채워지지 않는 줄 수 (빈 응답 · 조회 상한 너머) */ unfillable: number;
};
export type EstimateState = { ok?: boolean; error?: string; message?: string; reason?: 'budget' | 'rate' | 'unavailable' | 'failed' | 'cooldown'; /** 시세 새로고침을 다시 할 수 있는 가장 이른 시각 (ISO) — 새로고침을 했거나 간격 안에서 눌렀을 때 */ refreshAt?: string; /** 오늘 한도가 도중에 끝나 일부만 물었다 */ partial?: true; counts?: EstimateCounts; /** 다시 조회할 수 있는 가장 이른 시각 (ISO) — 하루 한도 · 상세 조회 실패. 이 전에는 같은 칸을 다시 묻지 않는다 */ retryAt?: string; /** 이 계산의 입력 해시 — 화면이 오래된 응답을 가려낸다 */ inputHash?: string } | undefined;

/**
 * 예상 비용 계산하기 (D32): 이 작품의 지금 버전 줄마다 BrickLink 시세를 물어 캐시에 넣는다 — 값은 Parts 탭 · 작품 페이지가 캐시에서 읽는다.
 * 주인만(남은 404), 지금 버전만, 작품마다 속도 제한(estimate-lookup-config), BrickLink 하루 한도가 끝나면 묻지 않고 전에 저장한 시세 그대로.
 * 도중에 또 누르면 같은 조회를 기다린다(새로 묻지 않는다). 새 개인정보를 저장하지 않는다
 */
export async function estimateWorkCost(projectId: string, revisionId: string, basis?: string): Promise<EstimateState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const w = await ownWork(v.id, projectId); if (!w) notFound();
  if (!w.rev || w.rev !== revisionId) return { error: 'This version isn’t the current one. Reload the page.' };
  const parts = await bom(w.rev).catch(() => null);
  if (!parts) return { error: 'The parts list isn’t ready.' };
  const { lines } = await checkedLines(projectId, parts.lines);
  const est = estimateLines(lines, await pricePlanOf(projectId)); // 중고로 정한 줄은 중고 시세도 묻는다
  const { perProject } = ESTIMATE_LOOKUP;
  const r = await lookupWorkPrices(projectId, est, async () => !(await rateLimited(`estimate:${projectId}`, perProject.limit, perProject.windowMs))).result;
  return estimateReply(projectId, w.rev, est, r, basis);
}

/** 시세를 물은 뒤의 응답: 줄마다 다시 계산하고 안내 문구와 이유를 정한다 ("가격 계산"과 새로고침이 같이 쓴다) */
async function estimateReply(projectId: string, rev: string, est: EstimateLine[], r: LookupResult, basis: string | undefined, extra: { refreshAt?: string } = {}): Promise<EstimateState> {
  const { estimate: e, rows } = await quickEstimateRows(est, 'USD', parseBasis(basis), { scope: 'work', revisionId: rev });
  // 다시 조회하면 채워질 수 있는 줄(미조회 · 옛 캐시 · 실패/한도로 못 받은 목록)과, 다시 물어도 같은 줄(빈 응답 · 조회 상한 25개 너머)을 가른다
  const remaining = rows.filter((x) => x.missing.not_looked_up > 0 || (x.missing.detail_unconfirmed > 0 && x.detailRetryable)).length;
  const unfillable = rows.filter((x) => x.missing.detail_unconfirmed > 0 && !x.detailRetryable && x.missing.not_looked_up === 0).length;
  const counts: EstimateCounts = { priced: e.priced, unpriced: e.noStock + e.unknown, hard: e.hard.length, asked: r.asked, left: r.left, confirmed: e.calc.kinds.priced, total: e.calc.kinds.total, remaining, unfillable };
  const budgetStop = r.skipped > 0; const retryAt = r.retryAt ?? (budgetStop ? nextUtcMidnight() : e.calc.detailRetryAt ?? undefined);
  const base = { counts, inputHash: e.calc.inputHash, ...(retryAt ? { retryAt } : {}), ...extra };
  if (!r.source) return { error: 'Prices aren’t available right now.', reason: 'unavailable', ...base };
  if (r.limited) return { error: 'You calculated this a moment ago. Try again in a while.', reason: 'rate', ...base };
  if (r.asked === 0 && r.skipped > 0) return { error: 'Today’s BrickLink price lookups are used up. The estimate keeps the prices saved earlier.', reason: 'budget', ...base };
  if (r.asked > 0 && r.failed === r.asked) return { error: 'Couldn’t reach BrickLink. The estimate keeps the prices saved earlier.', reason: 'failed', ...base };
  done(projectId);
  const partial = r.skipped > 0;
  return { ok: true, ...(partial ? { partial: true as const } : {}), message: r.asked === 0 ? 'Prices are already up to date.' : partial ? 'Part of the prices were updated. Today’s BrickLink limit ran out.' : r.detailFailed > 0 || r.detailLimited > 0 ? 'Prices updated, but some listings couldn’t be loaded.' : 'Prices updated.', ...(r.detailFailed > 0 || r.detailLimited > 0 ? { partial: true as const } : {}), ...base };
}

/**
 * 시세 새로고침: 이미 받아 둔(24시간 안의) 시세도 다시 물어 값을 새로 계산한다. 주인만(남은 404), 지금 버전만.
 * 작품마다 간격에 한 번 (ESTIMATE_REFRESH.refreshCooldownSeconds) — 서버가 센다. 간격 안이면 묻지 않고 풀리는 시각(refreshAt)을 돌려준다.
 * BrickLink에 실제로 물을 때만 센다 (물을 줄이 없거나 하루 한도가 끝났거나 키가 없으면 간격을 쓰지 않는다)
 */
export async function refreshWorkCost(projectId: string, revisionId: string, basis?: string): Promise<EstimateState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const w = await ownWork(v.id, projectId); if (!w) notFound();
  if (!w.rev || w.rev !== revisionId) return { error: 'This version isn’t the current one. Reload the page.' };
  const parts = await bom(w.rev).catch(() => null);
  if (!parts) return { error: 'The parts list isn’t ready.' };
  const wait = await refreshEndsAt(projectId);
  if (wait) return { error: 'You refreshed the prices a moment ago.', reason: 'cooldown', refreshAt: wait.toISOString() };
  const { lines } = await checkedLines(projectId, parts.lines);
  const est = estimateLines(lines, await pricePlanOf(projectId));
  let raced = false; let taken = false;
  let r: LookupResult;
  try { r = await lookupWorkPrices(projectId, est, async () => { const hit = await rateLimited(refreshKey(projectId), 1, refreshCooldownMs()); raced = hit; taken = !hit; return !hit; }, undefined, true).result; }
  catch (e) { if (taken) await refundHit(refreshKey(projectId)).catch(() => {}); throw e; } // 조회가 예외로 끝나면 센 횟수를 돌려준다
  if (raced || r.limited) { const again = await refreshEndsAt(projectId); return { error: 'You refreshed the prices a moment ago.', reason: 'cooldown', ...(again ? { refreshAt: again.toISOString() } : {}) }; }
  // 센 뒤에 BrickLink에 아무것도 묻지 못했거나(하루 한도) 전부 실패했으면 간격을 쓰지 않은 것으로 거둔다
  if (taken && (r.asked === 0 || r.failed === r.asked)) await refundHit(refreshKey(projectId));
  const end = await refreshEndsAt(projectId);
  return estimateReply(projectId, w.rev, est, r, basis, end ? { refreshAt: end.toISOString() } : {});
}

// ── 가격 계산 설정 (D37): 작품 전체 상태(새것/중고)와 줄마다 따로 고른 것. 작품의 주인만(남은 404). 중고로 바꾸면 그 줄들의 중고 시세만 묻는다(새것을 미리 둘 다 받지 않는다 — 호출 2배 방지)

export type PlanChoiceState = {
  ok?: boolean; error?: string;
  /** 지금 따로 고른 줄 수 (현재 모델에 있는 줄만) */ picked?: number;
  /** 중고 시세를 물은 결과: 물은 수 · 한도로 못 물은 이유. 못 물어도 설정은 저장된다 — 값이 없는 줄은 새것으로 대신 계산한다 */
  lookup?: { asked: number; left: number; reason?: 'budget' | 'rate' | 'unavailable' | 'failed' };
} | undefined;
const isCond = (c: unknown): c is PartCondition => c === 'new' || c === 'used';

/** 쓰기 한도 + 주인 확인. 남의 작품 · 없는 작품은 404 */
async function planWriter(projectId: string): Promise<{ userId: string; rev: string | null } | { error: string }> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const w = await ownWork(v.id, projectId); if (!w) notFound();
  if (await rateLimited(`price-plan:${projectId}`, PRICE_PLAN.writes.limit, PRICE_PLAN.writes.windowMs)) return { error: 'Too many changes. Try again in a moment.' };
  return { userId: v.id, rev: w.rev };
}

/** 지금 모델의 줄 (아직 못 읽었으면 null) */
async function currentLines(projectId: string, rev: string | null) {
  const parts = rev ? await bom(rev).catch(() => null) : null;
  return parts ? (await checkedLines(projectId, parts.lines)).lines : null;
}

/** 중고로 칠 줄들의 중고 시세만 묻는다 — 새것 "다시 계산"의 한도와 따로 센다. 한도 · 실패는 설정을 막지 않는다 */
async function askUsed(projectId: string, lines: Awaited<ReturnType<typeof currentLines>>): Promise<NonNullable<PlanChoiceState>['lookup']> {
  if (!lines) return undefined;
  const used = estimateLines(lines, await pricePlanOf(projectId)).filter((l) => l.cond === 'any');
  if (!used.length) return undefined;
  const { usedLookups } = PRICE_PLAN;
  try {
    const r = await lookupWorkPrices(projectId, used, async () => !(await rateLimited(`estimate-used:${projectId}`, usedLookups.limit, usedLookups.windowMs)), 'used').result;
    const reason = !r.source ? 'unavailable' as const : r.limited ? 'rate' as const : r.asked === 0 && r.skipped > 0 ? 'budget' as const : r.asked > 0 && r.failed === r.asked ? 'failed' as const : undefined;
    return { asked: r.asked, left: r.left, ...(reason ? { reason } : {}) };
  } catch { return { asked: 0, left: 0, reason: 'failed' }; }
}

const pickedCount = (lines: NonNullable<Awaited<ReturnType<typeof currentLines>>>, own: Map<string, PartCondition>) => lines.filter((l) => own.has(l.key)).length;

/** 이 줄만 새것/중고로 (cond = null이면 직접 고른 것을 지워 작품 전체 상태를 따른다). 지금 모델에 있는 줄만 */
export async function setPartCondition(projectId: string, part: string, color: number, cond: PartCondition | null): Promise<PlanChoiceState> {
  const w = await planWriter(projectId); if ('error' in w) return w;
  const designation = String(part).toLowerCase();
  if (cond !== null && !isCond(cond)) return { error: 'Pick new or used.' };
  if (!Number.isInteger(color)) return { error: 'That line is gone.' };
  const lines = await currentLines(projectId, w.rev);
  if (cond !== null) {
    if (!lines) return { error: 'The parts list isn’t ready.' };
    if (!lines.some((l) => l.part === designation && l.color === color)) return { error: 'That line is no longer in the model.' };
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(partConditions).where(eq(partConditions.projectId, projectId)) as [{ n: number }];
    const [had] = await db.select().from(partConditions).where(and(eq(partConditions.projectId, projectId), eq(partConditions.part, designation), eq(partConditions.color, color)));
    if (!had && n >= PRICE_PLAN.maxLineChoices) return { error: 'You’ve chosen for too many lines. Reset some of them first.' };
    await db.insert(partConditions).values({ projectId, part: designation, color, cond })
      .onConflictDoUpdate({ target: [partConditions.projectId, partConditions.part, partConditions.color], set: { cond, decidedAt: new Date() } });
  } else {
    await db.delete(partConditions).where(and(eq(partConditions.projectId, projectId), eq(partConditions.part, designation), eq(partConditions.color, color)));
  }
  // 이 줄만 묻는다 (전체 줄이 아니라)
  const mine = lines?.filter((l) => l.part === designation && l.color === color);
  const lookup = cond === null || cond === 'used' ? await askUsed(projectId, mine ?? null) : undefined;
  done(projectId);
  const plan = await pricePlanOf(projectId);
  return { ok: true, picked: lines ? pickedCount(lines, plan.own) : plan.own.size, ...(lookup ? { lookup } : {}) };
}

/** 작품 전체를 새것/중고로. 줄마다 따로 고른 것은 그대로 둔다 (picked로 몇 개인지 알려 준다 — 화면이 "전부 바꾸기 / 내가 고른 건 두기"를 묻는다) */
export async function setAllPartConditions(projectId: string, cond: PartCondition): Promise<PlanChoiceState> {
  const w = await planWriter(projectId); if ('error' in w) return w;
  if (!isCond(cond)) return { error: 'Pick new or used.' };
  await db.insert(workPricePlans).values({ projectId, cond }).onConflictDoUpdate({ target: workPricePlans.projectId, set: { cond, updatedAt: new Date() } });
  const lines = await currentLines(projectId, w.rev);
  const lookup = cond === 'used' ? await askUsed(projectId, lines) : undefined;
  done(projectId);
  const plan = await pricePlanOf(projectId);
  return { ok: true, picked: lines ? pickedCount(lines, plan.own) : plan.own.size, ...(lookup ? { lookup } : {}) };
}

/** 줄마다 따로 고른 것을 전부 지운다 — 모든 줄이 작품 전체 상태를 따른다 ("전부 바꾸기") */
export async function clearPartConditions(projectId: string): Promise<PlanChoiceState> {
  const w = await planWriter(projectId); if ('error' in w) return w;
  await db.delete(partConditions).where(eq(partConditions.projectId, projectId));
  const [plan] = await db.select({ cond: workPricePlans.cond }).from(workPricePlans).where(eq(workPricePlans.projectId, projectId));
  const lookup = plan?.cond === 'used' ? await askUsed(projectId, await currentLines(projectId, w.rev)) : undefined;
  done(projectId);
  return { ok: true, picked: 0, ...(lookup ? { lookup } : {}) };
}

/** 이 작품의 가격 기준을 저장한다 (창작자만). 이미 만든 개인 구매 계획은 그대로 — 계획은 만들 때 복사한 기준을 쓴다 */
export async function setWorkPriceBasis(projectId: string, basis: string): Promise<PlanChoiceState> {
  const w = await planWriter(projectId); if ('error' in w) return w;
  if (!isBasis(basis)) return { error: 'Pick a price basis.' };
  await setWorkBasis(projectId, basis);
  done(projectId);
  return { ok: true };
}
