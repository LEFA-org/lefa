import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { notifications } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';

export async function markAllRead(): Promise<void> {
  const v = await getViewer();
  if (!v) return;
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, v.id), isNull(notifications.readAt)));
  revalidatePath('/', 'layout');
}
