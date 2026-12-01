import { Check, ChevronDown, Flag, Heart, Link2, MapPin, MessageCircle, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react';
import Link from '@/components/Link';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { ReportDialog } from '@/components/ReportDialog';
import { Button, DropdownMenu, IconButton, MenuItem, NativeSelect, Tag, Textarea, useToast } from 'ultima-ds';
import { setAnnotationStatus } from '@/actions/annotations';
import { addComment, deleteComment, editComment } from '@/actions/comments';
import type { CommentData } from '@api/lib/queries/comments';
import { plural, profileHref, timeAgo, viewerRef } from '@api/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { useLoginPrompt } from './LoginPrompt';
import { CommentLikeButton } from './SocialButtons';

const STATUS = { open: null, resolved: { l: 'Resolved', c: 'success' }, needs_review: { l: 'Needs review', c: 'warning' } } as const;
type Target = { kind: 'post' | 'project'; id: string };
type Sort = 'top' | 'newest' | 'oldest';
type Tab = 'all' | 'model';
const PAGE = 10;

type Props = {
  threads: CommentData[]; target: Target; signedIn: boolean; pinBase?: string; title?: string;
  /** 주인이 댓글을 껐다 — 쓰는 칸 대신 안내 (주인은 그래도 쓸 수 있다) */
  closed?: boolean;
  /** 'article': 글 아래 댓글 (P01). 'panel': 3D 옆 토론 패널 (P01 3D · M04) */
  variant?: 'article' | 'panel';
  /** 글 · 프로젝트 주인 — "Author" 표시 */
  authorId?: string;
  /** 핀을 해결할 수 있는 사람 (프로젝트 주인). 댓글 작성자 본인도 할 수 있다 */
  resolverId?: string;
  /** "Attach to 3D": 3D 댓글 모드로 (없으면 attachHref로 간다) */
  onAttach?: () => void; attachHref?: string;
  /** 패널: 열린 핀 · 핀 열기 · 닫기 */
  activePin?: number | null; onOpenPin?: (n: number) => void; onClose?: () => void;
  /** 스레드에 답하며 3D에 핀을 단다 (05-08) */
  onAttachReply?: (r: { commentId: string; number: number | null; author: string }) => void;
  /** 다른 버전에 달린 핀을 그 버전으로 열기 */
  versionHref?: (revisionNumber: number, pin: number) => string;
  /** 지금 무대의 버전 — 다른 버전에 달린 핀은 "Written on an earlier model" */
  stageRevisionId?: string;
};

const repliesOf = (t: CommentData) => t.replies.length;
const sortThreads = (list: CommentData[], s: Sort) => [...list].sort((a, b) =>
  s === 'oldest' ? a.createdAt.localeCompare(b.createdAt)
  : s === 'newest' ? b.createdAt.localeCompare(a.createdAt)
  : b.likes - a.likes || repliesOf(b) - repliesOf(a) || b.createdAt.localeCompare(a.createdAt));

function Composer({ onSubmit, placeholder, autoFocus, initial = '', onCancel, submitLabel = 'Post', onAttach, attachHref, compact, avatar, main }: {
  onSubmit: (body: string) => Promise<boolean>; placeholder: string; autoFocus?: boolean; initial?: string; onCancel?: () => void; submitLabel?: string;
  onAttach?: () => void; attachHref?: string; compact?: boolean; avatar?: boolean; main?: boolean;
}) {
  const [body, setBody] = useState(initial);
  const [pending, start] = useTransition();
  const { viewer } = useRoot();
  const submit = () => start(async () => { if (await onSubmit(body)) setBody(''); });
  const attach = onAttach
    ? <Button variant="secondary" size="sm" leadingIcon={<MapPin size={14} />} onClick={onAttach}>Attach to 3D</Button>
    : attachHref ? <Link href={attachHref} className="ult-button" data-variant="secondary" data-size="sm"><span className="ult-button__icon" aria-hidden><MapPin size={14} /></span><span className="ult-button__label">Attach to 3D</span></Link> : null;
  return (
    <div className="lf-composer" data-compact={compact || undefined} data-main={main || undefined}>
      {avatar && viewer && <CreatorAvatar c={viewerRef(viewer)} size="sm" />}
      <div className="lf-composer__main">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} aria-label={placeholder} rows={compact ? 1 : 2} autoFocus={autoFocus} maxLength={4000}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && body.trim()) submit(); }} />
        <div className="lf-row lf-composer__row">
          {attach}
          <span className="lf-grow" />
          {onCancel && <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>}
          <Button variant="primary" size="sm" loading={pending} disabled={!body.trim()} onClick={submit}>{submitLabel}</Button>
        </div>
      </div>
    </div>
  );
}

