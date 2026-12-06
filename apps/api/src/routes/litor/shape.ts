// Litor API가 돌려주는 Project · Revision 모양 (docs/litor-api.md)
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { projects, revisions } from '@lefa/db';
import { db } from '@api/lib/db';
import { mediaUrl } from '@api/lib/storage';
import { studioWork } from '@api/lib/visibility';

export const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** 내 프로젝트 한 줄 (남의 것 · 없는 것 · 이상한 id는 null — 부르는 쪽이 404로). Media Lab 업로드를 담는 숨은 작품은 Litor에 없는 것과 같다 */
export async function ownProject(user: string, id: string) {
  if (!isUuid(id)) return null;
  const [p] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, user), studioWork('projects')));
  return p ?? null;
}

const iso = (d: Date | string) => new Date(d).toISOString();
type Latest = { number: number; status: string; partCount: number | null; createdAt: string; label: string };

// 한 테이블만 읽을 때 drizzle은 열 이름에 테이블을 붙이지 않는다 — 서브쿼리 안에서는 "projects".… 로 적어야 안쪽 테이블과 헷갈리지 않는다
const PROJECT = {
  id: projects.id, title: projects.title, slug: projects.slug, status: projects.status, kind: projects.kind,
  coverKey: sql<string | null>`(select m.storage_key from media m where m.id = "projects"."cover_media_id")`,
  hasModel: sql<boolean>`exists (select 1 from revisions r where r.project_id = "projects"."id")`,
  photoCount: sql<number>`(select count(*)::int from project_media pm where pm.project_id = "projects"."id")`,
  // 공개된 프로젝트에 아직 공개 안 된 사진 · 표지 · 설명서 변경이 있는지 — Publish(또는 Studio의 Publish changes)로 공개된다
  unpublishedMedia: sql<boolean>`("projects"."status" = 'published' and ("projects"."cover_media_id" is distinct from "projects"."published_cover_media_id"
    or exists (select 1 from instruction_pdfs ip where ip.project_id = "projects"."id" and ip.media_id is distinct from ip.published_media_id)
    or exists (select 1 from project_media pm where pm.project_id = "projects"."id" and not exists (select 1 from project_media_published x where x.project_id = pm.project_id and x.media_id = pm.media_id))
    or exists (select 1 from project_media_published x where x.project_id = "projects"."id" and not exists (select 1 from project_media pm where pm.project_id = x.project_id and pm.media_id = x.media_id))))`,
  currentRevision: sql<number | null>`(select r.number from revisions r where r.id = "projects"."current_revision_id")`,
  latest: sql<Latest | null>`(select jsonb_build_object('number', r.number, 'status', r.status, 'partCount', r.part_count, 'createdAt', r.created_at, 'label', r.label)
    from revisions r where r.project_id = "projects"."id" order by r.number desc limit 1)`,
  updatedAt: projects.updatedAt, createdAt: projects.createdAt,
};

function toProject(r: Awaited<ReturnType<typeof selectProjects>>[number]) {
  const { coverKey, latest, ...p } = r;
  return {
    ...p, url: `/projects/${p.id}`, coverUrl: coverKey ? mediaUrl(coverKey) : null,
    latestRevision: latest ? { ...latest, createdAt: iso(latest.createdAt) } : null,
    updatedAt: iso(p.updatedAt), createdAt: iso(p.createdAt),
  };
}
export type Project = ReturnType<typeof toProject>;

const selectProjects = (where: SQL | undefined) => db.select(PROJECT).from(projects).where(where).orderBy(desc(projects.updatedAt), desc(projects.createdAt));

export async function listProjects(user: string): Promise<Project[]> {
  return (await selectProjects(and(eq(projects.ownerId, user), studioWork('projects')))).map(toProject);
}
export async function projectOf(user: string, id: string): Promise<Project | null> {
  if (!isUuid(id)) return null;
  const [r] = await selectProjects(and(eq(projects.id, id), eq(projects.ownerId, user), studioWork('projects')));
  return r ? toProject(r) : null;
}

type RevisionRow = typeof revisions.$inferSelect;
export function toRevision(r: RevisionRow, currentRevisionId: string | null) {
  return {
    id: r.id, number: r.number, label: r.label, status: r.status, failure: r.failure ?? null, progress: r.progress ?? null,
    partCount: r.partCount, modelHash: r.modelHash, isCurrent: r.id === currentRevisionId, createdAt: iso(r.createdAt),
  };
}
export type Revision = ReturnType<typeof toRevision>;
