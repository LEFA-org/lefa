'use client';
import { MapPin, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, DropdownMenu, IconButton, MenuItem, Tag, Textarea, useToast } from 'ultima-ds';
import { addComment, deleteComment, editComment } from '@/app/actions/comments';
import type { CommentData } from '@/lib/queries/comments';
import { profileHref, timeAgo } from '@/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { useLoginPrompt } from './LoginPrompt';

const STATUS = { open: null, resolved: { l: 'Resolved', c: 'success' }, needs_review: { l: 'Needs review', c: 'warning' } } as const;

function Composer({ onSubmit, placeholder, autoFocus, initial = '', onCancel, submitLabel = 'Post' }: { onSubmit: (body: string) => Promise<boolean>; placeholder: string; autoFocus?: boolean; initial?: string; onCancel?: () => void; submitLabel?: string }) {
  const [body, setBody] = useState(initial);
  const [pending, start] = useTransition();
  const submit = () => start(async () => { if (await onSubmit(body)) setBody(''); });
  return (
    <div className="lf-composer">
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} aria-label={placeholder} rows={2} autoFocus={autoFocus} maxLength={4000}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && body.trim()) submit(); }} />
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}>
        {onCancel && <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>}
        <Button variant="primary" size="sm" loading={pending} disabled={!body.trim()} onClick={submit}>{submitLabel}</Button>
      </div>
    </div>
  );
}

function CommentItem({ c, target, pinHref, onReply }: { c: CommentData; target: { kind: 'post' | 'project'; id: string }; pinHref?: (n: number) => string; onReply?: () => void }) {
  const router = useRouter(); const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const a = c.annotation; const st = a ? STATUS[a.status] : null;
  return (
    <div className="lf-comment" id={`c-${c.id}`}>
      <Link href={profileHref(c.author)}><CreatorAvatar c={c.author} size="sm" /></Link>
      <div className="lf-grow" style={{ minWidth: 0 }}>
        <div className="lf-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Link href={profileHref(c.author)} style={{ fontSize: 14, fontWeight: 500 }}>{c.author.displayName}</Link>
          <span className="lf-caption">{timeAgo(c.createdAt)}{c.editedAt ? ' · edited' : ''}</span>
          {a && pinHref && <Link href={pinHref(a.number)} className="lf-pin-chip" aria-label={`Show pin ${a.number} in 3D`}><MapPin size={12} />#{a.number}</Link>}
          {st && <Tag color={st.c} dot>{st.l}</Tag>}
        </div>
        {editing
          ? <Composer initial={c.body} placeholder="Edit comment" autoFocus submitLabel="Save" onCancel={() => setEditing(false)}
              onSubmit={async (b) => { const r = await editComment(c.id, b); if (!r.ok) { toast({ title: r.error ?? 'Could not save', tone: 'danger' }); return false; } setEditing(false); router.refresh(); return true; }} />
          : <p className="lf-comment__body">{c.body}</p>}
        {!editing && onReply && <button type="button" className="lf-textbtn" onClick={onReply}>Reply</button>}
      </div>
      {c.mine && !editing && (
        <DropdownMenu aria-label="Comment actions" width={160} trigger={<IconButton icon={<MoreHorizontal size={16} />} aria-label="Comment actions" size="sm" />}>
          <MenuItem icon={<Pencil size={16} />} onClick={() => setEditing(true)}>Edit</MenuItem>
          <MenuItem icon={<Trash2 size={16} />} onClick={async () => { const r = await deleteComment(c.id); if (r.ok) { toast({ title: 'Comment deleted' }); router.refresh(); } }}>Delete</MenuItem>
        </DropdownMenu>
      )}
    </div>
  );
}

export function Comments({ threads, target, signedIn, pinBase, title = 'Comments' }: { threads: CommentData[]; target: { kind: 'post' | 'project'; id: string }; signedIn: boolean; pinBase?: string; title?: string }) {
  const router = useRouter(); const prompt = useLoginPrompt(); const { toast } = useToast();
  // 핀 링크: pinBase + 번호 (서버 컴포넌트에서 함수를 넘길 수 없어서 문자열로 받는다)
  const pinHref = pinBase ? (n: number) => `${pinBase}${n}` : undefined;
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const count = threads.reduce((n, t) => n + 1 + t.replies.length, 0);
  const post = async (body: string, parentId?: string) => {
    const r = await addComment(target.kind, target.id, body, parentId);
    if (!r.ok) { if (r.needLogin) prompt('comment'); else toast({ title: r.error ?? 'Could not post', tone: 'danger' }); return false; }
    setReplyTo(null); router.refresh(); return true;
  };
  return (
    <section className="lf-comments" id="comments" aria-label={title}>
      <h2 className="lf-h2" style={{ fontSize: 16 }}>{title} <span className="lf-muted" style={{ fontWeight: 400 }}>{count}</span></h2>
      {threads.length === 0 && <p className="lf-caption">No comments yet. Start the conversation.</p>}
      {threads.map((t) => (
        <div key={t.id} className="lf-thread">
          <CommentItem c={t} target={target} pinHref={pinHref} onReply={() => (signedIn ? setReplyTo(t.id) : prompt('reply'))} />
          {(t.replies.length > 0 || replyTo === t.id) && (
            <div className="lf-replies">
              {t.replies.map((r) => <CommentItem key={r.id} c={r} target={target} pinHref={pinHref} />)}
              {replyTo === t.id && <Composer placeholder={`Reply to ${t.author.displayName}`} autoFocus submitLabel="Reply" onCancel={() => setReplyTo(null)} onSubmit={(b) => post(b, t.id)} />}
            </div>
          )}
        </div>
      ))}
      {signedIn
        ? <Composer placeholder="Add a comment" onSubmit={(b) => post(b)} />
        : <button type="button" className="lf-composer lf-composer--ghost" onClick={() => prompt('comment')}>Log in to add a comment</button>}
    </section>
  );
}
