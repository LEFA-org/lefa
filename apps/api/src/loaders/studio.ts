import { requireViewer } from '@api/lib/auth';
import { continueWorking, currentConversion, feedback, studioStats } from '@api/lib/queries/studio';

export async function load() {
  const v = await requireViewer('/studio');
  const [s, work, conversion, todo] = await Promise.all([studioStats(v.id), continueWorking(v.id), currentConversion(v.id), feedback(v.id)]);
  return { displayName: v.displayName, s, work, conversion, recent: todo.filter((f) => f.status !== 'resolved').slice(0, 3), review: todo.filter((f) => f.status === 'needs_review').length };
}
