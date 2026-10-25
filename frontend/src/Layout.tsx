import { useEffect } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Link } from '@/components/Link';

/** Scrolls to `#id` once the target exists (page content arrives after its API response). */
function useHashScroll() {
  const { hash, pathname } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const id = decodeURIComponent(hash.slice(1));
    let tries = 0;
    const timer = setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 40) {
        clearInterval(timer);
        el?.scrollIntoView();
      }
    }, 50);
    return () => clearInterval(timer);
  }, [hash, pathname]);
}

export function Layout() {
  useHashScroll();
  return (
    <>
      <a href="#main" className="skip-link">본문으로 건너뛰기</a>
      <Header />
      <main id="main" className="lefa-container site-main" tabIndex={-1}><Outlet /></main>
      <footer className="site-footer">
        <div className="lefa-container lefa-row">
          <span className="lefa-muted">© LEFA</span>
          {/* Header hides Parts/Litor below 768px; keep them reachable on mobile. */}
          <Link href="/parts">Parts</Link>
          <Link href="/litor">Litor</Link>
          <Link href="/legal">정책</Link>
          <Link href="/legal/report">권리 침해·콘텐츠 신고</Link>
          <Link href="/legal/privacy">개인정보 처리 방침</Link>
        </div>
      </footer>
      <ScrollRestoration />
    </>
  );
}
