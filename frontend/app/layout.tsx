import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import 'wanted-sans/fonts/webfonts/variable/split/WantedSansVariable.css';
import '@lefa/ui/styles.css';
import './app.css';
import { Header } from '@/components/Header';

export const metadata: Metadata = {
  title: { default: 'LEFA', template: '%s · LEFA' },
  description: '창작자가 작품을 공개하고, 누구나 발견해 부품을 준비하고 조립·완성하는 창작 플랫폼',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <a href="#main" className="skip-link">본문으로 건너뛰기</a>
        <Header />
        <main id="main" className="lefa-container site-main" tabIndex={-1}>{children}</main>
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
      </body>
    </html>
  );
}
