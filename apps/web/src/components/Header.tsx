import { Bell, Bookmark, Compass, Search } from 'lucide-react';
import Link from '@/components/Link';
import { useRoot } from '@/lib/root';
import { viewerRef } from '@api/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { LinkButton } from './LinkButton';
import { Logo } from './Logo';
import { HeaderSearch } from './HeaderSearch';
import { NavLink } from './NavLink';
import { useT } from '@/lib/i18n';
import { LanguageButton } from './LanguageControls';
import { UserMenu } from './UserMenu';

export function Header() {
  const { viewer, unread, theme } = useRoot(); const t = useT();
  return (
    <>
      <header className="lf-header">
        <div className="lf-header__bar">
          {/* 로고 옆에 메뉴(알약), 가운데 검색, 오른쪽에 구분선 · 계정 */}
          <div className="lf-header__left">
            <Link href="/explore" aria-label={t('Lefa home')}><Logo /></Link>
            <nav className="lf-header__nav" aria-label={t('Main')}>
              <NavLink href="/explore" match="/explore">{t('Explore')}</NavLink>
              <NavLink href="/tools" match="/tools">{t('Tools')}</NavLink>
              <NavLink href="/creators" match="/creators">{t('Creators')}</NavLink>
              <NavLink href="/studio" match="/studio">{t('Studio')}</NavLink>
            </nav>
          </div>
          <div className="lf-header__search"><HeaderSearch /></div>
          <div className="lf-header__right">
            <span className="lf-header__divider" />
            {viewer ? (
              <>
                <span className="lf-hide-mobile"><NavLink href="/library" match="/library" icon label={t('Library')}><Bookmark size={18} /></NavLink></span>
                <NavLink href="/notifications" match="/notifications" icon label={unread ? t('Notifications, {n} unread', { n: unread }) : t('Notifications')}>
                  <Bell size={18} />{unread > 0 && <span className="lf-dot" />}
                </NavLink>
                <span className="lf-hide-mobile"><UserMenu viewer={viewer} theme={theme} /></span>
              </>
            ) : (
              <>
                <LanguageButton />
                <LinkButton href="/login" variant="ghost">{t('Log in')}</LinkButton>
                <LinkButton href="/signup" variant="primary">{t('Sign up')}</LinkButton>
              </>
            )}
          </div>
        </div>
      </header>
      <nav className="lf-tabbar" aria-label={t('Tabs')}>
        <NavLink href="/explore" match="/explore" plain><Compass size={22} />{t('Explore')}</NavLink>
        <NavLink href="/search" match="/search" plain><Search size={22} />{t('Search')}</NavLink>
        <NavLink href={viewer ? '/library' : '/login?next=/library'} match="/library" plain><Bookmark size={22} />{t('Library')}</NavLink>
        <NavLink href={viewer?.handle ? `/@${viewer.handle}` : viewer ? '/settings/profile' : '/login'} match={viewer?.handle ? `/@${viewer.handle}` : '/settings/profile'} exact plain>
          {viewer ? <CreatorAvatar c={viewerRef(viewer)} size="xs" /> : <span style={{ width: 22, height: 22, borderRadius: 99, background: 'var(--color-bg-surface-3)' }} />}{t('Profile')}
        </NavLink>
      </nav>
    </>
  );
}
