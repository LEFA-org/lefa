import { ArrowLeft, Check, ExternalLink, Info, Mail, MessageSquareText, TriangleAlert, UserPlus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData, type ClientLoaderFunctionArgs } from 'react-router';
import { approve, reject } from '@/actions/ops-cbt-apply';
import { OpsSearch } from '@/components/OpsBits';
import { Chip, KindChip, SrTitle, Stat, day, plural, short, stamp } from '@/components/ops/Bits';
import { ApproveDialog, RevokeDialog } from '@/components/ops/AccessDialogs';
import { HeaderEnd } from '@/components/ops/Shell';
import Link from '@/components/Link';
import { opsLoad } from '@/lib/ops-load';
import { title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { Alert, Avatar, Button, Dialog, SegmentedControl, Tab, TabList, TabPanel, Tabs, Field, Tag, Textarea, useToast } from '@/ui';
import type { load as loadApp } from '@api/loaders/ops-cbt-application';
import type { load as loadApps } from '@api/loaders/ops-cbt-applications';
import type { load as loadTester } from '@api/loaders/ops-tester';
import type { load as loadTesters } from '@api/loaders/ops-testers';

export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Testers · Ops');

// Ops › Testers: 목록 + 한 사람 요약 (시안 02 · 05 · 08), Applied 탭(시안 13)은 CBT 신청. 주소: ?tab=applied · ?s= · ?q= · ?id=(테스터) · ?app=(신청)
export async function clientLoader(args: ClientLoaderFunctionArgs) {
  const sp = new URL(args.request.url).searchParams;
  const tab = sp.get('tab') === 'applied' ? 'applied' as const : 'testers' as const;
  // Applied 탭에서는 ?s가 신청 상태이므로 테스터 목록에는 넘기지 않는다
  const list = await opsLoad<typeof loadTesters>('ops-testers', args, tab === 'applied' ? { s: undefined, q: undefined } : {});
  if (tab === 'applied') {
    const apps = await opsLoad<typeof loadApps>('ops-cbt-applications', args);
    const appId = sp.get('app') ?? apps.rows[0]?.id;
    const app = appId ? await opsLoad<typeof loadApp>('ops-cbt-application', args, { id: appId }).catch(() => null) : null;
    return { tab, list, apps, app, summary: null };
  }
  const id = sp.get('id') ?? list.rows[0]?.accessId;
  const summary = id ? await opsLoad<typeof loadTester>('ops-tester', args, { id }) .catch(() => null) : null;
  return { tab, list, apps: null, app: null, summary };
}

type Data = Awaited<ReturnType<typeof clientLoader>>;
type Row = Data['list']['rows'][number];
type Summary = NonNullable<Data['summary']>;

const rel = (d: Date | string) => { const s = short(d); return s === 'yesterday' || s === 'now' ? (s === 'now' ? 'just now' : s) : /^\d/.test(s) && /(min|h|d)$/.test(s) ? `${s} ago` : `on ${s}`; };
const TYPE: Record<string, string> = { digital: 'Digital builds', physical: 'Physical builds', both: 'Both', viewer: 'Mostly looking' };
const LANG: Record<string, string> = { en: 'English', ko: 'Korean', ja: 'Japanese' };
const WAY: Record<string, string> = { application: 'Application', email_invite: 'Email invite', account_grant: 'Account grant' };
const MESSAGE: Record<string, string> = { not_found: 'This application no longer exists.', not_pending: 'Someone already decided this application.', bad_input: 'Write a short note for the log first.', grant_failed: 'Access could not be saved. Try again.' };

const href = (q: Record<string, string | null | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v) p.set(k, v); return `/ops/testers${p.size ? `?${p}` : ''}`; };

