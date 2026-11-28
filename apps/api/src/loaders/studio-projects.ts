import { requireViewer } from '@api/lib/auth';
import { studioProjects } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export const PROJECT_TABS = ['all', 'draft', 'published', 'private', 'archived'] as const;
export const PROJECT_SORTS = ['edited', 'created', 'title', 'feedback'] as const;

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/projects');
  const all = await studioProjects(v.id);
  const tab = PROJECT_TABS.find((t) => t === sp.status) ?? 'all';
  const sort = PROJECT_SORTS.find((s) => s === sp.sort) ?? 'edited';
  const q = (sp.q ?? '').trim().toLowerCase();
  const counts = Object.fromEntries(PROJECT_TABS.map((t) => [t, t === 'all' ? all.length : all.filter((p) => p.status === t).length])) as Record<(typeof PROJECT_TABS)[number], number>;
  const list = all.filter((p) => (tab === 'all' || p.status === tab) && (!q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)));
  if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'feedback') list.sort((a, b) => b.open + b.review - (a.open + a.review));
  return { list, counts, tab, sort, q: sp.q ?? '' };
}
