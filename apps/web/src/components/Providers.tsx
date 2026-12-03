import type { ReactNode } from 'react';
import { en, ko, LocaleProvider, ToastProvider } from 'ultima-ds';
import { ultimaJa } from '@/i18n/ultima-ja';
import { ConfirmProvider } from '@/components/Confirm';
import { I18nProvider, type Locale } from '@/lib/i18n';

const ULTIMA = { en, ko, ja: ultimaJa };

export function Providers({ locale, now, children }: { locale: Locale; now: number; children: ReactNode }) {
  return (
    <I18nProvider locale={locale} now={now}>
      <LocaleProvider strings={ULTIMA[locale]}>
        <ToastProvider><ConfirmProvider>{children}</ConfirmProvider></ToastProvider>
      </LocaleProvider>
    </I18nProvider>
  );
}