export default function OpsTesters() {
  const d = useLoaderData<typeof clientLoader>(); const sp = useSearchParams(); const router = useRouter(); const { phase } = useRoot();
  const [approving, setApproving] = useState<string | null>(null);
  const applied = d.tab === 'applied';
  const open = applied ? sp.has('app') : sp.has('id');
  const pending = d.apps?.counts.pending ?? d.list.badges.applications;
  return (
    <>
      <SrTitle>Testers</SrTitle>
      <HeaderEnd>
        <Tag color="neutral" dot={false}>Phase · {phase}</Tag>
        {applied && d.apps && !d.apps.accepting && <Tag color="neutral" dot={false}>Applications · off</Tag>}
        <span className="ops-onlydesk"><Button variant="primary" size="md" leadingIcon={<UserPlus />} onClick={() => setApproving('')}>Approve tester</Button></span>
      </HeaderEnd>
      <div className="ops-split" data-open={open ? 'true' : 'false'}>
        <div className="ops-listpane">
          <Tabs value={d.tab} defaultValue="testers" onValueChange={(v) => router.push(v === 'applied' ? href({ tab: 'applied' }) : href({}))}>
            <div className="ops-listpane__top">
              <TabList aria-label="Testers view" className="ops-tabs">
                <Tab value="applied" count={pending}>Applied</Tab>
                <Tab value="testers" count={d.list.counts.all}>Testers</Tab>
              </TabList>
              {applied && d.apps ? <AppliedFilters apps={d.apps} /> : <TesterFilters list={d.list} onApprove={() => setApproving('')} />}
            </div>
            <TabPanel value={d.tab} className="ops-tabpanel">
              {applied && d.apps ? <AppliedList apps={d.apps} sel={sp.get('app')} open={open} /> : <TesterList list={d.list} sel={open ? sp.get('id') : null} picked={d.summary?.accessId ?? null} />}
            </TabPanel>
          </Tabs>
        </div>
        {applied && d.apps ? <ApplicantPane detail={d.app} /> : d.summary ? <TesterPane key={d.summary.accessId} s={d.summary} onApprove={setApproving} /> : <div className="ops-detail"><p className="ops-empty">Choose a tester to see their uploads and messages.</p></div>}
      </div>
      {approving !== null && <ApproveDialog initial={approving} onClose={() => setApproving(null)} />}
    </>
  );
}

// ── 목록 위: 찾기 · 거르기
function TesterFilters({ list, onApprove }: { list: Data['list']; onApprove: () => void }) {
  const router = useRouter(); const c = list.counts;
  return (
    <>
      <div className="ops-row2"><OpsSearch key={list.q} base="/ops/testers" q={list.q} placeholder="Search @handle or email" keep={{ s: list.filter === 'all' ? '' : list.filter }} />
        <span className="ops-onlymobile"><Button variant="primary" size="lg" leadingIcon={<UserPlus />} onClick={onApprove}>Approve</Button></span></div>
      <div className="ops-scrollx">
        <SegmentedControl size="sm" aria-label="State" value={list.filter} onValueChange={(v) => router.push(href({ s: v === 'all' ? null : v, q: list.q }))}
          options={[{ value: 'all', label: `All ${c.all}` }, { value: 'approved', label: `Approved ${c.approved}` }, { value: 'invited', label: `Invited ${c.invited}` }, { value: 'revoked', label: `Revoked ${c.revoked}` }]} />
      </div>
    </>
  );
}
function AppliedFilters({ apps }: { apps: NonNullable<Data['apps']> }) {
  const router = useRouter(); const c = apps.counts;
  return (
    <>
      <div className="ops-row2"><OpsSearch key={apps.q} base="/ops/testers" q={apps.q} placeholder="Search email" keep={{ tab: 'applied', s: apps.filter === 'pending' ? '' : apps.filter }} /></div>
      <div className="ops-scrollx">
        <SegmentedControl size="sm" aria-label="Application state" value={apps.filter} onValueChange={(v) => router.push(href({ tab: 'applied', s: v === 'pending' ? null : v, q: apps.q }))}
          options={[{ value: 'pending', label: `Waiting ${c.pending}` }, { value: 'approved', label: `Approved ${c.approved}` }, { value: 'rejected', label: `Declined ${c.rejected}` }, { value: 'all', label: `All ${c.pending + c.approved + c.rejected}` }]} />
      </div>
    </>
  );
}

