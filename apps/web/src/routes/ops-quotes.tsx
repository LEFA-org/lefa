import { Check } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Money, QuoteStateTag, waited } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/ops-quotes';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-quotes');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Quotes · Ops');

export default function OpsQuotes() {
  const { s, list, counts, oldest } = useLoaderData<typeof clientLoader>();
  const chips = [['reviewing', 'To review', counts.reviewing], ['firm', 'Sent', counts.firm], ['all', 'All', null]] as const;
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-cm-filterchips" role="list">{chips.map(([x, label, n]) => (
          <Link key={x} role="listitem" href={`/ops/quotes${x === 'reviewing' ? '' : `?s=${x}`}`} className="lf-cm-fchip" aria-current={s === x ? 'page' : undefined}>{s === x && <Check size={14} aria-hidden />}{label}{n !== null && <span>· {n}</span>}</Link>
        ))}</div>
        {oldest && <span className="ops-meta">Oldest waiting {waited(oldest)} · aim for the same business day</span>}
      </div>
      {list.length ? (
        <div className="ops-panel ops-panel--flush"><div className="ops-tblwrap"><table className="lf-table ops-tbl"><thead><tr><th>Quote</th><th>Buyer</th><th className="lf-num">Lines</th><th className="lf-num">Total</th><th className="lf-num">Waiting</th><th>State</th></tr></thead>
          <tbody>{list.map((q) => <tr key={q.id}>
            <td><Link href={`/ops/quotes/${q.id}`} className="lf-partname">{q.id.slice(0, 8)}</Link>{q.listName && <div className="lf-caption">{q.listName}</div>}</td>
            <td data-label="Buyer">{q.buyer}</td><td className="lf-num lf-nowrap" data-label="Lines">{plural(q.kinds, 'kind')} · {q.pieces}</td>
            <td className="lf-num" data-label="Total">{q.totalKrw !== null ? <Money v={q.totalKrw} /> : '—'}</td>
            <td className="lf-num lf-nowrap" data-label="Waiting">{q.status === 'reviewing' ? waited(q.createdAt) : '—'}</td>
            <td data-label="State"><QuoteStateTag s={q.status === 'reviewing' ? 'to_review' : q.status} /></td></tr>)}</tbody></table></div></div>
      ) : <EmptyState title="Nothing here" description={s === 'reviewing' ? 'No quotes are waiting for review.' : undefined} />}
    </div>
  );
}
