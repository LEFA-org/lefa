import { Check, RefreshCw } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { resolveUnknown, retryFailed } from '@/actions/ops-waitlist';
import Link from '@/components/Link';
import { FilterChips, shortDate, StateTag, when } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { Stat } from '@/components/ops/Bits';
import { Button, Dialog, EmptyState, useToast } from '@/ui';
import type { load } from '@api/loaders/ops-waitlist';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-waitlist');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Waitlist · Ops');

type Data = Awaited<ReturnType<typeof load>>;
type Problem = Data['problems'][number];
const CAMPAIGN: Record<string, string> = { draft: 'Not sent', sending: 'Sending', paused: 'Paused', done: 'Sent' };
const TYPES: [string, string][] = [['digital', 'Digital'], ['physical', 'Physical'], ['both', 'Both'], ['viewer', 'Mostly viewing'], ['unset', 'Not chosen']];
const DELIVERY: Record<string, [string, 'success' | 'danger' | 'warning' | 'neutral' | 'info']> = {
  sent: ['Sent', 'success'], failed: ['Failed', 'danger'], unknown: ['Unknown', 'warning'], skipped: ['Skipped', 'neutral'], queued: ['Queued', 'info'], sending: ['Sending', 'info'],
};

const pct = (n: number, of: number) => (of ? `${(Math.round((n / of) * 1000) / 10).toLocaleString('en-US')}%` : '—');
const n = (x: number) => x.toLocaleString('en-US');
const of = (list: { key: string; n: number }[], key: string) => list.find((x) => x.key === key)?.n ?? 0;
const sourceName = (c: { source: string | null; medium: string | null; campaign: string | null }) =>
  c.source === null ? 'Unknown' : c.source === 'direct' ? 'Direct' : [c.source, c.medium, c.campaign].filter(Boolean).join(' · ');

/** 제공자의 오류 코드 → 운영자가 읽는 말 (lib/outbox · lib/campaign) */
function what(code: string | null): string {
  if (!code) return '—';
  if (code === 'timeout') return 'No answer from provider';
  if (code === 'interrupted') return 'Stopped while sending';
  if (code === 'checked_not_sent') return 'Checked: not sent';
  if (code === 'config') return 'Mail sending isn’t set up';
  if (code === 'token') return 'Couldn’t make the manage link';
  const status = /^(http|smtp)_(\d+)$/.exec(code);
  return status ? `Provider answered ${status[2]}` : `Provider error (${code})`;
}

// Ops › Waitlist (OP07 · OP10): 신청 집계 · 발송 상태. 메일 주소는 여기에 없다. 운영 화면은 영어만
export default function OpsWaitlist() {
  const d = useLoaderData<typeof clientLoader>();
  const sending = useSearchParams().get('view') === 'sending';
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      {d.campaign && (
        <div className="lf-cm-filterchips" role="list">
          {([['/ops/waitlist', 'Sign-ups', !sending], ['/ops/waitlist?view=sending', 'Sending', sending]] as const).map(([href, label, on]) => (
            <Link key={href} role="listitem" href={href} className="lf-cm-fchip" aria-current={on ? 'page' : undefined}>{on && <Check size={14} aria-hidden />}{label}</Link>
          ))}
        </div>
      )}
      {sending && d.campaign ? <Sending d={d} /> : <SignUps d={d} />}
    </div>
  );
}

