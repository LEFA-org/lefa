import { sql } from 'drizzle-orm';
import type { ProjectPermissions } from '@lefa/db';
import { db } from '../db';
import { blockedBetween, projectReachable } from '../visibility';

export type RevisionAccess = { id: string; projectId: string; ownerId: string; packageKey: string | null; status: string; number: number; permissions: ProjectPermissions; canView: boolean; canParts: boolean; canComment3d: boolean };

/** 이 사람이 이 버전의 3D 모델을 볼 수 있는지 — 프로젝트 공개 상태 · 그 버전이 공개된 적이 있는지 · 권한 설정을 따른다.
 *  Sync로 올린 버전(공개된 적 없음)은 주인만 본다 */
export async function revisionAccess(viewerId: string | null, revisionId: string): Promise<RevisionAccess | null> {
  if (!/^[0-9a-f-]{36}$/.test(revisionId)) return null;
  const rows = await db.execute(sql`
    select rv.id, rv.project_id, rv.package_key, rv.status, rv.number, rv.published_at, pr.owner_id, pr.permissions, ${projectReachable('pr')} as reachable,
      ${viewerId ? sql`exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = pr.owner_id)` : sql`false`} as follows,
      ${viewerId ? blockedBetween(viewerId, sql`pr.owner_id`) : sql`false`} as blocked
    from revisions rv join projects pr on pr.id = rv.project_id where rv.id = ${revisionId}`) as unknown as Record<string, unknown>[];
  const r = rows[0];
  if (!r) return null;
  const owner = viewerId === r.owner_id;
  // viewModelBefore는 게시 확인만 쓴다 — 여기서 돌려주는 값은 방문자 화면에도 실린다
  const { viewModelBefore: _, ...perms } = r.permissions as ProjectPermissions;
  const visible = owner || (r.published_at !== null && r.reachable === true && r.blocked !== true); // 링크 공개 프로젝트의 모델도 주소를 아는 사람은 본다. 서로 차단했으면 아니다
  const allowed = (who: ProjectPermissions['viewModel']) => owner || (visible && (who === 'everyone' || (who === 'followers' && (r.follows as boolean))));
  const canView = allowed(perms.viewModel);
  return {
    id: r.id as string, projectId: r.project_id as string, ownerId: r.owner_id as string, packageKey: r.package_key as string | null, status: r.status as string, number: r.number as number,
    permissions: perms, canView, canParts: canView && allowed(perms.viewParts), canComment3d: canView && (owner || (perms.allowComments && perms.allow3dComments)),
  };
}

/** 이 사람에게 부품 이름 · 번호를 보여도 되는 버전들 (핀의 부품 표시 — 부품 목록을 숨긴 작품은 주인만) */
export async function partsVisible(viewerId: string | null, revisionIds: Iterable<string>): Promise<Set<string>> {
  const seen = await Promise.all([...new Set(revisionIds)].map(async (id) => ((await revisionAccess(viewerId, id))?.canParts ? id : null)));
  return new Set(seen.filter((id) => id !== null));
}