/** 핀이 붙은 부품: "Technic Beam 7 · Black" */
function PartChip({ c }: { c: CommentData }) {
  const p = c.annotation?.part;
  if (!c.annotation) return null;
  return (
    <span className="lf-partchip">
      {p ? <><i style={{ background: p.rgb }} />{p.name}{p.color ? ` · ${p.color}` : ''}</> : <><MapPin size={11} aria-hidden />Pin #{c.annotation.number}</>}
    </span>
  );
}

function CommentItem({ c, pinHref, onPin, onReply, authorId, canResolve, noPin }: { c: CommentData; pinHref?: (n: number) => string; onPin?: (n: number) => void; onReply?: () => void; authorId?: string; canResolve?: boolean; noPin?: boolean }) {
  const router = useRouter(); const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const a = c.annotation; const st = a ? STATUS[a.status] : null;
  return (
    <div className="lf-comment" id={`c-${c.id}`}>
      <Link href={profileHref(c.author)}><CreatorAvatar c={c.author} size="sm" /></Link>
      <div className="lf-grow" style={{ minWidth: 0 }}>
        <div className="lf-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Link href={profileHref(c.author)} style={{ fontSize: 14, fontWeight: 500 }}>{c.author.displayName}</Link>
          {authorId && c.author.id === authorId && <span className="lf-badge">Author</span>}
          <span className="lf-caption">{timeAgo(c.createdAt)}{c.editedAt ? ' · edited' : ''}</span>
          {st && <Tag color={st.c} dot>{st.l}</Tag>}
        </div>
        {editing
          ? <Composer initial={c.body} placeholder="Edit comment" autoFocus submitLabel="Save" onCancel={() => setEditing(false)}
              onSubmit={async (b) => { const r = await editComment(c.id, b); if (!r.ok) { toast({ title: r.error ?? 'Could not save', tone: 'danger' }); return false; } setEditing(false); router.refresh(); return true; }} />
          : <p className="lf-comment__body">{c.body}</p>}
        {c.hidden && <p className="lf-caption lf-comment__hidden">Hidden by Lefa — {c.hidden.reason}. Only you can see this comment.{c.hidden.message ? ` “${c.hidden.message}”` : ''}</p>}
        {a && !editing && !noPin && (
          <div className="lf-row lf-comment__pin">
            <PartChip c={c} />
            {pinHref && <Link href={pinHref(a.number)} className="lf-link lf-caption" aria-label={`Show pin ${a.number} in 3D`}>View on model</Link>}
            {!pinHref && onPin && <button type="button" className="lf-textbtn lf-caption" aria-label={`Show pin ${a.number} in 3D`} onClick={() => onPin(a.number)}>View on model</button>}
          </div>
        )}
        {!editing && (
          <div className="lf-row lf-comment__actions">
            <CommentLikeButton commentId={c.id} liked={c.liked} count={c.likes} />
            {onReply && <button type="button" className="lf-textbtn" onClick={onReply}>Reply</button>}
            {a && canResolve && <ResolveButton commentId={c.id} resolved={a.status === 'resolved'} text />}
          </div>
        )}
      </div>
      {c.mine && !editing && <CommentMenu c={c} onEdit={() => setEditing(true)} />}
      {!c.mine && <ReportCommentMenu c={c} />}
    </div>
  );
}

function CommentMenu({ c, onEdit }: { c: CommentData; onEdit?: () => void }) {
  const router = useRouter(); const { toast } = useToast();
  return (
    <DropdownMenu aria-label="Comment actions" width={160} trigger={<IconButton icon={<MoreHorizontal size={16} />} aria-label="Comment actions" size="sm" />}>
      {onEdit && <MenuItem icon={<Pencil size={16} />} onClick={onEdit}>Edit</MenuItem>}
      <MenuItem icon={<Trash2 size={16} />} onClick={async () => { const r = await deleteComment(c.id); if (r.ok) { toast({ title: 'Comment deleted' }); router.refresh(); } }}>Delete</MenuItem>
    </DropdownMenu>
  );
}

/** 남의 댓글 신고 (13-02) — 쓴 사람을 같이 차단할 수 있다 */
function ReportCommentMenu({ c }: { c: CommentData }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <DropdownMenu aria-label="Comment actions" width={180} trigger={<IconButton icon={<MoreHorizontal size={16} />} aria-label="Comment actions" size="sm" />}>
        <MenuItem icon={<Flag size={16} />} onClick={() => setOpen(true)}>Report comment</MenuItem>
      </DropdownMenu>
      <ReportDialog kind="comment" targetId={c.id} userId={c.author.id} name={c.author.displayName} open={open} onOpenChange={setOpen} />
    </>
  );
}

