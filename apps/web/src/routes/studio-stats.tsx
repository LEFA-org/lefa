import { BarChart3 } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { EmptyState, SegmentedControl } from '@/ui';
import type { load } from '@api/loaders/studio-stats';

export const clientLoader = apiClientLoader<typeof load>('studio-stats');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Stats');

const n = (x: number) => x.toLocaleString('en');
const KPI = [['views', 'Views'], ['saves', 'Saves'], ['likes', 'Likes'], ['comments', 'Comments'], ['followers', 'New followers']] as const;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Studio › Stats (04-10, Figma ST01): 기간마다 조회 · 저장 · 좋아요 · 댓글 · 새 팔로워와 그 앞 기간 견줌, 날마다 조회, 작품마다 */
export default function Stats() {
  const { stats: s } = useLoaderData<typeof clientLoader>();
  const sp = useSearchParams(); const path = usePathname(); const router = useRouter();
  const setDays = (d: string) => { const q = new URLSearchParams(sp); if (d === '30') q.delete('days'); else q.set('days', d); router.replace(`${path}?${q}`, { scroll: false }); };
  const max = Math.max(1, ...s.series.map((d) => d.views));
  const empty = Object.values(s.totals).every((v) => !v);
  return (
    <div className="lf-stack lf-cstats" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 2 }}><h1 className="lf-title">Stats</h1><span className="lf-caption">How people found and reacted to your work on Lefa</span></div>
        <SegmentedControl aria-label="Period" size="sm" value={String(s.days)} onValueChange={setDays} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} />
      </div>
      <div className="lf-cstats__kpis">
        {KPI.map(([k, l], i) => {
          const c = s.change[k];
          return (
            <div key={k} className="lf-panel lf-stack" style={{ gap: 4 }}>
              <span className="lf-caption">{l}</span>
              <b className="lf-cstats__num">{n(s.totals[k])}</b>
              <span className="lf-caption" data-trend={c === null ? undefined : c < 0 ? 'down' : 'up'}>
                {c === null ? 'Nothing to compare yet' : `${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(c)}%${i === 0 ? ` vs the ${s.days} days before` : ''}`}
              </span>
            </div>
          );
        })}
      </div>
      {empty ? <EmptyState icon={<BarChart3 size={20} />} title="Nothing yet in this period" description="When people open, save, like or comment on your published work, it shows up here." /> : <>
        <section className="lf-panel lf-stack" aria-label="Views by day" style={{ gap: 12 }}>
          <h2 className="lf-h2" style={{ fontSize: 16 }}>Views by day</h2>
          <div className="lf-cstats__bars" role="img" aria-label={`Views by day: most ${n(max)} on one day`}>
            {s.series.map((d) => <span key={d.day} className="lf-cstats__bar" style={{ height: `${Math.max(2, (d.views / max) * 100)}%` }} title={`${day(d.day)}: ${n(d.views)} ${d.views === 1 ? 'view' : 'views'}`} />)}
          </div>
          <div className="lf-row lf-row--between lf-caption"><span>{day(s.series[0]!.day)}</span><span>{day(s.series.at(-1)!.day)}</span></div>
        </section>
        {s.items.length > 0 && (
          <div className="lf-panel lf-cstats__table" role="table" aria-label="By project or post">
            <div role="row" className="lf-cstats__tr lf-caption"><span role="columnheader">Project or post</span><span role="columnheader">Views</span><span role="columnheader">Saves</span><span role="columnheader">Likes</span><span role="columnheader">Comments</span></div>
            {s.items.map((it) => (
              <div role="row" key={`${it.kind}:${it.id}`} className="lf-cstats__tr">
                <span role="cell" className="lf-clamp1"><Link href={it.kind === 'post' ? `/posts/${it.id}` : `/projects/${it.id}`}>{it.title}</Link></span>
                <span role="cell">{n(it.views)}</span><span role="cell">{n(it.saves)}</span><span role="cell">{n(it.likes)}</span><span role="cell">{n(it.comments)}</span>
              </div>
            ))}
          </div>
        )}
      </>}
      <p className="lf-caption">How we count: a view is one person (or browser) opening a page once a day; your own visits and bots aren’t counted. Numbers from Instagram or other sites are never added. Nobody else sees these numbers.</p>
    </div>
  );
}
