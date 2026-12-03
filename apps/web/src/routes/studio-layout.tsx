import { ArrowLeft, BarChart3, Bell, BookOpenCheck, ChevronDown, ChevronRight, CircleHelp, FilePlus2, FileText, FolderOpen, FolderPlus, Import, LayoutDashboard, MessageSquareText, Plus, Rocket, Upload, UserRound } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLoaderData } from 'react-router';
import { DropdownMenu, MenuItem } from 'ultima-ds';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LoginPromptProvider } from '@/components/LoginPrompt';
import { Logo } from '@/components/Logo';
import { NavLink } from '@/components/NavLink';
import { StudioTour } from '@/components/studio/StudioTour';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { profileHref, viewerRef } from '@api/lib/view';
import type { load } from '@api/loaders/studio-layout';

export const clientLoader = apiClientLoader<typeof load>('studio-layout');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle();

// 스튜디오는 헤더 없이 사이드바 하나로
export default function StudioLayout() {
  const { viewer, todo, unread, reports, start } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT();
  // 30초 소개 다시 보기 — 대시보드의 시작하기 카드 · 사이드바가 같은 신호로 연다
  const [tour, setTour] = useState(false);
  useEffect(() => { const open = () => setTour(true); window.addEventListener('lefa:studio-tour', open); return () => window.removeEventListener('lefa:studio-tour', open); }, []);
  const me = viewerRef(viewer);
  return (
    <Suspense>
      <LoginPromptProvider>
        <div className="lf-studio">
          <aside className="lf-studio__side">
            <div className="lf-row lf-row--between"><Link href="/explore" aria-label={t('Lefa home')} className="lf-row" style={{ gap: 10 }}><Logo /><b style={{ fontWeight: 600 }}>{t('Studio')}</b></Link></div>
            <DropdownMenu aria-label={t('Create')} width={220} trigger={
              <button type="button" className="ult-button lf-studio__create" data-variant="primary" data-size="md" data-full>
                <span className="ult-button__icon" aria-hidden><Plus size={16} /></span><span className="ult-button__label">{t('Create')}</span><span className="ult-button__icon" aria-hidden><ChevronDown size={16} /></span>
              </button>}>
              <MenuItem icon={<FilePlus2 size={16} />} onClick={() => router.push('/studio/posts/new')}>{t('New post')}</MenuItem>
              <MenuItem icon={<FolderPlus size={16} />} onClick={() => router.push('/studio/projects/new')}>{t('New project')}</MenuItem>
              <MenuItem icon={<Upload size={16} />} onClick={() => router.push('/studio/projects?pick=upload')}>{t('Upload model version')}</MenuItem>
              <MenuItem icon={<Import size={16} />} onClick={() => router.push('/studio/import/new')}>{t('Import creations')}</MenuItem>
            </DropdownMenu>
            <nav className="lf-studio__nav" aria-label={t('Studio')}>
              <NavLink href="/studio" match="/studio" exact plain><LayoutDashboard size={18} />{t('Dashboard')}</NavLink>
              {start && <NavLink href="/studio?start=1" match="/studio?start" plain><Rocket size={18} />{t('Getting started')}<span className="lf-count" aria-label={t('{done} of {total} steps done', { done: start.done, total: start.total })}>{start.done}/{start.total}</span></NavLink>}
              <NavLink href="/studio/projects" match="/studio/projects" plain><FolderOpen size={18} />{t('Projects')}</NavLink>
              <NavLink href="/studio/posts" match="/studio/posts" plain><FileText size={18} />{t('Posts')}</NavLink>
              <NavLink href="/studio/feedback" match="/studio/feedback" plain><MessageSquareText size={18} />{t('Feedback')}{todo > 0 && <span className="lf-count">{todo}</span>}</NavLink>
              <NavLink href="/studio/instruction-reports" match="/studio/instruction-reports" plain><BookOpenCheck size={18} />{t('Instruction reports')}{reports > 0 && <span className="lf-count">{reports}</span>}</NavLink>
              {/* 포트폴리오 (S1): Studio 안의 화면이 생기기 전까지는 설정의 프로필 편집으로 간다 */}
              <NavLink href="/settings/profile" match="/settings/profile" plain><UserRound size={18} />{t('Portfolio')}<span className="lf-studio__navnote">{t('in Settings')}</span></NavLink>
              <NavLink href="/studio/stats" match="/studio/stats" plain><BarChart3 size={18} />{t('Analytics')}</NavLink>
              <NavLink href="/studio/import" match="/studio/import" plain><Import size={18} />{t('Import')}</NavLink>
            </nav>
            <div className="lf-studio__foot">
              <Link href="/explore" className="lf-studio__footlink"><ArrowLeft size={16} />{t('Back to Lefa')}</Link>
              <Link href="/notifications" className="lf-studio__footlink"><Bell size={16} />{t('Notifications')}{unread > 0 && <span className="lf-count">{unread}</span>}</Link>
              <button type="button" className="lf-studio__footlink" onClick={() => setTour(true)}><CircleHelp size={16} />{t('Studio tour')}</button>
              <Link href={viewer.handle ? profileHref(me) : '/settings/profile'} className="lf-studio__me">
                <CreatorAvatar c={me} size="sm" />
                <span className="lf-grow" style={{ minWidth: 0 }}><b className="lf-clamp1">{viewer.displayName}</b><span className="lf-caption">{t('View public profile')}</span></span>
                <ChevronRight size={16} className="lf-muted" />
              </Link>
            </div>
          </aside>
          <main className="lf-studio__main"><Outlet /></main>
          <StudioTour open={tour} onClose={() => setTour(false)} />
        </div>
      </LoginPromptProvider>
    </Suspense>
  );
}

export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
