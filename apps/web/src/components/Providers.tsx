import type { ReactNode } from 'react';
import { en, ko, LocaleProvider, ToastProvider } from 'ultima-ds';
import { ultimaJa } from '@/i18n/ultima-ja';
import { I18nProvider, type Locale } from '@/lib/i18n';

const ULTIMA = { en, ko, ja: ultimaJa };

export function Providers({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <I18nProvider locale={locale}>
      <LocaleProvider strings={ULTIMA[locale]}>
        <ToastProvider>{children}</ToastProvider>
      </LocaleProvider>
    </I18nProvider>
  );
}
