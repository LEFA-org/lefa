import { eq, inArray, sql } from 'drizzle-orm';
import { media, profiles } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { collectionsOf } from '@api/lib/collections';
import { db } from '@api/lib/db';
import { profileLinksFrom } from '@api/lib/link-policy';
import { byOrder } from '@api/lib/order';
import { latestCover } from '@api/lib/queries/projects';
import { mediaUrl } from '@api/lib/storage';
import { projectListed, projectPublished } from '@api/lib/visibility';
import { toneFor } from '@api/lib/view';

/** 대표 작품 고르기 (PF02)에 보이는 상태: 목록에 공개한 것만 고를 수 있다 */
export type WorkState = 'public' | 'draft' | 'unlisted' | 'private';

// Studio › Portfolio (PF01 · PF02): 프로필 · 배너 · 링크 · 대표 작품 · 작품 순서 · 컬렉션 순서를 한 화면에서 (저장은 actions/settings의 saveProfile)
export async function load() {
  const v = await requireViewer('/studio/portfolio');
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, v.id));
  const ids = [p!.avatarMediaId, p!.coverMediaId].filter((x): x is string => !!x);
  const keys = new Map(ids.length ? (await db.select({ id: media.id, key: media.storageKey }).from(media).where(inArray(media.id, ids))).map((m) => [m.id, mediaUrl(m.key)]) : []);
  const img = (id: string | null) => (id ? keys.get(id) ?? null : null);
  // 내 작품 전부 (보관한 것 빼고). 고를 수 있는 것 · 순서에 넣는 것은 목록에 공개한 것(listed)만
  const rows = await db.execute(sql`select pr.id, pr.title, pr.category, pr.status, pr.visibility, ${projectListed()} as listed, ${projectPublished()} as published,
      (select m.storage_key from media m where m.id = coalesce(pr.published_cover_media_id, pr.cover_media_id)) as cover
    from projects pr where pr.owner_id = ${v.id} and pr.status <> 'archived' order by coalesce(pr.published_at, pr.updated_at) desc limit 200`) as unknown as { id: string; title: string; category: string; status: string; visibility: string; listed: boolean; published: boolean; cover: string | null }[];
  const works = rows.map((r) => ({
    id: r.id, title: r.title, category: r.category, coverUrl: r.cover ? mediaUrl(r.cover) : null,
    state: (r.listed ? 'public' : !r.published ? 'draft' : r.visibility === 'unlisted' ? 'unlisted' : 'private') as WorkState,
  }));
  const banner = img(p!.coverMediaId) ?? (await latestCover(v.id))?.url ?? null;
  const collections = byOrder(await collectionsOf(v.id, { viewerId: v.id }), p!.collectionOrder);
  return {
    me: { id: v.id, tone: toneFor(v.id) },
    profile: {
      displayName: p!.displayName, handle: p!.handle, bio: p!.bio, location: p!.location, country: p!.country, links: profileLinksFrom(p!.links),
      avatarUrl: img(p!.avatarMediaId), coverUrl: img(p!.coverMediaId), banner,
      featured: p!.featuredProjectIds.filter((id) => works.some((w) => w.id === id && w.state === 'public')),
      worksSort: p!.worksSort, worksOrder: p!.worksOrder,
    },
    works, collections,
  };
}
