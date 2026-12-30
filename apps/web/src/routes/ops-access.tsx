import { UserPlus } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { find, grant, revoke } from '@/actions/cbt';
import { CreatorAvatar } from '@/components/CreatorChip';
import { FilterChips, OpsSearch, shortDate, StateTag, when } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Alert, Button, Dialog, EmptyState, Field, Input, Textarea, useToast } from '@/ui';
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
      {revoking && <RevokeDialog row={revoking} onClose={() => setRevoking(null)} />}
    </div>
  );
}

type Found = Awaited<ReturnType<typeof find>>;

function ApproveDialog({ initial, onClose }: { initial: string; onClose: () => void }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [input, setInput] = useState(initial); const [found, setFound] = useState<(Found & { for: string }) | null>(null); const [error, setError] = useState<string | null>(null);
  const text = input.trim();
  // 치는 동안은 묻지 않고, 잠깐 멈추면 누구인지 찾는다
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(() => { find(text).then((r) => setFound({ ...r, for: text }), () => setError('Something went wrong.')); }, 300);
    return () => clearTimeout(id);
  }, [text]);
  const who = found?.for === text ? found : null;
  const submit = () => start(async () => {
    if (!who || who.kind === 'none') return;
    const r = await grant(who.kind === 'account' ? { userId: who.userId } : { email: who.email });
    if (r && 'ok' in r) { toast({ title: who.kind === 'account' ? 'Access approved' : 'Invite saved', tone: 'success' }); onClose(); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Approve a tester" dismissible={false}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!who || who.kind === 'none'} onClick={submit}>Approve</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <Field label="@handle or email"><Input value={input} onChange={(e) => { setInput(e.target.value); setError(null); }} autoComplete="off" /></Field>
        <div aria-live="polite">
          {who?.kind === 'email' && <Alert tone="info" title="No account uses this email yet">They confirm they own the address first. Access is linked to that account. Public sign-up never grants CBT access.</Alert>}
          {who?.kind === 'account' && <p className="lf-caption">Account {who.handle ? `@${who.handle} · ` : ''}{who.email}</p>}
          {who?.kind === 'none' && <p className="lf-caption">No account with that handle. Enter an email address to invite them.</p>}
        </div>
      </div>
    </Dialog>
  );
}

function RevokeDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [reason, setReason] = useState(''); const [error, setError] = useState<string | null>(null);
  const invite = !row.userId;
  const submit = () => start(async () => {
    const r = await revoke({ id: row.id, reason });
    if (r && 'ok' in r) { toast({ title: invite ? 'Invite cancelled' : 'Access revoked', tone: 'success' }); onClose(); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} dismissible={false}
      title={invite ? `Cancel the invite for ${nameOf(row)}?` : `Revoke access for ${nameOf(row)}?`}
      description={invite ? 'Signing up with this email no longer gives CBT access.' : 'Studio, Media Lab and files close on their next request. Their works are not deleted.'}
      footer={<><Button variant="ghost" onClick={onClose}>{invite ? 'Keep' : 'Cancel'}</Button><Button variant="danger" loading={pending} disabled={!reason.trim()} onClick={submit}>{invite ? 'Cancel invite' : 'Revoke access'}</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <Field label="Reason"><Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required. Goes to the audit log with your name." /></Field>
      </div>
    </Dialog>
  );
}
