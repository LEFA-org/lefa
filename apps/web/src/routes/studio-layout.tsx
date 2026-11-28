import { ArrowLeft, FileText, FolderOpen, LayoutDashboard, MessageSquareText, Plus } from 'lucide-react';
import { Suspense } from 'react';
import { Outlet, useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { LoginPromptProvider } from '@/components/LoginPrompt';
import { Logo } from '@/components/Logo';
import { NavLink } from '@/components/NavLink';
import { UserMenu } from '@/components/UserMenu';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRoot } from '@/lib/root';
import type { load } from '@api/loaders/studio-layout';

export const clientLoader = apiClientLoader<typeof load>('studio-layout');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle();

// 스튜디오는 헤더 없이 사이드바 하나로
export default function StudioLayout() {
  const { viewer, todo } = useLoaderData<typeof clientLoader>();
  const { theme } = useRoot();
  return (
    <Suspense>
      <LoginPromptProvider>
        <div className="lf-studio">
          <aside className="lf-studio__side">
            <div className="lf-row lf-row--between"><Link href="/explore" aria-label="Lefa home" className="lf-row" style={{ gap: 10 }}><Logo /><b style={{ fontWeight: 600 }}>Studio</b></Link></div>
            <LinkButton href="/studio/projects/new" variant="primary" full icon={<Plus size={16} />}>New project</LinkButton>
            <nav className="lf-studio__nav" aria-label="Studio">
              <NavLink href="/studio" match="/studio" exact plain><LayoutDashboard size={18} />Dashboard</NavLink>
              <NavLink href="/studio/projects" match="/studio/projects" plain><FolderOpen size={18} />Projects</NavLink>
              <NavLink href="/studio/posts" match="/studio/posts" plain><FileText size={18} />Posts</NavLink>
              <NavLink href="/studio/feedback" match="/studio/feedback" plain><MessageSquareText size={18} />Feedback{todo > 0 && <span className="lf-count">{todo}</span>}</NavLink>
            </nav>
            <div className="lf-studio__foot">
              <Link href="/explore" className="lf-row lf-caption" style={{ gap: 6 }}><ArrowLeft size={14} />Back to Lefa</Link>
              <UserMenu viewer={viewer} theme={theme} />
            </div>
          </aside>
          <main className="lf-studio__main"><Outlet /></main>
        </div>
      </LoginPromptProvider>
    </Suspense>
  );
}

export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
