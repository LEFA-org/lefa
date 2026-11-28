import { requireViewer } from '@api/lib/auth';
import { notificationList } from '@api/lib/queries/notifications';

export async function load() {
  const viewer = await requireViewer('/notifications');
  return { items: await notificationList(viewer.id) };
}
