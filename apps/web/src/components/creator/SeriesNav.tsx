import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import type { SeriesNav as Nav } from '@api/lib/story';
import '@/styles/story.css';

export const inSeries = (workId: string, seriesId: string) => `/projects/${workId}?series=${seriesId}`;

/** 시리즈에서 들어온 작품 화면(스토리 없음)의 자리 · 이전 · 다음 작품 */
export function SeriesNav({ nav, creatorHref }: { nav: Nav; creatorHref: string }) {
  const t = useT(); const { series, prev, next } = nav;
  return (
    <nav className="lf-seriesnav" aria-label={t('Series')}>
      <Link href={`${creatorHref}/series/${series.id}`} className="lf-seriesnav__title">
        <b>{series.title}</b><span className="lf-caption">{t('{i} of {n}', { i: series.position, n: series.count })}</span>
      </Link>
      {prev && <LinkButton href={inSeries(prev.id, series.id)} variant="ghost" icon={<ArrowLeft size={16} />} aria-label={`${t('Previous work')}: ${prev.title}`}>{t('Previous work')}</LinkButton>}
      {next && <LinkButton href={inSeries(next.id, series.id)} variant="secondary" trailing={<ArrowRight size={16} />} aria-label={`${t('Next work')}: ${next.title}`}>{t('Next work')}</LinkButton>}
    </nav>
  );
}