// ── 목록
function TesterList({ list, sel, picked }: { list: Data['list']; sel: string | null; picked: string | null }) {
  if (!list.rows.length) return <p className="ops-empty">{list.q ? 'Nobody matches that search.' : 'No testers in this view.'}</p>;
  return (
    <ul className="ops-rows ops-rows--flush">{list.rows.map((r) => {
      const invited = r.state === 'invited'; const cur = (sel ?? picked) === r.accessId;
      const who = invited ? r.email ?? 'Invited by email' : r.handle ? `@${r.handle}` : r.name ?? r.email ?? 'No handle yet';
      const meta = invited ? `Invited ${rel(r.grantedAt)}` : r.state === 'revoked' ? `Revoked ${day(r.revokedAt ?? r.grantedAt)}` : `${plural(r.works, 'work')} · joined ${r.joinedAt ? rel(r.joinedAt) : '—'}`;
      return (
        <li key={r.accessId}><Link href={href({ s: list.filter === 'all' ? null : list.filter, q: list.q, id: r.accessId })} className="ops-row ops-row--sel" aria-current={cur ? 'true' : undefined} prefetch={false}>
          {invited ? <span className="ops-thumb ops-thumb--round" aria-hidden><Mail size={16} /></span> : <Avatar name={r.name ?? r.handle ?? 'Tester'} size="md" tone="neutral" />}
          <span className="ops-row__t"><b>{who}</b><span>{meta}</span></span>
          <span className="ops-row__r">
            {r.uploadProblem && <span className="ops-flag" data-tone="danger" title="An upload failed or has missing parts this week" role="img" aria-label="Upload problem this week"><TriangleAlert size={14} /></span>}
            {r.needsReply && <span className="ops-flag" data-tone="warning" title="A message from them is waiting" role="img" aria-label="Message waiting"><MessageSquareText size={14} /></span>}
            <Chip label={invited ? 'Invited' : r.state === 'approved' ? 'Approved' : 'Revoked'} kind />
          </span></Link></li>
      );
    })}</ul>
  );
}

function AppliedList({ apps, sel, open }: { apps: NonNullable<Data['apps']>; sel: string | null; open: boolean }) {
  if (!apps.rows.length) return <p className="ops-empty">{apps.q ? 'No application matches that search.' : 'No applications in this view.'}</p>;
  const first = apps.rows[0]!.id;
  return (
    <>
      <ul className="ops-rows ops-rows--flush">{apps.rows.map((a) => (
        <li key={a.id}><Link href={href({ tab: 'applied', s: apps.filter === 'pending' ? null : apps.filter, q: apps.q, app: a.id })} className="ops-row ops-row--sel" aria-current={(sel ?? (open ? null : first)) === a.id ? 'true' : undefined} prefetch={false}>
          <span className="ops-thumb ops-thumb--round" aria-hidden><Mail size={16} /></span>
          <span className="ops-row__t"><b>{a.email}</b><span>{TYPE[a.creatorType ?? ''] ?? 'No answer'} · {a.locale} · {a.status === 'pending' ? `Applied ${rel(a.createdAt)}` : `${a.status === 'approved' ? 'Approved' : 'Declined'} ${a.decidedAt ? day(a.decidedAt) : ''}`}</span></span>
          <span className="ops-row__r"><Chip label={a.status === 'pending' ? 'Applied' : a.status === 'approved' ? 'Approved' : 'Declined'} kind /></span></Link></li>
      ))}</ul>
      <div className="ops-note"><Info size={14} aria-hidden /><span>Approving saves an email invite, the same as “Approve tester”.</span></div>
    </>
  );
}

