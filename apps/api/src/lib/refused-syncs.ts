// 거절된 Sync (PT05 · docs/litor-api.md "Refused Syncs"): Litor의 POST /projects/:id/revisions가 409 base_conflict · 404 not_found로 끝나면 마지막 하나만 남겨
// 웹(Parts 탭 · Settings › Connections)이 나중에 보여 준다. Litor 응답은 그대로 — 남기는 것은 응답을 정한 뒤 기다리지 않고, 실패해도 응답에 닿지 않는다.
// Idempotency-Key로 다시 보낸 요청은 처음 응답을 그대로 돌려줄 뿐 여기까지 오지 않는다 (기록이 늘거나 시각이 바뀌지 않는다)
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { refusedSyncs } from '@lefa/db';
import { db } from './db';

/** 이만큼 지난 기록은 보여 주지 않고 워커가 지운다 */
export const REFUSED_SYNC_KEEP_DAYS = 30;
const since = () => new Date(Date.now() - REFUSED_SYNC_KEEP_DAYS * 86_400_000);

const quietly = (what: string, p: Promise<unknown>) => { p.catch((e) => console.error(`[refused-sync] ${what}: ${(e as Error).message}`)); };

/**
 * 409 base_conflict: 내 작품에 오래된 base로 보낸 Sync. 작품마다 하나 — 다음 거절이 바꾼다.
 * 그사이 더 새 버전이 들어왔으면(예: 바로 이어서 force로 올렸다) 이미 지난 일이라 남기지 않는다
 */
export function recordBaseConflict(r: { userId: string; projectId: string; device: string; base: number; latest: number }): void {
  const at = new Date().toISOString();
  quietly('base_conflict', db.execute(sql`
    insert into refused_syncs (user_id, project_id, reason, base, latest, device, at)
    select ${r.userId}::uuid, ${r.projectId}::uuid, 'base_conflict', ${r.base}::int, ${r.latest}::int, ${r.device}, ${at}::timestamptz
    where not exists (select 1 from revisions where project_id = ${r.projectId} and number > ${r.latest})
    on conflict (project_id) do update set user_id = excluded.user_id, base = excluded.base, latest = excluded.latest, device = excluded.device, at = excluded.at`));
}

/**
 * 404 not_found: 이 계정의 것이 아닌 작품 id(남의 작품이든 없는 작품이든 같다)로 보낸 Sync. 그 작품에는 아무것도 붙이지 않고, 보낸 계정에 하나만 —
 * 작품 id · base도 남기지 않는다. 그래서 진짜 주인은 아무것도 알 수 없고, 보낸 쪽도 그 id가 있는지 알 수 없다
 */
export function recordNotFound(r: { userId: string; device: string }): void {
  quietly('not_found', db.insert(refusedSyncs).values({ userId: r.userId, reason: 'not_found', device: r.device, at: new Date() })
    .onConflictDoUpdate({ target: refusedSyncs.userId, targetWhere: isNull(refusedSyncs.projectId), set: { device: r.device, at: new Date() } }));
}

/** 그 작품의 Sync가 받아들여졌다 → 그 작품의 거절 기록은 끝 */
export function clearRefusedSync(projectId: string): void {
  quietly('clear', db.delete(refusedSyncs).where(eq(refusedSyncs.projectId, projectId)));
}

export type ProjectRefusedSync = { at: string; base: number; latest: number; device: string };

/** Parts 탭 (주인만): 이 작품에 남은 거절 — 지금 주인이 보낸 것만, 보관 기간 안 */
export async function projectRefusedSync(ownerId: string, projectId: string): Promise<ProjectRefusedSync | null> {
  const [r] = await db.select({ at: refusedSyncs.at, base: refusedSyncs.base, latest: refusedSyncs.latest, device: refusedSyncs.device }).from(refusedSyncs)
    .where(and(eq(refusedSyncs.projectId, projectId), eq(refusedSyncs.userId, ownerId), gt(refusedSyncs.at, since())));
  return r ? { at: r.at.toISOString(), base: r.base ?? 0, latest: r.latest ?? 0, device: r.device } : null;
}

/** Settings › Connections (본인만): 이 계정이 보낸 "Not your project" */
export async function accountRefusedSync(userId: string) {
  const [r] = await db.select({ at: refusedSyncs.at, device: refusedSyncs.device }).from(refusedSyncs)
    .where(and(eq(refusedSyncs.userId, userId), isNull(refusedSyncs.projectId), gt(refusedSyncs.at, since())));
  return r ? { at: r.at.toISOString(), device: r.device } : null;
}

/** 창작자가 닫았다 — 작품 id가 있으면 그 작품의 것, 없으면 계정의 not_found. 본인 것만 지운다 */
export async function dismissRefusedSync(userId: string, projectId: string | null): Promise<void> {
  await db.delete(refusedSyncs).where(and(eq(refusedSyncs.userId, userId), projectId ? eq(refusedSyncs.projectId, projectId) : isNull(refusedSyncs.projectId)));
}

/** 보관 기간이 지난 기록 (워커 정리 작업) */
export const sweepRefusedSyncs = () => db.delete(refusedSyncs).where(lt(refusedSyncs.at, since()));
