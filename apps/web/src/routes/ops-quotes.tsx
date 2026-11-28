import { useLoaderData } from 'react-router';
import { Money, QuoteStateTag } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { EmptyState } from '@/ui';
import { plural, timeAgo } from '@api/lib/view';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-quotes';

export const clientLoader = apiClientLoader<typeof load>('ops-quotes');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Quotes · Ops');

export default function OpsQuotes() {
  const { s, list } = useLoaderData<typeof clientLoader>();
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row" style={{ gap: 4 }}>{(['reviewing', 'firm', 'all'] as const).map((x) => <LinkButton key={x} href={`/ops/quotes${x === 'reviewing' ? '' : `?s=${x}`}`} variant={s === x ? 'soft' : 'ghost'} size="sm">{x === 'reviewing' ? 'To review' : x === 'firm' ? 'Sent' : 'All'}</LinkButton>)}</div>
      {list.length ? <table className="lf-table"><thead><tr><th>Quote</th><th>Buyer</th><th className="lf-num">Lines</th><th className="lf-num">Total</th><th>Status</th></tr></thead>
        <tbody>{list.map((q) => <tr key={q.id}><td><Link href={`/ops/quotes/${q.id}`} className="lf-partname">{q.id.slice(0, 8)}</Link><div className="lf-caption">{timeAgo(q.createdAt.toISOString())}</div></td><td>{q.buyer}</td><td className="lf-num">{plural(q.kinds, 'kind')} · {q.pieces}</td><td className="lf-num">{q.totalKrw !== null ? <Money v={q.totalKrw} /> : '—'}</td><td><QuoteStateTag s={q.status} /></td></tr>)}</tbody></table>
        : <EmptyState title="Nothing here" description={s === 'reviewing' ? 'No quotes are waiting for review.' : undefined} />}
    </div>
  );
}