function SignUps({ d }: { d: Data }) {
  const active = of(d.signups.byStatus, 'active');
  const sessions = d.channels.reduce((a, c) => a + c.sessions, 0);
  const made = d.channels.reduce((a, c) => a + c.signups, 0);
  const typed = d.signups.byType.reduce((a, c) => a + c.n, 0);
  const max = Math.max(1, ...d.signups.byType.map((x) => x.n));
  const periods: [string, string, string][] = [['/ops/waitlist', d.since ? `Since ${shortDate(d.since)}` : 'All time', 'all'], ['/ops/waitlist?period=24h', 'Last 24 hours', '24h']];
  const kpis: [string, string, string][] = [
    ['Active sign-ups', n(active), 'one per email'],
    ['Cancelled', n(of(d.signups.byStatus, 'cancelled')), 'email removed from sending'],
    ['Conversion', pct(made, sessions), `${n(made)} of ${n(sessions)} visitor sessions`],
    ['Launch email', d.campaign ? CAMPAIGN[d.campaign.status] ?? d.campaign.status : 'Not sent', d.phase === 'CLOSED' ? 'Phase can’t be read' : `Phase is ${d.phase}`],
  ];
  return (
    <>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-cm-filterchips" role="list">{periods.map(([href, label, key]) => (
          <Link key={key} role="listitem" href={href} className="lf-cm-fchip" aria-current={d.period === key ? 'page' : undefined}>{d.period === key && <Check size={14} aria-hidden />}{label}</Link>
        ))}</div>
        <span className="ops-meta">Testers and staff excluded</span>
      </div>
      <section className="ops-panel" aria-label="Sign-up summary"><div className="ops-stats ops-stats--4">{kpis.map(([label, value, note]) => <Stat key={label} label={label} n={value} sub={note} />)}</div></section>
      <div className="lf-ops-two">
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="ops-source">
          <h2 id="ops-source" className="lf-h2">By source</h2>
          {d.channels.length ? (
            <table className="lf-table ops-tbl" aria-labelledby="ops-source">
              <thead><tr><th>Source</th><th>Content tag</th><th className="lf-num">Sessions</th><th className="lf-num">Sign-ups</th><th className="lf-num">Conversion</th></tr></thead>
              <tbody>{d.channels.map((c, i) => (
                <tr key={i}>
                  <td><b>{sourceName(c)}</b></td><td data-label="Content tag">{c.content ?? '—'}</td>
                  <td data-label="Sessions" className="lf-num">{n(c.sessions)}</td><td data-label="Sign-ups" className="lf-num">{n(c.signups)}</td>
                  <td data-label="Conversion" className="lf-num">{pct(c.signups, c.sessions)}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="lf-caption">No visits counted yet.</p>}
          <p className="lf-caption">A shared profile link is counted only as profile traffic. We don’t guess which reel it came from. Counts are shown with every rate.</p>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="ops-type">
          <h2 id="ops-type" className="lf-h2">Creation type</h2>
          {TYPES.map(([key, label]) => {
            const x = of(d.signups.byType, key);
            return (
              <div key={key} className="lf-stack" style={{ gap: 4 }}>
                <div className="lf-row lf-row--between"><span>{label}</span><span className="lf-caption">{n(x)} · {typed ? Math.round((x / typed) * 100) : 0}%</span></div>
                <div className="lf-ops-bar" aria-hidden><i style={{ width: `${(x / max) * 100}%` }} /></div>
              </div>
            );
          })}
        </section>
      </div>
      {d.obtFirstProject.signedUp > 0 && <p className="lf-caption">Accounts made since the open beta started: {n(d.obtFirstProject.signedUp)} · with a first project: {n(d.obtFirstProject.firstProject)}</p>}
      <p className="lf-caption">No email addresses on this screen or in logs. Past the retention date (TBD) personal data is deleted and only counts remain.</p>
    </>
  );
}

function Sending({ d }: { d: Data }) {
  const { toast } = useToast(); const [pending, start] = useTransition(); const [checking, setChecking] = useState<Problem | null>(null);
  const count = (k: string) => of(d.deliveries, k);
  const total = d.deliveries.reduce((a, x) => a + x.n, 0);
  const chips: [string, string, number][] = [['attention', 'Needs attention', count('failed') + count('unknown')], ['sent', 'Sent', count('sent')], ['skipped', 'Skipped', count('skipped')], ['all', 'All', total]];
  const retry = (id?: string) => start(async () => {
    const r = await retryFailed(id);
    if (r === 'ok') toast({ title: 'Queued again', tone: 'success' });
    else toast({ title: r === 'unconfirmed' ? 'Confirm the phase on Launch first' : r === 'not_open' ? 'The open beta isn’t open' : r === 'no_mail' ? 'Mail sending isn’t set up' : 'The campaign can’t be retried now', tone: 'danger' });
  });
  const cards: [string, number, string][] = [['Sent', count('sent'), 'never sent twice'], ['Failed', count('failed'), 'safe to retry'], ['Unknown', count('unknown'), 'check provider records first'], ['Skipped', count('skipped'), 'cancelled before sending']];
  return (
    <>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <FilterChips base="/ops/waitlist" tab={d.filter} chips={chips} keep={{ view: 'sending' }} />
        <div className="lf-ops-actions">
          <span className="ops-meta">Campaign obt-open · {CAMPAIGN[d.campaign!.status] ?? d.campaign!.status}</span>
          <Button variant="primary" leadingIcon={<RefreshCw size={16} />} loading={pending} disabled={!count('failed')} onClick={() => retry()}>Retry {count('failed')} failed</Button>
        </div>
      </div>
      <section className="ops-panel" aria-label="Delivery summary"><div className="ops-stats ops-stats--4">{cards.map(([label, value, note]) => <Stat key={label} label={label} n={n(value)} sub={note} tone={value && (label === 'Failed' || label === 'Unknown') ? (label === 'Failed' ? 'danger' : 'warning') : ''} />)}</div></section>
      {d.problems.length ? (
        <div className="ops-panel ops-panel--flush"><div className="ops-tblwrap"><table className="lf-table ops-tbl">
          <thead><tr><th>Request ID</th><th>Result</th><th>What happened</th><th className="lf-num">Tries</th><th>Last try</th><th>Provider message</th><th><span className="lf-fnd-sr">Actions</span></th></tr></thead>
          <tbody>{d.problems.map((r) => {
            const id = `wl_${r.signupId.slice(0, 4)}`;
            return (
              <tr key={r.id}>
                <td><b>{id}</b></td>
                <td><StateTag map={DELIVERY} s={r.status} /></td>
                <td data-label="What happened">{what(r.errorCode)}</td>
                <td data-label="Tries" className="lf-num">{r.attempts}</td>
                <td data-label="Last try" className="lf-nowrap">{r.attemptedAt ? when(r.attemptedAt) : '—'}</td>
                <td data-label="Provider">{r.providerMessageId ?? '—'}</td>
                <td>
                  {r.status === 'failed' && <Button variant="secondary" size="sm" className="lf-ops-btn" disabled={pending} aria-label={`Retry ${id}`} onClick={() => retry(r.id)}>Retry</Button>}
                  {r.status === 'unknown' && <Button variant="secondary" size="sm" className="lf-ops-btn" aria-label={`Check provider for ${id}`} onClick={() => setChecking(r)}>Check provider</Button>}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div></div>
      ) : <EmptyState title={d.filter === 'attention' ? 'Nothing needs attention' : 'Nothing here'} />}
      <p className="lf-caption">Sign-up status is checked again right before each send. One email per sign-up and campaign.</p>
      {checking && <CheckDialog row={checking} onClose={() => setChecking(null)} />}
    </>
  );
}

function CheckDialog({ row, onClose }: { row: Problem; onClose: () => void }) {
  const { toast } = useToast(); const [pending, start] = useTransition();
  const mark = (outcome: 'sent' | 'failed') => start(async () => {
    const r = await resolveUnknown(row.id, outcome);
    toast({ title: r === 'ok' ? 'Saved' : 'That delivery changed. Reload the page.', tone: r === 'ok' ? 'success' : 'danger' });
    onClose();
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`Did wl_${row.signupId.slice(0, 4)} get the email?`} dismissible={false}
      description="Look it up in the mail provider’s records first. Unknown results are never resent automatically."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="secondary" loading={pending} onClick={() => mark('failed')}>Not sent</Button><Button variant="primary" loading={pending} onClick={() => mark('sent')}>It was sent</Button></>} />
  );
}
