// 미리보기의 "관련 정보" (S03): 작품 화면(StoryPage)의 본문 아래 칸과 같은 것. 링크 없이 보여 주기만 한다
import { ChevronRight } from 'lucide-react';
import { STATUS_TEXT } from '@/lib/exhibition';
import { useT } from '@/lib/i18n';
import { SERIES_SCREEN } from '@api/lib/creator-series-config';
import { dayIn, exhibitionStatus } from '@api/lib/creator-series-rules';
import type { StoryRelated } from '@api/lib/story';

export function RelatedPreview({ related, selected }: { related: StoryRelated; selected: boolean }) {
  const t = useT();
  const day = (iso: string) => t.date(`${iso}T00:00:00Z`, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const series = [related.series, ...related.moreSeries].flatMap((s) => (s ? [s] : []));
  const empty = !series.length && !related.exhibitions.length;
  if (empty && !selected) return null;
  return (
    <>
      <section className="lf-se-preview__related" data-selected={selected || undefined} aria-label={t('Related information')}>
        <span className="lf-caption">{t('Related information')}</span>
        {series.map((s) => (
          <div key={s.id} className="lf-story__rel">
            {s.cover ? <img src={s.cover} alt="" loading="lazy" /> : <span />}
            <span><span className="lf-caption">{t('Series')}</span><b>{s.title}</b><span className="lf-caption">{t('{i} of {n}', { i: s.position, n: s.count })}</span></span>
            <ChevronRight size={16} aria-hidden />
          </div>
        ))}
        {related.exhibitions.map((e) => {
          const is = exhibitionStatus(e.startsOn, e.endsOn, dayIn(SERIES_SCREEN.timeZone));
          return (
            <div key={e.id} className="lf-story__rel">
              {e.cover ? <img src={e.cover} alt="" loading="lazy" /> : <span />}
              <span><span className="lf-caption">{t('Exhibition')}</span><b>{e.title}</b><span className="lf-caption">{[e.startsOn && `${day(e.startsOn)}${e.endsOn ? ` – ${day(e.endsOn)}` : ''}`, is && t.ctx(STATUS_TEXT[is], 'exhibition')].filter(Boolean).join(' · ')}</span></span>
              <ChevronRight size={16} aria-hidden />
            </div>
          );
        })}
        {empty && <span className="lf-muted">{t('None yet.')}</span>}
      </section>
      {related.next && related.series && (
        <section className="lf-se-preview__next" aria-label={t('Next in {series}', { series: related.series.title })}>
          <span className="lf-caption">{t('Next in {series}', { series: related.series.title })}</span>
          <span className="lf-story__nextimg">{related.next.cover && <img src={related.next.cover} alt="" loading="lazy" />}</span>
          <b>{related.next.title}</b>
        </section>
      )}
    </>
  );
}
