import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { studioProjects, studioWorkList, type WorkListItem } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export const PROJECT_TABS = ['all', 'draft', 'published', 'private', 'archived'] as const;
export const PROJECT_SORTS = ['edited', 'created', 'title', 'feedback'] as const;
/** 창작자 공간의 탭 (S01): 초안 = draft + private, 게시됨 = 수정 중 포함 */
export const WORK_TABS = ['all', 'draft', 'published', 'editing', 'archived'] as const;
type WorkTab = (typeof WORK_TABS)[number];
/** "이어서 작업" 카드 수 */
const RESUME = 3;

const inTab: Record<WorkTab, (w: WorkListItem) => boolean> = {
  all: () => true, draft: (w) => w.status === 'draft' || w.status === 'private', published: (w) => w.status === 'published',
  editing: (w) => w.changes > 0, archived: (w) => w.status === 'archived',
};

async function workList(userId: string, sp: LoadArgs['sp']) {
  const all = await studioWorkList(userId);
  // 'private'는 옛 탭 주소 — 초안에 들어 있다
  const tab: WorkTab = sp.status === 'private' ? 'draft' : WORK_TABS.find((t) => t === sp.status) ?? 'all';
  const sort = PROJECT_SORTS.find((s) => s === sp.sort) ?? 'edited';
  const q = (sp.q ?? '').trim().toLowerCase();
  const counts = Object.fromEntries(WORK_TABS.map((t) => [t, all.filter(inTab[t]).length])) as Record<WorkTab, number>;
  const byWork = [...all].sort((a, b) => b.last.at.localeCompare(a.last.at));
  const list = byWork.filter((w) => inTab[tab](w) && (!q || w.title.toLowerCase().includes(q) || w.category.toLowerCase().includes(q)));
  if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'feedback') list.sort((a, b) => b.open + b.review - (a.open + a.review));
  // 이어서 작업: 아직 게시하지 않은 것과 고치는 중인 것. 거르거나 찾는 중에는 보이지 않는다
  const resume = tab === 'all' && !q ? byWork.filter((w) => w.status !== 'archived' && (w.status !== 'published' || w.changes > 0)).slice(0, RESUME) : [];
  return { space: true as const, list, counts, tab, sort, q: sp.q ?? '', resume };
}

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/projects');
  if (creatorSpaceOn()) return workList(v.id, sp);
  const all = await studioProjects(v.id);
  const tab = PROJECT_TABS.find((t) => t === sp.status) ?? 'all';
  const sort = PROJECT_SORTS.find((s) => s === sp.sort) ?? 'edited';
  const q = (sp.q ?? '').trim().toLowerCase();
  const counts = Object.fromEntries(PROJECT_TABS.map((t) => [t, t === 'all' ? all.length : all.filter((p) => p.status === t).length])) as Record<(typeof PROJECT_TABS)[number], number>;
  const list = all.filter((p) => (tab === 'all' || p.status === tab) && (!q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)));
  if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'feedback') list.sort((a, b) => b.open + b.review - (a.open + a.review));
  return { space: false as const, list, counts, tab, sort, q: sp.q ?? '' };
}
