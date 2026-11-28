import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import 'wanted-sans/fonts/webfonts/variable/split/WantedSansVariable.css';
import 'ultima-ds/styles.css';
import './globals.css';
import { Providers } from '@/components/Providers';
import { parseTheme, THEME_COOKIE, THEME_SCRIPT } from '@/lib/theme';

export const metadata: Metadata = {
  title: { default: 'Lefa', template: '%s · Lefa' },
  description: 'Share LEGO builds in 3D — pose them, pin comments on parts, and build them yourself.',
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' }],
  width: 'device-width', initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const pref = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    // 'system'은 서버가 기기 설정을 모른다 — 다크로 그려 두고 THEME_SCRIPT가 첫 그림 전에 고친다
    <html lang="en" data-theme={pref === 'light' ? 'light' : 'dark'} data-theme-pref={pref} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
