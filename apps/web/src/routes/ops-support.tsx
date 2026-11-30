import { Check } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/ops-support';

export const clientLoader = apiClientLoader<typeof load>('ops-support');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Support · Ops');

// Ops › Support (Figma SUP03, 13-11)
export default function OpsSupport() {
  const { tab, rows, counts } = useLoaderData<typeof clientLoader>();
  const chips = [['open', 'Open', counts.open], ['waiting', 'Waiting on them', counts.waiting], ['closed', 'Closed', null]] as const;
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-cm-filterchips" role="list">{chips.map(([x, label, n]) => (
        <Link key={x} role="listitem" href={`/ops/support${x === 'open' ? '' : `?s=${x}`}`} className="lf-cm-fchip" aria-current={tab === x ? 'page' : undefined}>{tab === x && <Check size={14} aria-hidden />}{label}{n !== null && <span>· {n}</span>}</Link>
      ))}</div>
      {rows.length ? (
        <div className="lf-panel lf-cm-flush"><table className="lf-table"><thead><tr><th>From</th><th>Request</th><th>Topic</th><th className="lf-num">Updated</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.from}</td><td><Link href={`/ops/support/${r.id}`} className="lf-partname">{r.subject}</Link></td><td className="lf-caption">{r.topic}</td><td className="lf-num lf-nowrap">{timeAgo(r.updatedAt)}</td></tr>)}</tbody></table></div>
      ) : <EmptyState title="Nothing here" />}
    </div>
  );
}
