// 구매 계획 (Wanted List › Plan purchase). 계산은 워커가 한다 (wanted_optimize → lib/parts/plan)
import { and, eq, inArray } from 'drizzle-orm';
import { wantedPlans } from '@lefa/db';
import { enqueue } from '@lefa/pipeline/enqueue';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { LIMITS, rateLimited, SLOW_DOWN } from '@api/lib/limits';
import { CURRENCIES, type Currency } from '@api/lib/parts/market';
import { DEFAULT_PREFS, type PlanPrefs } from '@api/lib/parts/optimize';
import { currentSnapshot } from '@api/lib/parts/snapshot';
import { ownWanted } from '@api/lib/queries/parts';

export type PlanState = { ok?: true; planId?: string; error?: string } | undefined;

/** 화면에서 온 설정 — 모르는 값은 기본값으로 */
function cleanPrefs(p: Partial<PlanPrefs> | undefined): PlanPrefs {
  const x = { ...DEFAULT_PREFS, ...p };
  return {
    visible: x.visible === 'any' ? 'any' : 'new', hiddenAnyColor: x.hiddenAnyColor !== false, useMyParts: x.useMyParts !== false,
    strictness: (['tight', 'normal', 'loose'] as const).find((s) => s === x.strictness) ?? 'normal', moulds: x.moulds !== false,
  };
}

/** 계획 시작. 같은 목록에 도는 계획이 있으면 그것을 돌려준다 */
export async function startPlan(listId: string, prefs?: Partial<PlanPrefs>, currency?: string): Promise<PlanState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const l = await ownWanted(v.id, listId); if (!l) return { error: 'That list is gone.' };
  const cur: Currency = (CURRENCIES as readonly string[]).includes(currency ?? '') ? currency as Currency : 'KRW';
  const [busy] = await db.select({ id: wantedPlans.id }).from(wantedPlans).where(and(eq(wantedPlans.listId, l.id), inArray(wantedPlans.status, ['queued', 'running'])));
  if (busy) return { ok: true, planId: busy.id };
  if (await rateLimited(`plan:${v.id}`, ...LIMITS.buyPlansPerUser)) return { error: SLOW_DOWN };
  // 지금의 입력(편집 반영)을 계획에 그대로 저장한다 — 워커가 나중에 돌아도 이 입력으로 계산하고, 결과 · 내보내기가 이것과 맞는다
  const snap = await currentSnapshot(l.id, v.id);
  if (!snap.lines.length) return { error: 'Every line is left out. Include at least one line to plan.' };
  const planId = await db.transaction(async (tx) => {
    const [p] = await tx.insert(wantedPlans).values({ listId: l.id, ownerId: v.id, prefs: cleanPrefs(prefs), currency: cur, snapshot: { ...snap, takenAt: new Date().toISOString() } }).returning({ id: wantedPlans.id });
    await enqueue(tx, 'wanted_optimize', { planId: p!.id });
    return p!.id;
  });
  return { ok: true, planId };
}
