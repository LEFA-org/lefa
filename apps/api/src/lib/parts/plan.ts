// 구매 계획 작업 (워커 · wanted_optimize): 목록 · 내 부품 · 모델의 가시성을 모으고, 모자란 시세를 물어 캐시에 넣은 뒤 optimize로 계획을 만든다.
// 시세를 물을 수 없어도(키 없음 · 한도) 계획은 나온다 — 값만 빈다. 워커도 이 파일을 쓰므로 상대 경로만 쓴다
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, desc, eq, sql } from 'drizzle-orm';
import { enqueue } from '@lefa/pipeline/enqueue';
import type { Catalog } from '@lefa/pipeline/catalog';
import { jobs, revisions, wantedLists, wantedPlans, type PlanSnapshotJson } from '@lefa/db';
import { parsePackageFile } from '@lefa/model-package';
import { db } from '../db';
import { rateLimited } from '../limits';
import { storagePath } from '../storage';
import { catalog } from './catalog';
import { cachedMarket, fetchMarket, marketSource, type Currency } from './market';
import { recordMarket } from './market-snap';
import { costSteps, itemCandidates, marketNeeds, optimize, type Plan, type PlanInput, type PlanPrefs, type Usage } from './optimize';
import { SELLER_PLANS_LIMITS, sellerPlansEnabled } from './seller-plans-config';
import { currentSnapshot } from './snapshot';
import { storeLinkAvailable } from './store-link';

/** 시세를 묻는 차례의 최대 수 (안 보이는 자리는 색 후보 × 중고 · 새것을 하나씩 본다) */
const MAX_ROUNDS = 10;

/** 가시성이 이 값 이하면 밖에서 안 보인다고 본다 (litor-pack analysis.json의 visibility) */
export const HIDDEN_AT = 0;

/** 리비전 패키지에서: 부품:색마다 개수(모델 전체 수요)와 그중 안 보이는 개수. analysis.json에 가시성이 없으면 usage는 null */
export type ModelUsage = { demand: Map<string, number>; usage: Usage | null; /** 부품:색마다 안 보이는 · 보이는 인스턴스 번호 (3D에서 바뀌는 부품을 가리킨다) */ ids: Map<string, { hidden: string[]; visible: string[] }> };
export async function modelUsage(packageKey: string): Promise<ModelUsage> {
  const dir = storagePath(packageKey);
  const parts = parsePackageFile('parts', JSON.parse(await readFile(join(dir, 'parts.json'), 'utf8')));
  // litor-pack rays-v1: 목록에 없는 부품은 재지 못한 것(형상 없음) — 안 보인다고 보지 않는다
  const analysis = await readFile(join(dir, 'analysis.json'), 'utf8').then((t) => parsePackageFile('analysis', JSON.parse(t))).catch(() => null);
  const vis = analysis?.visibility?.instances ?? null;
  const demand = new Map<string, number>(); const usage: Usage = new Map(); const ids: ModelUsage['ids'] = new Map();
  for (const i of parts.instances) {
    const k = `${(parts.parts[i.part]?.designation ?? '').toLowerCase()}:${i.color}`;
    demand.set(k, (demand.get(k) ?? 0) + 1);
    if (!vis) continue;
    const u = usage.get(k) ?? { total: 0, hidden: 0 };
    const hid = (vis[i.id] ?? 1) <= HIDDEN_AT;
    u.total++; if (hid) u.hidden++;
    usage.set(k, u);
    const g = ids.get(k) ?? { hidden: [], visible: [] }; (hid ? g.hidden : g.visible).push(i.id); ids.set(k, g);
  }
  return { demand, usage: vis ? usage : null, ids };
}

export type PlanRow = typeof wantedPlans.$inferSelect;
/** 계획 행 + 모델 → optimize의 입력. 계획을 누른 순간의 스냅샷(편집 반영한 줄 · 내 부품)을 그대로 쓴다 — 워커도 화면(절약 제안)도 같은 입력으로 계산한다 */
export function inputOfRow(p: PlanRow, snap: Omit<PlanSnapshotJson, 'takenAt'>, cat: Catalog, model: Pick<ModelUsage, 'demand' | 'usage'> | null): PlanInput {
  const want = snap.lines.map((l) => ({ part: l.part, color: l.color, qty: l.qty, cond: l.cond, bl: l.bl ?? null, full: l.full ?? null }));
  const demand = model?.demand ?? new Map(want.map((l) => [`${l.part.toLowerCase()}:${l.color}`, l.qty]));
  return { lines: want, owned: snap.owned, ownedSubtracted: snap.ownedSubtracted, demand, usage: model?.usage ?? null, prefs: p.prefs as PlanPrefs, cat, basis: snap.basis ?? 'average' /* 저장된 스냅샷에 기준 칸이 없다 = 기준을 기록하기 전(0069 이전)에 만든 계획: 평균으로 계산한 그대로 다시 읽는다 (새 계획은 늘 기준이 적힌다) */ };
}
/** 계획이 만들어질 때 본 모델 (스냅샷의 버전) */
export async function modelOfSnapshot(revisionId: string | null): Promise<ModelUsage | null> {
  if (!revisionId) return null;
  const [rv] = await db.select({ key: revisions.packageKey }).from(revisions).where(and(eq(revisions.id, revisionId), eq(revisions.status, 'ready')));
  return rv?.key ? modelUsage(rv.key).catch(() => null) : null;
}

