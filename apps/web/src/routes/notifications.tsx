import { AtSign, Bell, CheckCircle2, CircleSlash, Heart, MapPin, MessageCircle, RefreshCw, ShoppingBag, UserPlus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { MarkRead } from '@/components/MarkRead';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/notifications';

export const clientLoader = apiClientLoader<typeof load>('notifications');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Notifications');
const ICON: Record<string, typeof Bell> = { like: Heart, comment: MessageCircle, reply: AtSign, annotation: MapPin, resolved: CheckCircle2, follow: UserPlus, project_update: RefreshCw, quote_ready: ShoppingBag, quote_rejected: CircleSlash };

export default function NotificationsPage() {
  const { items } = useLoaderData<typeof clientLoader>();
  const unread = items.filter((i) => !i.read).length;
  const today = items.filter((i) => Date.now() - new Date(i.createdAt).getTime() < 86400_000);
  const earlier = items.filter((i) => !today.includes(i));
  return (
    <main className="lf-page lf-narrow">
      <MarkRead unread={unread} />
      <h1 className="lf-title" style={{ marginBottom: 20 }}>Notifications</h1>
      {items.length === 0 && <EmptyState icon={<Bell size={20} />} title="You’re all caught up" description="Likes, comments, pinned 3D comments, new versions of projects you saved and your parts quotes show up here." />}
      {[['Today', today], ['Earlier', earlier]].map(([label, list]) => (list as typeof items).length > 0 && (
        <section key={label as string} className="lf-stack" style={{ gap: 4, marginBottom: 24 }} aria-label={label as string}>
          <h2 className="lf-caption" style={{ fontWeight: 500, marginBottom: 4 }}>{label as string}</h2>
          {(list as typeof items).map((n) => { const I = ICON[n.kind] ?? Bell; return (
            <Link key={n.id} href={n.href} className="lf-notif" data-unread={!n.read || undefined}>
              <span className="lf-notif__avatar">{n.actor ? <CreatorAvatar c={n.actor} size="md" /> : <span className="lf-iconbox"><Bell size={18} /></span>}<span className="lf-notif__kind" data-kind={n.kind}><I size={11} /></span></span>
              <div className="lf-grow" style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, lineHeight: '20px' }}><b style={{ fontWeight: 500 }}>{n.actor?.displayName ?? 'Lefa'}</b> {n.text} <span className="lf-caption">· {timeAgo(n.createdAt)}</span></div>
                {n.excerpt && <div className="lf-caption lf-clamp1">“{n.excerpt}”</div>}
              </div>
              {n.thumb && <img src={n.thumb} alt="" className="lf-notif__thumb" />}
            </Link>
          ); })}
        </section>
      ))}
    </main>
  );
}
