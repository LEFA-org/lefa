import { Suspense } from 'react';
import { isRouteErrorResponse, Outlet, useLocation, useNavigation, useRouteError } from 'react-router';
import { Header } from '@/components/Header';
import { PublicUnavailable, useBareChrome } from '@/components/publication/PublicShell';
import { LoginPromptProvider } from '@/components/LoginPrompt';
import { NotFound } from '@/components/NotFound';
import { ServerError } from '@/components/ServerError';
import { FeedSkeleton, GridSkeleton } from '@/components/Skeletons';

export default function SiteLayout() {
  const bare = useBareChrome(); // 승인본 화면은 자기 머리 · 바닥을 그린다 (앱 내비게이션 없음)
  return (
    <Suspense>
      <LoginPromptProvider>
        {!bare && <Header />}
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
  const e = useRouteError(); const { pathname } = useLocation();
  const missing = isRouteErrorResponse(e) && e.status === 404;
  const bare = useBareChrome(missing);
  // CBT의 비참여자가 볼 수 없는 작품 · 전시관: 앱 머리 없이 P02 · P03의 안내로
  const kind = /^\/projects\/[^/]+$/.test(pathname) ? 'work' : /^\/(u\/|@|%40)[^/]+$/.test(pathname) ? 'creator' : null;
  if (missing && bare && kind) return <LoginPromptProvider><PublicUnavailable kind={kind} /></LoginPromptProvider>;
  return (
    <LoginPromptProvider>
      <Header />
      {missing ? <NotFound /> : <ServerError />}
    </LoginPromptProvider>
  );
}
