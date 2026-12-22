import { sql } from 'drizzle-orm';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { hiddenNotice } from '@api/lib/moderation';
import { recordPageView } from '@api/lib/analytics-events';
import { recordView } from '@api/lib/stats';
import { stepCount } from '@api/lib/part-labels';
import { pinsFor } from '@api/lib/pins';
import { threads } from '@api/lib/queries/comments';
import { profileByHandle } from '@api/lib/queries/creators';
import { postById } from '@api/lib/queries/posts';
import { galleryProjects } from '@api/lib/queries/projects';
import { postPublic } from '@api/lib/visibility';
import { revisionAccess } from '@api/lib/queries/revisions';
import { MIN_STEPS } from '@api/loaders/project';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const viewer = await getViewer();
  const p = await postById(viewer?.id ?? null, params.id!);
  if (!p) notFound();
  const [comments, modelThreads, access, author, more, project, hidden, , , pub] = await Promise.all([
    threads(viewer?.id ?? null, 'post', p.id),
    // 3D 댓글은 모델의 것 — 이 게시물이 보여 주는 프로젝트에 모인다
    p.project && p.revision ? threads(viewer?.id ?? null, 'project', p.project.id) : [],
    p.revision ? revisionAccess(viewer?.id ?? null, p.revision.id) : null,
    profileByHandle(viewer?.id ?? null, p.author.handle ?? `~${p.author.id}`),
    galleryProjects(viewer?.id ?? null, { ownerId: p.author.id, sort: 'recent' }, 4),
    p.project ? db.execute(sql`select tags, current_revision_id from projects where id = ${p.project.id}`).then((r) => (r as unknown as { tags: string[]; current_revision_id: string | null }[])[0] ?? null) : null,
    hiddenNotice('post', p.id, viewer?.id),
    recordView('post', p.id, p.author.id, viewer?.id ?? null),
    recordPageView('post_view', { kind: 'post', id: p.id }, p.author.id, viewer?.id ?? null, sp), // Analytics (S3) — 초안은 쓴 사람만 보고, 쓴 사람은 세지 않는다
    // 검색엔진: 누구에게나 공개된 글만 색인 (팔로워 · 비공개 · 초안 · 숨김은 noindex)
    db.execute(sql`select ${postPublic()} as ok from posts po where po.id = ${p.id}`).then((r) => !!(r as unknown as { ok: boolean }[])[0]?.ok),
  ]);
  // 3D 화면은 ?mode=3d로 열 때만. 사진이 없는 제작 기록도 글 화면으로 열고 (3D 모델 단추는 글 안에 있다), 3D 댓글은 3D 화면에서만 보인다
  const mode = sp.mode === '3d' && p.has3d && access?.canView ? '3d' as const : 'photos' as const;
  // 태그: 본문의 #태그, 없으면 연결된 프로젝트의 태그
  const bodyTags = [...new Set([...p.body.matchAll(/(?:^|\s)#([a-z0-9][a-z0-9-]{1,30})/gi)].map((m) => m[1]!.toLowerCase()))];
  const tags = bodyTags.length ? bodyTags : project?.tags ?? [];
  const stepsRev = project?.current_revision_id ?? p.revision?.id;
  return {
    p, comments, modelThreads, pins: p.revision ? pinsFor(modelThreads, p.revision.id) : [], access, mode, tags,
    // 이 모델 버전에 달린 3D 댓글 수 (글 아래에서 "3D 댓글 N개 → 3D로 보기")
    modelPins: p.revision ? modelThreads.filter((th) => th.annotation?.revisionId === p.revision!.id || th.replies.some((r) => r.annotation?.revisionId === p.revision!.id)).length : 0,
    signedIn: !!viewer, viewerId: viewer?.id ?? null, mine: viewer?.id === p.author.id, indexable: pub,
    // 핀을 해결할 수 있는 사람: 프로젝트 주인 (+ 댓글 작성자 본인)
    resolverId: access?.ownerId ?? p.author.id,
    author: author && { bio: author.bio, followers: author.followers, projects: author.projects, topCategory: author.topCategory },
    more: more.items.filter((x) => x.id !== p.project?.id).slice(0, 3),
    steps: stepsRev ? ((n) => (n >= MIN_STEPS ? n : 0))(await stepCount(stepsRev)) : 0, // 단계가 1개뿐이면 "1 step"을 보이지 않는다 (Instructions와 같은 기준)
    pin: sp.pin, pose: sp.pose,
    // 운영자가 숨긴 내 게시물: 주인에게만 사유 · 이의 제기 (13-04)
    hidden,
  };
}
