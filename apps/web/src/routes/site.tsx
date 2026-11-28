import { Suspense } from 'react';
import { isRouteErrorResponse, Outlet, useLocation, useNavigation, useRouteError } from 'react-router';
import { Header } from '@/components/Header';
import { LoginPromptProvider } from '@/components/LoginPrompt';
import { NotFound } from '@/components/NotFound';
import { ServerError } from '@/components/ServerError';
import { FeedSkeleton, GridSkeleton } from '@/components/Skeletons';

export default function SiteLayout() {
  return (
    <Suspense>
      <LoginPromptProvider>
        <Header />
        <PendingOr><Outlet /></PendingOr>
      </LoginPromptProvider>
    </Suspense>
  );
}

// 다른 둘러보기 화면으로 옮겨 가는 동안은 뼈대를 먼저 보인다 (같은 화면 안에서 거르기 · 탭을 바꿀 때는 그 화면이 알아서)
function PendingOr({ children }: { children: React.ReactNode }) {
  const nav = useNavigation(); const here = useLocation();
  const to = nav.state === 'loading' ? nav.location : null;
  if (!to || to.pathname === here.pathname) return <>{children}</>;
  if (to.pathname === '/explore') return new URLSearchParams(to.search).get('view') === 'gallery' ? <GridSkeleton /> : <FeedSkeleton />;
  if (to.pathname === '/search' || to.pathname === '/creators') return <GridSkeleton />;
  return <>{children}</>;
}

// 화면 데이터가 404면 머리는 두고 본문만 바꾼다
export function ErrorBoundary() {
  const e = useRouteError();
  return (
    <LoginPromptProvider>
      <Header />
      {isRouteErrorResponse(e) && e.status === 404 ? <NotFound /> : <ServerError />}
    </LoginPromptProvider>
  );
}
