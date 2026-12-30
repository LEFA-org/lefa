import { and, eq, sql } from 'drizzle-orm';
import { externalLinks, journalEntries, revisions } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { approvalState } from '@api/lib/publication-state';
import { db } from '@api/lib/db';
import { mediaJson, toMedia } from '@api/lib/queries/shared';
import { publishable, storyState, storyStudio } from '@api/lib/story';
import type { StoryDoc } from '@api/lib/story-config';
import type { SpacePublishReport } from '@api/lib/story-space-config';
import { publishReport } from '@api/lib/story-space-server';
import { ownRow } from '@api/lib/work-draft';
import { publishState, type PublishState } from '@api/lib/work-publish';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 게시 확인 (S04, /studio/projects/:id/publish). 작품 주인만 — 남의 작품은 404. CREATOR_SPACE_ENABLED가 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}/publish`);
  // stamp를 먼저 만든다: 그 뒤에 읽는 것이 더 새것이면 게시가 CONFLICT로 막힌다
  const state = await publishState(v.id, id);
  if (!state) notFound();
  return { state: state!, page: await publishPage(v.id, state!), approval: await approvalState(v.id, id) };
}

/** 비교 카드 · 공개/비공개 목록에 보일 것. 주인 확인은 publishState가 끝냈다 */
async function publishPage(userId: string, state: PublishState) {
  const id = state.id;
  const [files] = await db.execute(sql`select
      ${mediaJson(sql`coalesce(pr.published_cover_media_id, (select media_id from project_media_published where project_id = pr.id order by position limit 1))`)} as before,
      ${mediaJson(sql`coalesce(pr.cover_media_id, (select media_id from project_media where project_id = pr.id order by position limit 1))`)} as after,
      (select count(*)::int from media m where m.mime not like 'video/%' and m.id in (select media_id from project_media where project_id = pr.id union select pr.cover_media_id)) as photos,
      (select count(*)::int from media m where m.mime like 'video/%' and m.id in (select media_id from project_media where project_id = pr.id)) as videos,
      exists (select 1 from instruction_pdfs ip where ip.project_id = pr.id and ip.media_id is not null and ip.retired_at is null) as pdf,
      exists (select 1 from revisions rv where rv.project_id = pr.id and rv.status = 'failed') as failed
    from projects pr where pr.id = ${id}`) as unknown as { before: Parameters<typeof toMedia>[0]; after: Parameters<typeof toMedia>[0]; photos: number; videos: number; pdf: boolean; failed: boolean }[];
  const row = await ownRow(db, userId, id);
  const revisionId = (state.values.currentRevisionId as string | null) ?? row?.currentRevisionId ?? null;
  const [model] = revisionId ? await db.select({ file: revisions.sourceFileName }).from(revisions).where(and(eq(revisions.id, revisionId), eq(revisions.projectId, id))) : [];
  const [count] = await db.select({ journal: sql<number>`(select count(*)::int from ${journalEntries} where ${journalEntries.projectId} = ${id})`, links: sql<number>`(select count(*)::int from ${externalLinks} where ${externalLinks.projectId} = ${id})` }).from(sql`(select 1) as one`);
  const story = (await storyState(userId, id)).row;
  // 게시가 쓰는 것과 같은 함수로 센다 (꺼져 있으면 3D 칸은 직전 게시본의 것)
  const blocks = story ? publishable(story).blocks : [];
  const draft = story?.draft as unknown as StoryDoc | undefined;
  // 3D 장면이 있을 때만 키가 생긴다
  const space = await publishReport(id, state.values['permissions.viewModel'] as SpacePublishReport['viewModel'], state.modelTarget ?? null);
  // 3D 장면이 있으면 이 화면에서 공개 방식 · 장면을 고친다: 저장본과 캡처 파일
  const studio = space ? await storyStudio(userId, id) : null;
  return {
    ...(space && studio ? { space, edit: { draft: studio.draft, version: studio.version, files: studio.files } } : {}),
    cover: { before: toMedia(files!.before)?.url ?? null, after: toMedia(files!.after)?.url ?? null },
    photos: files!.photos, videos: files!.videos, pdf: files!.pdf, links: count!.links, journal: count!.journal,
    modelFailed: files!.failed,
    // '3D로 돌려 보기'를 켤 때의 값: 끄기 전이 팔로워만이었으면 팔로워만 (PRD R19)
    viewModelOn: row?.permissions?.viewModelBefore ?? 'everyone',
    sourceExt: model?.file.includes('.') ? `.${model.file.split('.').pop()!.toLowerCase()}` : null,
    // 게시 직후의 '스토리 쓰기' 안내: 저장본에 블록 · 3D 장면이 없고 게시본도 없다
    storyless: !blocks.length && !story?.published && !draft?.blocks?.length && !draft?.points?.length,
    story: {
      before: (story?.published as unknown as StoryDoc | null)?.blocks.length ?? 0,
      after: blocks.length,
      scenes: blocks.reduce((n, b) => n + (b.data.points ?? []).filter((p) => p.description?.trim()).length, 0),
      excerpts: blocks.reduce((n, b) => n + (b.type === 'journal' ? (b.data.entries ?? []).length : 0), 0),
    },
  };
}
