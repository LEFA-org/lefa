import { Link } from '@/components/Link';
import { Form } from 'react-router-dom';
import { useApi, useSession } from '@/lib/api';
import { BellIcon, PlusIcon, SearchIcon, UserIcon } from './icons';
import { LogoutButton } from './LogoutButton';

/** Global header: LEFA | Explore | Parts | Litor | Search | Create | Alerts | Avatar (PRD §3). */
export function Header() {
  const { me } = useSession();
  const notifications = useApi<{ unread: number }>(me ? '/me/notifications' : null);
  const unread = notifications?.ok ? notifications.data.unread : 0;
  return (
    <header className="site-header">
      <div className="lefa-container site-header__inner">
        <Link href="/" className="site-logo" aria-label="LEFA 홈">LEFA</Link>
        <nav aria-label="주 메뉴" className="site-nav">
          <Link href="/explore">Explore</Link>
          <Link href="/parts">Parts</Link>
          <Link href="/litor">Litor</Link>
        </nav>
        <Form action="/search" role="search" className="site-search">
          <label htmlFor="site-search-q" className="lefa-sr-only">작품 검색</label>
          <input id="site-search-q" name="q" type="search" className="lefa-input" placeholder="작품 검색" />
        </Form>
        <div className="site-actions">
          <Link href="/search" className="lefa-btn lefa-btn--ghost lefa-btn--icon site-search-icon" aria-label="검색"><SearchIcon /></Link>
          <Link href="/create" className="lefa-btn lefa-btn--primary site-create">
            <PlusIcon /><span className="site-create__label">Create</span>
          </Link>
          <Link href="/alerts" className="lefa-btn lefa-btn--ghost lefa-btn--icon site-bell" aria-label={unread ? `알림 (읽지 않은 알림 ${unread}개)` : '알림'}>
            <BellIcon />{unread > 0 && <span className="site-bell__dot" aria-hidden />}
          </Link>
          {me ? (
            <details className="site-menu">
              <summary className="lefa-btn lefa-btn--ghost lefa-btn--icon site-avatar" aria-label={`${me.user.displayName} 메뉴`}>
                <span aria-hidden>{me.user.displayName.slice(0, 1).toUpperCase()}</span>
              </summary>
              <div className="site-menu__panel">
                <div className="site-menu__who">
                  <strong>{me.user.displayName}</strong>
                  <span className="lefa-muted">@{me.profile.handle}</span>
                </div>
                <Link href={`/creators/${me.profile.handle}`}>내 프로필</Link>
                <Link href="/studio">Studio</Link>
                <Link href="/workshop/saved">Workshop</Link>
                <Link href="/settings">설정</Link>
                <LogoutButton />
              </div>
            </details>
          ) : (
            <Link href="/login" className="lefa-btn lefa-btn--ghost lefa-btn--icon" aria-label="로그인"><UserIcon /></Link>
          )}
        </div>
      </div>
    </header>
  );
}
