import { Award, ChevronRight, CircleCheck, Eye, Flag, Inbox, MailWarning, MessageSquareText, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Avatar, Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow, Tag } from '@/ui';
import { Chip, KindChip, ago, oldest, plural, short, Stat } from '@/components/ops/Bits';
import { HeaderEnd } from '@/components/ops/Shell';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-today';

export const clientLoader = apiClientLoader<typeof load>('ops-today');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Today · Ops');

type Data = Awaited<ReturnType<typeof load>>;
type Item = Data['needs']['items'][number];
const num = (i: Item, k: string) => Number(i[k] ?? 0);

// 처리할 일: 서버가 항목별 개수와 가장 오래된 시각을 준다. 0인 항목도 "Nothing waiting"으로 보인다
const QUEUE: { key: string; icon: LucideIcon; title: string; href: string; tone: 'warning' | 'danger'; sub: (i: Item) => string }[] = [
  { key: 'cbt_applications', icon: UserPlus, title: 'CBT applications waiting for a decision', href: '/ops/testers?tab=applied', tone: 'warning', sub: (i) => (i.count ? 'People who asked to join the closed beta' : 'Nothing waiting') },
  { key: 'invites', icon: Users, title: 'Invited testers who haven’t signed up', href: '/ops/testers?s=invited', tone: 'warning', sub: (i) => (i.count ? 'Email invites with no account yet' : 'Nothing waiting') },
  { key: 'support', icon: Inbox, title: 'Support requests waiting on Lefa', href: '/ops/inbox?kind=support', tone: 'warning', sub: (i) => (i.count ? 'You owe these a reply' : 'Nothing waiting') },
  { key: 'feedback', icon: MessageSquareText, title: 'Feedback not triaged', href: '/ops/inbox?kind=feedback', tone: 'warning',
    sub: (i) => (!i.count ? 'Nothing waiting' : num(i, 'withNewReply') ? `${num(i, 'withNewReply')} of them ${num(i, 'withNewReply') === 1 ? 'has' : 'have'} a new reply from the sender` : 'Not looked at yet') },
  { key: 'reports', icon: Flag, title: 'Reports and appeals waiting', href: '/ops/reports', tone: 'danger',
    sub: (i) => (i.count ? `${plural(num(i, 'reports'), 'report')} · ${plural(num(i, 'appeals'), 'appeal')}` : 'Nothing waiting') },
  { key: 'publication', icon: Eye, title: 'Works waiting for public review', href: '/ops/publications', tone: 'warning', sub: (i) => (i.count ? 'Publication requests' : 'Nothing waiting') },
  { key: 'founding', icon: Award, title: 'Founding applications received', href: '/ops/applications', tone: 'warning', sub: (i) => (i.count ? 'Creators who applied to Founding' : 'Nothing waiting') },
  { key: 'mail_failed', icon: MailWarning, title: 'Waitlist mail that failed to send', href: '/ops/waitlist', tone: 'danger', sub: (i) => (i.count ? 'Failed or unconfirmed sends' : 'Nothing to retry') },
];
const CAMPAIGN: Record<string, string> = { draft: 'draft', sending: 'sending', paused: 'paused', done: 'done' };

