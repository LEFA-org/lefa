// /files/media/* 를 누가 볼 수 있는지 — 그 파일이 쓰인 곳을 보고 정한다
//   공개 보류(public_hold)인 프로필의 사진 · 커버 · 시리즈 표지 · 전시 현장 사진은 올린 사람만
//   공개: 프로필 사진 · 공개된 프로젝트(링크 공개 포함 — 주소를 아는 사람이 보는 화면의 사진이다)의 공개본(사진 · 표지 — 공개 안 된 변경은 아니다). 공개 게시물 → 누구나 (짧게 캐시)
//   설명서 PDF는 여기서 공개하지 않는다 — /api/projects/:id/instructions가 버전을 확인하고 내준다 (10-06). 여기서는 올린 사람만
//   공개된 버전의 단계 이미지(10-04)도 같다
//   동영상의 포스터 이미지 → 그 동영상과 같게
//   게시한 스토리의 사진 (0076, CREATOR_SPACE_ENABLED) → 작품을 볼 수 있으면 누구나. 초안에만 있는 사진은 이 때문에 열리지 않는다
//   게시한 웹 투어의 사진 사본 (0073) → 작품을 볼 수 있으면 누구나. 원본 사진은 이 때문에 열리지 않는다
//   팔로워 게시물 → 팔로워만, 그 밖(초안 · 비공개 · Import 임시 파일) → 올린 사람만  (캐시하지 않는다). 창작자 피드백의 스크린샷 → 올린 사람과 운영자
import { sql } from 'drizzle-orm';
import { creatorSpaceOn } from './creator-space';
import { db } from './db';
import { today } from './exhibitions';
import { mediaV2On } from './media-v2';
import { postLive, postPublic, projectReachable, suspended } from './queries/shared';
import { profileHeld } from './visibility';

export type MediaAccess = 'public' | 'private' | null;

export async function mediaAccess(viewerId: string | null, key: string): Promise<MediaAccess> {
  // Import 임시 파일: media/imports/<작업>/… — 가져오기를 한 사람만
  const imp = /^media\/imports\/([0-9a-f-]{36})\//.exec(key);
  if (imp) {
    if (!viewerId) return null;
    const [j] = await db.execute(sql`select 1 from import_jobs where id = ${imp[1]} and user_id = ${viewerId}`) as unknown as unknown[];
    return j ? 'private' : null;
  }
  const [r] = await db.execute(sql`
    select m.owner_id,
      exists (select 1 from profiles pf where (pf.avatar_media_id = m.id or pf.cover_media_id = m.id) and not pf.public_hold)
      or exists (select 1 from projects pr where ${projectReachable()} and pr.published_cover_media_id = m.id)
      or exists (select 1 from project_media_published pm join projects pr on pr.id = pm.project_id where pm.media_id = m.id and ${projectReachable()})
      or exists (select 1 from revision_step_images si join revisions rv on rv.id = si.revision_id join projects pr on pr.id = rv.project_id where si.media_id = m.id and rv.published_at is not null and ${projectReachable()})
      or exists (select 1 from build_record_media bm join build_records br on br.id = bm.record_id join projects pr on pr.id = br.project_id
        where bm.media_id = m.id and br.is_public and br.hidden_at is null and not ${suspended(sql`br.user_id`)} and ${projectReachable()})
      or exists (select 1 from post_media pom join posts po on po.id = pom.post_id where pom.media_id = m.id and ${postPublic()})
      ${mediaV2On() ? sql`or exists (select 1 from web_tours wt join projects pr on pr.id = wt.work_id where wt.status = 'published' and m.id = any(wt.media_ids) and ${projectReachable()})` : sql``}
      ${creatorSpaceOn() ? sql`or exists (select 1 from work_stories ws join projects pr on pr.id = ws.work_id where ws.published is not null and m.id = any(ws.published_media_ids) and ${projectReachable()})` : sql``}
      -- 시리즈 표지 · 전시 현장 사진 (0076): 그 시리즈 · 전시 화면을 남이 볼 수 있을 때만 (lib/series · lib/exhibitions)
      ${creatorSpaceOn() ? sql`or exists (select 1 from series s where s.cover_media_id = m.id and s.owner_id = m.owner_id and s.visibility <> 'private' and not ${suspended(sql`s.owner_id`)} and not ${profileHeld(sql`s.owner_id`)})
      -- 게시한 전시관이 얼려 둔 시리즈 표지 (lib/portfolio-gallery): 표지를 바꾼 뒤에도 다시 게시할 때까지 보인다
      or exists (select 1 from portfolios po cross join lateral jsonb_array_elements(po.published->'frozen'->'series') f join series s on s.id::text = f.value->>'id' and s.owner_id = po.user_id
        where po.user_id = m.owner_id and f.value->>'cover' = m.id::text and s.visibility = 'public' and not ${suspended(sql`po.user_id`)} and not ${profileHeld(sql`po.user_id`)})
      or exists (select 1 from exhibitions e where m.id = any(e.photo_media_ids) and e.owner_id = m.owner_id and e.mode = 'page' and e.visibility <> 'private' and not ${suspended(sql`e.owner_id`)} and not ${profileHeld(sql`e.owner_id`)}
        and not (e.ended_behavior = 'notice' and e.ends_on is not null and e.ends_on < ${today()}))` : sql``} as public,
      ${viewerId ? sql`exists (select 1 from post_media pom join posts po on po.id = pom.post_id join follows f on f.followee_id = po.author_id and f.follower_id = ${viewerId}
        where pom.media_id = m.id and po.visibility = 'followers' and ${postLive()})` : sql`false`} as follower,
      (select v.storage_key from media v where v.poster_media_id = m.id limit 1) as video_key
    from media m where m.storage_key = ${key} limit 1`) as unknown as { owner_id: string; public: boolean; follower: boolean; video_key: string | null }[];
  if (!r) return null;
  if (r.public) return 'public';
  // 동영상의 포스터(0052)는 그 동영상을 볼 수 있는 사람에게
  if (r.video_key) { const via = await mediaAccess(viewerId, r.video_key); if (via) return via; }
  if (r.follower || (viewerId && r.owner_id === viewerId)) return 'private';
  // 창작자 피드백의 스크린샷 (S2 · FND-05): 올린 사람과 운영자만
  if (viewerId) {
    const [s] = await db.execute(sql`select 1 from creator_feedback cf join media m on m.id = cf.screenshot_media_id join users u on u.id = ${viewerId} and u.role = 'staff' where m.storage_key = ${key} limit 1`) as unknown as unknown[];
    if (s) return 'private';
  }
  return null;
}