function ResolveButton({ commentId, resolved, text }: { commentId: string; resolved: boolean; text?: boolean }) {
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter();
  const go = () => start(async () => { const r = await setAnnotationStatus(commentId, resolved ? 'open' : 'resolved'); if (!r.ok) toast({ title: r.error ?? 'Could not change', tone: 'danger' }); else router.refresh(); });
  if (text) return <button type="button" className="lf-textbtn" disabled={pending} onClick={go}>{resolved ? 'Reopen' : 'Mark resolved'}</button>;
  return <Button variant="secondary" size="sm" loading={pending} leadingIcon={resolved ? undefined : <Check size={14} />} onClick={go}>{resolved ? 'Reopen' : 'Mark resolved'}</Button>;
}

export function Comments(props: Props) {
  return props.variant === 'panel' ? <Discussion {...props} /> : <ArticleComments {...props} />;
}

function usePost(target: Target) {
  const router = useRouter(); const prompt = useLoginPrompt(); const { toast } = useToast();
  return async (body: string, parentId?: string) => {
    const r = await addComment(target.kind, target.id, body, parentId);
    if (!r.ok) { if (r.needLogin) prompt('comment'); else toast({ title: r.error ?? 'Could not post', tone: 'danger' }); return false; }
    router.refresh(); return true;
  };
}

