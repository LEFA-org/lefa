import { Compass } from 'lucide-react';
import { EmptyState } from '@/ui';
import { useT } from '@/lib/i18n';
import { LinkButton } from './LinkButton';
import '@/styles/media-short-link.css';

/** 없는 주소 · 지워졌거나 볼 수 없는 것 */
export function NotFound() {
  const t = useT();
  return (
    <main className="lf-page lf-notfound">
      <EmptyState icon={<Compass size={20} />} title={t('Page not found')}
        description={t('It may have been removed, made private, or the link is wrong.')}
        actions={<LinkButton href="/explore" variant="primary">{t('Go to Explore')}</LinkButton>} />
    </main>
  );
}
