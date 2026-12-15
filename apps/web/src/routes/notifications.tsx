import { ArrowRight, Award, Bell, Check, CheckCircle2, EyeOff, Import, RefreshCw, Settings, ShoppingBag, CircleSlash, TriangleAlert } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { dismiss, markAllRead, markRead } from '@/actions/notifications';
import { toggleFollow } from '@/actions/social';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Button, EmptyState, Tab, TabList, TabPanel, Tabs } from '@/ui';
import type { NotificationItem } from '@api/lib/queries/notifications';
import { useT } from '@/lib/i18n';
import { rich } from '@/components/DocPage';
import type { load } from '@api/loaders/notifications';

export const clientLoader = apiClientLoader<typeof load>('notifications');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Notifications');

const FILTERS = [['all', 'All'], ['3d', '3D comments'], ['comments', 'Comments'], ['follows', 'Follows']] as const;
type Filter = (typeof FILTERS)[number][0];

export default function NotificationsPage() {
  const { items, pinsOn, pinsScope } = useLoaderData<typeof clientLoader>();
  const sp = useSearchParams(); const router = useRouter(); const t = useT();
  const filter = (FILTERS.find(([f]) => f === sp.get('filter'))?.[0] ?? 'all') as Filter;
  const unreadIn = (f: Filter) => items.filter((i) => !i.read && (f === 'all' || i.category === f)).length;
  const list = items.filter((i) => filter === 'all' || i.category === filter);
  const today = list.filter((i) => Date.now() - new Date(i.createdAt).getTime() < 86400_000);
  const earlier = list.filter((i) => !today.includes(i));
  const [pending, start] = useTransition();
  const anyUnread = items.some((i) => !i.read);
  return (
    <main className="lf-page lf-notifs">
      <div className="lf-notifs__main">
        <div className="lf-notifs__head">
          <h1 className="lf-title">{t('Notifications')}</h1>
          <div className="lf-row" style={{ gap: 4 }}>
            <Button variant="ghost" size="sm" leadingIcon={<Check size={16} />} disabled={!anyUnread} loading={pending} onClick={() => start(() => markAllRead())} aria-label={t('Mark all as read')}>
              <span className="lf-notifs__wide">{t('Mark all as read')}</span>
            </Button>
            <Link href="/settings/notifications" className="lf-iconlink lf-notifs__narrow" aria-label={t('Notification settings')} title={t('Notification settings')}><Settings size={18} /></Link>
          </div>
        </div>
        <Tabs value={filter} defaultValue="all" onValueChange={(f) => router.replace(f === 'all' ? '/notifications' : `/notifications?filter=${f}`, { scroll: false })} className="lf-notifs__tabs">
          <TabList aria-label={t('Show')}>
            {FILTERS.map(([f, l]) => { const n = unreadIn(f); return <Tab key={f} value={f} count={n || undefined}>{t(l)}</Tab>; })}
          </TabList>
          <TabPanel value={filter}>
        {list.length === 0 ? (
          <EmptyState icon={<Bell size={20} />} title={filter === 'all' ? t('You’re all caught up') : t('Nothing here yet')}
            description={t('Likes, comments, pinned 3D comments, new versions of works you saved and your parts quotes show up here.')} />
        ) : (
          <div className="lf-notifs__panel">
            {([['Today', today], ['Earlier', earlier]] as const).map(([label, group]) => group.length > 0 && (
              <section key={label} aria-label={t(label)}>
                <h2 className="lf-notifs__label">{t(label)}</h2>
                {group.map((n) => <Row key={n.id} n={n} />)}
              </section>
            ))}
          </div>
        )}
          </TabPanel>
        </Tabs>
      </div>
      <aside className="lf-notifs__aside">
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={t('Opening a 3D comment')}>
          <h2 className="lf-h2" style={{ fontSize: 15 }}>{t('Opening a 3D comment')}</h2>
          <ol className="lf-notifs__steps">
            <li><span>1</span>{t('Opens the post or work')}</li>
            <li><span>2</span>{t('Loads the model version it was written on')}</li>
            <li><span>3</span>{t('Selects the pin and shows the thread')}</li>
          </ol>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label={t('3D comment alerts')}>
          <div className="lf-stack" style={{ gap: 2 }}>
            <h2 className="lf-h2" style={{ fontSize: 15 }}>{t('3D comment alerts')}</h2>
            <p className="lf-caption">{pinsOn ? (pinsScope === 'published' ? t('On for your published works') : t('On for all your works')) : t('Off')}</p>
          </div>
          <div><Link href="/settings/notifications" className="ult-button" data-variant="secondary" data-size="sm"><span className="ult-button__label">{t('Notification settings')}</span><span className="ult-button__icon" aria-hidden><ArrowRight size={14} /></span></Link></div>
        </section>
      </aside>
    </main>
  );
}

