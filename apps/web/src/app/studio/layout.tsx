import { ArrowLeft, FileText, FolderOpen, LayoutDashboard, MessageSquareText, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { LinkButton } from '@/components/LinkButton';
import { LoginPromptProvider } from '@/components/LoginPrompt';
import { Logo } from '@/components/Logo';
import { NavLink } from '@/components/NavLink';
import { UserMenu } from '@/components/UserMenu';
import { requireViewer } from '@/lib/auth';
import { studioStats } from '@/lib/queries/studio';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';

export const metadata: Metadata = { title: { template: '%s · Studio · Lefa', default: 'Studio · Lefa' } };

// 스튜디오는 헤더 없이 사이드바 하나로
export default async function StudioLayout({ children }: { children: ReactNode }) {
  const viewer = await requireViewer('/studio');
  const s = await studioStats(viewer.id);
  const todo = s.open + s.review;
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
              <UserMenu viewer={viewer} theme={parseTheme((await cookies()).get(THEME_COOKIE)?.value)} />
            </div>
          </aside>
          <main className="lf-studio__main">{children}</main>
        </div>
      </LoginPromptProvider>
    </Suspense>
  );
}