export default function OpsToday() {
  const d = useLoaderData<typeof clientLoader>();
  const now = Date.now();
  const items = new Map(d.needs.items.map((i) => [i.key, i]));
  const t = d.testers; const applied = t.applied;
  const campaign = d.campaign ? CAMPAIGN[d.campaign] ?? d.campaign : 'not started';
  const date = new Date(now).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const since = d.phaseSince ? ` · ${d.phase} since ${new Date(d.phaseSince).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : '';
  return (
    <div className="ops-stack ops-home">
      <HeaderEnd><Tag color="neutral" dot={false}>Phase · {d.phase}</Tag><span className="ops-onlydesk"><Tag color="neutral" dot={false}>Mail campaign · {campaign}</Tag></span></HeaderEnd>
      <div className="ops-titlebar ops-titlebar--desk"><h1 className="ops-h1">Today</h1><span className="ops-meta">{date}{since}</span></div>
      <div className="ops-cols">
        <div className="ops-stack">
          <section className="ops-panel" aria-labelledby="h-need">
            <div className="ops-panel__h"><h2 id="h-need" className="ops-h2">Needs you</h2><span className="ops-dim">{plural(d.needs.total, 'item')}</span></div>
            <div className="ops-qlist">{QUEUE.map((q) => {
              const i = items.get(q.key) ?? { key: q.key, count: 0, oldest: null } as Item;
              const Icon = i.count ? q.icon : CircleCheck;
              return (
                <Link key={q.key} href={q.href} className="ops-q" data-zero={i.count ? undefined : 'true'}>
                  <span className="ops-q__ic"><Icon size={16} aria-hidden /></span>
                  <span className="ops-q__t"><b>{q.title}</b><span>{q.sub(i)}</span></span>
                  <span className="ops-q__old">{oldest(i.oldest, now)}</span>
                  <span className="ops-q__n" data-tone={i.count ? q.tone : undefined}>{i.count}</span>
                  <span className="ops-q__go"><ChevronRight size={16} aria-hidden /></span>
                </Link>
              );
            })}</div>
          </section>
          <section className="ops-panel" aria-labelledby="h-fail">
            <div className="ops-panel__h"><h2 id="h-fail" className="ops-h2">Tester uploads that went wrong · last 7 days</h2><Link href="/ops/testers" className="ops-link">All testers</Link></div>
            {d.uploadProblems.length ? (
              <>
                <div className="ops-onlydesk">
                  <Table caption="Tester uploads that failed or have missing parts in the last 7 days">
                    <TableHead><tr><TableHeaderCell>Tester</TableHeaderCell><TableHeaderCell>Work</TableHeaderCell><TableHeaderCell>State</TableHeaderCell><TableHeaderCell>What happened</TableHeaderCell><TableHeaderCell>When</TableHeaderCell></tr></TableHead>
                    <TableBody>{d.uploadProblems.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell><Link href={`/ops/testers?q=${encodeURIComponent(u.handle ?? u.name)}`} className="ops-who"><Avatar name={u.name} size="xs" tone="neutral" /><span>{u.handle ? `@${u.handle}` : u.name}</span></Link></TableCell>
                        <TableCell>{u.work} <span className="ops-dim">v{u.number}</span></TableCell>
                        <TableCell className="ops-nowrap"><Chip label={u.state === 'failed' ? 'Failed' : 'Parts missing'} /></TableCell>
                        <TableCell muted>{what(u)}</TableCell>
                        <TableCell className="ops-nowrap" muted>{ago(u.at, now)}</TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                </div>
                <ul className="ops-rows ops-onlymobile">{d.uploadProblems.slice(0, 5).map((u) => (
                  <li key={u.id}><Link href={`/ops/testers?q=${encodeURIComponent(u.handle ?? u.name)}`} className="ops-row">
                    <span className="ops-row__t"><b>{u.work} <span className="ops-dim">v{u.number}</span></b><span>{u.handle ? `@${u.handle}` : u.name} · <Chip label={u.state === 'failed' ? 'Failed' : 'Parts missing'} /></span></span>
                    <span className="ops-dim ops-nowrap">{short(u.at, now)}</span></Link></li>
                ))}</ul>
              </>
            ) : <p className="ops-empty">No failed uploads or missing parts in the last 7 days.</p>}
          </section>
        </div>
        <div className="ops-stack">
          <section className="ops-panel" aria-labelledby="h-cbt">
            <div className="ops-panel__h"><h2 id="h-cbt" className="ops-h2">CBT testers</h2><Link href="/ops/testers" className="ops-link">Open</Link></div>
            <div className="ops-stats">
              <Stat label="Applied" n={applied} sub={d.applyOn || applied ? 'waiting for you' : 'applications are off'} tone={applied ? 'warning' : ''} />
              <Stat label="Approved" n={t.approved} sub={`${t.signedInSince} signed in since`} />
              <Stat label="Invited" n={t.invited} sub="not signed up" />
              <Stat label="Uploads · 7d" n={t.uploads7d.total} sub={`${t.uploads7d.ready} ready`} />
              <Stat label="Failed · 7d" n={t.uploads7d.failed} sub="needs a look" tone={t.uploads7d.failed ? 'danger' : ''} />
              <Stat label="Parts missing" n={t.uploads7d.partsMissing} sub="in 7d uploads" tone={t.uploads7d.partsMissing ? 'warning' : ''} />
            </div>
          </section>
          <section className="ops-panel" aria-labelledby="h-lat">
            <div className="ops-panel__h"><h2 id="h-lat" className="ops-h2">Latest in Inbox</h2><Link href="/ops/inbox?tab=all" className="ops-link">Open inbox</Link></div>
            {d.latestInbox.length ? (
              <ul className="ops-rows">{d.latestInbox.map((m) => (
                <li key={`${m.kind}:${m.id}`}><Link href={`/ops/inbox?tab=all&open=${m.kind}:${m.id}`} className="ops-row">
                  <Avatar name={m.name ?? 'Visitor'} size="sm" tone="neutral" />
                  <span className="ops-row__t"><b>{m.title}</b><span>{m.name ?? 'Not logged in'} · <KindChip kind={m.kind} /></span></span>
                  <span className="ops-dim ops-nowrap">{short(m.at, now)}</span></Link></li>
              ))}</ul>
            ) : <p className="ops-empty">No messages yet.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}

const what = (u: Data['uploadProblems'][number]) => (u.failure ? `${u.failure.step} · ${u.failure.message}` : `${plural(u.missing, 'part')} not matched${u.missingKinds ? ` (${plural(u.missingKinds, 'kind')} unknown)` : ''}`);
