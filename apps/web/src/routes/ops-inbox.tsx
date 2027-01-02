import { ArrowLeft, Info } from 'lucide-react';
import { useLoaderData, type ClientLoaderFunctionArgs } from 'react-router';
import { OpsSearch } from '@/components/OpsBits';
import { Chip, KindChip, SrTitle, ago, short } from '@/components/ops/Bits';
import { FeedbackPane } from '@/components/ops/FeedbackPane';
import { HeaderEnd } from '@/components/ops/Shell';
import Link from '@/components/Link';
import { MemberEmail, SupportThread } from '@/components/Support';
import { opsLoad } from '@/lib/ops-load';
import { title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Avatar, SegmentedControl, Tag } from '@/ui';
import type { load as loadFeedback } from '@api/loaders/ops-feedback-detail';
import type { load as loadInbox } from '@api/loaders/ops-inbox';
import type { load as loadSupport } from '@api/loaders/ops-support-request';

export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Inbox · Ops');

// Ops › Inbox: 문의 + 피드백을 한 목록으로 (시안 03 · 10). 주소: ?kind=all|support|feedback · ?tab=needs|waiting|done|all · ?q= · ?open=support:<id>|feedback:<id>
// 답장 · 상태 변경은 기존 액션(support.* · user-feedback.*)을 그대로 쓴다
export async function clientLoader(args: ClientLoaderFunctionArgs) {
  const list = await opsLoad<typeof loadInbox>('ops-inbox', args);
  const sp = new URL(args.request.url).searchParams;
  const [kind, id] = (sp.get('open') ?? `${list.rows[0]?.kind}:${list.rows[0]?.id}`).split(':');
  let open: { kind: 'support'; data: Awaited<ReturnType<typeof loadSupport>> } | { kind: 'feedback'; data: Awaited<ReturnType<typeof loadFeedback>> } | null = null;
  try {
    if (kind === 'support' && id) open = { kind, data: await opsLoad<typeof loadSupport>('ops-support-request', args, {}, { id }) };
    else if (kind === 'feedback' && id) open = { kind, data: await opsLoad<typeof loadFeedback>('ops-feedback-detail', args, {}, { id }) };
  } catch { open = null; }
  return { list, open };
}

type Row = Awaited<ReturnType<typeof clientLoader>>['list']['rows'][number];
const STATE: Record<string, string> = { reply_owed: 'Reply owed', new_reply: 'New reply', untriaged: 'Untriaged', waiting: 'Waiting on them', in_progress: 'In progress', done: 'Done' };
const href = (q: Record<string, string | null | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v) p.set(k, v); return `/ops/inbox${p.size ? `?${p}` : ''}`; };

export default function OpsInbox() {
  const { list, open } = useLoaderData<typeof clientLoader>(); const sp = useSearchParams(); const router = useRouter();
  const c = list.counts; const now = Date.now();
  const keep = { kind: list.kind === 'all' ? null : list.kind, tab: list.tab === 'needs' ? null : list.tab, q: list.q };
  const openKey = sp.get('open'); const current = open ? `${open.kind}:${open.kind === 'support' ? open.data.t.id : open.data.item.id}` : null;
  return (
    <>
      <SrTitle>Inbox</SrTitle>
      <HeaderEnd><span className="ops-meta">{c.tab.needs} need you</span></HeaderEnd>
      <div className="ops-split" data-open={openKey ? 'true' : 'false'}>
        <div className="ops-listpane">
          <div className="ops-listpane__top">
            <div className="ops-row2"><OpsSearch key={list.q} base="/ops/inbox" q={list.q} placeholder="Search messages" keep={{ kind: keep.kind ?? '', tab: keep.tab ?? '' }} /></div>
            <div className="ops-scrollx">
              <SegmentedControl size="sm" aria-label="Source" value={list.kind} onValueChange={(v) => router.push(href({ ...keep, kind: v === 'all' ? null : v }))}
                options={[{ value: 'all', label: `All ${c.kind.all}` }, { value: 'support', label: `Support ${c.kind.support}` }, { value: 'feedback', label: `Feedback ${c.kind.feedback}` }]} />
            </div>
            <div className="ops-scrollx">
              <SegmentedControl size="sm" aria-label="Status" value={list.tab} onValueChange={(v) => router.push(href({ ...keep, tab: v === 'needs' ? null : v }))}
                options={[{ value: 'needs', label: `Needs you ${c.tab.needs}` }, { value: 'waiting', label: `Waiting ${c.tab.waiting}` }, { value: 'done', label: `Done ${c.tab.done}` }, { value: 'all', label: `All ${c.tab.all}` }]} />
            </div>
          </div>
          {list.rows.length ? (
            <ul className="ops-rows ops-rows--flush">{list.rows.map((m) => <MessageRow key={`${m.kind}:${m.id}`} m={m} now={now} keep={keep} current={current} />)}</ul>
          ) : <p className="ops-empty">{list.q ? 'No message matches that search.' : 'Nothing in this view.'}</p>}
          <div className="ops-note"><Info size={14} aria-hidden /><span>Mail sent to support@lefa.pics goes to Gmail. It is not listed here.</span></div>
          <div className="ops-linkrow"><Link href="/ops/support" className="ops-link">Support list</Link><Link href="/ops/feedback" className="ops-link">Feedback dashboard</Link></div>
        </div>
        <div className="ops-detail ops-thread">
          <Link href={href(keep)} className="ops-link ops-back"><ArrowLeft size={16} aria-hidden /> Inbox</Link>
          {open?.kind === 'support' ? <SupportPane key={open.data.t.id} d={open.data} now={now} />
            : open?.kind === 'feedback' ? <FeedbackPaneHost key={open.data.item.id} d={open.data} now={now} />
            : <p className="ops-empty">Choose a message to read it and reply.</p>}
        </div>
      </div>
    </>
  );
}

