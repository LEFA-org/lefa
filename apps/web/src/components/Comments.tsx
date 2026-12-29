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
import { profileHref, viewerRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { CreatorAvatar } from './CreatorChip';
import { useLoginPrompt } from './LoginPrompt';
import { CommentLikeButton } from './SocialButtons';

const STATUS = { open: null, resolved: { l: 'Resolved', c: 'success' }, needs_review: { l: 'Needs review', c: 'warning' } } as const;
/** scene: 스토리 장면의 감상 (W02) — 그 장면에 남긴다 */
type Target = { kind: 'post' | 'project'; id: string; scene?: { blockId: string; pointId: string } };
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
  /** 스토리 감상 (W01 · W02): 쓰는 칸 안내 · 단추 · 빈 목록 글 · 머리의 개수 */
  composerPlaceholder?: string; composerSubmit?: string; emptyText?: string; count?: number;
};

const repliesOf = (t: CommentData) => t.replies.length;
const sortThreads = (list: CommentData[], s: Sort) => [...list].sort((a, b) =>
  s === 'oldest' ? a.createdAt.localeCompare(b.createdAt)
  : s === 'newest' ? b.createdAt.localeCompare(a.createdAt)
  : b.likes - a.likes || repliesOf(b) - repliesOf(a) || b.createdAt.localeCompare(a.createdAt));

function Composer({ onSubmit, placeholder, autoFocus, initial = '', onCancel, submitLabel, onAttach, attachHref, compact, avatar, main }: {
  onSubmit: (body: string) => Promise<boolean>; placeholder: string; autoFocus?: boolean; initial?: string; onCancel?: () => void; submitLabel?: string;
  onAttach?: () => void; attachHref?: string; compact?: boolean; avatar?: boolean; main?: boolean;
}) {
  const [body, setBody] = useState(initial);
  const [pending, start] = useTransition();
  const { viewer } = useRoot(); const t = useT();
  const submit = () => start(async () => { if (await onSubmit(body)) setBody(''); });
  const attach = onAttach
    ? <Button variant="secondary" size="sm" leadingIcon={<MapPin size={14} />} onClick={onAttach}>{t('Attach to 3D')}</Button>
    : attachHref ? <Link href={attachHref} className="ult-button" data-variant="secondary" data-size="sm"><span className="ult-button__icon" aria-hidden><MapPin size={14} /></span><span className="ult-button__label">{t('Attach to 3D')}</span></Link> : null;
  return (
    <div className="lf-composer" data-compact={compact || undefined} data-main={main || undefined}>
      {avatar && viewer && <CreatorAvatar c={viewerRef(viewer)} size="sm" />}
      <div className="lf-composer__main">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} aria-label={placeholder} rows={compact ? 1 : 2} autoFocus={autoFocus} maxLength={4000}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && body.trim()) submit(); }} />
        <div className="lf-row lf-composer__row">
          {attach}
          <span className="lf-grow" />
          {onCancel && <Button variant="ghost" size="sm" onClick={onCancel}>{t('Cancel')}</Button>}
          <Button variant="primary" size="sm" loading={pending} disabled={!body.trim()} onClick={submit}>{submitLabel ?? t.ctx('Post', 'verb')}</Button>
        </div>
      </div>
    </div>
  );
}

/** 핀이 붙은 부품: "Technic Beam 7 · Black" */
function PartChip({ c }: { c: CommentData }) {
  const p = c.annotation?.part; const t = useT();
  if (!c.annotation) return null;
  const from = c.annotation.originPostId;
  return (
    <>
      <span className="lf-partchip">
        {p ? <><i style={{ background: p.rgb }} />{p.name}{p.color ? ` · ${p.color}` : ''}</> : <><MapPin size={11} aria-hidden />{t('Pin #{n}', { n: c.annotation.number })}</>}
      </span>
      {/* 게시물의 3D 화면에서 단 3D 댓글 — 어느 소식에서 왔는지 */}
      {from && <Link href={`/posts/${from}`} className="lf-partchip lf-partchip--from">{t('from a post')}</Link>}
    </>
  );
}

