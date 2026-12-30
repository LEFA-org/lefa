// 작품 전용 랜딩 · 전시 모드 (/projects/:id/show). CREATOR_SPACE_ENABLED ∧ STORY_3D_ENABLED일 때만 있다.
// 볼 수 있는 것은 작품 화면과 같다: 장면은 게시본의 방문자 응답(publicSpace의 허용 목록) 그대로, 3D · 조립은 버전 권한대로.
import { sql } from 'drizzle-orm';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { recordPageView } from '@api/lib/analytics-events';
import { recordView } from '@api/lib/stats';
import { story3dOn } from '@api/lib/creator-space';
import { publicStory, seriesNav } from '@api/lib/story';
import { buildCounts, showScenes } from '@api/lib/story-show';
import { bom, projectById } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';
import { liveCover } from '@api/lib/published-media';
import { projectPublic, SAMPLE_COPY_TAG } from '@api/lib/visibility';
import { mediaUrl } from '@api/lib/storage';
import { MEDIA_CONFIG, sampleCredit } from '@api/lib/media-config';
import { notFound, runInBackground } from '@api/request';
import type { LoadArgs } from '@api/wire';
import { MIN_STEPS } from './project';

type Next = { id: string; title: string; cover: string | null; series?: string };

/** 시리즈의 다음 작품, 없으면 작가의 다른 공개 작품 (이 작품 앞에 공개한 것부터, 끝이면 가장 새것) */
async function nextWork(viewerId: string | null, workId: string, ownerId: string, seriesId: string | undefined): Promise<Next | null> {
  const nav = (seriesId ? await seriesNav(viewerId, workId, ownerId, seriesId) : null) ?? await seriesNav(viewerId, workId, ownerId);
  if (nav?.next) return { id: nav.next.id, title: nav.next.title, cover: nav.next.cover, series: nav.series.id };
  const [r] = await db.execute(sql`select pr.id, pr.title, (select cm.storage_key from media cm where cm.id = ${liveCover()}) as cover
    from projects pr where pr.owner_id = ${ownerId} and pr.id <> ${workId} and ${projectPublic()}
    order by (coalesce(pr.published_at, pr.created_at) <= (select coalesce(x.published_at, x.created_at) from projects x where x.id = ${workId})) desc,
      coalesce(pr.published_at, pr.created_at) desc, pr.id limit 1`) as unknown as { id: string; title: string; cover: string | null }[];
  return r ? { id: r.id, title: r.title, cover: r.cover ? mediaUrl(r.cover) : null } : null;
}

export async function load({ params, sp }: LoadArgs) {
  if (!story3dOn()) notFound();
  const viewer = await getViewer();
  const viewerId = viewer?.id ?? null;
  const p = await projectById(viewerId, params.id!);
  if (!p) notFound(); // 볼 수 없는 작품은 작품 화면과 같은 응답
  runInBackground(recordView('project', p.id, p.owner.id, viewerId));
  if (p.status === 'published') runInBackground(recordPageView('work_view', { kind: 'project', id: p.id }, p.owner.id, viewerId, sp));
  const story = await publicStory(p.id, viewerId);
  const scenes = showScenes(story?.space, story?.files ?? {});
  // 3D: 장면이 있으면 장면이 고정한 버전으로만 (model이 없으면 캡처만 — 버전을 아예 보내지 않는다). 장면이 없으면 작품 화면의 3D 탭과 같은 조건
  const revisionId = scenes.length ? story!.space!.model?.revisionId : p.current?.id;
  const access = revisionId ? await revisionAccess(viewerId, revisionId) : null;
  const revision = revisionId ? p.revisions.find((r) => r.id === revisionId) : undefined;
  const live = !!(access && access.projectId === p.id && access.status === 'ready' && access.canView && (scenes.length || p.current?.capabilities?.view3d));
  // 조립: 설명서 탭과 같은 조건 (부품을 볼 수 있는 사람, 따라 만들 수 있는 작품, 단계가 둘 이상)
  const parts = live && access!.canParts && p.kind === 'buildable' ? await bom(revisionId!) : null;
  const build = parts && parts.steps.length >= MIN_STEPS ? { total: parts.total, steps: buildCounts(parts.steps, parts.total) } : null;
  const sample = p.tags.some((t) => t.startsWith(SAMPLE_COPY_TAG)) || (!!p.owner.handle && (MEDIA_CONFIG.sample.ownerHandles as readonly string[]).includes(p.owner.handle));
  return {
    work: {
      id: p.id, title: p.title, description: p.description, listed: p.listed,
      cover: p.cover?.url ?? p.media.find((m) => m.kind !== 'video')?.url ?? null, coverId: p.cover?.id ?? null,
      partCount: revision?.partCount ?? p.current?.partCount ?? null,
      license: p.permissions.license, credit: sample ? sampleCredit(p.title) : null,
    },
    author: { id: p.owner.id, handle: p.owner.handle, displayName: p.owner.displayName, avatarUrl: p.owner.avatarUrl, tone: p.owner.tone },
    scenes,
    model: live ? {
      revisionId: revisionId!, camera: revision?.camera ?? null, start: story?.space?.tour?.start ?? null,
      edges: p.showcase.edges,
    } : null,
    build,
    next: await nextWork(viewerId, p.id, p.owner.id, sp.series),
  };
}
