import { Bell, Bookmark, Compass, Search } from 'lucide-react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { getViewer } from '@/lib/auth';
import { unreadCount } from '@/lib/queries/notifications';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';
import { viewerRef } from '@/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { LinkButton } from './LinkButton';
import { Logo } from './Logo';
import { HeaderSearch } from './HeaderSearch';
import { NavLink } from './NavLink';
import { UserMenu } from './UserMenu';

export async function Header() {
  const viewer = await getViewer();
  const unread = viewer ? await unreadCount(viewer.id) : 0;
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
                <NavLink href="/library" match="/library" icon label="Library"><Bookmark size={18} /></NavLink>
                <NavLink href="/notifications" match="/notifications" icon label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
                  <Bell size={18} />{unread > 0 && <span className="lf-dot" />}
                </NavLink>
                <span className="lf-header__divider" />
                <UserMenu viewer={viewer} theme={parseTheme((await cookies()).get(THEME_COOKIE)?.value)} />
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
        <NavLink href={viewer?.handle ? `/@${viewer.handle}` : viewer ? '/settings/profile' : '/login'} match="/u/" plain>
          {viewer ? <CreatorAvatar c={viewerRef(viewer)} size="xs" /> : <span style={{ width: 22, height: 22, borderRadius: 99, background: 'var(--color-bg-surface-3)' }} />}Profile
        </NavLink>
      </nav>
    </>
  );
}
