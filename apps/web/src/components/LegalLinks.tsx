import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';

/** 약관 · 개인정보 · 저작권으로 가는 길 — 둘러보기 옆 칸이 숨는 1100px 아래에서만 보인다 (.lf-legal). 로그인 전후에 모두 닿는 둘러보기와, 설정 아래에 둔다 */
export function LegalLinks() {
  const t = useT();
  return (
    <nav className="lf-legal" aria-label={t('Legal')}>
      <LinkButton href="/terms" variant="ghost" size="sm">{t('Terms')}</LinkButton>
      <LinkButton href="/privacy" variant="ghost" size="sm">{t('Privacy')}</LinkButton>
      <LinkButton href="/copyright" variant="ghost" size="sm">{t('Copyright')}</LinkButton>
    </nav>
  );
}
