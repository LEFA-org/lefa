// Studio › Import 화면이 읽는 것
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { importGroups, importItems, importJobs, projects, projectSources, type ImportAiState, type ImportItemAi } from '@lefa/db';
import { db } from '../db';
import { groupSource } from '../import/run';
import { mediaUrl } from '../storage';
import { studioWork } from '../visibility';

export type ImportJobRow = {
  id: string; source: 'instagram' | 'files' | 'flickr' | 'rebrickable' | 'url'; title: string; status: string; step: string;
  stats: { ai?: ImportAiState; found?: number; fetchFailed?: number; duplicates?: number; projects?: number; posts?: number; images?: number; failed?: number; progress?: number; stage?: string; account?: string | null; tempCleared?: boolean; sources?: Record<string, string | null> };
  error: string | null; createdAt: string; completedAt: string | null; targetProjectId: string | null;
};
const toJob = (j: typeof importJobs.$inferSelect): ImportJobRow => ({
  id: j.id, source: j.source, title: j.title, status: j.status, step: j.step, stats: j.stats, error: j.error,
  createdAt: j.createdAt.toISOString(), completedAt: j.completedAt?.toISOString() ?? null, targetProjectId: j.targetProjectId,
});

export async function listImportJobs(userId: string, f: { source?: string; status?: string } = {}, limit = 100): Promise<ImportJobRow[]> {
  const where = [eq(importJobs.userId, userId)];
  if (f.source) where.push(eq(importJobs.source, f.source as never));
  if (f.status === 'active') where.push(inArray(importJobs.status, ['created', 'fetching', 'ready', 'processing']));
  else if (f.status) where.push(eq(importJobs.status, f.status as never));
  return (await db.select().from(importJobs).where(and(...where)).orderBy(desc(importJobs.createdAt)).limit(limit)).map(toJob);
}

export async function importOverview(userId: string) {
  const [s] = await db.execute(sql`
    select (select count(distinct g.project_id)::int from import_groups g join import_jobs j on j.id = g.job_id where j.user_id = ${userId} and g.project_id is not null) as imported,
           (select count(distinct g.project_id)::int from import_groups g join import_jobs j on j.id = g.job_id join projects p on p.id = g.project_id where j.user_id = ${userId} and p.status = 'draft') as drafts`) as unknown as { imported: number; drafts: number }[];
  return { imported: s?.imported ?? 0, drafts: s?.drafts ?? 0, connected: 0 };
}

export async function ownImportJob(userId: string, id: string): Promise<ImportJobRow | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [j] = await db.select().from(importJobs).where(and(eq(importJobs.id, id), eq(importJobs.userId, userId)));
  return j ? toJob(j) : null;
}

export type ImportItemView = {
  id: string; caption: string; takenAt: string | null; folder: string | null; selected: boolean; status: string; error: string | null;
  groupId: string | null; role: 'cover' | 'gallery' | 'build_log' | 'post'; alsoGallery: boolean; alsoBuildLog: boolean; media: { key: string; url: string; video: boolean; width: number | null; height: number | null }[];
  duplicateOf: { projectId: string | null; postId: string | null } | null; projectId: string | null; postId: string | null;
  ai: ImportItemAi | null;
};
export type ImportGroupView = {
  id: string; title: string; description: string; category: string; tags: string[]; mode: 'project' | 'post' | 'existing'; targetProjectId: string | null;
  coverKey: string | null; suggested: boolean; ai: boolean; status: string; error: string | null; projectId: string | null; postId: string | null;
  /** 원본 출처 링크 (IMP-06): 검토에서 고친 것, 아니면 기본값(Instagram 게시물 · 계정 주소). 없으면 null */
  source: string | null;
};

export async function importJobDetail(userId: string, id: string) {
  const job = await ownImportJob(userId, id);
  if (!job) return null;
  const items = await db.select().from(importItems).where(eq(importItems.jobId, id)).orderBy(importItems.position);
  const groups = await db.select().from(importGroups).where(eq(importGroups.jobId, id)).orderBy(importGroups.position);
  // 이미 가져온 원본: 다른 작업에서 imported가 된 같은 externalId
  const prior = items.length ? await db.select({ e: importItems.externalId, projectId: importItems.projectId, postId: importItems.postId }).from(importItems)
    .innerJoin(importJobs, eq(importJobs.id, importItems.jobId))
    .where(and(eq(importJobs.userId, userId), ne(importItems.jobId, id), eq(importItems.status, 'imported'), inArray(importItems.externalId, items.map((i) => i.externalId)))) : [];
  const dup = new Map(prior.map((p) => [p.e, { projectId: p.projectId, postId: p.postId }]));
  return {
    job,
    items: items.map((i): ImportItemView => ({
      id: i.id, caption: i.caption, takenAt: i.takenAt?.toISOString() ?? null, folder: i.folder, selected: i.selected, status: i.status, error: i.error,
      groupId: i.groupId, role: i.role, alsoGallery: i.alsoGallery, alsoBuildLog: i.alsoBuildLog, media: i.media.map((m) => ({ key: m.key, url: mediaUrl(m.key), video: m.mime.startsWith('video/'), width: m.width, height: m.height })),
      duplicateOf: dup.get(i.externalId) ?? null, projectId: i.projectId, postId: i.postId, ai: i.ai ?? null,
    })),
    groups: groups.map((g): ImportGroupView => ({
      id: g.id, title: g.title, description: g.description, category: g.category, tags: g.tags, mode: g.mode as ImportGroupView['mode'], targetProjectId: g.targetProjectId,
      coverKey: g.coverKey, suggested: g.suggested, ai: g.ai, status: g.status, error: g.error, projectId: g.projectId, postId: g.postId,
      source: groupSource(job, g.id, items.filter((i) => i.groupId === g.id && i.selected)),
    })),
  };
}

/** 기존 프로젝트에 더하기 — 고를 수 있는 내 프로젝트 */
export async function myProjectChoices(userId: string) {
  // 합치기 전 요약 (06-17): 지금 갤러리 수 · 제작 기록 수 · 현재 모델 버전 · 표지
  const rows = await db.select({ id: projects.id, title: projects.title, status: projects.status,
    photos: sql<number>`(select count(*)::int from project_media pm where pm.project_id = ${projects.id})`,
    logs: sql<number>`(select count(*)::int from posts po where po.project_id = ${projects.id} and po.kind = 'progress')`,
    version: sql<number | null>`(select r.number from revisions r where r.id = ${projects.currentRevisionId})`,
    coverKey: sql<string | null>`(select m.storage_key from media m where m.id = ${projects.coverMediaId})` })
    .from(projects).where(and(eq(projects.ownerId, userId), ne(projects.status, 'archived'), studioWork('projects'))).orderBy(desc(projects.updatedAt)).limit(100);
  return rows.map(({ coverKey, ...r }) => ({ ...r, coverUrl: coverKey ? mediaUrl(coverKey) : null }));
}

/** 공개 프로젝트의 "Original sources" */
export async function sourcesFor(projectId: string) {
  return (await db.select().from(projectSources).where(eq(projectSources.projectId, projectId)).orderBy(projectSources.sharedAt, projectSources.createdAt))
    .map((s) => ({ id: s.id, provider: s.provider, url: s.url, label: s.label, title: s.title, embed: s.embed, sharedAt: s.sharedAt?.toISOString() ?? null }));
}
