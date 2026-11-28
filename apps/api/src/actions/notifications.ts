import { and, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { notifications } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { markRead as markReadRows } from '@api/lib/queries/notifications';

/** 알림 화면의 Mark all as read */
export async function markAllRead(): Promise<void> {
  const v = await getViewer();
  if (!v) return;
  await markReadRows(v.id, 'all');
  revalidatePath('/', 'layout');
}

/** 알림 하나(묶음이면 그 안의 모두)를 눌렀을 때 */
export async function markRead(ids: string[]): Promise<void> {
  const v = await getViewer();
  if (!v || !ids.length) return;
  await markReadRows(v.id, ids.slice(0, 200));
  revalidatePath('/', 'layout');
}

/** 대상이 사라진 알림 지우기 (Dismiss) */
export async function dismiss(ids: string[]): Promise<void> {
  const v = await getViewer();
  if (!v || !ids.length) return;
  await db.delete(notifications).where(and(eq(notifications.userId, v.id), inArray(notifications.id, ids.slice(0, 200))));
  revalidatePath('/', 'layout');
}
