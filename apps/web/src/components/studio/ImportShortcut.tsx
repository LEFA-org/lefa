import { Import, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LinkButton } from '@/components/LinkButton';
import { IconButton } from '@/ui';
import { useT } from '@/lib/i18n';

const KEY = 'lefa.importShortcut.dismissed';

/** 대시보드 · 작품이 적은 창작자에게 가져오기를 권한다 (Figma IMP-E2). 닫으면 이 기기에서는 다시 보이지 않는다 */
export function ImportShortcut() {
  const [show, setShow] = useState(false); const t = useT();
  useEffect(() => { try { setShow(localStorage.getItem(KEY) !== '1'); } catch { setShow(true); } }, []);
  if (!show) return null;
  const close = () => { try { localStorage.setItem(KEY, '1'); } catch { /* 저장 못 해도 지금은 닫는다 */ } setShow(false); };
  return (
    <section className="lf-panel lf-import-cta" aria-label={t('Import creations')}>
      <span className="lf-import-cta__icon" aria-hidden><Import size={20} /></span>
      <div className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
        <b className="lf-import-cta__title">{t('Bring in your existing builds')}</b>
        <span className="lf-caption">{t('Import Instagram posts or photo folders as project drafts — you review before anything goes public.')}</span>
      </div>
      <LinkButton href="/studio/import" size="sm">{t('Import creations')}</LinkButton>
      <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Dismiss')} onClick={close} />
    </section>
  );
}

/** 내 프로필 · 작품이 적을 때 (Figma IMP-ST "own profile CTA") */
export function ProfileImportCta() {
  const t = useT();
  return (
    <section className="lf-panel lf-import-cta" aria-label={t('Import creations')}>
      <span className="lf-import-cta__icon" aria-hidden><Import size={20} /></span>
      <div className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
        <b className="lf-import-cta__title">{t('Your builds live elsewhere too?')}</b>
        <span className="lf-caption">{t('Import posts from Instagram or photo folders to fill your portfolio.')}</span>
      </div>
      <LinkButton href="/studio/import/new" size="sm">{t('Import creations')}</LinkButton>
    </section>
  );
}