// ── 한 사람
function TesterPane({ s, onApprove }: { s: Summary; onApprove: (initial: string) => void }) {
  const [revoking, setRevoking] = useState(false);
  const invited = s.state === 'invited'; const st = s.stats; const now = Date.now();
  const label = s.handle ? `@${s.handle}` : s.email ?? 'this account';
  return (
    <div className="ops-detail">
      <Link href="/ops/testers" className="ops-link ops-back"><ArrowLeft size={16} aria-hidden /> Testers</Link>
      <div className="ops-detail__head">
        {invited ? <span className="ops-thumb ops-thumb--xl" aria-hidden><Mail size={24} /></span> : <Avatar name={s.name ?? s.handle ?? 'Tester'} size="xl" tone="neutral" />}
        <div className="ops-detail__who">
          <h2 className="ops-h1 ops-ro">{invited ? s.email : s.handle ? `@${s.handle}` : s.name ?? s.email}</h2>
          <span className="ops-dim ops-ro">{invited ? 'No account yet · invited by email' : `${s.name ?? 'No name'} · ${s.email ?? ''}`}</span>
        </div>
        <span className="ops-grow" />
        <Chip label={invited ? 'Invited' : s.state === 'approved' ? 'Approved' : 'Revoked'} />
        {s.handle && <Link href={`/u/${s.handle}`} className="ops-link ops-pill"><ExternalLink size={14} aria-hidden /> Open profile</Link>}
        {s.state === 'revoked'
          ? <Button variant="secondary" aria-label={`Approve ${label} again`} onClick={() => onApprove(s.handle ? `@${s.handle}` : s.email ?? '')}>Approve again</Button>
          : <Button variant="secondary" aria-label={`${invited ? 'Cancel the invite for' : 'Revoke access for'} ${label}`} onClick={() => setRevoking(true)}>{invited ? 'Cancel invite…' : 'Revoke access…'}</Button>}
      </div>
      <dl className="ops-facts">
        <div><dt>{s.state === 'revoked' ? 'Revoked' : invited ? 'Invited' : 'Approved'}</dt><dd>{day(s.state === 'revoked' && s.revokedAt ? s.revokedAt : s.grantedAt)}{(s.state === 'revoked' ? s.revokedBy : s.grantedBy) ? ` · by ${s.state === 'revoked' ? s.revokedBy : s.grantedBy}` : ''}</dd></div>
        <div><dt>Joined</dt><dd>{s.joinedAt ? stamp(s.joinedAt) : '—'}</dd></div>
        <div><dt>Latest session</dt><dd>{s.latestSession ? stamp(s.latestSession) : '—'}</dd></div>
        <div><dt>Way in</dt><dd>{WAY[s.wayIn] ?? s.wayIn}</dd></div>
      </dl>
      {st && (
        <div className="ops-stats ops-stats--6" role="group" aria-label="Summary">
          <Stat label="Works" n={st.works} />
          <Stat label="Uploads" n={st.uploads} sub={st.lastUpload ? `last ${rel(st.lastUpload)}` : undefined} />
          <Stat label="Failed" n={st.failed} sub={st.failed ? 'needs a look' : undefined} tone={st.failed ? 'danger' : ''} />
          <Stat label="Parts missing" n={st.partsMissing} tone={st.partsMissing ? 'warning' : ''} />
          <Stat label="Media jobs" n={st.mediaJobs} sub={st.mediaJobsFailed ? `${st.mediaJobsFailed} failed` : undefined} />
          <Stat label="Messages" n={st.messages} sub={st.needReply ? `${st.needReply} need${st.needReply === 1 ? 's' : ''} a reply` : undefined} tone={st.needReply ? 'warning' : ''} />
        </div>
      )}
      <div className="ops-cols ops-cols--even">
        {st ? (
          <section className="ops-panel" aria-labelledby="h-up"><div className="ops-panel__h"><h2 id="h-up" className="ops-h2">Uploads</h2><span className="ops-dim">newest first</span></div>
            {s.uploads.length ? (
              <ul className="ops-rows">{s.uploads.map((u) => (
                <li key={u.id} className="ops-up"><span className="ops-up__t"><b>{u.work} <span className="ops-dim">v{u.number}</span></b>
                  <span>{u.failure ? `${u.failure.step}: ${u.failure.message}` : u.state === 'superseded' ? 'replaced by a newer version' : u.state === 'processing' ? 'still converting' : u.parts === null ? '—' : `${plural(u.parts, 'part')}${u.missing ? ` · ${u.missing} missing` : ''}`} · {short(u.at, now)}</span></span>
                  <Chip label={{ ready: 'Ready', processing: 'Converting', failed: 'Failed', parts_missing: 'Parts missing', superseded: 'Superseded' }[u.state]} kind /></li>
              ))}</ul>
            ) : <p className="ops-empty">No uploads yet.</p>}</section>
        ) : <section className="ops-panel" aria-labelledby="h-up"><h2 id="h-up" className="ops-h2">Uploads</h2><p className="ops-empty">They have no account yet, so there is nothing to show.</p></section>}
        <section className="ops-panel" aria-labelledby="h-msg">
          <div className="ops-panel__h"><h2 id="h-msg" className="ops-h2">Messages{s.name ? ` from ${s.name}` : ''}</h2>{st && <Link href={s.handle ? `/ops/inbox?tab=all&q=${encodeURIComponent(s.handle)}` : '/ops/inbox?tab=all'} className="ops-link">See in Inbox</Link>}</div>
          {s.messages.length ? (
            <ul className="ops-rows">{s.messages.slice(0, 5).map((m) => (
              <li key={`${m.kind}:${m.id}`}><Link href={`/ops/inbox?tab=all&open=${m.kind}:${m.id}`} className="ops-row"><span className="ops-row__t"><b>{m.title}</b><span><KindChip kind={m.kind} /> {m.detail}</span></span>
                {m.needsYou ? <Chip label={m.state === 'reply_owed' ? 'Reply owed' : m.state === 'new_reply' ? 'New reply' : 'Waiting'} /> : <span className="ops-dim ops-nowrap">{short(m.at, now)}</span>}</Link></li>
            ))}</ul>
          ) : <p className="ops-empty">No messages.</p>}
          <div className="ops-panel__h ops-panel__h--sub"><h2 className="ops-h2">History</h2></div>
          <ul className="ops-hist">{s.history.map((h, i) => (
            <li key={i}><span>{({ applied: 'Applied for the closed beta', approved: `Approved${h.by ? ` by ${h.by}` : ''}`, invited: `Invited by email${h.by ? ` by ${h.by}` : ''}`, joined: 'Joined with this account', revoked: `Revoked${h.by ? ` by ${h.by}` : ''}` } as Record<string, string>)[h.kind] ?? h.kind}{h.note ? ` · “${h.note}”` : ''}</span><span className="ops-dim ops-nowrap">{stamp(h.at)}</span></li>
          ))}</ul>
        </section>
      </div>
      <p className="ops-headnote"><Link href="/ops/access" className="ops-link">Access history</Link> shows every approval and revoke.</p>
      {revoking && <RevokeDialog id={s.accessId} invite={invited} label={label} onClose={() => setRevoking(false)} />}
    </div>
  );
}

