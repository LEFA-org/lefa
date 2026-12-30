import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { FilterChips, OpsSearch, shortDate } from '@/components/OpsBits';
import { PublicationTag, shares, stateOfPublication, typeOf } from '@/components/OpsPublicationBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { EmptyState } from '@/ui';
import type { load } from '@api/loaders/ops-publications';

export const clientLoader = apiClientLoader<typeof load>('ops-publications');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Publication · Ops');

// Ops › Publication (OP04): 공개 검토 목록. 운영 화면은 영어만
export default function OpsPublications() {
  const { rows, external } = useLoaderData<typeof clientLoader>();
  const sp = useSearchParams(); const tab = sp.get('s') ?? 'all'; const q = (sp.get('q') ?? '').trim();
  const count = (s: string) => rows.filter((r) => stateOfPublication(r) === s).length;
  const chips: [string, string, number][] = [['pending', 'Waiting', count('pending')], ['approved', 'Approved', count('approved')], ['rejected', 'Rejected', count('rejected')], ['taken_down', 'Taken down', count('taken_down')], ['all', 'All', rows.length],
    ...(external.length ? [['external', 'External posts to remove', external.length] as [string, string, number]] : [])];
  const needle = q.replace(/^@/, '').toLowerCase();
  const shown = rows.filter((r) => (tab === 'all' || (tab === 'external' ? r.externalActionAt && !r.externalDoneAt : stateOfPublication(r) === tab))
    && (!needle || [r.title, r.ownerHandle, r.ownerName].some((v) => v?.toLowerCase().includes(needle))));
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <FilterChips base="/ops/publications" tab={tab} chips={chips} keep={{ q }} />
        <div className="lf-ops-actions"><OpsSearch key={q} base="/ops/publications" q={q} placeholder="Search work or @handle" keep={{ s: tab }} /></div>
      </div>
      {shown.length ? (
        <div className="lf-panel lf-cm-flush lf-opsc-wrap"><table className="lf-table lf-opsc">
          <thead><tr><th>Work</th><th>Creator</th><th>Type</th><th>Shares</th><th>Version</th><th>SNS</th><th>Sent</th><th>State</th></tr></thead>
          <tbody>{shown.map((r) => {
            const who = r.ownerHandle ? `@${r.ownerHandle}` : r.ownerName;
            return (
              <tr key={r.id}>
                <td><Link href={`/ops/publications/${r.id}`} className="lf-ops-work">
                  {r.cover ? <img className="lf-ops-thumb" src={r.cover} alt="" loading="lazy" /> : <span className="lf-ops-thumb" />}
                  <span>{r.title || who}</span>
                </Link></td>
                <td data-label="Creator">{who}<span className="lf-opsc__mobile"> · {typeOf(r)}</span></td>
                <td className="lf-opsc__desktop">{typeOf(r)}</td>
                <td data-label="Shares">{shares(r)}</td>
                <td data-label="Version">v{r.version}<span className="lf-opsc__mobile"> · sent {shortDate(r.submittedAt)}</span></td>
                <td className="lf-opsc__desktop">{r.sns ? 'Yes' : 'No'}</td>
                <td className="lf-nowrap lf-opsc__desktop">{shortDate(r.submittedAt)}</td>
                <td><PublicationTag row={r} /></td>
                <td className="lf-opsc__mobile"><LinkButton href={`/ops/publications/${r.id}`} variant="secondary">Review</LinkButton></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <EmptyState title={tab === 'pending' ? 'Nothing waiting' : 'Nothing here'} />}
      <p className="lf-caption">Oldest first in Waiting. Approval applies only to the version that was sent. Later edits stay private until approved again.</p>
    </div>
  );
}
