import { requireViewer } from '@api/lib/auth';
import { feedback, feedbackCounts, feedbackReplies, postsWith3d, studioProjects } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export const FEEDBACK_FILTERS = ['all', 'open', 'needs_review', 'resolved'] as const;

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/feedback');
  const status = FEEDBACK_FILTERS.find((s) => s === sp.status) ?? 'all';
  const days = Number(sp.days) || undefined;
  const [items, counts, projects, posts] = await Promise.all([
    feedback(v.id, { status: status === 'all' ? undefined : status, projectId: sp.project, postId: sp.post, revision: Number(sp.v) || undefined, author: sp.who, days }),
    feedbackCounts(v.id), studioProjects(v.id), postsWith3d(v.id),
  ]);
  const selected = items.find((i) => i.commentId === sp.c) ?? items[0] ?? null;
  const versions = [...new Set(items.map((i) => i.revision))].sort((a, b) => b - a);
  return {
    status, filters: { project: sp.project ?? '', post: sp.post ?? '', v: sp.v ?? '', who: sp.who ?? '', days: sp.days ?? '' }, items, counts,
    projects: projects.map((p) => ({ id: p.id, title: p.title })), posts, versions, selected, replies: selected ? await feedbackReplies(v.id, selected.commentId) : [],
    viewerId: v.id,
  };
}
