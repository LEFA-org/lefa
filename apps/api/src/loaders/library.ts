import { requireViewer } from '@api/lib/auth';
import { catalog } from '@api/lib/parts/catalog';
import { colorChoices } from '@api/lib/parts/colors-list';
import { canBuild, myParts, wantedListsOf } from '@api/lib/queries/parts';
import { savedPosts } from '@api/lib/queries/posts';
import { galleryProjects } from '@api/lib/queries/projects';
import type { LoadArgs } from '@api/wire';

const TABS = ['projects', 'posts', 'parts', 'wanted'] as const;

// 고른 탭의 데이터만 읽는다
export async function load({ sp }: LoadArgs) {
  const viewer = await requireViewer('/library');
  const userId = viewer.id;
  const tab = TABS.find((t) => t === sp.tab) ?? 'projects';
  if (tab === 'projects') return { tab, userId, projects: (await galleryProjects(userId, { savedBy: userId }, 100)).items };
  if (tab === 'posts') return { tab, userId, posts: await savedPosts(userId) };
  if (tab === 'parts') {
    const [inv, build, cat] = await Promise.all([myParts(userId), canBuild(userId), catalog()]);
    return { tab, userId, inv, build, colors: colorChoices(cat) };
  }
  return { tab, userId, lists: await wantedListsOf(userId) };
}
