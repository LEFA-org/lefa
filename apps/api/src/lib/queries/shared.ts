import { sql, type SQL } from 'drizzle-orm';
import { mediaUrl } from '../storage';
import { toneFor, type CreatorRef, type MediaRef } from '../view';

// 자주 쓰는 SQL 조각. jsonb로 묶어서 한 번에 받아 오고, 여기서 화면 모양으로 바꾼다

/** 사용자 하나를 jsonb로 (alias.user_id 같은 컬럼을 넣는다) */
export const creatorJson = (userIdCol: SQL) => sql`(select jsonb_build_object('id', p.user_id, 'handle', p.handle, 'displayName', p.display_name,
  'avatarKey', (select storage_key from media where id = p.avatar_media_id)) from profiles p where p.user_id = ${userIdCol})`;

export const mediaJson = (mediaIdCol: SQL) => sql`(select jsonb_build_object('id', m.id, 'key', m.storage_key, 'width', m.width, 'height', m.height, 'kind', m.kind, 'credit', m.credit, 'durationS', m.duration_s) from media m where m.id = ${mediaIdCol})`;

type RawCreator = { id: string; handle: string | null; displayName: string; avatarKey: string | null };
type RawMedia = { id: string; key: string; width: number | null; height: number | null; kind: string; credit: string | null; durationS?: number | null };

export function toCreator(r: RawCreator): CreatorRef {
  return { id: r.id, handle: r.handle, displayName: r.displayName, avatarUrl: r.avatarKey ? mediaUrl(r.avatarKey) : null, tone: toneFor(r.id) };
}

export function toMedia(r: RawMedia | null | undefined): MediaRef | null {
  return r ? { id: r.id, url: mediaUrl(r.key), width: r.width, height: r.height, kind: r.kind, credit: r.credit, durationS: r.durationS ?? null } : null;
}

/** 정지된 계정 (13-04) — 정지된 동안 그 사람이 공개한 것은 남에게 보이지 않는다 */
export const suspended = (userId: SQL) => sql`exists (select 1 from users su where su.id = ${userId} and su.suspended_until > now())`;
/** 운영자가 숨기지 않았고 작성자가 정지되지 않은 것 — 주인이 아닌 사람에게 보여도 되는지 (13-04) */
export const postLive = (a = 'po') => sql`${sql.raw(a)}.hidden_at is null and not ${suspended(sql.raw(`${a}.author_id`))}`;
export const projectLive = (a = 'pr') => sql`${sql.raw(a)}.hidden_at is null and not ${suspended(sql.raw(`${a}.owner_id`))}`;
/** 남에게 보여도 되는 댓글 (별칭 c): 숨긴 것 · 정지된 사람의 것은 쓴 사람만 본다 (13-04) */
export const commentLive = (viewerId: string | null) => viewerId
  ? sql`(c.author_id = ${viewerId} or (c.hidden_at is null and not ${suspended(sql`c.author_id`)}))`
  : sql`(c.hidden_at is null and not ${suspended(sql`c.author_id`)})`;
/** 누구에게나 보이는 게시물 · 프로젝트 (주인 여부와 상관없이 — 집계 · 파일 공개 판단) */
export const postPublic = (a = 'po') => sql`${sql.raw(a)}.visibility = 'public' and ${postLive(a)}`;
export const projectPublic = (a = 'pr') => sql`${sql.raw(a)}.status = 'published' and ${projectLive(a)}`;

/** 이 사용자가 볼 수 있는 게시물인지 (posts 별칭 po). 숨긴 것 · 정지된 사람의 것은 주인만 본다 */
export const postVisible = (viewerId: string | null) => viewerId
  ? sql`(po.author_id = ${viewerId} or ((po.visibility = 'public' or (po.visibility = 'followers' and exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id))) and ${postLive()})) and not ${blockedBetween(viewerId, sql`po.author_id`)}`
  : postPublic();

/** 둘 중 한 사람이 다른 사람을 차단했으면 서로의 글이 보이지 않는다 */
export const blockedBetween = (viewerId: string, otherId: SQL) =>
  sql`exists (select 1 from blocks bl where (bl.blocker_id = ${viewerId} and bl.blocked_id = ${otherId}) or (bl.blocker_id = ${otherId} and bl.blocked_id = ${viewerId}))`;

/**
 * 남에게 Buildable로 보이는 프로젝트 (04-03, projects 별칭): 주인이 Buildable을 골랐고, 현재 버전이 부품 목록이 있는 3D 모델이고,
 * 따라 할 방법(공개된 설명서 PDF 또는 모델 안 조립 단계)이 있다. 하나라도 없으면 Showcase로 보인다
 */
export const buildableReady = (a = 'pr') => sql`(${sql.raw(a)}.kind = 'buildable' and exists (select 1 from revisions brv where brv.id = ${sql.raw(a)}.current_revision_id
  and brv.status = 'ready' and coalesce(brv.part_count, 0) > 0
  and (exists (select 1 from instruction_pdfs bip where bip.project_id = ${sql.raw(a)}.id and bip.revision_id = brv.id and bip.published_media_id is not null and bip.retired_at is null) or coalesce((brv.capabilities->>'steps')::boolean, false))))`;

/** 공개된 프로젝트이거나 내 프로젝트 (projects 별칭 pr). 둘 중 한 사람이 차단했으면 주인 말고는 보이지 않는다 (02-06) */
export const projectVisible = (viewerId: string | null) => viewerId
  ? sql`(pr.owner_id = ${viewerId} or (${projectPublic()} and not ${blockedBetween(viewerId, sql`pr.owner_id`)}))`
  : projectPublic();
