import { BarChart3 } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { EmptyState, SegmentedControl } from '@/ui';
import type { load } from '@api/loaders/studio-stats';

export const clientLoader = apiClientLoader<typeof load>('studio-stats');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Analytics');

const KPI = [['views', 'Views'], ['saves', 'Saves'], ['likes', 'Likes'], ['comments', 'Comments'], ['followers', 'New followers']] as const;

/** Studio › Analytics (04-10, Figma ST01 · S1에서 Stats → Analytics, 주소는 /studio/stats 그대로): 기간마다 조회 · 저장 · 좋아요 · 댓글 · 새 팔로워와 그 앞 기간 견줌, 날마다 조회, 작품마다 */
export default function Stats() {
  const { stats: s } = useLoaderData<typeof clientLoader>();
  const sp = useSearchParams(); const path = usePathname(); const router = useRouter(); const t = useT();
  const n = t.num;
  const day = (d: string) => t.date(`${d}T00:00:00Z`, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const setDays = (d: string) => { const q = new URLSearchParams(sp); if (d === '30') q.delete('days'); else q.set('days', d); router.replace(`${path}?${q}`, { scroll: false }); };
  const max = Math.max(1, ...s.series.map((d) => d.views));
  const empty = Object.values(s.totals).every((v) => !v);
  return (
    <div className="lf-stack lf-cstats" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 2 }}><h1 className="lf-title">{t('Analytics')}</h1><span className="lf-caption">{t('How people found and reacted to your work on Lefa')}</span></div>
        <SegmentedControl aria-label={t('Period')} size="sm" value={String(s.days)} onValueChange={setDays} options={[{ value: '7', label: t.plural(7, 'day') }, { value: '30', label: t.plural(30, 'day') }, { value: '90', label: t.plural(90, 'day') }]} />
      </div>
      <div className="lf-cstats__kpis">
        {KPI.map(([k, l], i) => {
          const c = s.change[k];
          return (
            <div key={k} className="lf-panel lf-stack" style={{ gap: 4 }}>
              <span className="lf-caption">{t(l)}</span>
              <b className="lf-cstats__num">{n(s.totals[k])}</b>
              <span className="lf-caption" data-trend={c === null ? undefined : c < 0 ? 'down' : 'up'}>
                {c === null ? t('Nothing to compare yet') : i === 0 ? t('{pct} vs the {n} days before', { pct: `${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(c)}%`, n: s.days }) : `${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(c)}%`}
              </span>
            </div>
          );
        })}
      </div>
      {empty ? <EmptyState icon={<BarChart3 size={20} />} title={t('Nothing yet in this period')} description={t('When people open, save, like or comment on your published work, it shows up here.')} /> : <>
        <section className="lf-panel lf-stack" aria-label={t('Views by day')} style={{ gap: 12 }}>
          <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Views by day')}</h2>
          <div className="lf-cstats__bars" role="img" aria-label={t('Views by day: most {n} on one day', { n: max })}>
            {s.series.map((d) => <span key={d.day} className="lf-cstats__bar" style={{ height: `${Math.max(2, (d.views / max) * 100)}%` }} title={`${day(d.day)}: ${t.plural(d.views, 'view')}`} />)}
          </div>
          <div className="lf-row lf-row--between lf-caption"><span>{day(s.series[0]!.day)}</span><span>{day(s.series.at(-1)!.day)}</span></div>
        </section>
        {s.items.length > 0 && (
          <div className="lf-panel lf-cstats__table" role="table" aria-label={t('By project or post')}>
            <div role="row" className="lf-cstats__tr lf-caption"><span role="columnheader">{t('Project or post')}</span><span role="columnheader">{t('Views')}</span><span role="columnheader">{t('Saves')}</span><span role="columnheader">{t('Likes')}</span><span role="columnheader">{t('Comments')}</span></div>
            {s.items.map((it) => (
              <div role="row" key={`${it.kind}:${it.id}`} className="lf-cstats__tr">
                <span role="cell" className="lf-clamp1"><Link href={it.kind === 'post' ? `/posts/${it.id}` : `/projects/${it.id}`}>{it.title}</Link></span>
                <span role="cell">{n(it.views)}</span><span role="cell">{n(it.saves)}</span><span role="cell">{n(it.likes)}</span><span role="cell">{n(it.comments)}</span>
              </div>
            ))}
          </div>
        )}
      </>}
      <p className="lf-caption">{t('How we count: a view is one person (or browser) opening a page once a day; your own visits and bots aren’t counted. Numbers from Instagram or other sites are never added. Nobody else sees these numbers.')}</p>
    </div>
  );
}
