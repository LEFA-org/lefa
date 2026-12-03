// "남에게 보이는가"를 정하는 단 한 곳 (S0). 프로젝트 · 게시물 · 댓글의 공개 규칙은 모두 여기서 나온다.
// 지금의 규칙: 프로젝트는 status = 'published'이고 운영자가 숨기지 않았고 주인이 정지되지 않았을 때 누구에게나 보인다.
// 나중에 링크 공개(unlisted)를 넣을 때 바꿀 곳은 이 파일이다 — 'published' 문자열을 다른 파일에서 직접 비교하지 않는다.
//   projectPublished  = 공개 상태 자체 (공개본 사진 · 표지를 보여 주는 기준, 주인 화면의 "공개함" 판단)
//   projectPublic     = 목록 · 검색 · 프로필 · 파일처럼 누구에게나 내놓는 곳 (공개 상태 + 숨김 · 정지 아님)
//   projectVisible    = 이 사람이 볼 수 있는가 (주인이거나 public, 차단되지 않음)
// TS 쪽은 이미 읽어 온 행에 쓰는 isPublishedStatus. 정지 · 차단은 DB를 봐야 알 수 있어서 SQL 조각만 안다
import { sql, type SQL } from 'drizzle-orm';

/** 이 상태가 공개 상태인가 (이미 읽어 온 행에 쓴다) */
export const isPublishedStatus = (status: string | null | undefined): boolean => status === 'published';

/** 프로젝트가 공개 상태 (projects 별칭 a). 숨김 · 정지는 보지 않는다 — 공개본 선택 · 주인 화면용 */
export const projectPublished = (a = 'pr'): SQL => sql`${sql.raw(a)}.status = 'published'`;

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
export const projectPublic = (a = 'pr') => sql`${projectPublished(a)} and ${projectLive(a)}`;

/** 이 사용자가 볼 수 있는 게시물인지 (posts 별칭 po). 숨긴 것 · 정지된 사람의 것은 주인만 본다 */
export const postVisible = (viewerId: string | null) => viewerId
  ? sql`(po.author_id = ${viewerId} or ((po.visibility = 'public' or (po.visibility = 'followers' and exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id))) and ${postLive()})) and not ${blockedBetween(viewerId, sql`po.author_id`)}`
  : postPublic();

/** 둘 중 한 사람이 다른 사람을 차단했으면 서로의 글이 보이지 않는다 */
export const blockedBetween = (viewerId: string, otherId: SQL) =>
  sql`exists (select 1 from blocks bl where (bl.blocker_id = ${viewerId} and bl.blocked_id = ${otherId}) or (bl.blocker_id = ${otherId} and bl.blocked_id = ${viewerId}))`;

/** 공개된 프로젝트이거나 내 프로젝트 (projects 별칭 pr). 둘 중 한 사람이 차단했으면 주인 말고는 보이지 않는다 (02-06) */
export const projectVisible = (viewerId: string | null) => viewerId
  ? sql`(pr.owner_id = ${viewerId} or (${projectPublic()} and not ${blockedBetween(viewerId, sql`pr.owner_id`)}))`
  : projectPublic();
