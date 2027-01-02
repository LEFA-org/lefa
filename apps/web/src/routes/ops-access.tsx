import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import { ApproveDialog, RevokeDialog } from '@/components/ops/AccessDialogs';
import { FilterChips, OpsSearch, shortDate, StateTag, when } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Button, EmptyState } from '@/ui';
import { toneFor } from '@api/lib/view';
import type { load } from '@api/loaders/ops-access';

export const clientLoader = apiClientLoader<typeof load>('ops-access');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Access · Ops');

type Row = Awaited<ReturnType<typeof load>>['rows'][number];
type State = 'approved' | 'pending' | 'revoked';
const STATE: Record<State, [string, 'success' | 'warning' | 'danger']> = { approved: ['Approved', 'success'], pending: ['Pending email', 'warning'], revoked: ['Revoked', 'danger'] };
const stateOf = (r: Row): State => (r.status === 'revoked' ? 'revoked' : r.userId ? 'approved' : 'pending');
const nameOf = (r: Row) => (r.handle ? `@${r.handle}` : r.email ?? 'this account');

/** 사람마다 한 줄 (활성이 먼저 오므로 첫 줄이 지금 상태다). 지난 일은 History에 */
const latest = (rows: Row[]) => {
  const seen = new Set<string>();
  return rows.filter((r) => { const k = r.userId ?? r.email ?? r.id; return !seen.has(k) && !!seen.add(k); });
};

// Ops › Access (OP01 – OP03): CBT 참여자 · 메일 초대 · 회수 · 이력. 운영 화면은 영어만
export default function OpsAccess() {
  const { rows, history } = useLoaderData<typeof clientLoader>();
  const sp = useSearchParams();
  const [approving, setApproving] = useState<string | null>(null); const [revoking, setRevoking] = useState<Row | null>(null);
  const tab = sp.get('s') ?? 'all'; const q = (sp.get('q') ?? '').trim();
  const people = latest(rows);
  const count = (s: State) => people.filter((r) => stateOf(r) === s).length;
  const chips: [string, string, number][] = [['approved', 'Approved', count('approved')], ['pending', 'Pending email', count('pending')], ['revoked', 'Revoked', count('revoked')], ['all', 'All', people.length]];
  const needle = q.replace(/^@/, '').toLowerCase();
  const shown = people.filter((r) => (tab === 'all' || stateOf(r) === tab) && (!needle || [r.handle, r.email, r.displayName].some((v) => v?.toLowerCase().includes(needle))));
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <FilterChips base="/ops/access" tab={tab} chips={chips} keep={{ q }} />
        <div className="lf-ops-actions">
          <OpsSearch key={q} base="/ops/access" q={q} placeholder="Search @handle or email" keep={{ s: tab }} />
          <Button variant="primary" leadingIcon={<UserPlus size={16} />} onClick={() => setApproving('')}>Approve tester</Button>
        </div>
      </div>
      {shown.length ? (
        <div className="lf-panel lf-cm-flush lf-opsc-wrap"><table className="lf-table lf-opsc">
          <thead><tr><th>Account</th><th>Sign-in email</th><th>State</th><th>Changed</th><th>By</th><th><span className="lf-fnd-sr">Actions</span></th></tr></thead>
          <tbody>{shown.map((r) => {
            const s = stateOf(r); const by = r.status === 'revoked' ? r.revokedBy : r.grantedBy;
            return (
              <tr key={r.id}>
                <td><span className="lf-row" style={{ gap: 10 }}>
                  <CreatorAvatar c={{ id: r.userId ?? r.id, handle: r.handle, displayName: r.displayName ?? '–', avatarUrl: null, tone: toneFor(r.userId ?? r.id) }} size="xs" />
                  <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}>
                    <b>{r.userId ? (r.handle ? `@${r.handle}` : r.displayName) : 'No account yet'}</b>
                    <span className="lf-caption">{r.userId ? (r.handle ? r.displayName : 'No handle yet') : 'Invited by email'}</span>
                  </span>
                </span></td>
                <td data-label="Email">{r.email ?? '—'}</td>
                <td><StateTag map={STATE} s={s} /></td>
                <td data-label="Changed" className="lf-nowrap">{shortDate(r.revokedAt ?? r.grantedAt)}</td>
                <td data-label="By">{by ?? '—'}</td>
                <td>
                  {s === 'revoked'
                    ? <Button variant="ghost" size="sm" className="lf-ops-btn" aria-label={`Approve ${nameOf(r)} again`} onClick={() => setApproving(r.handle ? `@${r.handle}` : r.email ?? '')}>Approve again</Button>
                    : <Button variant="ghost" size="sm" className="lf-ops-btn" aria-label={`${s === 'pending' ? 'Cancel the invite for' : 'Revoke'} ${nameOf(r)}`} onClick={() => setRevoking(r)}>{s === 'pending' ? 'Cancel' : 'Revoke'}</Button>}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <EmptyState title="Nothing here" />}
      <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="ops-access-history">
        <h2 id="ops-access-history" className="lf-h2">History</h2>
        {history.length ? (
          <ul className="lf-ops-history">{history.map((h) => {
            const who = h.handle ? `@${h.handle}` : h.email ?? 'deleted account';
            const what = h.action === 'cbt_access.revoke' ? `Revoked ${who}` : h.by === 'email' ? `Invited ${who}` : `Approved ${who}`;
            return <li key={h.id}><span>{what} · {h.actor ?? 'system'}{h.reason ? ` · “${h.reason}”` : ''}</span><span className="lf-caption">{when(h.at)}</span></li>;
          })}</ul>
        ) : <p className="lf-caption">No changes yet.</p>}
      </section>
      <p className="lf-caption">Access is checked on every protected request. Revoking takes effect on the next request; the person’s works are kept.</p>
      {approving !== null && <ApproveDialog initial={approving} onClose={() => setApproving(null)} />}
      {revoking && <RevokeDialog id={revoking.id} invite={!revoking.userId} label={nameOf(revoking)} onClose={() => setRevoking(null)} />}
    </div>
  );
}
