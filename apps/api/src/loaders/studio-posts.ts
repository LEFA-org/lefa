import { requireViewer } from '@api/lib/auth';
import { studioPosts } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export const POST_TABS = ['all', 'published', 'draft', 'private'] as const;

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/posts');
  const all = await studioPosts(v.id);
  const tab = POST_TABS.find((t) => t === sp.status) ?? 'all';
  const is = (t: string, vis: string) => t === 'all' || (t === 'published' ? vis === 'public' || vis === 'followers' : vis === t);
  const counts = Object.fromEntries(POST_TABS.map((t) => [t, all.filter((p) => is(t, p.visibility)).length])) as Record<(typeof POST_TABS)[number], number>;
  const q = (sp.q ?? '').trim().toLowerCase();
  const list = all.filter((p) => is(tab, p.visibility) && (!sp.type || p.kind === sp.type) && (!sp.project || (sp.project === 'none' ? !p.projectId : p.projectId === sp.project))
    && (!q || p.body.toLowerCase().includes(q) || (p.project ?? '').toLowerCase().includes(q)));
  const projects = [...new Map(all.filter((p) => p.projectId).map((p) => [p.projectId!, p.project!])).entries()].map(([id, title]) => ({ id, title }));
  return { list, counts, tab, q: sp.q ?? '', type: sp.type ?? '', project: sp.project ?? '', projects };
}
