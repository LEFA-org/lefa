import { Link } from '@/components/Link';
import { useLocation } from 'react-router-dom';
import { useState } from 'react';
import { Button } from '@lefa/ui';
import { apiFetch, ApiError, errorText } from '@/lib/client';
import { safeNext } from '@/lib/safe-next';
import type { CreationDetail } from '@/lib/types';
import { BookmarkIcon, HeartIcon } from '../icons';

/**
 * Like (public appreciation, counted) and Save (private bookmark into Workshop) are deliberately
 * different controls (PRD S1 §6). Requests are idempotent server-side; UI updates optimistically.
 */
export function CreationActions({ detail }: { detail: CreationDetail }) {
  const path = useLocation().pathname;
  const c = detail.creation;
  const [liked, setLiked] = useState(detail.viewer.liked);
  const [likes, setLikes] = useState(detail.counts.likes);
  const [saved, setSaved] = useState(detail.viewer.saved);
  const [following, setFollowing] = useState(detail.viewer.following);
  const [needLogin, setNeedLogin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const active = c.lifecycleStatus === 'active';

  async function act(key: string, optimistic: () => void, rollback: () => void, call: () => Promise<unknown>) {
    if (busy) return;
    setBusy(key); setError(null);
    optimistic();
    try {
      await call();
    } catch (e) {
      rollback();
      if (e instanceof ApiError && e.status === 401) setNeedLogin(true);
      else setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  const toggleLike = () => {
    const was = liked, n = likes;
    return act('like', () => { setLiked(!was); setLikes(n + (was ? -1 : 1)); }, () => { setLiked(was); setLikes(n); },
      async () => {
        const r = await apiFetch<{ liked: boolean; likeCount: number }>(`/creations/${c.id}/likes`, { method: was ? 'DELETE' : 'POST', body: was ? undefined : {} });
        setLiked(r.liked); setLikes(r.likeCount);
      });
  };
  const toggleSave = () => {
    const was = saved;
    return act('save', () => setSaved(!was), () => setSaved(was),
      () => was ? apiFetch(`/me/saved/${c.id}`, { method: 'DELETE' }) : apiFetch('/me/saved', { body: { creationId: c.id } }));
  };
  const toggleFollow = () => {
    const was = following;
    return act('follow', () => setFollowing(!was), () => setFollowing(was),
      () => apiFetch(`/creators/${c.owner!.handle}/follow`, { method: was ? 'DELETE' : 'POST', body: was ? undefined : {} }));
  };

  return (
    <div className="actions">
      <div className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
        <Button variant={liked ? 'tonal' : 'secondary'} size="sm" aria-pressed={liked} disabled={!active || busy === 'like'} onClick={toggleLike}
          aria-label={liked ? `좋아요 취소 (현재 ${likes}개)` : `좋아요 (현재 ${likes}개)`}>
          <HeartIcon filled={liked} /> <span>{likes}</span>
        </Button>
        <Button variant={saved ? 'tonal' : 'secondary'} size="sm" aria-pressed={saved} disabled={!active || busy === 'save'} onClick={toggleSave}>
          <BookmarkIcon filled={saved} /> {saved ? '저장됨' : '저장'}
        </Button>
        {c.owner && !detail.viewer.isOwner && (
          <Button variant={following ? 'secondary' : 'ghost'} size="sm" aria-pressed={following} disabled={busy === 'follow'} onClick={toggleFollow}>
            {following ? '팔로잉' : `@${c.owner.handle} 팔로우`}
          </Button>
        )}
      </div>
      {needLogin && (
        <p className="actions__note" role="status">
          로그인하면 좋아요·저장·팔로우를 할 수 있어요. <Link href={`/login?next=${encodeURIComponent(safeNext(path))}`}>로그인</Link>
        </p>
      )}
      {error && <p className="actions__note actions__note--error" role="alert">{error}</p>}
    </div>
  );
}
