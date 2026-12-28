// Media Lab v2 · My Media › Brand (IA-14 · /studio/media/brands, ML-105): 내 브랜드 프리셋 목록 · 만들기 · 고치기 · 지우기.
// My Media의 Edit jobs · Results 탭 옆 보조 탭 (IA: "Brands는 보조 링크" — 목록 화면에서는 위 오른쪽 Brands 링크로 온다, Studio IA v2 S6). MEDIA_LAB_V2가 꺼져 있으면 404
import { Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { BrandPresets } from '@/components/media/BrandPresets';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-media-brands';

export const clientLoader = apiClientLoader<typeof load>('studio-media-brands');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError';
export const meta = () => studioTitle('Saved kits');

export default function StudioMediaBrands() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT();
  return (
    <div className="lf-stack lf-mlist lf-mv2">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Media Lab')}</h1>
          <p className="lf-muted">{t('A saved kit keeps your logo and colours the same across videos and images. You can make a video without one.')}</p>
        </div>
        <LinkButton href="/studio/media/new" icon={<Plus size={16} />} variant="secondary">{t('New project')}</LinkButton>
      </div>
      <nav className="lf-mtabs" aria-label={t('Media')}>
        <Link href="/studio/media" scroll={false}>{t('Edit jobs')}</Link>
        <Link href="/studio/media?tab=exports" scroll={false}>{t('Results')}</Link>
        <Link href="/studio/media/brands" aria-current="page" scroll={false}>{t('Saved kits')}</Link>
      </nav>
      <BrandPresets presets={d.presets} limit={d.limit} />
    </div>
  );
}
