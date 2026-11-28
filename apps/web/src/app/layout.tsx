import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import 'wanted-sans/fonts/webfonts/variable/split/WantedSansVariable.css';
import 'ultima-ds/styles.css';
import './globals.css';
import { Providers } from '@/components/Providers';

export const metadata: Metadata = {
  title: { default: 'Lefa', template: '%s · Lefa' },
  description: 'Share LEGO builds in 3D — pose them, pin comments on parts, and build them yourself.',
};

export const viewport: Viewport = { themeColor: '#0a0a0a', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
