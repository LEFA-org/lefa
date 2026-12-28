import { Bookmark, Heart } from 'lucide-react';
import { useEffect, useOptimistic, useState, useTransition } from 'react';
import { Button, useToast } from 'ultima-ds';
import { toggleCommentLike, toggleFollow, toggleLike, toggleSave } from '@/actions/social';
import { compact } from '@api/lib/view';
import { useLoginPrompt } from './LoginPrompt';
import { useT } from '@/lib/i18n';

/** 실패: 로그인이 필요하면 로그인 안내, 아니면 (비공개 · 차단 등) 짧은 알림 */
function useFail() {
  const prompt = useLoginPrompt(); const { toast } = useToast(); const t = useT();
  return (r: { needLogin?: true }, what: string) => { if (r.needLogin) prompt(what); else toast({ title: t('This isn’t available'), tone: 'danger' }); };
}

export function LikeButton({ postId, liked, count }: { postId: string; liked: boolean; count: number }) {
  const fail = useFail(); const t = useT();
  const [state, setState] = useState({ liked, count });
  const [opt, setOpt] = useOptimistic(state);
  const [, start] = useTransition();
  return (
    <Button variant="ghost" size="sm" aria-pressed={opt.liked} aria-label={t(opt.liked ? 'Unlike' : 'Like')}
      leadingIcon={<Heart size={16} fill={opt.liked ? 'currentColor' : 'none'} />}
      onClick={() => start(async () => {
        const next = { liked: !state.liked, count: state.count + (state.liked ? -1 : 1) };
        setOpt(next);
        const r = await toggleLike(postId);
        if (!r.ok) fail(r, 'like this'); else setState({ liked: r.on, count: state.count + (r.on === state.liked ? 0 : r.on ? 1 : -1) });
      })}>{compact(opt.count)}</Button>
  );
}

export function SaveButton({ kind, id, saved, label = true, overlay }: { kind: 'post' | 'project'; id: string; saved: boolean; label?: boolean; overlay?: boolean }) {
  const fail = useFail(); const t = useT();
  const [on, setOn] = useState(saved);
  // 다른 곳(컬렉션 팝오버)에서 저장이 바뀌면 따라간다
  useEffect(() => setOn(saved), [saved]);
  const [, start] = useTransition();
  const click = () => start(async () => { setOn(!on); const r = await toggleSave(kind, id); if (!r.ok) { setOn(on); fail(r, 'save this'); } else setOn(r.on); });
  if (overlay) return (
    <button type="button" className="lf-overlay-btn" aria-pressed={on} aria-label={t(on ? 'Remove from library' : 'Save')} onClick={(e) => { e.preventDefault(); e.stopPropagation(); click(); }}>
      <Bookmark size={16} fill={on ? 'currentColor' : 'none'} />
    </button>
  );
  return <Button variant="ghost" size="sm" aria-pressed={on} leadingIcon={<Bookmark size={16} fill={on ? 'currentColor' : 'none'} />} onClick={click}>{label ? t(on ? 'Saved' : 'Save') : null}</Button>;
}

export function FollowButton({ userId, following, size = 'sm', primary, full }: { userId: string; following: boolean; size?: 'sm' | 'md'; primary?: boolean; full?: boolean }) {
  const fail = useFail(); const t = useT();
  const [on, setOn] = useState(following);
  const [, start] = useTransition();
  return (
    <Button variant={on ? (primary ? 'secondary' : 'ghost') : primary ? 'primary' : 'secondary'} size={size} aria-pressed={on} fullWidth={full}
      onClick={(e) => { e.preventDefault(); start(async () => { setOn(!on); const r = await toggleFollow(userId); if (!r.ok) { setOn(on); fail(r, 'follow creators'); } else setOn(r.on); }); }}>
      {t(on ? 'Following' : 'Follow')}
    </Button>
  );
}

/** 댓글 좋아요: "♡ 24" 글자 단추 (댓글 줄의 Reply 옆) */
export function CommentLikeButton({ commentId, liked, count }: { commentId: string; liked: boolean; count: number }) {
  const fail = useFail(); const t = useT();
  const [state, setState] = useState({ liked, count });
  const [opt, setOpt] = useOptimistic(state);
  const [, start] = useTransition();
  const likeLabel = t(opt.liked ? 'Unlike comment' : 'Like comment');
  return (
    <button type="button" className="lf-textbtn lf-clike" aria-pressed={opt.liked} aria-label={opt.count ? `${likeLabel}, ${t.plural(opt.count, 'like')}` : likeLabel}
      onClick={() => start(async () => {
        setOpt({ liked: !state.liked, count: state.count + (state.liked ? -1 : 1) });
        const r = await toggleCommentLike(commentId);
        if (!r.ok) fail(r, 'like this comment'); else setState({ liked: r.on, count: state.count + (r.on === state.liked ? 0 : r.on ? 1 : -1) });
      })}>
      <Heart size={13} fill={opt.liked ? 'currentColor' : 'none'} aria-hidden />{opt.count > 0 && compact(opt.count)}
    </button>
  );
}