/** 계획에 넣을 것: 계획을 누른 순간의 스냅샷 (편집 반영한 줄 · 내 부품). 스냅샷이 없는 옛 계획만 지금 목록에서 모은다 */
async function planInput(planId: string): Promise<{ input: PlanInput; currency: Currency; ownerId: string }> {
  const [p] = await db.select().from(wantedPlans).where(eq(wantedPlans.id, planId));
  if (!p) throw new Error('plan vanished');
  const [list] = await db.select().from(wantedLists).where(eq(wantedLists.id, p.listId));
  if (!list) throw new Error('This Wanted List is gone.');
  const [snap, cat] = await Promise.all([p.snapshot ?? currentSnapshot(list.id, p.ownerId), catalog()]);
  const model = await modelOfSnapshot(snap.revisionId);
  return { input: inputOfRow(p, snap, cat, model), currency: p.currency as Currency, ownerId: p.ownerId };
}

/** 이 계획에 대기 중이거나 도는 판매자 인지 작업이 있는가 */
export async function sellerJobPending(planId: string): Promise<boolean> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(jobs)
    .where(sql`${jobs.kind} = 'wanted_optimize_sellers' and ${jobs.payload}->>'planId' = ${planId} and ${jobs.status} in ('queued','running')`);
  return (r?.n ?? 0) > 0;
}

/**
 * 판매자 인지 2단계를 큐에 넣는다: 이미 대기 · 실행 중이면 건너뛰고(같은 계획에 둘 이상 없다), 한 사람이 한 시간에 시작할 수 있는 횟수(askLimit)는 여기서 센다 —
 * 작업 시작에서 세면 워커의 재시도가 다시 세어진다. 넘으면 호출 없이 variants.state = 'limit'로 남긴다
 */
export async function queueSellerPlans(planId: string, ownerId: string): Promise<'queued' | 'pending' | 'limit'> {
  if (await sellerJobPending(planId)) return 'pending';
  if (await rateLimited(`seller-plans:${ownerId}`, ...SELLER_PLANS_LIMITS.askLimit)) {
    await db.update(wantedPlans).set({ plan: sql`jsonb_set(coalesce(${wantedPlans.plan}, '{}'::jsonb), '{variants}', ${JSON.stringify({ v: 1, state: 'limit', reason: 'too many seller lookups this hour' })}::jsonb)` }).where(eq(wantedPlans.id, planId));
    return 'limit';
  }
  await enqueue(db, 'wanted_optimize_sellers', { planId });
  return 'queued';
}

/** 워커: 계획 하나. 실패해도 throw하지 않고 failed로 남긴다 */
export async function runPlan(planId: string): Promise<void> {
  const set = (v: Partial<typeof wantedPlans.$inferInsert>) => db.update(wantedPlans).set({ ...v, updatedAt: new Date() }).where(eq(wantedPlans.id, planId));
  try {
    await set({ status: 'running', error: null });
    const { input, currency, ownerId } = await planInput(planId);
    const source = marketSource();
    let skipped = 0;
    if (source) {
      // 조금씩 묻는다 (marketNeeds): 색 목록 · 원래 몰드 → 안 보이는 자리의 색 하나씩 · 모자란 줄의 다른 몰드. 더 물을 것이 없으면 끝
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const m = await cachedMarket(source, currency, allItems(input));
        const need = marketNeeds(input, m);
        const total = need.colors.length + need.quotes.length;
        if (!total) break;
        await set({ progress: { asked: 0, total } });
        const r = await fetchMarket(source, { ...need, ladder: input.basis === 'lowest' }, (done) => set({ progress: { asked: done, total } }).then(() => {}));
        skipped += r.skipped;
        if (r.skipped) break; // 오늘 한도를 다 썼다 — 있는 것으로 계획한다
      }
    }
    const m = source ? await cachedMarket(source, currency, allItems(input)) : null;
    const market = m ?? { quote: () => undefined, colors: () => undefined };
    // 금액 내역(steps)은 부가 정보다 — 계산이 던져도 계획 자체는 만든다 (내역만 안 보인다)
    let steps: Plan['steps'];
    try { steps = costSteps(input, market); } catch (e) { console.error('[plan] steps', (e as Error).message); }
    // 계획이 읽은 시세를 그대로 남긴다 — 절약 제안(S3)이 같은 시세 · 같은 환율로 다시 계산한다
    const rec = recordMarket(market);
    const plan: Plan = { ...optimize(input, rec.market), ...(steps ? { steps } : {}) };
    await set({ status: 'ready', plan, progress: null, market: { source: source ?? 'none', oldest: m?.oldest?.toISOString() ?? null, newest: m?.newest?.toISOString() ?? null, skipped, ...(m ? { fx: { date: m.fx.date, from: m.fx.from, rate: m.fx.rates[currency] } } : {}), snap: rec.snap() } });
    // 판매자 인지 2단계 (플래그 SELLER_PLANS + 판매자 조회가 되는 출처일 때만): 계획 A는 이미 ready라 화면이 바로 보인다. 못 넣어도 계획은 그대로
    if (sellerPlansEnabled() && source && storeLinkAvailable(source)) await queueSellerPlans(planId, ownerId).catch((e) => console.error('[plan] sellers enqueue', (e as Error).message));
  } catch (e) {
    console.error('[plan]', (e as Error).message);
    await set({ status: 'failed', error: (e as Error).message.slice(0, 300), progress: null });
  }
}

/** 시세를 읽을 BrickLink 품목: 줄의 번호와 같은 계열의 다른 몰드까지 (optimize의 후보와 같게) */
const allItems = (input: PlanInput) => [...new Set(input.lines.flatMap((l) => itemCandidates(input.cat, l.part, l.color, input.prefs.moulds, l.bl).map((c) => c.itemId)))];

export async function latestPlan(listId: string) {
  const [p] = await db.select().from(wantedPlans).where(eq(wantedPlans.listId, listId)).orderBy(desc(wantedPlans.createdAt)).limit(1);
  return p ?? null;
}
