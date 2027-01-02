import { Check } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { Avatar, EmptyState } from '@/ui';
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
        <ul className="ops-rows ops-rows--flush ops-card">{rows.map((r) => (
          <li key={r.id}><Link href={`/ops/support/${r.id}`} className="ops-row ops-row--sel">
            <Avatar name={r.from} size="md" tone="neutral" />
            <span className="ops-row__t"><b>{r.subject}</b><span>{r.from} · {r.topic}</span></span>
            <span className="ops-row__r ops-dim">{timeAgo(r.updatedAt)}</span>
          </Link></li>
        ))}</ul>
      ) : <EmptyState title="Nothing here" />}
    </div>
  );
}
