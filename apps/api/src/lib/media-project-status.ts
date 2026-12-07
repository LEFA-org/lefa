// Media Lab v2 · 프로젝트 상태 (PRD 4.3 Project draft → ready → archived, D4 MLS01 카드 배지 · MLS04 개요 · MLE01 위 막대).
// 저장된 열은 media_projects.status 하나(draft · ready · archived) — 새 열 없이, 보이는 상태는 이미 있는 것에서 정한다:
//  - 지금 만드는 작업(running) → Rendering · n%
//  - 보관(archived, 주인이 고른다) → Archived. 목록 기본 보기에서 빠지고 "Archived" 거르기에서 보인다
//  - 모델을 읽지 못했거나(failed) 고정한 버전이 지워졌거나(missing), 마지막 내보내기가 실패 → Needs attention (이유와 함께)
//  - 모델 변환 중 · 파일 준비 중 → Preparing files
//  - 마지막 내보내기가 끝났다 → Exported ("ready" — PRD의 ready는 내보낼 수 있는 결과가 나온 상태로 본다)
//  - 그 밖 → Draft
// 올리지 못한 사진(failed 파일)은 개요의 파일 목록에 따로 보인다 — 지울 방법이 아직 없어 카드를 늘 "Needs attention"으로 묶어 두지 않는다
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { recordMedia } from './media-events';
import { db } from './db';
import type { ModelState, ProjectDetail } from './media-projects';
import type { MediaProjectStatus } from './media-project-config';

export type AttentionReason = 'model_failed' | 'model_missing' | 'export_failed';
export type ProjectState =
  | { key: 'rendering'; progress: number }
  | { key: 'archived' }
  | { key: 'attention'; reason: AttentionReason }
  | { key: 'preparing' }
  | { key: 'exported' }
  | { key: 'draft' };
export type ProjectStateKey = ProjectState['key'];

/** 상태를 정하는 데 쓰는 사실들. lastExport = 끝난(만드는 중이 아닌) 마지막 내보내기의 status (지운 것은 빼고) */
export type ProjectHealth = { model: ModelState | null; pendingFiles: number; lastExport: string | null };
export const NO_HEALTH: ProjectHealth = { model: null, pendingFiles: 0, lastExport: null };

export function projectState(p: { status: MediaProjectStatus; running: { progress: number } | null }, h: ProjectHealth): ProjectState {
  if (p.running) return { key: 'rendering', progress: p.running.progress };
  if (p.status === 'archived') return { key: 'archived' };
  if (h.model === 'failed') return { key: 'attention', reason: 'model_failed' };
  if (h.model === 'missing') return { key: 'attention', reason: 'model_missing' };
  if (h.lastExport === 'failed') return { key: 'attention', reason: 'export_failed' };
  if (h.model === 'converting' || h.pendingFiles > 0) return { key: 'preparing' };
  if (h.lastExport === 'ready') return { key: 'exported' };
  return { key: 'draft' };
}

/** 개요 · 편집기: 이미 읽은 프로젝트(getProject)에서. exports는 최근 것부터 */
export const healthOf = (d: Pick<ProjectDetail, 'model' | 'assets' | 'exports'>): ProjectHealth => ({
  model: d.model?.state ?? null,
  pendingFiles: d.assets.filter((a) => a.status === 'pending').length,
  lastExport: d.exports.find((e) => e.status !== 'rendering')?.status ?? null,
});

/**
 * 목록에서 고르는 값 (?status=). 보관은 저장된 열로 (보관한 것을 만드는 중이어도 보관함에) — 거르지 않으면 보관한 것만 뺀다.
 * draft는 준비 중인 것도 함께 — 둘 다 아직 내보낸 것이 없고 막힌 것도 없다
 */
export const STATE_FILTERS = ['draft', 'attention', 'exported', 'archived'] as const;
export type StateFilter = (typeof STATE_FILTERS)[number];
export const isStateFilter = (v: unknown): v is StateFilter => typeof v === 'string' && (STATE_FILTERS as readonly string[]).includes(v);
export function matchesFilter(p: { status: MediaProjectStatus; state: ProjectState }, f: StateFilter | null) {
  if ((p.status === 'archived') !== (f === 'archived')) return false;
  if (f === null || f === 'archived') return true;
  return f === 'draft' ? p.state.key === 'draft' || p.state.key === 'preparing' : p.state.key === f;
}

/**
 * 목록 카드의 사실들 (주인 것만, 한 번에). 모델 준비 여부는 media-projects의 READY와 같은 규칙: ready이고 패키지가 있고 3D로 볼 수 있다
 */
export async function projectHealth(userId: string, ids: string[]): Promise<Map<string, ProjectHealth>> {
  const out = new Map<string, ProjectHealth>();
  const ok = ids.filter(isUuid);
  if (!ok.length) return out;
  const rows = await db.execute(sql`select mp.id,
      (select count(*)::int from media_project_assets a where a.project_id = mp.id and a.kind <> 'model' and a.status = 'pending') as pending,
      (select json_build_object('status', rv.status::text, 'ready', rv.status = 'ready' and rv.package_key is not null and coalesce((rv.capabilities->>'view3d')::boolean, true))
        from media_project_assets a left join revisions rv on rv.id = a.revision_id where a.project_id = mp.id and a.kind = 'model' order by a.position limit 1) as model,
      (select j.status from media_jobs j where j.media_project_id = mp.id and j.user_id = mp.owner_id and j.status <> 'rendering'
        and not coalesce((j.settings->>'removed')::boolean, false) order by j.created_at desc limit 1) as last_export
    from media_projects mp where mp.owner_id = ${userId} and mp.id in (${sql.join(ok.map((id) => sql`${id}`), sql`, `)})`) as unknown as
    { id: string; pending: number; model: { status: string | null; ready: boolean | null } | null; last_export: string | null }[];
  for (const r of rows) out.set(r.id, { model: r.model ? modelStateOf(r.model.status, !!r.model.ready) : null, pendingFiles: r.pending, lastExport: r.last_export });
  return out;
}
// media-projects의 modelState와 같은 규칙 (버전이 지워지면 status가 없다 → missing)
const modelStateOf = (status: string | null, ready: boolean): ModelState =>
  status == null ? 'missing' : ready ? 'ready' : status === 'failed' || status === 'ready' ? 'failed' : 'converting';

/**
 * 보관 · 되돌리기 (주인만). 장면 · 이름이 아니라 정리라 revision · updated_at을 올리지 않는다 — 열려 있는 편집기 탭의 저장과 충돌하지 않는다.
 * 되돌리면 draft (보이는 상태는 다시 위 규칙으로)
 */
export async function setProjectArchived(userId: string, id: unknown, archived: unknown): Promise<{ ok: true } | { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' }> {
  if (!isUuid(id)) return { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
  if (typeof archived !== 'boolean') return { error: 'Reload the page and try again.', code: 'BAD_INPUT' };
  const [u] = await db.execute(sql`update media_projects set status = ${archived ? 'archived' : 'draft'} where id = ${id} and owner_id = ${userId} returning id`) as unknown as unknown[];
  if (!u) return { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
  if (archived) await recordMedia(userId, 'media_project_archived', { project: id }); // 보관만 센다 (되돌리기는 아니다)
  return { ok: true };
}
