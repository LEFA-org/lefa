// Media Lab v2 · 장면 그래프 저장 (ML-024): 주인만, 기대한 revision일 때만 (덮어쓰지 않는다). 스냅샷이 없으면 템플릿에서 만든다
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { db } from './db';
import { getProject, type ProjectDetail } from './media-projects';
import { SCENE_LIMITS, buildProjectFromTemplate, emptySnapshot, findTemplate, validateSnapshot, type MediaTemplateSlug, type ProjectSnapshot } from './media-scene';

type Exec = Pick<typeof db, 'execute'>;
type Row = Record<string, unknown>;

/** 저장된 스냅샷이 없을 때: 프로젝트의 템플릿 · 비율 · 길이 · 파일로 처음 그래프를 만든다 */
export function initialSnapshot(project: ProjectDetail & { modelAssetId?: string | null }): ProjectSnapshot {
  const slug = project.template.replace(/_/g, '-');
  const durationS = Math.min(SCENE_LIMITS.maxTotalSeconds, Math.max(SCENE_LIMITS.minTotalSeconds, project.durationS));
  const work = { title: project.work?.title ?? project.model?.title ?? project.title, partCount: project.model?.parts ?? null };
  const photos = project.assets.filter((a) => a.kind === 'image' && a.status === 'ready').map((a) => a.id);
  const modelId = project.modelAssetId ?? null;
  if (!findTemplate(slug)) return emptySnapshot({ aspect: project.aspect, seconds: durationS, work });
  return buildProjectFromTemplate(slug as MediaTemplateSlug, {
    aspect: project.aspect, durationS, hasModel: !!modelId, ...(modelId ? { modelAssetId: modelId } : {}), photos,
    title: work.title, partCount: work.partCount, hasBuildSteps: project.model?.steps ?? false,
  }).snapshot;
}

export async function loadProjectSnapshot(userId: string, projectId: unknown, x: Exec = db): Promise<{ project: ProjectDetail; snapshot: ProjectSnapshot; revision: number; stored: boolean } | null> {
  const project = await getProject(userId, projectId, x);
  if (!project) return null;
  const [r] = await x.execute(sql`select mp.snapshot, mp.revision, (select a.id from media_project_assets a where a.project_id = mp.id and a.kind = 'model' order by a.position limit 1) as model_asset
    from media_projects mp where mp.id = ${project.id} and mp.owner_id = ${userId}`) as unknown as Row[];
  if (!r) return null;
  const v = r.snapshot ? validateSnapshot(r.snapshot) : null;
  if (v?.ok) return { project, snapshot: v.snapshot, revision: r.revision as number, stored: true };
  return { project, snapshot: initialSnapshot({ ...project, modelAssetId: (r.model_asset as string | null) ?? null }), revision: r.revision as number, stored: false };
}

export async function saveProjectSnapshot(userId: string, projectId: string, snapshot: unknown, baseRevision: number): Promise<{ ok: true; revision: number } | { ok: false; code: 'not_found' | 'invalid' | 'conflict'; current?: { revision: number; snapshot: ProjectSnapshot } }> {
  if (!isUuid(projectId)) return { ok: false, code: 'not_found' };
  const v = validateSnapshot(snapshot);
  if (!v.ok || typeof baseRevision !== 'number' || !Number.isInteger(baseRevision)) return { ok: false, code: 'invalid' };
  const [u] = await db.execute(sql`update media_projects set snapshot = ${JSON.stringify(v.snapshot)}::jsonb, revision = revision + 1, updated_at = now()
    where id = ${projectId} and owner_id = ${userId} and revision = ${baseRevision} returning revision`) as unknown as { revision: number }[];
  if (u) return { ok: true, revision: u.revision };
  const cur = await loadProjectSnapshot(userId, projectId);
  return cur ? { ok: false, code: 'conflict', current: { revision: cur.revision, snapshot: cur.snapshot } } : { ok: false, code: 'not_found' };
}
