// 공개된 프로젝트의 사진 · 표지 · 설명서 PDF는 고쳐도 바로 공개되지 않는다 (08-07).
// Studio · 가져오기 · Litor API는 늘 고치는 쪽(cover_media_id · instruction_pdfs.media_id · project_media)을 바꾸고,
// 남에게는 공개본(published_* · project_media_published)이 보인다. "Publish changes" · 다시 공개 · Litor의 Publish가 공개본으로 옮기고, "Discard changes"는 되돌린다.
// 공개되지 않은 프로젝트(초안 · 비공개 · 보관)는 주인만 보므로 고치는 쪽을 그대로 보여 준다
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { instructionPdfs, projectMedia, projectMediaPublished, projects } from '@lefa/db';
import { db } from './db';
import { mediaJson, toMedia } from './queries/shared';
import { projectPublished } from './visibility';
import type { MediaRef } from './view';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 남에게 보이는 표지 id (projects 별칭 a) */
export const liveCover = (a = 'pr'): SQL => sql`(case when ${projectPublished(a)} then ${sql.raw(a)}.published_cover_media_id else ${sql.raw(a)}.cover_media_id end)`;
// 설명서 PDF는 버전마다 따로 (instruction_pdfs) — 남에게 보이는 것을 고르는 규칙은 lib/guide/pdfs의 livePdf
/** 남에게 보이는 갤러리 (media_id, position 줄들) */
export const liveGallery = (a = 'pr'): SQL => sql`(select pmp.media_id, pmp.position from project_media_published pmp where pmp.project_id = ${sql.raw(a)}.id and ${projectPublished(a)}
  union all select pmd.media_id, pmd.position from project_media pmd where pmd.project_id = ${sql.raw(a)}.id and not (${projectPublished(a)}))`;

/** 고친 것을 공개본으로 (공개할 때 · Publish changes · Litor Publish) */
export async function publishMedia(projectId: string, tx?: Tx): Promise<void> {
  const run = async (t: Tx) => {
    await t.update(projects).set({ publishedCoverMediaId: sql`${projects.coverMediaId}` }).where(eq(projects.id, projectId));
    await t.update(instructionPdfs).set({ publishedMediaId: sql`${instructionPdfs.mediaId}`, updatedAt: new Date() }).where(and(eq(instructionPdfs.projectId, projectId), sql`${instructionPdfs.publishedMediaId} is distinct from ${instructionPdfs.mediaId}`));
    await t.delete(instructionPdfs).where(and(eq(instructionPdfs.projectId, projectId), isNull(instructionPdfs.mediaId), isNull(instructionPdfs.publishedMediaId)));
    await t.delete(projectMediaPublished).where(eq(projectMediaPublished.projectId, projectId));
    await t.execute(sql`insert into project_media_published (project_id, media_id, position) select project_id, media_id, position from project_media where project_id = ${projectId}`);
  };
  await (tx ? run(tx) : db.transaction(run));
}

/** 공개본으로 되돌린다: 새로 올린 사진은 빠지고 지운 사진은 돌아온다 */
export async function discardMediaChanges(projectId: string): Promise<void> {
  await db.transaction(async (t) => {
    await t.update(projects).set({ coverMediaId: sql`${projects.publishedCoverMediaId}`, updatedAt: new Date() }).where(eq(projects.id, projectId));
    await t.update(instructionPdfs).set({ mediaId: sql`${instructionPdfs.publishedMediaId}`, updatedAt: new Date() }).where(and(eq(instructionPdfs.projectId, projectId), sql`${instructionPdfs.mediaId} is distinct from ${instructionPdfs.publishedMediaId}`));
    await t.delete(instructionPdfs).where(and(eq(instructionPdfs.projectId, projectId), isNull(instructionPdfs.mediaId), isNull(instructionPdfs.publishedMediaId)));
    await t.delete(projectMedia).where(eq(projectMedia.projectId, projectId));
    await t.execute(sql`insert into project_media (project_id, media_id, position) select project_id, media_id, position from project_media_published where project_id = ${projectId}`);
  });
}

export type MediaChanges = { added: string[]; removed: MediaRef[]; cover: boolean; instructions: 'new' | 'removed' | null; reordered: boolean; count: number };

/** 공개된 프로젝트에서 아직 공개 안 된 사진 · 표지 · 설명서 변경. 공개되지 않은 프로젝트면 null */
export async function mediaChanges(projectId: string): Promise<MediaChanges | null> {
  const [r] = await db.execute(sql`select pr.status,
      pr.cover_media_id is distinct from pr.published_cover_media_id as cover,
      -- 설명서 PDF는 버전마다 (10-06): 어느 버전이든 고친 것이 있으면 new, 지운 것만 있으면 removed
      case when not exists (select 1 from instruction_pdfs ip where ip.project_id = pr.id and ip.media_id is distinct from ip.published_media_id) then null
        when exists (select 1 from instruction_pdfs ip where ip.project_id = pr.id and ip.media_id is not null and ip.media_id is distinct from ip.published_media_id) then 'new' else 'removed' end as instructions,
      coalesce((select jsonb_agg(pm.media_id order by pm.position) from project_media pm where pm.project_id = pr.id
        and not exists (select 1 from project_media_published x where x.project_id = pr.id and x.media_id = pm.media_id)), '[]') as added,
      coalesce((select jsonb_agg(${mediaJson(sql`pmp.media_id`)} order by pmp.position) from project_media_published pmp where pmp.project_id = pr.id
        and not exists (select 1 from project_media x where x.project_id = pr.id and x.media_id = pmp.media_id)), '[]') as removed,
      -- 둘 다 있는 사진의 순서가 다르면 (04-05)
      coalesce((select jsonb_agg(pm.media_id order by pm.position) from project_media pm where pm.project_id = pr.id and exists (select 1 from project_media_published x where x.project_id = pr.id and x.media_id = pm.media_id)), '[]')
        <> coalesce((select jsonb_agg(pmp.media_id order by pmp.position) from project_media_published pmp where pmp.project_id = pr.id and exists (select 1 from project_media x where x.project_id = pr.id and x.media_id = pmp.media_id)), '[]') as reordered
    from projects pr where pr.id = ${projectId}`) as unknown as { status: string; cover: boolean; instructions: 'new' | 'removed' | null; added: string[]; removed: Parameters<typeof toMedia>[0][]; reordered: boolean }[];
  if (!r || r.status !== 'published') return null;
  const removed = r.removed.map((m) => toMedia(m)!).filter(Boolean);
  return { added: r.added, removed, cover: r.cover, instructions: r.instructions, reordered: r.reordered, count: r.added.length + removed.length + (r.cover ? 1 : 0) + (r.instructions ? 1 : 0) + (r.reordered ? 1 : 0) };
}
