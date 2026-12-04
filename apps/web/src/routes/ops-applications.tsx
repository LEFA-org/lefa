import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { APP_STATE, FilterChips, OpsSearch, shortDate, StateTag } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { toneFor } from '@api/lib/view';
import type { load } from '@api/loaders/ops-applications';

export const clientLoader = apiClientLoader<typeof load>('ops-applications');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Applications · Ops');

// Ops › Applications (S2 · Figma OPS-A1): Founding Creators 신청. 받은 것은 오래된 것부터
export default function OpsApplications() {
  const { tab, q, rows, counts, round } = useLoaderData<typeof clientLoader>();
  const chips: [string, string, number][] = [['received', 'Received', counts.received], ['approved', 'Approved', counts.approved], ['rejected', 'Rejected', counts.rejected], ['duplicate', 'Duplicate', counts.duplicate], ['all', 'All', counts.all]];
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <FilterChips base="/ops/applications" tab={tab} chips={chips} keep={{ q }} />
        <div className="lf-row lf-row--wrap" style={{ gap: 12 }}>
          <span className="lf-caption">Round {round.round} · {round.spots} spots · {round.approved} approved{round.closed ? ' · closed' : ''}</span>
          <OpsSearch base="/ops/applications" q={q} placeholder="Search @handle or link" keep={{ s: tab }} />
        </div>
      </div>
      {rows.length ? (
        <div className="lf-panel lf-cm-flush lf-fnd-scroll"><table className="lf-table">
          <thead><tr><th>Applicant</th><th>Builds</th><th className="lf-num">Links</th><th className="lf-num">Works on Lefa</th><th className="lf-num">Sent</th><th>Assignee</th><th>State</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/ops/applications/${r.id}`} className="lf-row" style={{ gap: 10 }}>
                <CreatorAvatar c={{ id: r.id, handle: r.handle, displayName: r.name, avatarUrl: null, tone: toneFor(r.handle ?? r.id) }} size="xs" />
                <span className="lf-stack" style={{ gap: 0 }}><b className="lf-partname">{r.handle ? `@${r.handle}` : r.name}</b><span className="lf-caption">Joined {shortDate(r.joined)}</span></span>
              </Link></td>
              <td>{r.builds.join(', ')}</td><td className="lf-num">{r.links}</td><td className="lf-num">{r.works}</td>
              <td className="lf-num lf-nowrap">{shortDate(r.sentAt)}</td><td>{r.assignee ?? '—'}</td><td><StateTag map={APP_STATE} s={r.status} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <EmptyState title={tab === 'received' ? 'Nothing waiting' : 'Nothing here'} description={tab === 'received' ? 'All applications in this round are decided.' : undefined} />}
      <div className="lf-row lf-row--between lf-row--wrap lf-caption" style={{ gap: 12 }}>
        <span>One application per account. Applications from the same account or with the same links show up on the application page.</span>
        <span>Oldest first in Received</span>
      </div>
    </div>
  );
}
