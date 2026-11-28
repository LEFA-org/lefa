import { CheckCircle2, MapPin, RotateCcw } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { setAnnotationStatus } from '@/app/actions/annotations';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { requireViewer } from '@/lib/auth';
import { feedback } from '@/lib/queries/studio';
import { timeAgo } from '@/lib/view';
import { EmptyState, Tag } from '@/ui';

export const metadata: Metadata = { title: 'Feedback' };
const FILTERS = [['', 'All'], ['open', 'Open'], ['needs_review', 'Needs a check'], ['resolved', 'Resolved']] as const;
const REASON: Record<string, string> = { removed: 'The part was removed in a newer version', replaced: 'The part was replaced', moved: 'The part moved', recolored: 'The part changed colour', no_stable_id: 'Parts could not be matched' };

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ status?: string; project?: string }> }) {
  const sp = await searchParams;
  const v = await requireViewer('/studio/feedback');
  const status = FILTERS.find(([s]) => s === sp.status)?.[0] ?? '';
  const items = await feedback(v.id, status || undefined, sp.project);
  const q = (s: string) => `/studio/feedback?${new URLSearchParams({ ...(s && { status: s }), ...(sp.project && { project: sp.project }) })}`;
  return (
    <div className="lf-stack" style={{ gap: 20, maxWidth: 880 }}>
      <h1 className="lf-title">Feedback</h1>
      <p className="lf-caption">Comments pinned to parts of your 3D models. Open one to see the exact spot, then mark it resolved when it’s handled.</p>
      <nav className="lf-row lf-row--wrap" aria-label="Filter">{FILTERS.map(([s, l]) => <LinkButton key={s} href={q(s)} size="sm" variant={status === s ? 'soft' : 'ghost'} aria-current={status === s ? 'page' : undefined}>{l}</LinkButton>)}
        {sp.project && <LinkButton href={status ? `/studio/feedback?status=${status}` : '/studio/feedback'} size="sm" variant="ghost">All projects ×</LinkButton>}</nav>
      {items.length === 0 ? <EmptyState icon={<MapPin size={20} />} title="No feedback here" description="When someone pins a comment to a part of your model, it shows up here." /> : items.map((f) => {
        const href = f.targetKind === 'post' ? `/posts/${f.targetId}?mode=3d&pin=${f.number}` : `/projects/${f.projectId}?tab=3d&pin=${f.number}`;
        return (
          <article key={f.commentId} id={`f-${f.commentId}`} className="lf-panel lf-stack" style={{ gap: 10 }}>
            <div className="lf-row" style={{ gap: 10 }}>
              <span className="lf-pin lf-pin--static" data-status={f.status}>{f.number}</span>
              <CreatorAvatar c={f.author} size="xs" /><b style={{ fontSize: 14, fontWeight: 500 }}>{f.author.displayName}</b>
              <span className="lf-caption lf-grow">on <Link href={`/projects/${f.projectId}`}>{f.projectTitle}</Link> · v{f.revision} · {f.targetKind === 'post' ? 'post' : 'project'} · {timeAgo(f.createdAt)}</span>
              {f.status === 'resolved' ? <Tag color="success" dot>Resolved</Tag> : f.status === 'needs_review' ? <Tag color="warning" dot>Needs a check</Tag> : <Tag color="info" dot>Open</Tag>}
            </div>
            <p style={{ fontSize: 14, lineHeight: '20px' }}>{f.body}</p>
            {f.status === 'needs_review' && f.rebase && <p className="lf-caption">{REASON[f.rebase.reason] ?? 'The model changed here'}. Check whether it still applies.</p>}
            <div className="lf-row">
              <LinkButton href={href} size="sm" icon={<MapPin size={14} />}>Show in 3D</LinkButton>
              {f.status === 'resolved'
                ? <ActionButton variant="ghost" icon={<RotateCcw size={14} />} action={setAnnotationStatus.bind(null, f.commentId, 'open')}>Reopen</ActionButton>
                : <ActionButton variant="ghost" icon={<CheckCircle2 size={14} />} action={setAnnotationStatus.bind(null, f.commentId, 'resolved')}>Mark resolved</ActionButton>}
              {f.replies > 0 && <span className="lf-caption">{f.replies} repl{f.replies === 1 ? 'y' : 'ies'}</span>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
