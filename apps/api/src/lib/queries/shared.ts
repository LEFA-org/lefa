import { sql, type SQL } from 'drizzle-orm';
import { foundingBadgeSql } from '../founding-badge';
import { mediaUrl } from '../storage';
import { toneFor, type CreatorRef, type MediaRef } from '../view';

// 자주 쓰는 SQL 조각. jsonb로 묶어서 한 번에 받아 오고, 여기서 화면 모양으로 바꾼다

/** 사용자 하나를 jsonb로 (alias.user_id 같은 컬럼을 넣는다). 공개 보류한 프로필의 사진은 파일이 닫혀 있으니(lib/media-access) 주소를 내지 않는다 — 기본 아바타가 보인다 */
export const creatorJson = (userIdCol: SQL) => sql`(select jsonb_build_object('id', p.user_id, 'handle', p.handle, 'displayName', p.display_name,
  'avatarKey', (select storage_key from media where id = p.avatar_media_id and not p.public_hold), 'founding', ${foundingBadgeSql(sql`p.user_id`)}) from profiles p where p.user_id = ${userIdCol})`;

export const mediaJson = (mediaIdCol: SQL) => sql`(select jsonb_build_object('id', m.id, 'key', m.storage_key, 'width', m.width, 'height', m.height, 'kind', m.kind, 'credit', m.credit, 'durationS', m.duration_s,
  'posterKey', (select mp.storage_key from media mp where mp.id = m.poster_media_id)) from media m where m.id = ${mediaIdCol})`;

type RawCreator = { id: string; handle: string | null; displayName: string; avatarKey: string | null; founding?: boolean };
type RawMedia = { id: string; key: string; width: number | null; height: number | null; kind: string; credit: string | null; durationS?: number | null; posterKey?: string | null };

export function toCreator(r: RawCreator): CreatorRef {
  return { id: r.id, handle: r.handle, displayName: r.displayName, avatarUrl: r.avatarKey ? mediaUrl(r.avatarKey) : null, tone: toneFor(r.id), ...(r.founding ? { founding: true } : {}) };
}

export function toMedia(r: RawMedia | null | undefined): MediaRef | null {
  return r ? { id: r.id, url: mediaUrl(r.key), width: r.width, height: r.height, kind: r.kind, credit: r.credit, durationS: r.durationS ?? null, ...(r.posterKey ? { poster: mediaUrl(r.posterKey) } : {}) } : null;
}

// 공개 판단은 lib/visibility 한 곳 — 기존 import가 그대로 되도록 다시 내보낸다
export { suspended, postLive, projectLive, commentLive, postPublic, projectPublic, projectReachable, postVisible, blockedBetween, projectVisible, projectListedFor } from '../visibility';

/**
 * 남에게 Buildable로 보이는 프로젝트 (04-03, projects 별칭): 주인이 Buildable을 골랐고, 현재 버전이 부품 목록이 있는 3D 모델이고,
 * 따라 할 방법(공개된 설명서 PDF 또는 모델 안 조립 단계)이 있다. 하나라도 없으면 Showcase로 보인다
 */
export const buildableReady = (a = 'pr') => sql`(${sql.raw(a)}.kind = 'buildable' and exists (select 1 from revisions brv where brv.id = ${sql.raw(a)}.current_revision_id
  and brv.status = 'ready' and coalesce(brv.part_count, 0) > 0
  and (exists (select 1 from instruction_pdfs bip where bip.project_id = ${sql.raw(a)}.id and bip.revision_id = brv.id and bip.published_media_id is not null and bip.retired_at is null) or coalesce((brv.capabilities->>'steps')::boolean, false))))`;
