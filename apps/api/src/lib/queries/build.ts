// 조립 진행 · 단계 이미지 읽기 (10-02 · 10-04). 쓰기는 actions/build.ts
import { sql } from 'drizzle-orm';
import { db } from '../db';
import { mediaUrl } from '../storage';
import { bom } from './project';

export type BuildProgress = { revisionId: string; number: number; isCurrent: boolean; step: number; total: number; updatedAt: string };

/** 이 사람이 이 프로젝트의 버전마다 어디까지 만들었는지 (버전별로 따로 — 다른 버전의 진행은 이어 쓰지 않는다) */
export async function progressFor(viewerId: string | null, projectId: string): Promise<BuildProgress[]> {
  if (!viewerId) return [];
  const rows = await db.execute(sql`select bp.revision_id, rv.number, rv.id = pr.current_revision_id as is_current, bp.step, bp.total, bp.updated_at
    from build_progress bp join revisions rv on rv.id = bp.revision_id join projects pr on pr.id = rv.project_id
    where bp.user_id = ${viewerId} and rv.project_id = ${projectId} order by rv.number desc`) as unknown as { revision_id: string; number: number; is_current: boolean; step: number; total: number; updated_at: string }[];
  return rows.map((r) => ({ revisionId: r.revision_id, number: r.number, isCurrent: r.is_current, step: r.step, total: r.total, updatedAt: new Date(r.updated_at).toISOString() }));
}

/** 이 버전의 단계 이미지: 모델의 단계 번호 → 이미지 주소. 없는 단계는 3D가 그대로 보인다 */
export async function stepImages(revisionId: string): Promise<Record<number, string>> {
  const rows = await db.execute(sql`select si.step, m.storage_key from revision_step_images si join media m on m.id = si.media_id where si.revision_id = ${revisionId}`) as unknown as { step: number; storage_key: string }[];
  return Object.fromEntries(rows.map((r) => [r.step, mediaUrl(r.storage_key)]));
}

/** 단계 이미지를 만든 사람이 고칠 때: 단계 번호 → 미디어 id까지 */
export async function stepImageRows(revisionId: string): Promise<{ step: number; mediaId: string; url: string }[]> {
  const rows = await db.execute(sql`select si.step, si.media_id, m.storage_key from revision_step_images si join media m on m.id = si.media_id where si.revision_id = ${revisionId} order by si.step`) as unknown as { step: number; media_id: string; storage_key: string }[];
  return rows.map((r) => ({ step: r.step, mediaId: r.media_id, url: mediaUrl(r.storage_key) }));
}

// 버전은 바뀌지 않는다 — 단계 번호 목록은 한 번 읽으면 그대로 쓴다
const stepCache = new Map<string, number[]>();
/** 이 버전의 모델 단계 번호 (오름차순). 단계가 없거나 읽을 수 없으면 빈 목록 */
export async function stepIndexes(revisionId: string): Promise<number[]> {
  const hit = stepCache.get(revisionId); if (hit) return hit;
  const b = await bom(revisionId).catch(() => null);
  const list = b?.steps.map((s) => s.index) ?? [];
  if (b) { if (stepCache.size > 300) stepCache.clear(); stepCache.set(revisionId, list); }
  return list;
}

/** Instructions 탭 · 조립 모드가 쓰는 것: 이 사람의 버전별 진행 + 이 버전의 단계 이미지 */
export async function buildFor(viewerId: string | null, projectId: string, revisionId: string | null) {
  const [progress, images] = await Promise.all([progressFor(viewerId, projectId), revisionId ? stepImages(revisionId) : Promise.resolve<Record<number, string>>({})]);
  return { progress, images };
}
