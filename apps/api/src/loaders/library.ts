import { projectReachable } from '@api/lib/queries/shared';
import { sql } from 'drizzle-orm';
import { requireViewer } from '@api/lib/auth';
import { collectionOrderOf, collectionsOf } from '@api/lib/collections';
import { byOrder } from '@api/lib/order';
import { db } from '@api/lib/db';
import { catalog } from '@api/lib/parts/catalog';
import { colorChoices } from '@api/lib/parts/colors-list';
import { canBuild, myParts, wantedListsOf } from '@api/lib/queries/parts';
import { savedPosts } from '@api/lib/queries/posts';
import { galleryProjects } from '@api/lib/queries/projects';
import type { LoadArgs } from '@api/wire';

const TABS = ['projects', 'posts', 'parts', 'wanted'] as const;
export type LibrarySort = 'saved' | 'updated' | 'title';

/** 탭 옆 숫자 */
async function counts(userId: string) {
  const [c] = await db.execute(sql`select
    (select count(*) from saves s join projects pr on pr.id = s.target_id where s.user_id = ${userId} and s.target_kind = 'project' and ${projectReachable()})::int as projects,
    (select count(*) from saves s join posts po on po.id = s.target_id where s.user_id = ${userId} and s.target_kind = 'post')::int as posts,
    (select count(*) from (select distinct part, color from inventory_items where user_id = ${userId}) k)::int as parts,
    (select count(*) from wanted_lists where owner_id = ${userId})::int as wanted`) as unknown as { projects: number; posts: number; parts: number; wanted: number }[];
  return c!;
}

// 고른 탭의 데이터만 읽는다. 저장한 프로젝트는 많지 않아 거르기 · 정렬은 여기서 한다
export async function load({ sp }: LoadArgs) {
  const viewer = await requireViewer('/library');
  const userId = viewer.id;
  const tab = TABS.find((t) => t === sp.tab) ?? 'projects';
  const n = await counts(userId);
  if (tab === 'projects') {
    const all = (await galleryProjects(userId, { savedBy: userId }, 200)).items;
    const sort: LibrarySort = sp.sort === 'updated' || sp.sort === 'title' ? sp.sort : 'saved';
    const items = all.filter((p) => (!sp.category || p.category === sp.category) && (sp['3d'] !== '1' || p.has3d) && (sp.buildable !== '1' || p.kind === 'buildable'));
    if (sort === 'updated') items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (sort === 'title') items.sort((a, b) => a.title.localeCompare(b.title));
    const categories = [...new Set(all.map((p) => p.category).filter(Boolean))].sort();
    return { tab, userId, counts: n, projects: items, categories, sort, filtered: items.length !== all.length, collections: byOrder(await collectionsOf(userId, { viewerId: userId }), await collectionOrderOf(userId)) };
  }
  if (tab === 'posts') return { tab, userId, counts: n, posts: await savedPosts(userId) };
  if (tab === 'parts') {
    const [inv, build, cat] = await Promise.all([myParts(userId), canBuild(userId), catalog()]);
    return { tab, userId, counts: n, inv, build, colors: colorChoices(cat) };
  }
  return { tab, userId, counts: n, lists: await wantedListsOf(userId) };
}