function Icon({ n }: { n: NotificationItem }) {
  const box = (icon: React.ReactNode) => <span className="lf-notifs__icon">{icon}</span>;
  if (n.unavailable) return box(<EyeOff size={18} />);
  if (n.kind === 'resolved') return box(<CheckCircle2 size={18} className="lf-notifs__ok" />);
  if (n.kind === 'project_update') return box(<RefreshCw size={18} />);
  if (n.kind === 'quote_ready') return box(<ShoppingBag size={18} />);
  if (n.kind === 'quote_rejected') return box(<CircleSlash size={18} />);
  if (n.kind === 'import_done') return box(<Import size={18} />);
  if (n.kind === 'import_failed') return box(<TriangleAlert size={18} />);
  if (n.kind === 'founding') return box(<Award size={18} />);
  return n.actor ? <CreatorAvatar c={n.actor} size="md" /> : box(<Bell size={18} />);
}

function Row({ n }: { n: NotificationItem }) {
  const [gone, setGone] = useState(false); const t = useT();
  if (gone) return null;
  const who = <b>{n.actor?.displayName ?? 'Lefa'}</b>;
  const text = n.unavailable
    ? <>{n.kind === 'annotation' || n.kind === 'resolved' ? t('A 3D comment you were mentioned in is no longer available. The post was deleted or made private.') : n.kind === 'like' ? t('A post you were notified about is no longer available. The post was deleted or made private.') : t('A comment you were notified about is no longer available. The post was deleted or made private.')}</>
    : n.kind === 'moderation' || n.kind === 'support'
      ? <>{n.verb}{n.subject && <> <b>{n.subject}</b></>}</>
    : n.kind === 'founding'
      ? <>{t(n.verb)}</>
    : n.kind === 'project_update'
      ? <>{rich(n.version ? t('Your saved work <0>{title}</0> was updated to v{version}', { title: n.subject ?? '', version: n.version }) : t('Your saved work <0>{title}</0> was updated', { title: n.subject ?? '' }), [(c) => <b>{c}</b>])}</>
      : <>{who}{n.others > 0 && <> {t.ctx('and', 'others')} <b>{t.plural(n.others, 'other')}</b></>} {n.kind.startsWith('instructions_') || n.kind === 'build_record' ? t(n.verb) : n.verb}{n.subject && <> <b>{n.subject}</b></>}</>;
  const body = (
    <>
      <span className="lf-notifs__dot" aria-hidden />
      <Icon n={n} />
      <span className="lf-notifs__body">
        <span className="lf-notifs__text">{text}</span>
        {n.excerpt && !n.unavailable && <span className="lf-notifs__excerpt">{n.kind === 'like' || n.kind.startsWith('import_') ? n.excerpt : n.kind === 'founding' ? <>{t(n.excerpt)}{n.note && <> “{n.note}”</>}</> : `“${n.excerpt}”`}</span>}
        <span className="lf-notifs__meta">
          <span>{t.ago(n.createdAt)}</span>
          {n.pin != null && !n.unavailable && <span className="lf-notifs__pin" aria-label={t('Pin {n}', { n: n.pin })}>{n.pin}</span>}
          {n.part && !n.unavailable && <span className="lf-notifs__chip" title={n.part}>{n.part}</span>}
          {n.kind === 'project_update' && <span className="lf-notifs__chip">{t('New version')}</span>}
        </span>
      </span>
    </>
  );
  const side = n.unavailable
    ? <Button variant="ghost" size="sm" onClick={() => { setGone(true); void dismiss(n.ids); }}>{t('Dismiss')}</Button>
    : n.followBack && n.actor ? <FollowBack userId={n.actor.id} />
      : n.action ? <Link href={n.action.href} className="ult-button" data-variant="secondary" data-size="sm" onClick={() => { if (!n.read) void markRead(n.ids); }}><span className="ult-button__label">{n.action.label}</span></Link>
      : n.thumb ? <img src={n.thumb} alt="" className="lf-notif__thumb" /> : null;
  const read = () => { if (!n.read) void markRead(n.ids); };
  return (
    <div className="lf-notifs__row" data-unread={!n.read || undefined}>
      {n.href ? <Link href={n.href} className="lf-notif lf-notifs__link" data-unread={!n.read || undefined} onClick={read}>{body}</Link>
        : <div className="lf-notif lf-notifs__link">{body}</div>}
      {side && <span className="lf-notifs__aside-slot">{side}</span>}
    </div>
  );
}

/** 팔로우 알림의 Follow back — 누르면 Following으로 */
function FollowBack({ userId }: { userId: string }) {
  const [on, setOn] = useState(false);
  const [pending, start] = useTransition(); const t = useT();
  return <Button size="sm" variant={on ? 'ghost' : 'secondary'} loading={pending} aria-pressed={on}
    onClick={() => start(async () => { const r = await toggleFollow(userId); if (r.ok) setOn(r.on); })}>{on ? t('Following') : t('Follow back')}</Button>;
}
