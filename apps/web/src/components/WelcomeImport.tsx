import { Import } from 'lucide-react';
import { useState } from 'react';
import { dismissHint } from '@/actions/settings';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { Button } from '@/ui';

/** 가입 직후 Explore 맨 위 (06-23, Figma E01 · Welcome): 건너뛸 수 있는 가져오기 안내. Not now를 누르면 어느 기기에서도 다시 보이지 않는다 */
export function WelcomeImport({ name }: { name: string }) {
  const [shown, setShown] = useState(true); const t = useT();
  if (!shown) return null;
  return (
    <section className="lf-panel lf-welcome" aria-label={t('Welcome')}>
      <span className="lf-import-cta__icon" aria-hidden><Import size={20} /></span>
      <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 0 }}>
        <b className="lf-welcome__title">{t('Welcome to Lefa, {name}', { name })}</b>
        <span className="lf-caption">{t('Already sharing your builds? Bring them over from Instagram or your photo folders — you check everything before it goes public.')}</span>
      </div>
      <div className="lf-row lf-welcome__acts" style={{ gap: 8 }}>
        <Button size="sm" variant="ghost" onClick={() => { setShown(false); void dismissHint('welcome_import'); }}>{t('Not now')}</Button>
        <LinkButton href="/studio/import" size="sm" variant="primary">{t('Import your builds')}</LinkButton>
      </div>
    </section>
  );
}
