import { Suspense, type ReactNode } from 'react';
import { Header } from '@/components/Header';
import { LoginPromptProvider } from '@/components/LoginPrompt';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <LoginPromptProvider>
        <Header />
        {children}
      </LoginPromptProvider>
    </Suspense>
  );
}
