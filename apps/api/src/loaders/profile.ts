import { eq, sql } from 'drizzle-orm';
import { profiles, type ProfileLink } from '@lefa/db';
import { recordPageView } from '@api/lib/analytics-events';
import { getViewer } from '@api/lib/auth';
import { collectionsOf } from '@api/lib/collections';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { resolveGallery } from '@api/lib/portfolio-content';
import { firstDraft, galleryBase, portfolioRow } from '@api/lib/portfolio-gallery';
import { byOrder } from '@api/lib/order';
import { db } from '@api/lib/db';
import { profileLinksFrom } from '@api/lib/link-policy';
import { PROFILE } from '@api/lib/profile-config';
import { approvedOnly, creatorPublication, held, isBlocked, liveCreator } from '@api/lib/publication';
import { profileByHandle } from '@api/lib/queries/creators';
import { postsByAuthor } from '@api/lib/queries/posts';
import { categories, galleryProjects, latestCover, projectCardsByIds } from '@api/lib/queries/projects';
import { projectPublic, studioWork } from '@api/lib/visibility';
import { notFound, runInBackground } from '@api/request';
import type { LoadArgs } from '@api/wire';

export type ApprovedProfile = { publicCreator: Awaited<ReturnType<typeof creatorPublication>> };

// /u/:handle 과 /@handle (:at) 둘 다 여기로. ~id 는 profileByHandle이 받는다
// C02: 머리 배경(없으면 최근 프로젝트 표지) · 고정한 프로젝트 · 탭 개수 · 프로젝트 거르기(분류 · Buildable · 3D · 정렬)
export async function load({ params, sp }: LoadArgs) {
  const handle = params.handle ?? (params.at?.startsWith('@') ? params.at.slice(1) : notFound());
  const viewer = await getViewer(); const vid = viewer?.id ?? null;
  const found = await profileByHandle(vid, handle);
  // 승인 전시관 (CBT · OBT): CBT · 닫힘의 비참여자 · CBT의 main, 그리고 공개 보류한 전시관을 남이 볼 때는 승인본만
  const live = () => (found ? liveCreator(found.id) : Promise.resolve(null));
  const approved = await approvedOnly(viewer, live, `/@${encodeURIComponent(found?.handle ?? handle)}`, sp)
    ?? (found && !found.isMe && await held(found.id) ? await live() ?? notFound() : null);
  if (approved) {
    if (await isBlocked(vid, approved.ownerId)) notFound();
    // load의 타입은 보통 응답 하나로 둔다. 승인본은 route가 먼저 가른다
    return { publicCreator: await creatorPublication(approved) } as ApprovedProfile as never;
  }
  // 전시관 (CREATOR_SPACE_ENABLED): 게시한 것이 있을 때만 새 구성. 주인은 ?preview=draft로 게시 전 초안을 본다
  const row = found && creatorSpaceOn() ? await portfolioRow(found.id) : null;
  // 게시한 전시관을 보는 사람에게 이름 · 소개 · 링크는 게시할 때의 것. 다만 지운 링크는 다시 게시하기 전에도 바로 빠진다 (더한 것 · 고친 것은 게시해야 반영)
  const preview = sp.preview === 'draft' && !!found?.isMe;
  const frozen = preview ? undefined : row?.published?.frozen;
  const p = found && frozen ? { ...found, displayName: frozen.name, bio: frozen.bio, links: stillOn(profileLinksFrom(frozen.links, true), found.links) } : found;
  // 나를 차단한 사람의 프로필은 없는 것처럼, 내가 차단한 사람은 머리만 보이고 작품 · 글은 숨긴다 (02-06)
  if (!p || p.blocksMe) notFound();
  runInBackground(recordPageView('profile_view', { kind: 'profile', id: p.id }, p.id, vid, sp)); // Analytics (S3): 기다리지 않는다 (Workers: 응답 뒤 waitUntil)
  if (p.blockedByMe) return { gallery: null, p, tab: 'projects' as const, projects: null, posts: null, featured: [], banner: p.cover, cats: null, viewerId: vid, collections: [], blocked: true, draftCount: null };
  const tab = sp.tab === 'posts' ? 'posts' as const : 'projects' as const;
  const sort = (['recommended', 'popular'] as const).find((s) => s === sp.sort) ?? 'recent';
  // Studio › Portfolio의 작품 · 컬렉션 순서 (기본 정렬일 때만 작품 순서를 쓴다)
  const [o] = await db.select({ worksSort: profiles.worksSort, worksOrder: profiles.worksOrder, collectionOrder: profiles.collectionOrder }).from(profiles).where(eq(profiles.userId, p.id));
  const order = o?.worksSort === 'custom' && !sp.sort ? o.worksOrder : undefined;
  const gallery = creatorSpaceOn() ? await galleryOf(p, row, preview, order) : null;
  // 내 프로필의 머리 숫자(Works)는 공개한 것만 센다. 아래 목록에는 주인에게만 초안 · 링크 공개 · 비공개도 보이니, 그 수를 따로 알린다 (남에게는 null)
  const [projects, posts, featured, cover, cats, collections, draftCount] = await Promise.all([
    tab === 'projects' && !gallery ? galleryProjects(vid, { ownerId: p.id, sort, category: sp.category, has3d: sp['3d'] === '1', buildable: sp.buildable === '1', order }, 60) : null,
    tab === 'posts' ? postsByAuthor(vid, p.id) : null,
    projectCardsByIds(vid, p.featuredIds.slice(0, 3)),
    p.cover ? null : latestCover(p.id),
    tab === 'projects' ? categories() : null,
    // 공개 컬렉션 (03-10) — 내 프로필이면 비공개도
    collectionsOf(p.id, { viewerId: vid }),
    p.isMe ? hiddenWorks(p.id) : null,
  ]);
  // 공개한 작품이 몇 개 안 되면 Featured는 아래 Works와 같은 카드를 되풀이할 뿐이라 숨긴다 (기준은 profile-config)
  const shownFeatured = p.projects > PROFILE.hideFeaturedAtMostWorks ? featured : [];
  return { gallery, p, tab, projects, posts, featured: shownFeatured, banner: p.cover ?? cover, cats, viewerId: vid, collections: byOrder(collections, o?.collectionOrder ?? []).filter((c) => c.count > 0 || vid === p.id), blocked: false, draftCount };
}

/** 게시본의 링크 중 지금 계정에도 있는 주소만 */
const stillOn = (published: ProfileLink[], now: ProfileLink[]) => { const urls = new Set(now.map((l) => l.url)); return published.filter((l) => urls.has(l.url)); };

async function galleryOf(p: { id: string; featuredIds: string[] }, row: Awaited<ReturnType<typeof portfolioRow>>, preview: boolean, order: string[] | undefined) {
  const content = preview ? row?.draft ?? firstDraft(p.featuredIds) : row?.published;
  if (!content) return null;
  // 방문자에게는 게시한 내용을 지금 공개된 것으로 풀어서만 보낸다 (고른 id · 초안은 보내지 않는다)
  return { ...resolveGallery(await galleryBase(p.id, order, preview ? undefined : row?.published?.frozen), content), preview };
}

/** 내 작품 중 공개 목록에 없는 것 (초안 · 링크 공개 · 비공개 · 가려진 것). 프로필 목록이 주인에게 보여 주는 것에서 공개한 것을 뺀 수 */
async function hiddenWorks(ownerId: string): Promise<number> {
  const [r] = await db.execute(sql`select count(*)::int as n from projects pr where pr.owner_id = ${ownerId} and ${studioWork()} and not ${projectPublic()}`) as unknown as { n: number }[];
  return r?.n ?? 0;
}
