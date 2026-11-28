import { requireViewer } from '@api/lib/auth';
import { feedback } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export const FEEDBACK_FILTERS = ['', 'open', 'needs_review', 'resolved'] as const;

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/feedback');
  const status = FEEDBACK_FILTERS.find((s) => s === sp.status) ?? '';
  return { status, project: sp.project, items: await feedback(v.id, status || undefined, sp.project) };
}
