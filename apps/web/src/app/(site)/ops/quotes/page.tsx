import type { Metadata } from 'next';
import { requireStaff } from '@/lib/auth';
import Link from 'next/link';
import { Money, QuoteStateTag } from '@/components/commerce/Bits';
import { LinkButton } from '@/components/LinkButton';
import { opsQuotes } from '@/lib/commerce/queries';
import { plural, timeAgo } from '@/lib/view';
import { EmptyState } from '@/ui';

export const metadata: Metadata = { title: 'Quotes · Ops' };
export default async function OpsQuotes({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireStaff(); // 레이아웃과 페이지는 함께 렌더된다 — 페이지에서도 막는다
  const s = (await searchParams).s === 'all' ? 'all' : (await searchParams).s === 'firm' ? 'firm' : 'reviewing';
  const list = await opsQuotes(s);
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row" style={{ gap: 4 }}>{(['reviewing', 'firm', 'all'] as const).map((x) => <LinkButton key={x} href={`/ops/quotes${x === 'reviewing' ? '' : `?s=${x}`}`} variant={s === x ? 'soft' : 'ghost'} size="sm">{x === 'reviewing' ? 'To review' : x === 'firm' ? 'Sent' : 'All'}</LinkButton>)}</div>
      {list.length ? <table className="lf-table"><thead><tr><th>Quote</th><th>Buyer</th><th className="lf-num">Lines</th><th className="lf-num">Total</th><th>Status</th></tr></thead>
        <tbody>{list.map((q) => <tr key={q.id}><td><Link href={`/ops/quotes/${q.id}`} className="lf-partname">{q.id.slice(0, 8)}</Link><div className="lf-caption">{timeAgo(q.createdAt.toISOString())}</div></td><td>{q.buyer}</td><td className="lf-num">{plural(q.kinds, 'kind')} · {q.pieces}</td><td className="lf-num">{q.totalKrw !== null ? <Money v={q.totalKrw} /> : '—'}</td><td><QuoteStateTag s={q.status} /></td></tr>)}</tbody></table>
        : <EmptyState title="Nothing here" description={s === 'reviewing' ? 'No quotes are waiting for review.' : undefined} />}
    </div>
  );
}
