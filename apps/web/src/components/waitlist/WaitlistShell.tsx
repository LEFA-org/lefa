// /waitlist · 철회 · 재신청 확인 화면의 틀: 로고 · 언어, 바닥의 테스터 입구 · 개인정보 · 문의. 앱 내비게이션은 없다
import type { ReactNode } from 'react';
import { ArrowUpRight, Globe } from 'lucide-react';
import { Button, DropdownMenu } from 'ultima-ds';
import { LanguageMenuItems } from '@/components/LanguageControls';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Logo } from '@/components/Logo';
import { LOCALE_NAMES, useT } from '@/lib/i18n';
import './waitlist.css';

export function WaitlistShell({ betaUrl, contact, children }: { betaUrl: string; contact: string; children: ReactNode }) {
  const t = useT();
  return (
    <div className="lf-wlpage">
      <header className="lf-wlpage__head">
        <div className="lf-wlpage__bar">
          <Link href="/" className="lf-wlpage__brand" aria-label={t('Lefa home')}><Logo /><span>Lefa</span></Link>
          <span className="lf-wlpage__lang">
            <DropdownMenu aria-label={t('Language')} width={180} trigger={<Button variant="ghost" leadingIcon={<Globe size={18} />} aria-label={t('Language')}>{LOCALE_NAMES[t.locale]}</Button>}>
              <LanguageMenuItems />
            </DropdownMenu>
          </span>
        </div>
      </header>
      <main className="lf-wlpage__main"><div className="lf-wlpage__card">{children}</div></main>
      <footer className="lf-wlpage__foot">
        <div className="lf-wlpage__bar">
          <div className="lf-wlpage__links">
            {betaUrl && <LinkButton href={betaUrl} variant="ghost" trailing={<ArrowUpRight size={16} />}>{t('Closed beta testers, come in here')}</LinkButton>}
          </div>
          <nav className="lf-wlpage__links" aria-label={t('Legal')}>
            <LinkButton href="/privacy" variant="ghost">{t('Privacy Policy')}</LinkButton>
            {contact && <a className="ult-button" data-variant="ghost" data-size="md" href={`mailto:${contact}`}><span className="ult-button__label">{t('Contact us')}</span></a>}
          </nav>
        </div>
      </footer>
    </div>
  );
}
