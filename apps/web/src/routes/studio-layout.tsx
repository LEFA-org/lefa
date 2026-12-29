import { ArrowLeft, BarChart3, Bell, BookOpenCheck, ChevronDown, ChevronRight, CirclePlay, Clapperboard, FilePlus2, FileText, FolderOpen, FolderPlus, Import, LayoutDashboard, Menu, MessageSquareText, Plus, Settings, UserRound } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLoaderData, useLocation } from 'react-router';
import { DropdownMenu, IconButton, MenuItem } from 'ultima-ds';
import { CreatorAvatar } from '@/components/CreatorChip';
import { FeedbackButton } from '@/components/feedback/Feedback';
import Link from '@/components/Link';
import { LoginPromptProvider } from '@/components/LoginPrompt';
import { Logo } from '@/components/Logo';
import { NavLink } from '@/components/NavLink';
import { StudioTour } from '@/components/studio/StudioTour';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { PORTFOLIO_HREF } from '@/lib/portfolio';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { setTutorialStep, tutorialStep } from '@/lib/tutorial-state';
import { profileHref, viewerRef } from '@api/lib/view';
import type { load } from '@api/loaders/studio-layout';

export const clientLoader = apiClientLoader<typeof load>('studio-layout');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle();

// 스튜디오는 헤더 없이 사이드바 하나로
export default function StudioLayout() {
  const { viewer, todo, unread, reports, autoTour } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT(); const { mediaLab, creatorSpace } = useRoot();
  // 휴대폰 (SM02): 사이드바는 ☰로 여는 서랍. 다른 화면으로 가면 닫는다
  const [menu, setMenu] = useState(false); const loc = useLocation();
  // 튜토리얼의 서랍은 단계(onStep)가 여닫는다: 첫 단계의 만들기 단추만 서랍 안에 있고, 화면이 바뀌면 닫힌다
  const [tour, setTour] = useState(false);
  useEffect(() => { setMenu(false); }, [loc.pathname, loc.search]);
  useEffect(() => { if (!menu) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [menu]);
  // Studio 튜토리얼(작품 올리고 게시물 만들기): 하던 것이 있으면 이어서, 처음 온 창작자에게는 저절로 한 번. 그 뒤로는 대시보드의 시작하기 카드가 같은 신호로, 사이드바의 Replay tutorial은 처음부터 연다
  const begin = () => { setTutorialStep(0); setTour(true); };
  useEffect(() => { if (tutorialStep() !== null) setTour(true); else if (autoTour) begin(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.addEventListener('lefa:studio-tour', begin); return () => window.removeEventListener('lefa:studio-tour', begin); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const me = viewerRef(viewer);
  return (
    <Suspense>
      <LoginPromptProvider>
        <div className="lf-studio" data-menu={menu || undefined} data-tour={tour || undefined}>
          <header className="lf-studio__bar">
            <IconButton variant="ghost" icon={<Menu size={20} />} aria-label={t('Studio menu')} aria-expanded={menu} aria-controls="lf-studio-side" onClick={() => setMenu(true)} />
            <Link href="/studio" className="lf-row lf-grow" style={{ gap: 8 }}><b style={{ fontWeight: 600, fontSize: 18 }}>{t('Studio')}</b></Link>
            <FeedbackButton />
            <Link href="/notifications" className="lf-iconlink" aria-label={t('Notifications')}><Bell size={20} />{unread > 0 && <span className="lf-count">{unread}</span>}</Link>
          </header>
          {menu && <button type="button" className="lf-studio__scrim" aria-label={t('Close menu')} onClick={() => setMenu(false)} />}
          <aside className="lf-studio__side" id="lf-studio-side">
            <div className="lf-row lf-row--between"><Link href="/explore" aria-label={t('Lefa home')} className="lf-row lf-logolink" style={{ gap: 10 }}><Logo /><b style={{ fontWeight: 600 }}>{t('Studio')}</b></Link></div>
            <DropdownMenu aria-label={t('Create')} width={220} trigger={
              <button type="button" className="ult-button lf-studio__create" data-variant="primary" data-size="md" data-full>
                <span className="ult-button__icon" aria-hidden><Plus size={16} /></span><span className="ult-button__label">{t('Create')}</span><span className="ult-button__icon" aria-hidden><ChevronDown size={16} /></span>
              </button>}>
              {/* Studio IA v2 (E1): 넷. 모델 버전 올리기는 Works 머리로 옮겼다. 미디어 만들기는 Media Lab이 켜져 있을 때만 */}
              <MenuItem icon={<FolderPlus size={16} />} onClick={() => router.push('/studio/projects/new')}>{t('New work')}</MenuItem>
              <MenuItem icon={<Import size={16} />} onClick={() => router.push('/studio/import/new')}>{t('Import creations')}</MenuItem>
              <MenuItem icon={<FilePlus2 size={16} />} onClick={() => router.push('/studio/posts/new')}>{t('New post')}</MenuItem>
              {mediaLab && <MenuItem icon={<Clapperboard size={16} />} onClick={() => router.push('/studio/media/new')}>{t('Create media')}</MenuItem>}
            </DropdownMenu>
            {/* D1 · S01: 내 작품 넷, 그 아래 Community 묶음. 가져오기는 Create 메뉴와 Works 머리에 — 가져오기 화면에서는 Works가 켜진다 (Import는 Works의 일) */}
            <nav className="lf-studio__nav" aria-label={t('Studio')}>
              <NavLink href="/studio" match="/studio" exact plain><LayoutDashboard size={18} />{t('Dashboard')}</NavLink>
              <NavLink href="/studio/projects" match={['/studio/projects', '/studio/import']} plain><FolderOpen size={18} />{t('Works')}</NavLink>
              {mediaLab
                ? <NavLink href="/studio/media" match="/studio/media" plain><Clapperboard size={18} />{t.ctx('Media Lab', 'studio menu')}</NavLink>
                : <span className="lf-studio__soon" aria-disabled="true"><Clapperboard size={18} aria-hidden />{t.ctx('Media Lab', 'studio menu')}<span className="lf-count">{t('Coming soon')}</span></span>}
              {/* 포트폴리오 화면이 생기기 전까지는 설정의 프로필 편집 */}
              <NavLink href={PORTFOLIO_HREF} match={PORTFOLIO_HREF} plain><UserRound size={18} />{creatorSpace ? t('Artist gallery') : t('Portfolio')}</NavLink>
              <NavLink href="/studio/stats" match="/studio/stats" plain><BarChart3 size={18} />{t('Analytics')}</NavLink>
              <div className="lf-studio__group" role="group" aria-labelledby="lf-studio-community">
                <span id="lf-studio-community" className="lf-studio__navhead">{t('Community')}</span>
                <NavLink href="/studio/posts" match="/studio/posts" plain><FileText size={18} />{t('Posts')}</NavLink>
                <NavLink href="/studio/feedback" match="/studio/feedback" plain><MessageSquareText size={18} />{t('Feedback')}{todo > 0 && <span className="lf-count">{todo}</span>}</NavLink>
                <NavLink href="/studio/instruction-reports" match="/studio/instruction-reports" plain><BookOpenCheck size={18} />{t('Instruction reports')}{reports > 0 && <span className="lf-count">{reports}</span>}</NavLink>
              </div>
            </nav>
            <div className="lf-studio__foot">
              <Link href="/explore" className="lf-studio__footlink"><ArrowLeft size={16} />{t('Back to Lefa')}</Link>
              {/* 휴대폰 서랍에는 알림 줄이 없다 — 위 막대의 종 하나로 (EM1) */}
              <Link href="/notifications" className="lf-studio__footlink lf-hide-mobile"><Bell size={16} />{t('Notifications')}{unread > 0 && <span className="lf-count">{unread}</span>}</Link>
              <FeedbackButton variant="link" />
              <Link href="/settings" className="lf-studio__footlink"><Settings size={16} />{t('Settings')}</Link>
              {/* Studio 튜토리얼을 언제든 처음부터 (S01 · SM02): 휴대폰에서는 서랍을 닫고 연다 */}
              <button type="button" className="lf-studio__footlink" aria-haspopup="dialog" onClick={() => { setMenu(false); begin(); }}><CirclePlay size={16} />{t('Replay tutorial')}</button>
              <Link href={profileHref(me)} className="lf-studio__me">
                <CreatorAvatar c={me} size="sm" />
                <span className="lf-grow" style={{ minWidth: 0 }}><b className="lf-clamp1">{viewer.displayName}</b><span className="lf-caption">{t('View public profile')}</span></span>
                <ChevronRight size={16} className="lf-muted" />
              </Link>
            </div>
          </aside>
          <main className="lf-studio__main"><Outlet /></main>
          <StudioTour open={tour} onStep={setMenu} onClose={() => { setTour(false); setMenu(false); }} />
        </div>
      </LoginPromptProvider>
    </Suspense>
  );
}

export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
