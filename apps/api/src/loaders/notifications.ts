import { requireViewer } from '@api/lib/auth';
import { notificationList, prefsOf } from '@api/lib/queries/notifications';

export async function load() {
  const viewer = await requireViewer('/notifications');
  const [items, prefs] = await Promise.all([notificationList(viewer.id), prefsOf(viewer.id)]);
  return { items, pinsOn: prefs.inApp.annotation !== false, pinsScope: prefs.pinsPublishedOnly ? 'published' as const : 'all' as const };
}
