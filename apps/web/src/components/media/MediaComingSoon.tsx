// Media Lab이 꺼져 있을 때(MEDIA_LAB=0) Media 주소로 들어오면 404 대신 보이는 "준비 중" 안내.
// Studio 쪽은 Studio 틀 안에서, Tools 쪽은 공개 화면에서 그린다
import { Clapperboard } from 'lucide-react';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { usePathname } from '@/lib/navigation';
import { EmptyState } from '@/ui';

export function MediaComingSoon() {
  const t = useT(); const tools = usePathname().startsWith('/tools');
  const state = (
    <EmptyState icon={<Clapperboard size={20} />} title={t('Media Lab is coming soon')}
      description={t('We’re getting it ready. Everything else works as usual.')}
      actions={tools ? <LinkButton href="/tools" variant="primary">{t('Back to Tools')}</LinkButton> : <LinkButton href="/studio" variant="primary">{t('Back to Studio')}</LinkButton>} />
  );
  return <div data-testid="media-coming-soon">{tools ? <main className="lf-page lf-notfound">{state}</main> : state}</div>;
}
