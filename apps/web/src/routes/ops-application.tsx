import { Award, CalendarDays, CircleCheck, CircleX, ExternalLink, Clapperboard, RotateCw, ShieldCheck } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { assignApplication, closeFoundingRound, decideApplication } from '@/actions/founding';
import { Crumbs } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { APP_STATE, shortDate, StateTag } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Field, Input, NativeSelect, Radio, Textarea, useToast } from '@/ui';
import { FOUNDING } from '@api/lib/founding-config';
import type { load } from '@api/loaders/ops-application';

export const clientLoader = apiClientLoader<typeof load>('ops-application');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Application · Ops');

const ACTION: Record<string, string> = {
  'application.create': 'Application sent', 'application.assign': 'Assigned to', 'application.approve': 'Approved by', 'application.reject': 'Rejected by',
  'application.duplicate': 'Marked duplicate by', 'application.withdraw': 'Withdrawn by the applicant',
};
const long = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dateInput = (d: Date) => d.toISOString().slice(0, 10);

// Ops › Applications › 한 건 (S2 · Figma OPS-A2 · OPS-A3): 신청한 사람 · 보낸 것 · 같은 사람의 다른 신청 · 기록 · 결정(승인 · 반려 · 중복).
// 다른 사람이 먼저 정했으면 저장하지 않고 알린다 (Reload)
export default function OpsApplication() {
  const { a, reasons } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [assigning, startAssign] = useTransition();
  const sameAccount = a.matches.filter((m) => m.on === 'account'); const sameLink = a.matches.filter((m) => m.on === 'link');
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <Crumbs items={[['Applications', '/ops/applications'], [a.who.handle ? `@${a.who.handle}` : a.who.name]]} />
      <div className="lf-row lf-row--wrap" style={{ gap: 8, alignItems: 'center' }}>
        <StateTag map={APP_STATE} s={a.status} />
        <span className="lf-caption">{a.number} · sent {long(a.sentAt)}{a.status === 'received' && ` · answer due by ${shortDate(a.dueBy)}`}</span>
      </div>
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-stack" style={{ gap: 14 }} aria-label="Applicant">
            <div className="lf-row lf-row--between" style={{ gap: 12 }}>
              <div className="lf-stack" style={{ gap: 2 }}><h2 className="lf-h2">{a.who.name}</h2><span className="lf-caption">{[a.who.handle && `@${a.who.handle}`, a.who.joined && `joined ${shortDate(a.who.joined)}`, `${a.who.works} public works`, `${a.who.reports} reports`].filter(Boolean).join(' · ')}</span></div>
              {a.who.handle && <Link href={`/@${a.who.handle}`} target="_blank" className="lf-link lf-row" style={{ gap: 4, fontSize: 13 }}><ExternalLink size={14} aria-hidden />Open profile</Link>}
            </div>
            <div className="lf-stack" style={{ gap: 6 }}><span className="lf-fnd-label">What they build</span><div className="lf-row lf-row--wrap" style={{ gap: 6 }}>{a.builds.map((b) => <span key={b} className="lf-ops-chip">{b}</span>)}</div></div>
            <div className="lf-stack" style={{ gap: 6 }}><span className="lf-fnd-label">Where to see their builds</span>
              {a.links.length ? <ul className="lf-ops-links">{a.links.map((l) => <li key={l}><a href={l} target="_blank" rel="noreferrer noopener" className="lf-link"><ExternalLink size={14} aria-hidden /> {l.replace(/^https:\/\/(www\.)?/, '')}</a></li>)}</ul> : <span className="lf-caption">No links</span>}
            </div>
            {a.works.length > 0 && <div className="lf-stack" style={{ gap: 6 }}><span className="lf-fnd-label">Works on Lefa</span>
              <ul className="lf-ops-works">{a.works.map((w) => <li key={w.id}><Link href={`/projects/${w.id}`} target="_blank">{w.coverUrl ? <img src={w.coverUrl} alt="" /> : <span className="lf-fnd-works__ph" aria-hidden />}<span className="lf-clamp1">{w.title}</span></Link></li>)}</ul></div>}
            {a.message && <div className="lf-stack" style={{ gap: 6 }}><span className="lf-fnd-label">What they’d like Lefa to do</span><p>“{a.message}”</p></div>}
            <div className="lf-row lf-row--wrap lf-caption" style={{ gap: 16 }}>
              <span className="lf-row" style={{ gap: 4 }}>{a.ownBuilds ? <CircleCheck size={14} aria-hidden /> : <CircleX size={14} aria-hidden />}Own builds or right to share · {a.ownBuilds ? 'Yes' : 'No'}</span>
              <span className="lf-row" style={{ gap: 4 }}><CircleCheck size={14} aria-hidden />Read the conditions · Yes</span>
              <span className="lf-row" style={{ gap: 4 }}>{a.emailNews ? <CircleCheck size={14} aria-hidden /> : <CircleX size={14} aria-hidden />}Email news · {a.emailNews ? 'Yes' : 'No'}</span>
            </div>
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 6 }} aria-label="Other applications">
            {a.matches.length === 0
              ? <><b className="lf-row" style={{ gap: 8 }}><ShieldCheck size={16} aria-hidden />No other application from this account or links</b><span className="lf-caption">Checked against all rounds: the account and every link in the application.</span></>
              : <>
                <b>{a.matches.length} other application{a.matches.length === 1 ? '' : 's'} from the same person?</b>
                <ul className="lf-stack" style={{ gap: 4 }}>{[...sameAccount, ...sameLink].map((m) => (
                  <li key={m.id} className="lf-caption"><Link className="lf-link" href={`/ops/applications/${m.id}`}>{m.number}</Link> · {m.handle ? `@${m.handle}` : ''} · {shortDate(m.sentAt)} · {APP_STATE[m.status]?.[0]} — {m.on === 'account' ? 'same account' : `same link ${m.link}`}</li>
                ))}</ul>
              </>}
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label="History">
            <h2 className="lf-h2">History</h2>
            <ol className="lf-ben-history">
              {a.history.map((h, i) => <li key={i}><span className="lf-grow">{ACTION[h.action] ?? h.action}{ACTION[h.action]?.endsWith(' by') || ACTION[h.action]?.endsWith(' to') ? ` ${h.actor}` : ''}</span><time className="lf-caption" dateTime={h.at}>{long(h.at)}</time></li>)}
              {!a.history.some((h) => h.action === 'application.create') && <li><span className="lf-grow">Application sent</span><time className="lf-caption" dateTime={a.sentAt}>{long(a.sentAt)}</time></li>}
            </ol>
          </section>
        </div>
        <div className="lf-stack" style={{ gap: 16 }}>
          {a.status === 'received'
            ? <Decide a={a} reasons={reasons} pending={pending} start={start} done={(msg) => { toast({ title: msg, tone: 'success' }); router.refresh(); }} assign={() => startAssign(async () => { const r = await assignApplication(a.id); if (r && 'error' in r) toast({ title: r.error, tone: 'danger' }); router.refresh(); })} assigning={assigning} />
            : <Decided a={a} />}
          <section className="lf-panel lf-stack" style={{ gap: 6 }} aria-label="What happens next">
            <h2 className="lf-h2">What happens next</h2>
            <p className="lf-caption"><b>Approve:</b> the badge and the Founding benefits start right away and show in Ops › Entitlements.</p>
            <p className="lf-caption"><b>Reject:</b> they see your message and when they can apply again — never who decided.</p>
            <p className="lf-caption"><b>Duplicate:</b> the older application stays; this one closes with a short note.</p>
            <p className="lf-caption"><b>Logged:</b> decision, reason and who decided go to the audit log.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

