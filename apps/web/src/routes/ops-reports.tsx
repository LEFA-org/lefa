import { Check } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { timeAgo } from '@api/lib/view';
import Link from '@/components/Link';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { EmptyState, Tag } from '@/ui';
import type { load } from '@api/loaders/ops-reports';

export const clientLoader = apiClientLoader<typeof load>('ops-reports');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Reports · Ops');

type D = Loaded<typeof load>;
const STATE: Record<string, [string, 'warning' | 'info' | 'success' | 'neutral']> = { open: ['Waiting', 'warning'], reviewing: ['Reviewing', 'info'], actioned: ['Actioned', 'success'], dismissed: ['Dismissed', 'neutral'], reviewed: ['Reviewed', 'neutral'] };

export function Target({ t }: { t: D['groups'][number]['target'] }) {
  return (
    <span className="lf-row" style={{ gap: 10, alignItems: 'center', minWidth: 0 }}>
      {t.imageUrl ? <img src={t.imageUrl} alt="" width={40} height={40} className="lf-ops-thumb" /> : <span className="lf-ops-thumb" aria-hidden />}
      <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}><span className="lf-ops-ttl">{t.title}</span><span className="lf-caption">{t.sub}{t.hiddenAt ? ' · hidden' : ''}</span></span>
    </span>
  );
}

// Ops › Reports (Figma MOD01): 같은 대상의 신고는 한 줄 — 한 번에 검토한다 (13-03)
export default function OpsReports() {
  const { tab, groups, counts, appeals } = useLoaderData<typeof clientLoader>();
  const chips = [['waiting', 'Waiting', counts.waiting], ['reviewing', 'Reviewing', counts.reviewing], ['done', 'Done', null], ['all', 'All', null]] as const;
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      {appeals.length > 0 && (
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label="Appeals">
          <h2 className="lf-h2">Appeals · {appeals.length}</h2>
          {appeals.map((a) => <Link key={a.id} href={`/ops/reports/${a.target.kind}/${a.target.id}`} className="lf-row lf-row--between" style={{ gap: 12 }}>
            <Target t={a.target} /><span className="lf-caption lf-ops-clip">“{a.body}”</span><span className="lf-caption lf-nowrap">{timeAgo(a.at)}</span></Link>)}
        </section>
      )}
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-cm-filterchips" role="list">{chips.map(([x, label, n]) => (
          <Link key={x} role="listitem" href={`/ops/reports${x === 'waiting' ? '' : `?s=${x}`}`} className="lf-cm-fchip" aria-current={tab === x ? 'page' : undefined}>{tab === x && <Check size={14} aria-hidden />}{label}{n !== null && <span>· {n}</span>}</Link>
        ))}</div>
        <span className="lf-caption">Reports on the same thing are reviewed together</span>
      </div>
      {groups.length ? (
        <div className="lf-panel lf-cm-flush"><table className="lf-table"><thead><tr><th>Reported</th><th>Reasons</th><th className="lf-num">Reports</th><th className="lf-num">First</th><th>Assignee</th><th>State</th></tr></thead>
          <tbody>{groups.map((g) => { const [label, tone] = STATE[g.status] ?? ['Open', 'warning'];
            return <tr key={`${g.kind}:${g.id}`}>
              <td><Link href={`/ops/reports/${g.kind}/${g.id}`}><Target t={g.target} /></Link></td>
              <td className="lf-caption">{g.reasons.map((r) => `${r.label} × ${r.n}`).join(', ')}</td>
              <td className="lf-num">{g.reports}</td><td className="lf-num lf-nowrap">{timeAgo(g.first)}</td>
              <td>{g.assignee ?? '—'}</td><td><Tag color={tone}>{label}</Tag></td></tr>; })}</tbody></table></div>
      ) : <EmptyState title="Nothing here" description={tab === 'waiting' ? 'No reports are waiting.' : undefined} />}
    </div>
  );
}
