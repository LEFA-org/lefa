import { Bell, Bookmark, Compass, Globe, Palette, Search, User } from 'lucide-react';
import { Button, DropdownMenu, IconButton } from 'ultima-ds';
import Link from '@/components/Link';
import { useRoot } from '@/lib/root';
import { profileHref, viewerRef } from '@api/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { CreateMenu, CreateTab } from './CreateMenu';
import { LinkButton } from './LinkButton';
import { Logo } from './Logo';
import { HeaderSearch } from './HeaderSearch';
import { NavLink } from './NavLink';
import { LOCALE_NAMES, useT } from '@/lib/i18n';
import { LanguageButton, LanguageMenuItems } from './LanguageControls';
import { ThemeMenuItems } from './ThemeControls';
import { UserMenu } from './UserMenu';
import '@/styles/cbt-access.css';

export function Header() {
  const { viewer, unread, theme, creatorSpace, phase, site, access } = useRoot(); const t = useT();
  // 참여자 전용 단계: CBT의 main 전체와 비참여자에게는 앱 내비게이션이 없다 (계약 §3.1)
  const insider = access === 'member' || access === 'staff';
  if ((phase === 'CBT' || phase === 'CLOSED') && (!insider || (phase === 'CBT' && site === 'main'))) return <BareHeader />;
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

/** 로고 · 언어 · 테마 (승인본 작품 · 전시관은 자기 머리를 그린다 — components/publication). CBT의 main(공개 주소)에는 테스터 입구를 두지 않는다: 테스터는 beta 주소로 바로 들어간다 */
function BareHeader() {
  const { theme, phase, site, access, betaUrl } = useRoot(); const t = useT();
  const beta = phase === 'CBT' && site === 'main' && betaUrl ? betaUrl.replace(/\/$/, '') : '';
  const insider = access === 'member' || access === 'staff';
  return (
    <header className="lf-header">
      <div className="lf-header__bar lf-bare">
        <div className="lf-header__left"><Link href="/" aria-label={t('Lefa home')} className="lf-bare__brand"><Logo /><span aria-hidden>Lefa</span></Link></div>
        <div className="lf-header__right">
          <span className="lf-bare__lang">
            <DropdownMenu aria-label={t('Language')} width={180} trigger={<Button variant="ghost" leadingIcon={<Globe size={18} />} aria-label={t('Language')}>{LOCALE_NAMES[t.locale]}</Button>}>
              <LanguageMenuItems />
            </DropdownMenu>
          </span>
          <DropdownMenu aria-label={t('Theme')} width={180} trigger={<IconButton variant="ghost" icon={<Palette size={18} />} aria-label={t('Theme')} />}>
            <ThemeMenuItems initial={theme} />
          </DropdownMenu>
          {insider && beta ? <a className="ult-button" data-variant="ghost" data-size="md" href={beta}><span className="ult-button__label">{t('Go to the workspace')}</span></a>
            : access === 'anon' && !beta ? <a className="ult-button" data-variant="ghost" data-size="md" href="/login"><span className="ult-button__label">{t('Tester log in')}</span></a>
              : null}
        </div>
      </div>
    </header>
  );
}
