import { Bell, Bookmark, Compass, Search } from 'lucide-react';
import Link from '@/components/Link';
import { useRoot } from '@/lib/root';
import { viewerRef } from '@api/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { LinkButton } from './LinkButton';
import { Logo } from './Logo';
import { HeaderSearch } from './HeaderSearch';
import { NavLink } from './NavLink';
import { UserMenu } from './UserMenu';

export function Header() {
  const { viewer, unread, theme } = useRoot();
  return (
    <>
      <header className="lf-header">
        <div className="lf-header__bar">
          <div className="lf-header__left">
            <Link href="/explore" aria-label="Lefa home"><Logo /></Link>
            <nav className="lf-header__nav" aria-label="Main">
              <NavLink href="/explore" match="/explore">Explore</NavLink>
              <NavLink href="/creators" match="/creators">Creators</NavLink>
              <NavLink href="/studio" match="/studio">Studio</NavLink>
            </nav>
          </div>
          <div className="lf-header__search"><HeaderSearch /></div>
          <div className="lf-header__right">
            {viewer ? (
              <>
                <span className="lf-hide-mobile"><NavLink href="/library" match="/library" icon label="Library"><Bookmark size={18} /></NavLink></span>
                <NavLink href="/notifications" match="/notifications" icon label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
                  <Bell size={18} />{unread > 0 && <span className="lf-dot" />}
                </NavLink>
                <span className="lf-header__divider" />
                <span className="lf-hide-mobile"><UserMenu viewer={viewer} theme={theme} /></span>
              </>
            ) : (
              <>
                <LinkButton href="/login" variant="ghost">Log in</LinkButton>
                <LinkButton href="/signup" variant="primary">Sign up</LinkButton>
              </>
            )}
          </div>
        </div>
      </header>
      <nav className="lf-tabbar" aria-label="Tabs">
        <NavLink href="/explore" match="/explore" plain><Compass size={22} />Explore</NavLink>
        <NavLink href="/search" match="/search" plain><Search size={22} />Search</NavLink>
        <NavLink href={viewer ? '/library' : '/login?next=/library'} match="/library" plain><Bookmark size={22} />Library</NavLink>
        <NavLink href={viewer?.handle ? `/@${viewer.handle}` : viewer ? '/settings/profile' : '/login'} match={viewer?.handle ? `/@${viewer.handle}` : '/settings/profile'} exact plain>
          {viewer ? <CreatorAvatar c={viewerRef(viewer)} size="xs" /> : <span style={{ width: 22, height: 22, borderRadius: 99, background: 'var(--color-bg-surface-3)' }} />}Profile
        </NavLink>
      </nav>
    </>
  );
}
