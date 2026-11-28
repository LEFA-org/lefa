import { Suspense } from 'react';
import { isRouteErrorResponse, Outlet, useRouteError } from 'react-router';
import { Header } from '@/components/Header';
import { LoginPromptProvider } from '@/components/LoginPrompt';
import { NotFound } from '@/components/NotFound';
import { ServerError } from '@/components/ServerError';

export default function SiteLayout() {
  return (
    <Suspense>
      <LoginPromptProvider>
        <Header />
        <Outlet />
      </LoginPromptProvider>
    </Suspense>
  );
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