// ── 신청 한 건 (Applied 탭)
function ApplicantPane({ detail }: { detail: NonNullable<Data['app']> | null }) {
  if (!detail) return <div className="ops-detail"><Link href={href({ tab: 'applied' })} className="ops-link ops-back"><ArrowLeft size={16} aria-hidden /> Applied</Link><p className="ops-empty">Choose an application to see the details.</p></div>;
  return <Applicant key={detail.id} a={detail} />;
}

const HISTORY: Record<string, string> = { applied: 'Application sent', receipt_mail: 'Confirmation email sent', approved: 'Approved', declined: 'Declined', decision_mail: 'Decision email sent' };

function Applicant({ a }: { a: NonNullable<Data['app']> }) {
  const router = useRouter(); const { toast } = useToast(); const [busy, start] = useTransition();
  const [declining, setDeclining] = useState(false); const [error, setError] = useState<string | null>(null); const [note, setNote] = useState('');
  const pending = a.status === 'pending';
  const origin = [a.entry, a.source && `utm_source=${a.source}`, a.medium && `utm_medium=${a.medium}`, a.campaign && `utm_campaign=${a.campaign}`, a.content && `utm_content=${a.content}`].filter(Boolean).join(' · ');
  const doApprove = () => start(async () => {
    const r = await approve(a.id).catch(() => ({ error: 'unknown' }));
    if (r && 'ok' in r) { toast({ title: 'Approved — invite saved', tone: 'success' }); setError(null); router.refresh(); return; }
    setError(MESSAGE[(r as { error?: string })?.error ?? ''] ?? 'Something went wrong.'); router.refresh();
  });
  return (
    <div className="ops-detail">
      <Link href={href({ tab: 'applied' })} className="ops-link ops-back"><ArrowLeft size={16} aria-hidden /> Applied</Link>
      <div className="ops-detail__head">
        <span className="ops-thumb ops-thumb--xl" aria-hidden><Mail size={24} /></span>
        <div className="ops-detail__who"><h2 className="ops-h1 ops-ro">{a.email}</h2><span className="ops-dim">Applied {stamp(a.createdAt)} · {a.accessId ? 'access saved' : 'no account yet'}</span></div>
        <span className="ops-grow" />
        <Chip label={pending ? 'Waiting for review' : a.status === 'approved' ? 'Approved' : 'Declined'} />
      </div>
      {error && <Alert tone="danger" title={error} />}
      <div className="ops-cols ops-cols--even">
        <div className="ops-stack">
          <section className="ops-panel" aria-labelledby="h-app"><div className="ops-panel__h"><h2 id="h-app" className="ops-h2">Application</h2></div>
            <dl className="ops-dl">
              <div><dt>How they build</dt><dd>{TYPE[a.creatorType ?? ''] ?? 'No answer'}</dd></div>
              <div><dt>Language</dt><dd>{LANG[a.locale] ?? a.locale}</dd></div>
              <div><dt>Came from</dt><dd className="ops-ro">{origin || '—'}</dd></div>
              <div><dt>Agreed</dt><dd>v{a.consentVersion}{a.ageConfirmed ? ' · 14 or older' : ''} · {day(a.consentedAt)}</dd></div>
              <div><dt>Other applications</dt><dd>{a.earlier.length ? a.earlier.map((e) => `${e.decision === 'approved' ? 'Approved' : 'Declined'} ${day(e.at)}`).join(', ') : 'None from this email'}</dd></div>
              <div><dt>Kept until</dt><dd>{day(a.expiresAt)}</dd></div>
            </dl>
            {a.note ? <div className="ops-quote"><span className="ops-dim">What they’d like to try first</span><p className="ops-ro">“{a.note}”</p></div> : <p className="ops-dim">They left no note.</p>}
          </section>
          <section className="ops-panel" aria-labelledby="h-ah"><div className="ops-panel__h"><h2 id="h-ah" className="ops-h2">History</h2></div>
            <ul className="ops-hist">{a.history.map((h, i) => (
              <li key={i}><span>{HISTORY[h.kind] ?? h.kind}{h.by ? ` by ${h.by}` : ''}{h.note ? ` · “${h.note}”` : ''}</span><span className="ops-dim ops-nowrap">{stamp(h.at)}</span></li>
            ))}</ul>
          </section>
        </div>
        <div className="ops-stack">
          <section className="ops-panel" aria-labelledby="h-dec"><div className="ops-panel__h"><h2 id="h-dec" className="ops-h2">Decide</h2></div>
            {pending ? (
              <>
                <div className="ops-quote"><p><b>Approve</b> saves an email invite and emails them how to sign up.</p><p><b>Decline</b> emails them that it isn’t this time. Their data is kept only for the retention period.</p></div>
                <div className="ops-fields"><Field label="Note for the log" helper="Required when declining. Goes to the audit log with your name. They don’t see it."><Textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Goes to the audit log with your name." /></Field></div>
                <div className="ops-row2 ops-row2--end">
                  <Button variant="secondary" disabled={!note.trim()} onClick={() => setDeclining(true)}>Decline…</Button>
                  <Button variant="primary" leadingIcon={<Check />} loading={busy} onClick={doApprove}>Approve and send invite</Button>
                </div>
              </>
            ) : (
              <>
                <p>{a.status === 'approved' ? 'Approved. They can sign up with this email.' : 'Declined. They were emailed that it isn’t this time.'}</p>
                {a.accessId && <Link href={`/ops/testers?id=${a.accessId}`} className="ops-link">Open in Testers</Link>}
              </>
            )}
          </section>
          <div className="ops-alertrow"><Info size={16} aria-hidden /><span>Access is still checked on every request. Approving never creates an account for them.</span></div>
        </div>
      </div>
      {declining && <DeclineDialog id={a.id} email={a.email ?? 'this applicant'} note={note} onClose={() => setDeclining(false)} />}
    </div>
  );
}

function DeclineDialog({ id, email, note, onClose }: { id: string; email: string; note: string; onClose: () => void }) {
  const router = useRouter(); const { toast } = useToast(); const [busy, start] = useTransition(); const [error, setError] = useState<string | null>(null);
  const submit = () => start(async () => {
    const r = await reject(id, note.trim()).catch(() => ({ error: 'unknown' }));
    if (r && 'ok' in r) { toast({ title: 'Application declined', tone: 'success' }); onClose(); router.refresh(); return; }
    setError(MESSAGE[(r as { error?: string })?.error ?? ''] ?? 'Something went wrong.');
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} dismissible={false} title={`Decline ${email}?`} description="They get an email that it isn’t this time. Your note goes to the audit log only."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} onClick={submit}>Decline application</Button></>}>
      <div className="ops-stack">
        {error && <Alert tone="danger" title={error} />}
        <div className="ops-quote"><span className="ops-dim">Your note</span><p className="ops-ro">{note.trim()}</p></div>
      </div>
    </Dialog>
  );
}
