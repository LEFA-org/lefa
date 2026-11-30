import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { assignToMe, decideAppealAs, decideReports, restoreItem } from '@/actions/moderation';
import { Crumbs } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Field, NativeSelect, Radio, Tag, Textarea, useToast } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/ops-report';
import { Target } from './ops-reports';

export const clientLoader = apiClientLoader<typeof load>('ops-report');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Report · Ops');

const ACTION: Record<string, string> = {
  'report.assign': 'Assigned', 'report.dismiss': 'Reports dismissed', 'report.action': 'Reports actioned', 'content.hide': 'Hidden', 'content.restore': 'Restored',
  'user.suspend': 'Account suspended', 'user.unsuspend': 'Suspension lifted', 'appeal.create': 'Appealed by the owner', 'appeal.reject': 'Appeal rejected',
};

// Ops › Reports › 하나 (Figma MOD02): 대상 · 신고 · 이력 · 결정 (13-03 · 04)
export default function OpsReport() {
  const d = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const user = d.kind === 'user';
  const [action, setAction] = useState<'dismiss' | 'hide' | 'suspend'>(user ? 'hide' : 'hide');
  const [days, setDays] = useState('7');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const open = d.reports.some((r) => r.status === 'open' || r.status === 'reviewing');
  const run = (f: () => Promise<{ ok?: true; error?: string } | undefined>, done: string) => start(async () => {
    const r = await f(); if (r?.error) { toast({ title: r.error, tone: 'danger' }); return; }
    toast({ title: done, tone: 'success' }); router.refresh();
  });
  const decideLabel = action === 'dismiss' ? 'Dismiss reports' : user ? 'Suspend account' : action === 'suspend' ? 'Hide and suspend' : `Hide ${d.kind}`;
  const appeal = d.appeals.find((a) => a.status === 'open');
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <Crumbs items={[['Reports', '/ops/reports'], [d.target.title]]} />
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Reported">
            <div className="lf-row lf-row--between" style={{ gap: 12 }}>
              <Target t={d.target} />
              {d.target.url && !d.target.gone && <Link className="lf-caption lf-link" href={d.target.url} target="_blank">Open as a visitor</Link>}
            </div>
            {d.target.body && <p className="lf-ops-body">{d.target.body}</p>}
            {d.target.hiddenAt && <Alert tone="warning" title={user ? 'This account is suspended' : 'This is hidden'}>{d.target.moderation?.message ? `“${d.target.moderation.message}”` : null}</Alert>}
          </section>
          {appeal && (
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Appeal">
              <h2 className="lf-h2">Appeal from the owner</h2>
              <p>“{appeal.body}”</p>
              <div className="lf-row" style={{ gap: 8 }}>
                <Button variant="primary" loading={pending} onClick={() => run(() => decideAppealAs(appeal.id, true), 'Restored')}>Accept and restore</Button>
                <Button variant="ghost" loading={pending} onClick={() => run(() => decideAppealAs(appeal.id, false), 'Decision kept')}>Keep the decision</Button>
              </div>
            </section>
          )}
          <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Reports">
            <h2 className="lf-h2">{d.reports.length} {d.reports.length === 1 ? 'report' : 'reports'}</h2>
            <table className="lf-table"><thead><tr><th>Reporter</th><th>Reason</th><th>Note</th><th className="lf-num">When</th></tr></thead>
              <tbody>{d.reports.map((r) => <tr key={r.id}>
                <td><div className="lf-stack" style={{ gap: 4 }}><span>{r.reporter}</span>{r.flag && <Tag color="warning">{r.flag}</Tag>}</div></td>
                <td>{r.reason}</td><td className="lf-caption">{r.note || '—'}</td><td className="lf-num lf-nowrap">{timeAgo(r.at)}</td></tr>)}</tbody></table>
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="History">
            <h2 className="lf-h2">History</h2>
            {d.history.length ? <ul className="lf-ops-history">{d.history.map((h, i) => <li key={i}><span>{ACTION[h.action] ?? h.action} · {h.actor}</span><span className="lf-caption">{timeAgo(h.at)}</span></li>)}</ul>
              : <p className="lf-caption">Nothing done yet.</p>}
          </section>
        </div>
        <aside className="lf-stack" style={{ gap: 16 }}>
          {open ? (
            <section className="lf-panel lf-stack" style={{ gap: 14 }} aria-label="Decide">
              <h2 className="lf-h2">Decide</h2>
              <div className="lf-stack" style={{ gap: 10 }} role="radiogroup" aria-label="Decision">
                <Radio name="decision" checked={action === 'dismiss'} onChange={() => setAction('dismiss')} label="Dismiss — nothing wrong" />
                <Radio name="decision" checked={action === 'hide'} onChange={() => setAction('hide')} label={user ? 'Suspend this account' : `Hide this ${d.kind}`} />
                {!user && <Radio name="decision" checked={action === 'suspend'} onChange={() => setAction('suspend')} label={`Hide it and suspend ${d.target.ownerHandle ? `@${d.target.ownerHandle}` : 'the owner'}`} />}
              </div>
              {action !== 'dismiss' && <>
                {(user || action === 'suspend') && <Field label="Suspend for"><NativeSelect value={days} onChange={(e) => setDays(e.target.value)}>
                  {[['1', '1 day'], ['7', '7 days'], ['30', '30 days'], ['0', 'Until lifted']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>}
                <Field label="Reason"><NativeSelect value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">Most reported</option>{d.reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</NativeSelect></Field>
                <Field label={`Message to ${d.target.ownerHandle ? `@${d.target.ownerHandle}` : 'the owner'}`} helper="Shown with the decision and in their notifications. Required.">
                  <Textarea rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Your post was hidden because…" />
                </Field>
              </>}
              <div className="lf-row" style={{ gap: 8 }}>
                <Button variant={action === 'dismiss' ? 'secondary' : 'primary'} loading={pending} disabled={action !== 'dismiss' && !message.trim()}
                  onClick={() => run(() => decideReports(d.kind, d.id, { action, reason: reason || undefined, message, suspendDays: days === '0' ? null : Number(days) }), action === 'dismiss' ? 'Dismissed' : 'Done')}>{decideLabel}</Button>
                {d.reports.some((r) => r.status === 'open') && <Button variant="ghost" loading={pending} onClick={() => run(() => assignToMe(d.kind, d.id), 'Assigned to you')}>Assign to me</Button>}
              </div>
            </section>
          ) : d.target.hiddenAt ? (
            <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Undo">
              <h2 className="lf-h2">{user ? 'Suspended' : 'Hidden'}</h2>
              <p className="lf-caption">Restoring puts it back exactly as it was and tells the owner.</p>
              <div><Button variant="secondary" loading={pending} onClick={() => run(() => restoreItem(d.kind, d.id), 'Restored')}>{user ? 'Lift suspension' : 'Restore'}</Button></div>
            </section>
          ) : <section className="lf-panel"><p className="lf-caption">All reports here are decided.</p></section>}
          <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="What hiding does">
            <h2 className="lf-h2">What hiding does</h2>
            <p className="lf-caption"><b className="lf-bp__strong">Gone for everyone else:</b> search, feeds, profiles, the link itself and its photos.</p>
            <p className="lf-caption"><b className="lf-bp__strong">The owner still sees it,</b> with your message and a way to appeal.</p>
            <p className="lf-caption"><b className="lf-bp__strong">Undo any time:</b> Restore puts it back exactly as it was.</p>
            <p className="lf-caption"><b className="lf-bp__strong">Logged:</b> who did what and when goes to the audit log, without personal details.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
