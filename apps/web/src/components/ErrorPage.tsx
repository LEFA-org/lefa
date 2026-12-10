import { isRouteErrorResponse, useRouteError } from 'react-router';
import Link from './Link';
import { Logo } from './Logo';
import { NotFound } from './NotFound';
import { ServerError } from './ServerError';
import { useT } from '@/lib/i18n';

// 사이트 머리가 없는 곳(루트 · 스튜디오 · 로그인)의 오류 화면: 로고 띠 + 404 또는 실패 안내
// 레이아웃마다 두는 건 오류가 루트까지 올라가 문서 전체를 다시 그리지 않게 하려는 것
export function ErrorPage() {
  const e = useRouteError(); const t = useT();
  return (
    <>
      <header className="lf-notfound__bar"><Link href="/explore" aria-label={t('Lefa home')} className="lf-logolink"><Logo /></Link></header>
      {isRouteErrorResponse(e) && e.status === 404 ? <NotFound /> : <ServerError />}
    </>
  );
}