function MessageRow({ m, now, keep, current }: { m: Row; now: number; keep: Record<string, string | null | undefined>; current: string | null }) {
  const key = `${m.kind}:${m.id}`; const owed = m.state === 'reply_owed' || m.state === 'new_reply';
  return (
    <li><Link href={href({ ...keep, open: key })} className="ops-row ops-row--sel ops-row--msg" aria-current={current === key ? 'true' : undefined} prefetch={false}>
      <Avatar name={m.name ?? 'Visitor'} size="md" tone="neutral" />
      <span className="ops-row__t">
        <span className="ops-row__top"><b>{m.title}</b><span className="ops-dim ops-nowrap">{short(m.at, now)}</span></span>
        <span>{m.snippet || m.detail}</span>
        <span className="ops-row__tags"><KindChip kind={m.kind} /><span className="ops-dim">{m.name ?? 'Not logged in'}</span>{owed ? <Chip label={STATE[m.state]!} /> : <span className="ops-dim">· {STATE[m.state]}</span>}{m.priority === 'high' && <Tag color="danger" dot={false}>High priority</Tag>}</span>
      </span></Link></li>
  );
}

const SUPPORT_STATE: Record<string, string> = { open: 'Waiting on Lefa', waiting: 'Answered', closed: 'Closed' };

function SupportPane({ d, now }: { d: Extract<Awaited<ReturnType<typeof clientLoader>>['open'], { kind: 'support' }>['data']; now: number }) {
  const { t, topic } = d;
  return (
    <>
      <div className="ops-detail__head ops-detail__head--tight"><div className="ops-detail__who">
        <div className="ops-tags"><KindChip kind="support" /><Tag color="neutral" dot={false}>{topic}</Tag><Chip label={SUPPORT_STATE[t.status] ?? t.status} /></div>
        <h2 className="ops-h1">{t.subject}</h2>
        <span className="ops-dim">Received {ago(t.createdAt, now)} · {t.member.handle ? <Link href={`/ops/testers?q=${t.member.handle}`} className="ops-link">@{t.member.handle}</Link> : t.member.name} · joined {t.member.joined ? new Date(t.member.joined).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '—'} · {t.member.projects} public {t.member.projects === 1 ? 'project' : 'projects'}</span>
        <MemberEmail requestId={t.id} />
      </div></div>
      <SupportThread t={t} staff />
    </>
  );
}

function FeedbackPaneHost({ d, now }: { d: Extract<Awaited<ReturnType<typeof clientLoader>>['open'], { kind: 'feedback' }>['data']; now: number }) {
  const { item } = d; const a = item.admin!;
  return (
    <>
      <div className="ops-detail__head ops-detail__head--tight"><div className="ops-detail__who">
        <div className="ops-tags"><KindChip kind="feedback" /></div>
        <h2 className="ops-h1">{item.title}</h2>
        <span className="ops-dim">Received {ago(item.createdAt, now)} · {a.userId ? a.name : 'Not logged in'}{a.handle && <> · <Link href={`/ops/testers?q=${a.handle}`} className="ops-link">@{a.handle}</Link></>}</span>
      </div></div>
      <FeedbackPane item={item} />
    </>
  );
}
