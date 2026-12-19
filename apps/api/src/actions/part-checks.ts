// 부품 확인 (S3 · PT02): 작품의 부품 줄마다 창작자가 BrickLink 번호 · 색을 정하거나 되돌린다. 작품의 주인만 — 모델 파일 · BOM은 건드리지 않는다
import { and, eq } from 'drizzle-orm';
import { notFound, revalidatePath } from '@api/request';
import { partOverrideEvents, partOverrides, projects } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { rateLimited } from '@api/lib/limits';
import { catalog } from '@api/lib/parts/catalog';
import { BL_COLOURS, BL_ITEM, catalogMatch } from '@api/lib/parts/check';
import { quickEstimate } from '@api/lib/parts/estimate';
import { ESTIMATE_LOOKUP } from '@api/lib/parts/estimate-lookup-config';
import { lookupWorkPrices } from '@api/lib/parts/estimate-lookup';
import { checkedLines, estimateLines } from '@api/lib/queries/part-checks';
import { bom } from '@api/lib/queries/project';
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
export type EstimateCounts = { priced: number; unpriced: number; hard: number; asked: number; left: number };
export type EstimateState = { ok?: boolean; error?: string; message?: string; reason?: 'budget' | 'rate' | 'unavailable' | 'failed'; /** 오늘 한도가 도중에 끝나 일부만 물었다 */ partial?: true; counts?: EstimateCounts } | undefined;

/**
 * 예상 비용 계산하기 (D32): 이 작품의 지금 버전 줄마다 BrickLink 시세를 물어 캐시에 넣는다 — 값은 Parts 탭 · 작품 페이지가 캐시에서 읽는다.
 * 주인만(남은 404), 지금 버전만, 작품마다 속도 제한(estimate-lookup-config), BrickLink 하루 한도가 끝나면 묻지 않고 전에 저장한 시세 그대로.
 * 도중에 또 누르면 같은 조회를 기다린다(새로 묻지 않는다). 새 개인정보를 저장하지 않는다
 */
export async function estimateWorkCost(projectId: string, revisionId: string): Promise<EstimateState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const w = await ownWork(v.id, projectId); if (!w) notFound();
  if (!w.rev || w.rev !== revisionId) return { error: 'This version isn’t the current one. Reload the page.' };
  const parts = await bom(w.rev).catch(() => null);
  if (!parts) return { error: 'The parts list isn’t ready.' };
  const { lines } = await checkedLines(projectId, parts.lines);
  const est = estimateLines(lines);
  const { perProject } = ESTIMATE_LOOKUP;
  const r = await lookupWorkPrices(projectId, est, async () => !(await rateLimited(`estimate:${projectId}`, perProject.limit, perProject.windowMs))).result;
  const e = await quickEstimate(est, 'USD');
  const counts: EstimateCounts = { priced: e.priced, unpriced: e.noStock + e.unknown, hard: e.hard.length, asked: r.asked, left: r.left };
  if (!r.source) return { error: 'Prices aren’t available right now.', reason: 'unavailable', counts };
  if (r.limited) return { error: 'You calculated this a moment ago. Try again in a while.', reason: 'rate', counts };
  if (r.asked === 0 && r.skipped > 0) return { error: 'Today’s BrickLink price lookups are used up. The estimate keeps the prices saved earlier.', reason: 'budget', counts };
  if (r.asked > 0 && r.failed === r.asked) return { error: 'Couldn’t reach BrickLink. The estimate keeps the prices saved earlier.', reason: 'failed', counts };
  done(projectId);
  const partial = r.skipped > 0;
  return { ok: true, ...(partial ? { partial: true as const } : {}), message: r.asked === 0 ? 'Prices are already up to date.' : partial ? 'Part of the prices were updated. Today’s BrickLink limit ran out.' : 'Prices updated.', counts };
}
