// "남에게 보이는가"를 정하는 단 한 곳 (S0 · S1). 프로젝트 · 게시물 · 댓글의 공개 규칙은 모두 여기서 나온다.
// 규칙: 프로젝트는 status = 'published'이고 운영자가 숨기지 않았고 주인이 정지되지 않았을 때 남에게 보인다.
// 공개 범위(projects.visibility, S1)는 공개 상태일 때만 뜻이 있다: public = 목록에도 나온다, unlisted(링크 공개) = 주소를 아는 사람만 연다,
// private = 주인만. 'published' · visibility 문자열을 다른 파일에서 직접 비교하지 않는다 — 규칙을 바꿀 곳은 이 파일이다.
//   projectPublished  = 공개 상태 자체 (공개본 사진 · 표지를 고르는 기준, 주인 화면의 "공개함" 판단)
//   projectListed     = 공개 상태이고 public (숨김 · 정지는 보지 않는다 — 게시물 카드에 프로젝트를 붙일지, 프로필에 고정할 수 있는지)
//   projectReachable  = 주소로 누구나 열 수 있는 것 (공개 상태 + public · unlisted + 숨김 · 정지 아님) — 프로젝트 화면 · 사진 · 모델 · 댓글 · 조립
//   projectPublic     = 목록에 나오는 것 (reachable + public) — 피드 · Explore · 검색 · 프로필 · 컬렉션 · 태그 · sitemap
//   projectVisible    = 이 사람이 주소로 열 수 있는가 (주인이거나 reachable, 차단되지 않음)
//   projectListedFor  = 이 사람에게 한 사람의 작품 목록으로 보이는가 (주인이거나 public, 차단되지 않음) — 프로필 · "이 사람의 다른 작품"
// TS 쪽은 이미 읽어 온 행에 쓰는 isPublishedStatus · isListedProject. 정지 · 차단은 DB를 봐야 알 수 있어서 SQL 조각만 안다
import { sql, type SQL } from 'drizzle-orm';

/** 이 상태가 공개 상태인가 (이미 읽어 온 행에 쓴다) */
export const isPublishedStatus = (status: string | null | undefined): boolean => status === 'published';

/** 공개 상태이고 목록에도 나오는 범위인가 (이미 읽어 온 행 — 검색엔진에 알려도 되는지) */
export const isListedProject = (status: string | null | undefined, visibility: string | null | undefined): boolean => isPublishedStatus(status) && visibility === 'public';

/** 프로젝트가 공개 상태 (projects 별칭 a). 숨김 · 정지는 보지 않는다 — 공개본 선택 · 주인 화면용 */
export const projectPublished = (a = 'pr'): SQL => sql`${sql.raw(a)}.status = 'published'`;
/** 공개 상태이고 목록에도 나오는 범위 (링크 공개 · private 아님). 숨김 · 정지는 보지 않는다 */
export const projectListed = (a = 'pr'): SQL => sql`(${projectPublished(a)} and ${sql.raw(a)}.visibility = 'public')`;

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
/** 주소를 아는 누구나 열 수 있는 프로젝트 (링크 공개 포함) — 화면 · 파일 · 모델 · 댓글 */
export const projectReachable = (a = 'pr') => sql`(${projectPublished(a)} and ${sql.raw(a)}.visibility <> 'private' and ${projectLive(a)})`;
/** 목록에 나오는 프로젝트 (링크 공개는 빠진다) — 피드 · Explore · 검색 · 프로필 · 컬렉션 · sitemap */
export const projectPublic = (a = 'pr') => sql`(${projectListed(a)} and ${projectLive(a)})`;

/** 이 사용자가 볼 수 있는 게시물인지 (posts 별칭 po). 숨긴 것 · 정지된 사람의 것은 주인만 본다 */
export const postVisible = (viewerId: string | null) => viewerId
  ? sql`(po.author_id = ${viewerId} or ((po.visibility = 'public' or (po.visibility = 'followers' and exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id))) and ${postLive()})) and not ${blockedBetween(viewerId, sql`po.author_id`)}`
  : postPublic();

/** 둘 중 한 사람이 다른 사람을 차단했으면 서로의 글이 보이지 않는다 */
export const blockedBetween = (viewerId: string, otherId: SQL) =>
  sql`exists (select 1 from blocks bl where (bl.blocker_id = ${viewerId} and bl.blocked_id = ${otherId}) or (bl.blocker_id = ${otherId} and bl.blocked_id = ${viewerId}))`;

/** 주소로 열 수 있는 프로젝트이거나 내 프로젝트 (projects 별칭 pr). 둘 중 한 사람이 차단했으면 주인 말고는 보이지 않는다 (02-06) */
export const projectVisible = (viewerId: string | null) => viewerId
  ? sql`(pr.owner_id = ${viewerId} or (${projectReachable()} and not ${blockedBetween(viewerId, sql`pr.owner_id`)}))`
  : projectReachable();

/** Media Lab에서 올린 모델 파일을 담는 숨은 작품의 origin (0058) */
export const MEDIA_LAB_ORIGIN = 'media_lab';
/**
 * Studio의 작품인가 (projects 별칭 a — drizzle 쿼리는 'projects'): Media Lab 업로드를 담는 숨은 작품(origin 'media_lab')은 빠진다.
 * 한 사람의 작품을 나열 · 세는 곳(Studio 목록 · 대시보드 · 포트폴리오 · 프로필의 내 초안 · 글에 붙일 작품 · 가져오기 대상 · Litor 목록 · 미디어 마법사)은 이것을 붙인다
 * (test/media-model-upload-listings.test.ts가 빠뜨린 곳을 찾는다). 남에게 보이는 목록(projectPublic 등)은 따로 볼 필요가 없다 — 숨은 작품은
 * 공개할 수 없다 (DB CHECK projects_media_lab_unpublished)
 */
export const studioWork = (a = 'pr'): SQL => sql`${sql.raw(a)}.origin is distinct from ${MEDIA_LAB_ORIGIN}`;

/** 샘플 모델을 내 것처럼 촬영하려고 만든 숨은 작품의 표시: tags에 `sample-copy:<샘플 작품 id>` 하나 (media-sample-copy). Photo Mode는 이 숨은 작품도 촬영 대상으로 본다 */
export const SAMPLE_COPY_TAG = 'sample-copy:';
/** 촬영할 수 있는 내 작품인가 (projects 별칭 a — origin이 null인 보통 작품, 또는 샘플 복사본). 다른 Media Lab 숨은 작품(올린 모델)은 아니다 */
export const shootable = (a = 'pr'): SQL => sql`(${sql.raw(a)}.origin is null or (${sql.raw(a)}.origin = ${MEDIA_LAB_ORIGIN} and exists (select 1 from unnest(${sql.raw(a)}.tags) sc where sc like ${SAMPLE_COPY_TAG + '%'})))`;

/** 한 사람의 작품 목록에 보이는 것 (projects 별칭 pr): 내 것은 다 (초안 · 링크 공개 포함, Media Lab 업로드는 빼고), 남의 것은 목록에 나오는 것만. 차단이면 주인 말고는 없다 */
export const projectListedFor = (viewerId: string | null) => viewerId
  ? sql`((pr.owner_id = ${viewerId} and ${studioWork()}) or (${projectPublic()} and not ${blockedBetween(viewerId, sql`pr.owner_id`)}))`
  : projectPublic();
