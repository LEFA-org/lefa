'use server';
import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { notifications } from '@lefa/db';
import { getViewer } from '@/lib/auth';
import { db } from '@/lib/db';

export async function markAllRead(): Promise<void> {
  const v = await getViewer();
  if (!v) return;
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, v.id), isNull(notifications.readAt)));
  revalidatePath('/', 'layout');
}
