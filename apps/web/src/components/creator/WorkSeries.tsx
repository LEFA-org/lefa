// 이 작품이 담긴 시리즈 (R09 · 시안 59 · 63): 시리즈에서 들어온 것이 아닐 때, 공개한 시리즈의 표지 · 이름 · 몇 번째
import { ArrowRight, Images } from 'lucide-react';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import type { SeriesNav } from '@api/lib/story';
import '@/styles/story.css';

export function WorkSeries({ list, creatorHref }: { list: SeriesNav['series'][]; creatorHref: string }) {
  const t = useT();
  return (
    <section className="lf-workseries" aria-labelledby="work-series" data-testid="work-series">
      <h2 className="lf-h2" id="work-series">{t('Series this work is in')}</h2>
      <ul>
        {list.map((s) => (
          <li key={s.id}>
            <span className="lf-workseries__cover" aria-hidden>{s.cover ? <img src={s.cover} alt="" loading="lazy" /> : <Images size={24} />}</span>
            <b>{s.title}</b>
            <span className="lf-caption">{t('Work {i} of {n}', { i: s.position, n: s.count })}</span>
            <LinkButton href={`${creatorHref}/series/${s.id}`} variant="secondary" icon={<ArrowRight size={16} />} aria-label={`${t('View series')}: ${s.title}`}>{t('View series')}</LinkButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
