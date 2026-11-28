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

/** 이 사용자가 볼 수 있는 게시물인지 (posts 별칭 po) */
export const postVisible = (viewerId: string | null) => viewerId
  ? sql`(po.visibility = 'public' or po.author_id = ${viewerId} or (po.visibility = 'followers' and exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id))) and not ${blockedBetween(viewerId, sql`po.author_id`)}`
  : sql`po.visibility = 'public'`;

/** 둘 중 한 사람이 다른 사람을 차단했으면 서로의 글이 보이지 않는다 */
export const blockedBetween = (viewerId: string, otherId: SQL) =>
  sql`exists (select 1 from blocks bl where (bl.blocker_id = ${viewerId} and bl.blocked_id = ${otherId}) or (bl.blocker_id = ${otherId} and bl.blocked_id = ${viewerId}))`;

/** 공개된 프로젝트이거나 내 프로젝트 (projects 별칭 pr) */
export const projectVisible = (viewerId: string | null) => viewerId ? sql`(pr.status = 'published' or pr.owner_id = ${viewerId})` : sql`pr.status = 'published'`;
