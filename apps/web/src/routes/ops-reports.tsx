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
  const { tab, groups, counts, appeals, instructions } = useLoaderData<typeof clientLoader>();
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
      <InstructionProblems data={instructions} tab={tab} />
    </div>
  );
}

const IR_STATE: Record<string, [string, 'warning' | 'info' | 'success' | 'neutral']> = { open: ['Open', 'warning'], acknowledged: ['Acknowledged', 'info'], fixed: ['Fixed', 'success'], declined: ['Declined', 'neutral'] };
const KIND: Record<string, string> = { wrong_part: 'Wrong part', missing_step: 'Missing step', wrong_color: 'Wrong colour', unclear: 'Unclear', other: 'Other' };

// 설명서 오류 신고 (10-07): 규칙 위반 신고와 다르다 — 만든 사람이 처리하고, 여기서는 상태를 보기만 한다 (filter: ?ir=)
function InstructionProblems({ data, tab }: { data: D['instructions']; tab: string }) {
  const chips = [['all', 'All', data.counts.all], ['open', 'Open', data.counts.open], ['acknowledged', 'Acknowledged', data.counts.acknowledged], ['fixed', 'Fixed', data.counts.fixed], ['declined', 'Declined', data.counts.declined]] as const;
  const href = (ir: string) => `/ops/reports?${new URLSearchParams({ ...(tab === 'waiting' ? {} : { s: tab }), ...(ir === 'all' ? {} : { ir }) })}`.replace(/\?$/, '');
  return (
    <section className="lf-stack" style={{ gap: 12, marginTop: 8 }} aria-label="Instruction problems">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <h2 className="lf-h2">Instruction problems</h2>
        <div className="lf-cm-filterchips" role="list">{chips.map(([x, label, n]) => (
          <Link key={x} role="listitem" href={href(x)} className="lf-cm-fchip" aria-current={data.status === x ? 'page' : undefined}>{data.status === x && <Check size={14} aria-hidden />}{label}<span>· {n}</span></Link>
        ))}</div>
      </div>
      <p className="lf-caption">Reported to the creator, who handles them. Staff only read these.</p>
      {data.rows.length ? (
        <div className="lf-panel lf-cm-flush"><table className="lf-table"><thead><tr><th>Project</th><th>Problem</th><th>Where</th><th>Reporter</th><th>Creator</th><th className="lf-num">Reported</th><th>Status</th></tr></thead>
          <tbody>{data.rows.map((r) => { const [label, tone] = IR_STATE[r.status] ?? ['Open', 'warning'];
            return <tr key={r.id}>
              <td><Link href={`/projects/${r.projectId}?tab=instructions${r.revision !== null ? `&v=${r.revision}` : ''}`}>{r.projectTitle}</Link></td>
              <td>{KIND[r.kind] ?? r.kind}{r.body && <span className="lf-caption lf-ops-clip"> — {r.body}</span>}</td>
              <td className="lf-caption lf-nowrap">{[r.revision !== null && `v${r.revision}`, r.step !== null && `step ${r.step}`, r.pdfPage !== null && `PDF page ${r.pdfPage}`].filter(Boolean).join(' · ') || '—'}</td>
              <td>{r.reporter.displayName}</td><td>{r.owner.displayName}</td><td className="lf-num lf-nowrap">{timeAgo(r.createdAt)}</td>
              <td><Tag color={tone}>{label}</Tag>{r.creatorNote && <span className="lf-caption lf-ops-clip"> “{r.creatorNote}”</span>}</td></tr>; })}</tbody></table></div>
      ) : <EmptyState title="Nothing here" description="No instruction problems with this status." />}
    </section>
  );
}