// ── 글 아래 댓글 (P01): 정렬 · All / On model · 답글 접기 · 더 보기
function ArticleComments({ threads, target, signedIn, pinBase, title = 'Comments', authorId, resolverId, onAttach, attachHref, closed }: Props) {
  const prompt = useLoginPrompt(); const { viewer } = useRoot();
  const pinHref = pinBase ? (n: number) => `${pinBase}${n}` : undefined;
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('top');
  const [tab, setTab] = useState<Tab>('all');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const post = usePost(target);
  const count = threads.reduce((n, t) => n + 1 + t.replies.length, 0);
  const onModel = threads.filter((t) => t.annotation);
  const list = useMemo(() => sortThreads(tab === 'model' ? onModel : threads, sort), [threads, tab, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const canResolve = (c: CommentData) => !!viewer && (viewer.id === resolverId || c.mine);
  return (
    <section className="lf-comments" id="comments" aria-label={title}>
      <div className="lf-row lf-row--between">
        <h2 className="lf-h2" style={{ fontSize: 16 }}>{title} <span className="lf-muted" style={{ fontWeight: 400 }}>{count}</span></h2>
        {threads.length > 1 && (
          <NativeSelect aria-label="Sort comments" value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={{ width: 160 }}>
            <option value="top">Top comments</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option>
          </NativeSelect>
        )}
      </div>
      {(onModel.length > 0 || pinBase) && (
        <div className="lf-ctabs" role="tablist" aria-label="Comment filter">
          <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => { setTab('all'); setShown(PAGE); }}>All <span className="lf-count">{threads.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === 'model'} onClick={() => { setTab('model'); setShown(PAGE); }}>On model <span className="lf-count">{onModel.length}</span></button>
        </div>
      )}
      {closed && <p className="lf-caption">The creator turned off comments.</p>}
      {closed ? null : signedIn
        ? <Composer avatar main placeholder="Add a comment" submitLabel="Post comment" onAttach={onAttach} attachHref={attachHref} onSubmit={(b) => post(b)} />
        : <button type="button" className="lf-composer lf-composer--ghost" onClick={() => prompt('comment')}>Log in to add a comment</button>}
      {list.length === 0 && <p className="lf-caption">{tab === 'model' ? 'No comments on the 3D model yet.' : 'No comments yet. Start the conversation.'}</p>}
      {list.slice(0, shown).map((t) => {
        const expanded = open.has(t.id); const visible = expanded ? t.replies : t.replies.slice(0, 1);
        return (
          <div key={t.id} className="lf-thread">
            <CommentItem c={t} pinHref={pinHref} authorId={authorId} canResolve={canResolve(t)} onReply={() => (signedIn ? setReplyTo(t.id) : prompt('reply'))} />
            {(t.replies.length > 0 || replyTo === t.id) && (
              <div className="lf-replies">
                {visible.map((r) => <CommentItem key={r.id} c={r} pinHref={pinHref} authorId={authorId} />)}
                {!expanded && t.replies.length > 1 && (
                  <button type="button" className="lf-textbtn lf-more-replies" onClick={() => setOpen(new Set(open).add(t.id))}>View {plural(t.replies.length - 1, 'more reply', 'more replies')}</button>
                )}
                {replyTo === t.id && <Composer placeholder={`Reply to ${t.author.displayName}`} autoFocus submitLabel="Reply" onCancel={() => setReplyTo(null)} onSubmit={async (b) => { const ok = await post(b, t.id); if (ok) { setReplyTo(null); setOpen(new Set(open).add(t.id)); } return ok; }} />}
              </div>
            )}
          </div>
        );
      })}
      {list.length > shown && <div><Button variant="secondary" size="sm" onClick={() => setShown(shown + PAGE)}>Load more comments</Button></div>}
    </section>
  );
}

// ── 3D 옆 토론 패널: All / On model · Open / Resolved · 스레드 펼치기 · 해결 · 답글
function Discussion({ threads, target, signedIn, title, authorId, resolverId, onAttach, onAttachReply, activePin, onOpenPin, onClose, versionHref, stageRevisionId }: Props) {
  const prompt = useLoginPrompt(); const { viewer } = useRoot(); const { toast } = useToast();
  const onModel = threads.filter((t) => t.annotation);
  const [tab, setTab] = useState<Tab>(onModel.length ? 'model' : 'all');
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const post = usePost(target);
  // 무대에서 핀을 열면 그 스레드가 보이게 탭 · 상태를 맞춘다
  useEffect(() => {
    if (activePin == null) return;
    // 답글에 달린 핀이면 (05-08) 그 답글이 있는 스레드를 연다
    const t = threads.find((x) => x.annotation?.number === activePin || x.replies.some((r) => r.annotation?.number === activePin)); if (!t) return;
    setTab(t.annotation ? 'model' : 'all'); if (t.annotation) setStatus(t.annotation.status === 'resolved' ? 'resolved' : 'open'); setExpanded(t.id); setDismissed(null);
  }, [activePin, threads]);
  const isResolved = (t: CommentData) => t.annotation?.status === 'resolved';
  const openN = onModel.filter((t) => !isResolved(t)).length, resolvedN = onModel.length - openN;
  const list = tab === 'all' ? sortThreads(threads, 'newest') : onModel.filter((t) => (status === 'resolved' ? isResolved(t) : !isResolved(t))).sort((a, b) => a.annotation!.number - b.annotation!.number);
  const canResolve = (c: CommentData) => !!viewer && (viewer.id === resolverId || c.mine);
  const pinLink = (n: number) => `${location.origin}${target.kind === 'post' ? `/posts/${target.id}?mode=3d&pin=${n}` : `/projects/${target.id}?tab=3d&pin=${n}`}`;
  const isOpen = (t: CommentData) => expanded === t.id || (dismissed !== activePin && (t.annotation?.number === activePin || t.replies.some((r) => r.annotation?.number === activePin)));
  return (
    <section className="lf-discuss" aria-label={title ?? 'Discussion'}>
      <header className="lf-discuss__head">
        <h2 className="lf-h2" style={{ fontSize: 16 }}>{title ?? `Discussion on this ${target.kind}`}</h2>
        {onClose && <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label="Close discussion" onClick={onClose} />}
      </header>
      <div className="lf-ctabs" role="tablist" aria-label="Comment filter">
        <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>All <span className="lf-count">{threads.length}</span></button>
        <button type="button" role="tab" aria-selected={tab === 'model'} onClick={() => setTab('model')}>On model <span className="lf-count">{onModel.length}</span></button>
      </div>
      {tab === 'model' && (
        <div className="lf-row lf-discuss__filter" role="radiogroup" aria-label="Status">
          <button type="button" role="radio" aria-checked={status === 'open'} className="lf-fchip" onClick={() => setStatus('open')}>{status === 'open' && <Check size={13} aria-hidden />}Open · {openN}</button>
          <button type="button" role="radio" aria-checked={status === 'resolved'} className="lf-fchip" onClick={() => setStatus('resolved')}>{status === 'resolved' && <Check size={13} aria-hidden />}Resolved · {resolvedN}</button>
        </div>
      )}
      <div className="lf-discuss__list">
        {list.length === 0 && <p className="lf-caption" style={{ padding: '8px 4px' }}>{tab === 'model' ? (status === 'open' ? 'No open comments on the model. Use Comment to pin one to a brick.' : 'Nothing resolved yet.') : 'No comments yet.'}</p>}
        {list.map((t) => {
          const a = t.annotation; const on = isOpen(t);
          const earlier = a && ((stageRevisionId && a.revisionId !== stageRevisionId) || a.rebase);
          if (!on) return (
            <button key={t.id} id={`c-${t.id}`} type="button" className="lf-tcard" onClick={() => { setExpanded(t.id); setDismissed(null); if (a) onOpenPin?.(a.number); }}>
              {a ? <span className="lf-pin lf-pin--static" data-status={a.status}>{a.status === 'resolved' ? <Check size={11} /> : a.number}</span> : <MessageCircle size={16} className="lf-muted" />}
              <span className="lf-tcard__main">
                <span className="lf-row" style={{ gap: 6 }}><CreatorAvatar c={t.author} size="xs" /><b>{t.author.displayName}</b><span className="lf-caption">{timeAgo(t.createdAt)}</span></span>
                <span className="lf-clamp2 lf-tcard__body">{t.body}</span>
                <span className="lf-row" style={{ gap: 8 }}>{a && <PartChip c={t} />}{t.likes > 0 && <span className="lf-caption lf-row" style={{ gap: 4, whiteSpace: 'nowrap' }}><Heart size={12} fill={t.liked ? 'currentColor' : 'none'} aria-hidden />{t.likes}</span>}{t.replies.length > 0 && <span className="lf-caption lf-row" style={{ gap: 4, whiteSpace: 'nowrap' }}><MessageCircle size={12} />{plural(t.replies.length, 'reply', 'replies')}</span>}</span>
              </span>
            </button>
          );
          return (
            <div key={t.id} id={`c-${t.id}`} className="lf-tcard" data-open>
              {a && (
                <div className="lf-row lf-tcard__title">
                  <span className="lf-pin lf-pin--static" data-status={a.status}>{a.number}</span>
                  <div className="lf-grow" style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>{a.part?.name ?? (a.anchorKind === 'surface' ? 'Surface point' : `Pin #${a.number}`)}</div>
                    {a.part && <div className="lf-caption">{[a.part.color, a.part.designation].filter(Boolean).join(' · ')}</div>}
                  </div>
                  <IconButton size="sm" variant="ghost" icon={<Link2 size={15} />} aria-label="Copy link to this pin" onClick={() => { void navigator.clipboard?.writeText(pinLink(a.number)); toast({ title: 'Link copied' }); }} />
                  <IconButton size="sm" variant="ghost" icon={<ChevronDown size={15} />} aria-label="Collapse thread" onClick={() => { setExpanded(null); setDismissed(a.number); }} />
                </div>
              )}
              {earlier && (
                <div className="lf-earlier">
                  <span className="lf-dot-warning" />Written on an earlier model
                  {versionHref && a && <> · <Link href={versionHref(a.revisionNumber, a.number)} className="lf-link">view as it was</Link></>}
                </div>
              )}
              <div className="lf-tcard__thread">
                <CommentItem c={t} authorId={authorId} noPin />
                {t.replies.map((r) => <div key={r.id} className="lf-replies"><CommentItem c={r} authorId={authorId} onPin={onOpenPin} /></div>)}
              </div>
              {a && (
                <div className="lf-row lf-tcard__status">
                  {a.status === 'resolved' ? <Tag color="success" dot>Resolved</Tag> : a.status === 'needs_review' ? <Tag color="warning" dot>Needs review</Tag> : <Tag color="info" dot>Open</Tag>}
                  {canResolve(t) ? <><span className="lf-grow" /><ResolveButton commentId={t.id} resolved={a.status === 'resolved'} /></> : <span className="lf-caption">Only the creator can resolve</span>}
                </div>
              )}
              {signedIn
                ? <Composer compact placeholder="Reply to thread…" submitLabel="Reply" onSubmit={(b) => post(b, t.id)}
                    onAttach={onAttachReply && (() => onAttachReply({ commentId: t.id, number: a?.number ?? null, author: t.author.displayName }))} />
                : <button type="button" className="lf-textbtn" onClick={() => prompt('reply')}>Log in to reply</button>}
            </div>
          );
        })}
      </div>
      <div className="lf-discuss__foot">
        {signedIn
          ? <Composer compact placeholder="Add a comment" submitLabel="Post" onAttach={onAttach} onSubmit={async (b) => { const ok = await post(b); if (ok) setTab('all'); return ok; }} /* 핀 없는 댓글은 All에만 보인다 */ />
          : <button type="button" className="lf-composer lf-composer--ghost" onClick={() => prompt('comment')}>Log in to add a comment</button>}
      </div>
    </section>
  );
}

