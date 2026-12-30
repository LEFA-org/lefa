// 방문자 미리보기 (?preview=1, CREATOR_SPACE_ENABLED): 게시하면 방문자가 보게 될 작품. 공개본(projects)에 초안 글 · 설정 · 갤러리 · 표지 · 전시 구성을 덧씌운다.
// 부르는 쪽(loaders/project)이 주인인지 먼저 본다. 여기의 질의도 주인 조건(ownRow · storyStudio)을 다시 건다
import { sql } from 'drizzle-orm';
import type { ProjectPermissions } from '@lefa/db';
import { story3dOn } from './creator-space';
import { db } from './db';
import { showcaseOf, type ProjectDetail } from './queries/project';
import { mediaJson, toMedia } from './queries/shared';
import { storyStudio } from './story';
import { linkedBlocks, mediaRefs, visibleStory } from './story-config';
import { publicSpace } from './story-space';
import { gateStory, workTarget } from './story-space-server';
import { effectiveRow, ownRow, workDraft } from './work-draft';
import { postPublic } from './visibility';

export async function workPreview(userId: string, shown: ProjectDetail) {
  const row = await ownRow(db, userId, shown.id);
  if (!row) return null;
  const d = await workDraft(row);
  const eff = effectiveRow(row, d.values, d.changed);
  // 갤러리: 고치는 쪽 사진 + 작업 글의 사진 (projectById와 같은 순서)
  const [files] = await db.execute(sql`select ${mediaJson(sql`pr.cover_media_id`)} as cover,
      coalesce((select jsonb_agg(${mediaJson(sql`pmx.media_id`)} order by pmx.position) from (
        select media_id, position from project_media where project_id = pr.id
        union select pom.media_id, 100 + row_number() over (order by po.created_at desc) from posts po join post_media pom on pom.post_id = po.id
          where po.project_id = pr.id and ${postPublic()} and pom.media_id not in (select media_id from project_media where project_id = pr.id)
      ) pmx), '[]') as media
    from projects pr where pr.id = ${row.id}`) as unknown as { cover: Parameters<typeof toMedia>[0]; media: Parameters<typeof toMedia>[0][] }[];
  // 3D 버전: 게시하면 현재가 될 것 (변환이 끝난 것만). 그 밖에는 공개한 적이 있는 것만
  const currentId = shown.revisions.find((r) => r.id === d.values.currentRevisionId && r.status === 'ready')?.id ?? shown.current?.id ?? null;
  const published = new Set((await db.execute(sql`select id from revisions where project_id = ${row.id} and published_at is not null`) as unknown as { id: string }[]).map((r) => r.id));
  const revisions = shown.revisions.filter((r) => r.status === 'ready' && (published.has(r.id) || r.id === currentId)).map((r) => ({ ...r, isCurrent: r.id === currentId }));
  const permissions = eff.permissions as ProjectPermissions;
  const buildable = eff.kind === 'buildable' && shown.buildable.parts && (shown.buildable.steps || shown.buildable.instructions || shown.buildable.draftInstructions);
  const p: ProjectDetail = {
    ...shown,
    title: eff.title, description: eff.description, category: eff.category, tags: eff.tags, kind: eff.kind as ProjectDetail['kind'], shownKind: buildable ? 'buildable' : 'showcase',
    status: 'published', listed: false, publishedAt: shown.publishedAt ?? new Date().toISOString(),
    cover: toMedia(files!.cover), media: files!.media.map((m) => toMedia(m)!).filter(Boolean),
    permissions, showcase: showcaseOf(eff.showcase), revisions, current: revisions.find((r) => r.isCurrent) ?? null,
    sourceDownload: permissions.sourceFile === 'everyone' && !!revisions.find((r) => r.isCurrent),
    isOwner: false, following: false, saved: false,
  };
  const story = await storyStudio(userId, row.id);
  const seen = story ? visibleStory(story.draft) : null;
  // 3D 장면: 게시가 쓰는 검증 · 허용 목록 그대로. 3D를 볼 수 있는지만 로그인하지 않은 방문자의 것으로 (loaders/project의 권한 덮어쓰기와 같다)
  const space = seen?.points && story3dOn()
    ? await publicSpace(await gateStory(row.id, seen, (await workTarget(db, userId, row.id, row))?.revisionId ?? null), async () => permissions.viewModel === 'everyone')
    : null;
  const blocks = linkedBlocks(seen?.blocks ?? [], new Set(space?.points.map((x) => x.id)));
  const storyFiles = { ...story?.files };
  if (story?.draft.points) {
    const shownFiles = new Set([...mediaRefs({ blocks }).images, ...(space?.points.map((x) => x.captureId) ?? [])]);
    for (const x of story.draft.points) if (x.capture && !shownFiles.has(x.capture.mediaId)) delete storyFiles[x.capture.mediaId]; // 안 나가는 장면의 캡처
  }
  const shownStory = story && (blocks.length || seen?.tourHidden || space) ? { blocks, files: storyFiles, ...(seen?.tourHidden ? { tourHidden: true } : {}), ...(space ? { space } : {}) } : null;
  return { p, designReference: eff.designReference, designDiffNote: eff.designDiffNote, story: shownStory };
}
