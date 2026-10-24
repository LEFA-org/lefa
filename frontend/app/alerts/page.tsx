import Link from 'next/link';
import { EmptyState } from '@lefa/ui';
import { MarkAllRead } from '@/components/MarkAllRead';
import { LoginPrompt } from '@/components/LoginPrompt';
import { getMe, serverApi } from '@/lib/api';
import { fmtDateTime } from '@/lib/labels';
import type { Notification } from '@/lib/types';

export const metadata = { title: '알림' };

function describe(n: Notification): { text: React.ReactNode; href: string } {
  const who = n.actor ? <strong>{n.actor.displayName}</strong> : '누군가';
  const work = n.creation ? <strong>{n.creation.title}</strong> : '작품';
  switch (n.kind) {
    case 'new_creation': return { text: <>{who}님이 새 작품 {work}을(를) 공개했어요.</>, href: `/creations/${n.creation?.slug}` };
    case 'comment': return { text: <>{who}님이 {work}에 댓글을 남겼어요.</>, href: `/creations/${n.creation?.slug}?tab=discussion` };
    case 'reply': return { text: <>{who}님이 {work}의 내 댓글에 답글을 남겼어요.</>, href: `/creations/${n.creation?.slug}?tab=discussion` };
    case 'new_follower': return { text: <>{who}님이 나를 팔로우하기 시작했어요.</>, href: n.actor ? `/creators/${n.actor.handle}` : '/alerts' };
  }
}

export default async function Alerts() {
  const me = await getMe();
  if (!me) return <><h1>알림</h1><LoginPrompt next="/alerts" /></>;
  const r = await serverApi<{ items: Notification[]; unread: number }>('/me/notifications');
  return (
    <>
      <div className="page-head">
        <h1>알림</h1>
        <div className="lefa-row">
          {r.ok && r.data.unread > 0 && <MarkAllRead />}
          <Link href="/settings#notifications" className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>알림 설정</Link>
        </div>
      </div>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>LEFA는 기본적으로 푸시·이메일을 보내지 않아요. 알림은 이곳에서만 확인할 수 있어요.</p>
      {!r.ok ? <EmptyState title="알림을 불러오지 못했어요">{r.error.message}</EmptyState>
        : r.data.items.length === 0 ? <EmptyState title="새 알림이 없어요">팔로우한 창작자의 새 작품, 댓글과 답글, 새 팔로워 소식이 이곳에 모여요.</EmptyState>
        : (
          <ul className="list notifications">
            {r.data.items.map((n) => {
              const d = describe(n);
              return (
                <li key={n.id} className={`list-item${n.readAt ? '' : ' notification--unread'}`}>
                  <Link href={d.href} className="notification__link">{d.text}</Link>
                  <time className="lefa-muted" dateTime={n.createdAt} style={{ fontSize: 'var(--lefa-text-xs)' }}>
                    {!n.readAt && <span className="lefa-sr-only">읽지 않음 · </span>}{fmtDateTime(n.createdAt)}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
    </>
  );
}