function CommentItem({ c, pinHref, onPin, onReply, authorId, canResolve, noPin }: { c: CommentData; pinHref?: (n: number) => string; onPin?: (n: number) => void; onReply?: () => void; authorId?: string; canResolve?: boolean; noPin?: boolean }) {
  const router = useRouter(); const { toast } = useToast(); const t = useT();
  const [editing, setEditing] = useState(false);
  const a = c.annotation; const st = a ? STATUS[a.status] : null;
  return (
    <div className="lf-comment" id={`c-${c.id}`}>
      <Link href={profileHref(c.author)}><CreatorAvatar c={c.author} size="sm" /></Link>
      <div className="lf-grow" style={{ minWidth: 0 }}>
        <div className="lf-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Link href={profileHref(c.author)} style={{ fontSize: 14, fontWeight: 500 }}>{c.author.displayName}</Link>
          {authorId && c.author.id === authorId && <span className="lf-badge">{t('Author')}</span>}
          <span className="lf-caption">{t.ago(c.createdAt)}{c.editedAt ? ` · ${t('edited')}` : ''}</span>
          {st && <Tag color={st.c} dot>{t(st.l)}</Tag>}
        </div>
        {editing
          ? <Composer initial={c.body} placeholder={t('Edit comment')} autoFocus submitLabel={t('Save')} onCancel={() => setEditing(false)}
              onSubmit={async (b) => { const r = await editComment(c.id, b); if (!r.ok) { toast({ title: r.error ? t(r.error) : t('Could not save'), tone: 'danger' }); return false; } setEditing(false); router.refresh(); return true; }} />
          : <p className="lf-comment__body">{c.body}</p>}
        {c.hidden && <p className="lf-caption lf-comment__hidden">{t('Hidden by Lefa — {reason}. Only you can see this comment.', { reason: t(c.hidden.reason) })}{c.hidden.message ? ` “${c.hidden.message}”` : ''}</p>}
        {a && !editing && !noPin && (
          <div className="lf-row lf-comment__pin">
            <PartChip c={c} />
            {pinHref && <Link href={pinHref(a.number)} className="lf-link lf-caption" aria-label={t('Show pin {n} in 3D', { n: a.number })}>{t('View on model')}</Link>}
            {!pinHref && onPin && <button type="button" className="lf-textbtn lf-caption" aria-label={t('Show pin {n} in 3D', { n: a.number })} onClick={() => onPin(a.number)}>{t('View on model')}</button>}
          </div>
        )}
        {!editing && (
          <div className="lf-row lf-comment__actions">
            <CommentLikeButton commentId={c.id} liked={c.liked} count={c.likes} />
            {onReply && <button type="button" className="lf-textbtn" onClick={onReply}>{t('Reply')}</button>}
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
  const router = useRouter(); const { toast } = useToast(); const t = useT();
  return (
    <DropdownMenu aria-label={t('Comment actions')} width={160} trigger={<IconButton icon={<MoreHorizontal size={16} />} aria-label={t('Comment actions')} size="sm" />}>
      {onEdit && <MenuItem icon={<Pencil size={16} />} onClick={onEdit}>{t('Edit')}</MenuItem>}
      <MenuItem icon={<Trash2 size={16} />} onClick={async () => { const r = await deleteComment(c.id); if (r.ok) { toast({ title: t('Comment deleted') }); router.refresh(); } }}>{t('Delete')}</MenuItem>
    </DropdownMenu>
  );
}

/** 남의 댓글 신고 (13-02) — 쓴 사람을 같이 차단할 수 있다 */
function ReportCommentMenu({ c }: { c: CommentData }) {
  const [open, setOpen] = useState(false); const t = useT();
  return (
    <>
      <DropdownMenu aria-label={t('Comment actions')} width={180} trigger={<IconButton icon={<MoreHorizontal size={16} />} aria-label={t('Comment actions')} size="sm" />}>
        <MenuItem icon={<Flag size={16} />} onClick={() => setOpen(true)}>{t('Report comment')}</MenuItem>
      </DropdownMenu>
      <ReportDialog kind="comment" targetId={c.id} userId={c.author.id} name={c.author.displayName} open={open} onOpenChange={setOpen} />
    </>
  );
}

function ResolveButton({ commentId, resolved, text }: { commentId: string; resolved: boolean; text?: boolean }) {
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter(); const t = useT();
  const go = () => start(async () => { const r = await setAnnotationStatus(commentId, resolved ? 'open' : 'resolved'); if (!r.ok) toast({ title: r.error ?? t('Could not change'), tone: 'danger' }); else router.refresh(); });
  if (text) return <button type="button" className="lf-textbtn" disabled={pending} onClick={go}>{t(resolved ? 'Reopen' : 'Mark resolved')}</button>;
  return <Button variant="secondary" size="sm" loading={pending} leadingIcon={resolved ? undefined : <Check size={14} />} onClick={go}>{t(resolved ? 'Reopen' : 'Mark resolved')}</Button>;
}

export function Comments(props: Props) {
  return props.variant === 'panel' ? <Discussion {...props} /> : <ArticleComments {...props} />;
}

function usePost(target: Target) {
  const router = useRouter(); const prompt = useLoginPrompt(); const { toast } = useToast(); const t = useT();
  return async (body: string, parentId?: string) => {
    const r = await addComment(target.kind, target.id, body, parentId, ...(target.scene ? [target.scene] as const : []));
    if (!r.ok) { if (r.needLogin) prompt('comment'); else toast({ title: r.error ? t(r.error) : t('Could not post'), tone: 'danger' }); return false; }
    router.refresh(); return true;
  };
}

// ── 글 아래 댓글 (P01): 정렬 · All / On model · 답글 접기 · 더 보기
function ArticleComments({ threads, target, signedIn, pinBase, title: titleProp, authorId, resolverId, onAttach, attachHref, closed, composerPlaceholder, composerSubmit, emptyText, count: countProp }: Props) {
  const prompt = useLoginPrompt(); const { viewer } = useRoot(); const t = useT();
  const title = titleProp ?? t('Comments');
  const pinHref = pinBase ? (n: number) => `${pinBase}${n}` : undefined;
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('top');
  const [tab, setTab] = useState<Tab>('all');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const post = usePost(target);
  const count = countProp ?? threads.reduce((n, th) => n + 1 + th.replies.length, 0);
  const onModel = threads.filter((th) => th.annotation);
  const list = useMemo(() => sortThreads(tab === 'model' ? onModel : threads, sort), [threads, tab, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const canResolve = (c: CommentData) => !!viewer && (viewer.id === resolverId || c.mine);
  return (
    <section className="lf-comments" id="comments" aria-label={title}>
      <div className="lf-row lf-row--between">
        <h2 className="lf-h2" style={{ fontSize: 16 }}>{title} <span className="lf-muted" style={{ fontWeight: 400 }}>{count}</span></h2>
        {threads.length > 1 && (
          <NativeSelect aria-label={t('Sort comments')} value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={{ width: 160 }}>
            <option value="top">{t('Top comments')}</option><option value="newest">{t('Newest first')}</option><option value="oldest">{t('Oldest first')}</option>
          </NativeSelect>
        )}
      </div>
      {(onModel.length > 0 || pinBase) && (
        <div className="lf-ctabs" role="tablist" aria-label={t('Comment filter')}>
          <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => { setTab('all'); setShown(PAGE); }}>{t('All')} <span className="lf-count">{threads.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === 'model'} onClick={() => { setTab('model'); setShown(PAGE); }}>{t('On model')} <span className="lf-count">{onModel.length}</span></button>
        </div>
      )}
      {closed && <p className="lf-caption">{t('The creator turned off comments.')}</p>}
      {closed ? null : signedIn
        ? <Composer avatar main placeholder={composerPlaceholder ?? t('Add a comment')} submitLabel={composerSubmit ?? t('Post comment')} onAttach={onAttach} attachHref={attachHref} onSubmit={(b) => post(b)} />
        : <button type="button" className="lf-composer lf-composer--ghost" onClick={() => prompt('comment')}>{t('Log in to add a comment')}</button>}
      {list.length === 0 && <p className="lf-caption">{emptyText && tab !== 'model' ? emptyText : t(tab === 'model' ? 'No comments on the 3D model yet.' : 'No comments yet. Start the conversation.')}</p>}
      {list.slice(0, shown).map((th) => {
        const expanded = open.has(th.id); const visible = expanded ? th.replies : th.replies.slice(0, 1);
        return (
          <div key={th.id} className="lf-thread">
            <CommentItem c={th} pinHref={pinHref} authorId={authorId} canResolve={canResolve(th)} onReply={() => (signedIn ? setReplyTo(th.id) : prompt('reply'))} />
            {(th.replies.length > 0 || replyTo === th.id) && (
              <div className="lf-replies">
                {visible.map((r) => <CommentItem key={r.id} c={r} pinHref={pinHref} authorId={authorId} />)}
                {!expanded && th.replies.length > 1 && (
                  <button type="button" className="lf-textbtn lf-more-replies" onClick={() => setOpen(new Set(open).add(th.id))}>{t('View {replies}', { replies: t.plural(th.replies.length - 1, 'more reply', 'more replies') })}</button>
                )}
                {replyTo === th.id && <Composer placeholder={t('Reply to {name}', { name: th.author.displayName })} autoFocus submitLabel={t('Reply')} onCancel={() => setReplyTo(null)} onSubmit={async (b) => { const ok = await post(b, th.id); if (ok) { setReplyTo(null); setOpen(new Set(open).add(th.id)); } return ok; }} />}
              </div>
            )}
          </div>
        );
      })}
      {list.length > shown && <div><Button variant="secondary" size="sm" onClick={() => setShown(shown + PAGE)}>{t('Load more comments')}</Button></div>}
    </section>
  );
}

// ── 3D 옆 토론 패널: All / On model · Open / Resolved · 스레드 펼치기 · 해결 · 답글
function Discussion({ threads, target, signedIn, title, authorId, resolverId, onAttach, onAttachReply, activePin, onOpenPin, onClose, versionHref, stageRevisionId }: Props) {
  const prompt = useLoginPrompt(); const { viewer } = useRoot(); const { toast } = useToast(); const t = useT();
  const onModel = threads.filter((th) => th.annotation);
  const [tab, setTab] = useState<Tab>(onModel.length ? 'model' : 'all');
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const post = usePost(target);
  // 무대에서 핀을 열면 그 스레드가 보이게 탭 · 상태를 맞춘다
  useEffect(() => {
    if (activePin == null) return;
    // 답글에 달린 핀이면 (05-08) 그 답글이 있는 스레드를 연다
    const th = threads.find((x) => x.annotation?.number === activePin || x.replies.some((r) => r.annotation?.number === activePin)); if (!th) return;
    setTab(th.annotation ? 'model' : 'all'); if (th.annotation) setStatus(th.annotation.status === 'resolved' ? 'resolved' : 'open'); setExpanded(th.id); setDismissed(null);
  }, [activePin, threads]);
  const isResolved = (t: CommentData) => t.annotation?.status === 'resolved';
  const openN = onModel.filter((t) => !isResolved(t)).length, resolvedN = onModel.length - openN;
  const list = tab === 'all' ? sortThreads(threads, 'newest') : onModel.filter((t) => (status === 'resolved' ? isResolved(t) : !isResolved(t))).sort((a, b) => a.annotation!.number - b.annotation!.number);
  const canResolve = (c: CommentData) => !!viewer && (viewer.id === resolverId || c.mine);
  const pinLink = (n: number) => `${location.origin}${target.kind === 'post' ? `/posts/${target.id}?mode=3d&pin=${n}` : `/projects/${target.id}?tab=3d&pin=${n}`}`;
  const isOpen = (t: CommentData) => expanded === t.id || (dismissed !== activePin && (t.annotation?.number === activePin || t.replies.some((r) => r.annotation?.number === activePin)));
  return (
    <section className="lf-discuss" aria-label={title ?? t('Feedback')}>
      <header className="lf-discuss__head">
        <h2 className="lf-h2" style={{ fontSize: 16 }}>{title ?? t(target.kind === 'post' ? 'Feedback on this post' : 'Feedback on this work')}</h2>
        {onClose && <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Close feedback')} onClick={onClose} />}
      </header>
      <div className="lf-ctabs" role="tablist" aria-label={t('Comment filter')}>
        <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>{t('All')} <span className="lf-count">{threads.length}</span></button>
        <button type="button" role="tab" aria-selected={tab === 'model'} onClick={() => setTab('model')}>{t('On model')} <span className="lf-count">{onModel.length}</span></button>
      </div>
      {tab === 'model' && (
        <div className="lf-row lf-discuss__filter" role="radiogroup" aria-label={t('Status')}>
          <button type="button" role="radio" aria-checked={status === 'open'} className="lf-fchip" onClick={() => setStatus('open')}>{status === 'open' && <Check size={13} aria-hidden />}{t.ctx('Open', 'status')} · {openN}</button>
          <button type="button" role="radio" aria-checked={status === 'resolved'} className="lf-fchip" onClick={() => setStatus('resolved')}>{status === 'resolved' && <Check size={13} aria-hidden />}{t('Resolved')} · {resolvedN}</button>
        </div>
      )}
      <div className="lf-discuss__list">
        {list.length === 0 && <p className="lf-caption" style={{ padding: '8px 4px' }}>{t(tab === 'model' ? (status === 'open' ? 'No open comments on the model. Use Comment to pin one to a brick.' : 'Nothing resolved yet.') : 'No comments yet.')}</p>}
        {list.map((th) => {
          const a = th.annotation; const on = isOpen(th);
          const earlier = a && ((stageRevisionId && a.revisionId !== stageRevisionId) || a.rebase);
          if (!on) return (
            <button key={th.id} id={`c-${th.id}`} type="button" className="lf-tcard" onClick={() => { setExpanded(th.id); setDismissed(null); if (a) onOpenPin?.(a.number); }}>
              {a ? <span className="lf-pin lf-pin--static" data-status={a.status}>{a.status === 'resolved' ? <Check size={11} /> : a.number}</span> : <MessageCircle size={16} className="lf-muted" />}
              <span className="lf-tcard__main">
                <span className="lf-row" style={{ gap: 6 }}><CreatorAvatar c={th.author} size="xs" /><b>{th.author.displayName}</b><span className="lf-caption">{t.ago(th.createdAt)}</span></span>
                <span className="lf-clamp2 lf-tcard__body">{th.body}</span>
                <span className="lf-row" style={{ gap: 8 }}>{a && <PartChip c={th} />}{th.likes > 0 && <span className="lf-caption lf-row" style={{ gap: 4, whiteSpace: 'nowrap' }}><Heart size={12} fill={th.liked ? 'currentColor' : 'none'} aria-hidden />{th.likes}</span>}{th.replies.length > 0 && <span className="lf-caption lf-row" style={{ gap: 4, whiteSpace: 'nowrap' }}><MessageCircle size={12} />{t.plural(th.replies.length, 'reply', 'replies')}</span>}</span>
              </span>
            </button>
          );
          return (
            <div key={th.id} id={`c-${th.id}`} className="lf-tcard" data-open>
              {a && (
                <div className="lf-row lf-tcard__title">
                  <span className="lf-pin lf-pin--static" data-status={a.status}>{a.number}</span>
                  <div className="lf-grow" style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>{a.part?.name ?? (a.anchorKind === 'surface' ? t('Spot on the model') : t('Pin #{n}', { n: a.number }))}</div>
                    {a.part && <div className="lf-caption">{[a.part.color, a.part.designation].filter(Boolean).join(' · ')}</div>}
                  </div>
                  <IconButton size="sm" variant="ghost" icon={<Link2 size={15} />} aria-label={t('Copy link to this pin')} onClick={() => { void navigator.clipboard?.writeText(pinLink(a.number)); toast({ title: t('Link copied') }); }} />
                  <IconButton size="sm" variant="ghost" icon={<ChevronDown size={15} />} aria-label={t('Collapse thread')} onClick={() => { setExpanded(null); setDismissed(a.number); }} />
                </div>
              )}
              {earlier && (
                <div className="lf-earlier">
                  <span className="lf-dot-warning" />{t('Written on an earlier model')}
                  {versionHref && a && <> · <Link href={versionHref(a.revisionNumber, a.number)} className="lf-link">{t('view as it was')}</Link></>}
                </div>
              )}
              <div className="lf-tcard__thread">
                <CommentItem c={th} authorId={authorId} noPin />
                {th.replies.map((r) => <div key={r.id} className="lf-replies"><CommentItem c={r} authorId={authorId} onPin={onOpenPin} /></div>)}
              </div>
              {a && (
                <div className="lf-row lf-tcard__status">
                  {a.status === 'resolved' ? <Tag color="success" dot>{t('Resolved')}</Tag> : a.status === 'needs_review' ? <Tag color="warning" dot>{t('Needs review')}</Tag> : <Tag color="info" dot>{t.ctx('Open', 'status')}</Tag>}
                  {canResolve(th) ? <><span className="lf-grow" /><ResolveButton commentId={th.id} resolved={a.status === 'resolved'} /></> : <span className="lf-caption">{t('Only the creator can resolve')}</span>}
                </div>
              )}
              {signedIn
                ? <Composer compact placeholder={t('Reply to thread…')} submitLabel={t('Reply')} onSubmit={(b) => post(b, th.id)}
                    onAttach={onAttachReply && (() => onAttachReply({ commentId: th.id, number: a?.number ?? null, author: th.author.displayName }))} />
                : <button type="button" className="lf-textbtn" onClick={() => prompt('reply')}>{t('Log in to reply')}</button>}
            </div>
          );
        })}
      </div>
      <div className="lf-discuss__foot">
        {signedIn
          ? <Composer compact placeholder={t('Add a comment')} submitLabel={t.ctx('Post', 'verb')} onAttach={onAttach} onSubmit={async (b) => { const ok = await post(b); if (ok) setTab('all'); return ok; }} /* 핀 없는 댓글은 All에만 보인다 */ />
          : <button type="button" className="lf-composer lf-composer--ghost" onClick={() => prompt('comment')}>{t('Log in to add a comment')}</button>}
      </div>
    </section>
  );
}

