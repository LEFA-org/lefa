import { ImageIcon } from 'lucide-react';
import { useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { markFeedback } from '@/actions/creator-feedback';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { FilterChips, OpsSearch } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Button, EmptyState, NativeSelect, Tag } from '@/ui';
import { timeAgo, toneFor } from '@api/lib/view';
import type { load } from '@api/loaders/ops-feedback';

export const clientLoader = apiClientLoader<typeof load>('ops-feedback');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Feedback · Ops');

const KINDS: Record<string, [string, 'brand' | 'danger' | 'info' | 'neutral']> = { idea: ['Idea', 'brand'], broken: ['Something’s broken', 'danger'], missing: ['Missing', 'info'], other: ['Other', 'neutral'] };

// Ops › Feedback (S2 · Figma OPS-F1): 창작자가 Lefa에 보낸 의견. 답장 약속 없음 — 읽음 표시만 (보낸 사람의 목록에 Read로 보인다)
export default function OpsFeedback() {
  const { tab, kind, q, rows, counts } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const chips: [string, string, number | null][] = [['new', 'New', counts.new], ['read', 'Read', counts.read], ['all', 'All', null]];
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <FilterChips base="/ops/feedback" tab={tab} chips={chips} keep={{ kind, q }} />
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <NativeSelect aria-label="Kind" value={kind} onChange={(e) => { const p = new URLSearchParams({ s: tab }); if (e.target.value) p.set('kind', e.target.value); if (q) p.set('q', q); router.push(`/ops/feedback?${p}`); }}>
            <option value="">All kinds</option>{Object.entries(KINDS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </NativeSelect>
          <OpsSearch base="/ops/feedback" q={q} placeholder="Search feedback" keep={{ s: tab, kind }} />
        </div>
      </div>
      {rows.length ? (
        <div className="lf-panel lf-cm-flush lf-fnd-scroll"><table className="lf-table">
          <thead><tr><th>From</th><th>Kind</th><th>Message</th><th>Work</th><th className="lf-num">Sent</th><th>State</th></tr></thead>
          <tbody>{rows.map((r) => <FeedbackRow key={r.id} r={r} />)}</tbody>
        </table></div>
      ) : <EmptyState title={tab === 'new' ? 'Nothing new' : 'Nothing here'} />}
      <p className="lf-caption">Feedback about Lefa itself. It isn’t a support request — nobody is promised an answer. To reply, use Support.</p>
    </div>
  );
}

type Row = Awaited<ReturnType<typeof load>>['rows'][number];
function FeedbackRow({ r }: { r: Row }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [label, tone] = KINDS[r.kind] ?? [r.kind, 'neutral'];
  const toggle = () => start(async () => { await markFeedback(r.id, r.status === 'sent'); router.refresh(); });
  return (
    <tr>
      <td><span className="lf-row" style={{ gap: 10 }}><CreatorAvatar c={{ id: r.id, handle: r.handle, displayName: r.name, avatarUrl: null, tone: toneFor(r.handle ?? r.id) }} size="xs" /><span className="lf-stack" style={{ gap: 0 }}><b>{r.handle ? `@${r.handle}` : r.name}</b>{r.founding && <span className="lf-caption">Founding Creator</span>}</span></span></td>
      <td><Tag color={tone}>{label}</Tag></td>
      <td className="lf-fb-msg">{r.message}{r.screenshotUrl && <> <a href={r.screenshotUrl} target="_blank" rel="noreferrer" className="lf-link lf-caption"><ImageIcon size={12} aria-hidden /> Screenshot</a></>}{r.mayEmail && <span className="lf-caption"> · may email</span>}</td>
      <td className="lf-caption">{r.work && r.workId ? <Link href={`/projects/${r.workId}`} className="lf-link">{r.work}</Link> : '—'}</td>
      <td className="lf-num lf-nowrap">{timeAgo(r.sentAt)}</td>
      <td><Button size="sm" variant="ghost" loading={pending} onClick={toggle} aria-label={r.status === 'sent' ? 'Mark as read' : 'Mark as new'}><Tag color={r.status === 'sent' ? 'info' : 'neutral'} dot>{r.status === 'sent' ? 'New' : 'Read'}</Tag></Button></td>
    </tr>
  );
}