type A = Awaited<ReturnType<typeof load>>['a'];
function Decide({ a, reasons, pending, start, done, assign, assigning }: { a: A; reasons: { value: string; label: string }[]; pending: boolean; start: (f: () => Promise<void>) => void; done: (msg: string) => void; assign: () => void; assigning: boolean }) {
  const router = useRouter();
  const [action, setAction] = useState<'approve' | 'reject' | 'duplicate'>('approve');
  const [note, setNote] = useState(''); const [reason, setReason] = useState(reasons[0]?.value ?? 'other'); const [message, setMessage] = useState('');
  const [again, setAgain] = useState(dateInput(new Date(Date.now() + FOUNDING.applyAgainDays * 86_400_000)));
  const [of, setOf] = useState(a.matches[0]?.id ?? '');
  const [err, setErr] = useState<{ error: string; code?: string } | null>(null);
  const handle = a.who.handle ? `@${a.who.handle}` : a.who.name;
  const submit = () => start(async () => {
    const d = action === 'approve' ? { action, note } : action === 'reject' ? { action, reason, message, applyAgainAfter: again } : { action, of, note };
    const r = await decideApplication(a.id, a.version, d);
    if (r && 'ok' in r) { setErr(null); done(action === 'approve' ? 'Approved — benefits are on' : action === 'reject' ? 'Rejected' : 'Marked as duplicate'); return; }
    setErr(r ?? { error: 'Something went wrong.' });
  });
  const full = a.round_.full;
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="ops-decide">
      <h2 id="ops-decide" className="lf-h2">Decide</h2>
      {err?.code === 'conflict' && <Alert tone="danger" title="Decision not saved" actions={<Button variant="secondary" size="sm" leadingIcon={<RotateCw size={14} />} onClick={() => router.refresh()}>Reload</Button>}>{err.error}</Alert>}
      {(err?.code === 'round_full' || (full && action === 'approve')) && <Alert tone="warning" title={`${a.round_.approved} of ${a.round_.spots} spots taken`} actions={<><Button variant="secondary" size="sm" loading={pending} onClick={() => start(async () => { await closeFoundingRound(); done('Round closed'); })}>Close round</Button><Button size="sm" variant="ghost" onClick={() => setErr(null)}>Keep open</Button></>}>Approving more goes over this round’s limit. Close the round or raise the limit first (admin).</Alert>}
      {err && !['conflict', 'round_full'].includes(err.code ?? '') && <Alert tone="danger" title={err.error} />}
      <div className="lf-stack" role="radiogroup" aria-label="Decision" style={{ gap: 8 }}>
        <Radio name="decision" label="Approve — make them a Founding Creator" checked={action === 'approve'} onChange={() => setAction('approve')} />
        <Radio name="decision" label="Reject" checked={action === 'reject'} onChange={() => setAction('reject')} />
        <Radio name="decision" label="Mark as duplicate" checked={action === 'duplicate'} onChange={() => setAction('duplicate')} />
      </div>
      {action === 'approve' && <>
        <div className="lf-ops-grants">
          <span className="lf-caption">Approving grants</span>
          <span className="lf-row" style={{ gap: 8 }}><Award size={14} aria-hidden className="lf-fnd__brand" />Founding Creator badge</span>
          <span className="lf-row" style={{ gap: 8 }}><Clapperboard size={14} aria-hidden />Media Lab · {FOUNDING.mediaLimits.media_video_monthly} videos and {FOUNDING.mediaLimits.media_image_monthly} images a month</span>
          <span className="lf-row" style={{ gap: 8 }}><CalendarDays size={14} aria-hidden />For {FOUNDING.benefitDays} days, until {shortDate(new Date(Date.now() + FOUNDING.benefitDays * 86_400_000).toISOString())}</span>
        </div>
        <Field label={`Note to ${handle}`} optional helper="Added to their approval notification."><Textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </>}
      {action === 'reject' && <>
        <Field label="Reason (for the log)"><NativeSelect value={reason} onChange={(e) => setReason(e.target.value)}>{reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</NativeSelect></Field>
        <Field label={`Message to ${handle}`} helper="Shown in their notification and email. Required to reject."><Textarea rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
        <Field label="Can apply again after"><Input type="date" value={again} min={dateInput(new Date(Date.now() + 86_400_000))} onChange={(e) => setAgain(e.target.value)} /></Field>
      </>}
      {action === 'duplicate' && <>
        <Field label="Same person as" helper={a.matches.length ? undefined : 'No matching application was found — pick one by its number on the list first.'}>
          <NativeSelect value={of} onChange={(e) => setOf(e.target.value)}>{a.matches.length ? a.matches.map((m) => <option key={m.id} value={m.id}>{m.handle ? `@${m.handle}` : m.number} · {shortDate(m.sentAt)} · {APP_STATE[m.status]?.[0]}</option>) : <option value="">None found</option>}</NativeSelect>
        </Field>
        {(() => { const m = a.matches.find((x) => x.id === of); return m ? <Alert tone="info" title={m.on === 'account' ? 'Same account' : 'Matched on a link'}>{m.on === 'account' ? 'Both applications come from this account.' : `${m.link} is in both applications.`} The older one stays; this one is closed.</Alert> : null; })()}
        <Field label={`Note to ${handle}`} optional><Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </>}
      <div className="lf-row" style={{ gap: 8 }}>
        <Button variant={action === 'reject' ? 'danger' : 'primary'} loading={pending} disabled={(action === 'reject' && !message.trim()) || (action === 'duplicate' && !of) || (action === 'approve' && full)} onClick={submit}>
          {action === 'approve' ? 'Approve and grant' : action === 'reject' ? 'Reject application' : 'Mark as duplicate'}
        </Button>
        {!a.assigneeId ? <Button variant="ghost" loading={assigning} onClick={assign}>Assign to me</Button> : <span className="lf-caption">Assigned to {a.assignee}</span>}
      </div>
    </section>
  );
}

/** 정한 뒤 (OPS-A3 "Already decided · read-only") */
function Decided({ a }: { a: A }) {
  return (
    <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Decision">
      <h2 className="lf-h2">Decision</h2>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}><StateTag map={APP_STATE} s={a.status} />{a.decidedBy && <span className="lf-caption">by {a.decidedBy}{a.decidedAt && ` · ${long(a.decidedAt)}`}</span>}</div>
      {a.messageToApplicant && <p className="lf-caption">Message: “{a.messageToApplicant}”</p>}
      {a.applyAgainAfter && <p className="lf-caption">Can apply again after {shortDate(a.applyAgainAfter)}</p>}
      {a.status === 'approved' && <><p className="lf-caption">Benefits are on. To take them back, revoke them in Entitlements — the decision itself stays in the log.</p><div><LinkButton href={`/ops/entitlements?q=${encodeURIComponent(a.who.handle ?? '')}`} size="sm">Open in Entitlements</LinkButton></div></>}
    </section>
  );
}
