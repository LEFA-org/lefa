// 승인본 화면(P02 · P03)과 볼 수 없음 화면의 틀: 로고 · 언어 · 알림 신청, 바닥의 테스터 입구 · 개인정보 · 문의. CBT의 비참여자에게는 앱 내비게이션이 없다
import { ArrowUpRight, Bell, Compass, Globe } from 'lucide-react';
import { useMatches } from 'react-router';
import { Button, DropdownMenu, EmptyState } from 'ultima-ds';
import { LanguageMenuItems } from '@/components/LanguageControls';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Logo } from '@/components/Logo';
import { WaitlistButton } from '@/components/waitlist/WaitlistButton';
import { LOCALE_NAMES, useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { CBT_CONFIG } from '@api/lib/cbt-config';
import '@/components/waitlist/waitlist.css';
import '@/styles/publication.css';

/** 작업 화면 · API가 참여자 전용인 단계 (CBT · 설정 오류). 화면 모양만 정한다 — 권한은 서버가 본다 */
export const useGated = () => { const { phase } = useRoot(); return phase === 'CBT' || phase === 'CLOSED'; };
/** 앱 머리(검색 · Explore · Studio)를 빼는 때: 단계 게이트 중의 승인본 화면, 그리고 CBT의 main · 비참여자의 볼 수 없음 화면 */
export function useBareChrome(missing = false): boolean {
  const { site, access } = useRoot(); const gated = useGated(); const matches = useMatches();
  if (!gated) return false;
  if (matches.some((m) => { const d = m.loaderData as object | undefined; return !!d && ('publication' in d || 'publicCreator' in d); })) return true;
  return missing && (site === 'main' || (access !== 'member' && access !== 'staff'));
}

export function PublicHeader({ entry }: { entry: 'work' | 'creator' }) {
  const t = useT();
  return (
    <header className="lf-wlpage__head lf-pubhead">
      <div className="lf-wlpage__bar">
        <Link href="/" className="lf-wlpage__brand" aria-label={t('Lefa home')}><Logo /><span>Lefa</span></Link>
        <span className="lf-pubhead__end">
          <span className="lf-wlpage__lang">
            <DropdownMenu aria-label={t('Language')} width={180} trigger={<Button variant="ghost" leadingIcon={<Globe size={18} />} aria-label={t('Language')}>{LOCALE_NAMES[t.locale]}</Button>}>
              <LanguageMenuItems />
            </DropdownMenu>
          </span>
          <WaitlistButton entry={entry}><span className="lf-pubhead__long">{t('Get the open alert')}</span><span className="lf-pubhead__short">{t('Get alerts')}</span></WaitlistButton>
        </span>
      </div>
    </header>
  );
}

export function PublicFooter() {
  const t = useT(); const { betaUrl } = useRoot(); const contact = CBT_CONFIG.contact;
  return (
    <footer className="lf-wlpage__foot">
      <div className="lf-wlpage__bar">
        <div className="lf-wlpage__links">
          {betaUrl && <a className="ult-button" data-variant="ghost" data-size="md" href={`${betaUrl.replace(/\/$/, '')}/login`}><span className="ult-button__label">{t('Closed beta testers, come in here')}</span><span className="ult-button__icon" aria-hidden><ArrowUpRight size={16} /></span></a>}
        </div>
        <nav className="lf-wlpage__links" aria-label={t('Legal')}>
          <LinkButton href="/privacy" variant="ghost">{t('Privacy Policy')}</LinkButton>
          {contact && <a className="ult-button" data-variant="ghost" data-size="md" href={`mailto:${contact}`}><span className="ult-button__label">{t('Contact us')}</span></a>}
        </nav>
      </div>
    </footer>
  );
}

/** P02 · P03의 404: 비공개 · 철회 · 없는 것이 모두 같은 화면이다 (존재를 알리지 않는다) */
export function PublicUnavailable({ kind }: { kind: 'work' | 'creator' }) {
  const t = useT();
  return (
    <div className="lf-pubpage">
      <meta name="robots" content="noindex" />
      <PublicHeader entry={kind} />
      <main className="lf-pubmissing">
        <EmptyState icon={<Compass size={20} />} title={t(kind === 'work' ? 'This work can’t be viewed' : 'This gallery can’t be viewed')}
          description={t('It was made private or deleted. The link may also be wrong.')}
          actions={<div className="lf-pubmissing__actions">
            <LinkButton href="/" variant="primary" full>{t('Go to the Lefa home')}</LinkButton>
            <WaitlistButton entry={kind} variant="secondary" fullWidth leadingIcon={<Bell size={16} />} />
          </div>} />
      </main>
      <PublicFooter />
    </div>
  );
}
