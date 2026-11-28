'use client';
import type { ReactNode } from 'react';
import { en, LocaleProvider, ToastProvider } from 'ultima-ds';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider strings={en}>
      <ToastProvider>{children}</ToastProvider>
    </LocaleProvider>
  );
}
