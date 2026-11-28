import 'server-only';
import { and, count, eq, isNull } from 'drizzle-orm';
import { notifications } from '@lefa/db';
import { db } from '../db';

export async function unreadCount(userId: string): Promise<number> {
  const [r] = await db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return r?.n ?? 0;
}

import { sql } from 'drizzle-orm';
import type { CreatorRef } from '../view';
import { creatorJson, toCreator } from './shared';

export type NotificationItem = { id: string; kind: string; actor: CreatorRef | null; read: boolean; createdAt: string; href: string; text: string; excerpt: string | null; thumb: string | null };

const VERB: Record<string, string> = {
  like: 'liked your post', comment: 'commented on', reply: 'replied to your comment on', annotation: 'pinned a comment on', resolved: 'resolved your pin on', follow: 'started following you', project_update: 'posted a new version of', quote_ready: 'sent your parts quote for', quote_rejected: 'couldn’t quote your parts for',
};

export async function notificationList(userId: string, limit = 60): Promise<NotificationItem[]> {
  const rows = await db.execute(sql`
    select n.id, n.kind, n.read_at, n.created_at, n.target_kind, n.target_id, n.data, n.actor_id, ${creatorJson(sql`n.actor_id`)} as actor,
      case n.target_kind when 'post' then (select coalesce(pr.title, 'your post') from posts po left join projects pr on pr.id = po.project_id where po.id = n.target_id)
        when 'project' then (select title from projects where id = n.target_id) end as title,
      case n.target_kind when 'post' then (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = n.target_id order by pm.position limit 1)
        when 'project' then (select m.storage_key from projects pr join media m on m.id = pr.cover_media_id where pr.id = n.target_id) end as thumb
    from notifications n where n.user_id = ${userId} order by n.created_at desc limit ${limit}`) as unknown as Record<string, unknown>[];
  return rows.map((r) => {
    const data = r.data as { commentId?: string; pin?: number; revisionId?: string; excerpt?: string; quoteId?: string; listId?: string; listName?: string; totalKrw?: number };
    const actor = r.actor ? toCreator(r.actor as Parameters<typeof toCreator>[0]) : null;
    let href = actor?.handle ? `/@${actor.handle}` : '/notifications';
    if (r.target_kind === 'post') href = `/posts/${r.target_id}${data.pin ? `?mode=3d&pin=${data.pin}` : data.commentId ? `#c-${data.commentId}` : ''}`;
    if (r.target_kind === 'project') href = `/projects/${r.target_id}${data.pin ? `?tab=3d&pin=${data.pin}` : r.kind === 'project_update' ? '?tab=3d' : data.commentId ? `?tab=3d#c-${data.commentId}` : ''}`;
    const verb = VERB[r.kind as string] ?? 'updated';
    const title = r.title as string | null;
    // 견적 알림: Lefa가 보낸다(actor 없음). 누르면 그 Wanted List의 Get parts 화면
    if (r.kind === 'quote_ready' || r.kind === 'quote_rejected') {
      const total = r.kind === 'quote_ready' && data.totalKrw ? ` · ₩${data.totalKrw.toLocaleString('en')}` : '';
      return { id: r.id as string, kind: r.kind as string, actor: null, read: !!r.read_at, createdAt: new Date(r.created_at as string).toISOString(),
        href: data.listId ? `/get-parts/${data.listId}` : '/orders', text: `${verb} ${data.listName ?? 'your Wanted List'}${total}`, excerpt: data.excerpt ?? null, thumb: null };
    }
    return {
      id: r.id as string, kind: r.kind as string, actor, read: !!r.read_at, createdAt: new Date(r.created_at as string).toISOString(), href,
      text: r.kind === 'follow' || r.kind === 'like' ? verb : `${verb} ${title ?? 'your project'}${data.pin ? ` · pin #${data.pin}` : ''}`,
      excerpt: data.excerpt ?? null, thumb: r.thumb ? `/files/${r.thumb}` : null,
    };
  });
}
