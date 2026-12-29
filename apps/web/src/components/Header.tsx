import { Bell, Bookmark, Compass, Search, User } from 'lucide-react';
import Link from '@/components/Link';
import { useRoot } from '@/lib/root';
import { profileHref, viewerRef } from '@api/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { CreateMenu, CreateTab } from './CreateMenu';
import { LinkButton } from './LinkButton';
import { Logo } from './Logo';
import { HeaderSearch } from './HeaderSearch';
import { NavLink } from './NavLink';
import { useT } from '@/lib/i18n';
import { LanguageButton } from './LanguageControls';
import { UserMenu } from './UserMenu';
import { FeedbackButton } from './feedback/Feedback';

export function Header() {
  const { viewer, unread, theme, creatorSpace } = useRoot(); const t = useT();
  return (
    <>
      <header className="lf-header">
        <div className="lf-header__bar">
          {/* 로고 옆에 메뉴(알약), 가운데 검색, 오른쪽에 구분선 · 계정 */}
          <div className="lf-header__left">
            <Link href="/explore" aria-label={t('Lefa home')} className="lf-logolink"><Logo /></Link>
            <nav className="lf-header__nav" aria-label={t('Main')}>
              <NavLink href="/explore" match="/explore">{t('Explore')}</NavLink>
              <NavLink href="/creators" match="/creators">{t('Creators')}</NavLink>
              <NavLink href="/studio" match="/studio">{t('Studio')}</NavLink>
            </nav>
          </div>
          <div className="lf-header__search"><HeaderSearch /></div>
          <div className="lf-header__right">
            {creatorSpace && <span className="lf-hide-mobile"><CreateMenu /></span>}
            <span className="lf-header__divider" />
            {viewer ? (
              <>
                <span className="lf-hide-mobile"><NavLink href="/library" match="/library" icon label={t('Library')}><Bookmark size={18} /></NavLink></span>
                <FeedbackButton variant="label" />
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
      <nav className={creatorSpace ? 'lf-tabbar lf-tabbar--create' : 'lf-tabbar'} aria-label={t('Tabs')}>
        <NavLink href="/explore" match="/explore" plain><Compass size={22} />{t('Explore')}</NavLink>
        <NavLink href="/search" match="/search" plain><Search size={22} />{t('Search')}</NavLink>
        {creatorSpace && <CreateTab />}
        <NavLink href={viewer ? '/library' : '/login?next=/library'} match="/library" plain><Bookmark size={22} />{t('Library')}</NavLink>
        <NavLink href={viewer ? profileHref(viewerRef(viewer)) : '/login'} match={viewer ? profileHref(viewerRef(viewer)) : '/login'} exact plain>
          {viewer ? <CreatorAvatar c={viewerRef(viewer)} size="xs" /> : <User size={22} />}{t('Profile')}
        </NavLink>
      </nav>
    </>
  );
}
