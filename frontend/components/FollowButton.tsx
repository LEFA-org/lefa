'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@lefa/ui';
import { apiFetch, ApiError, errorText } from '@/lib/client';

export function FollowButton({ handle, initial, followers: initialCount }: { handle: string; initial: boolean; followers: number }) {
  const [following, setFollowing] = useState(initial);
  const [followers, setFollowers] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<React.ReactNode>(null);
  async function toggle() {
    const was = following;
    setBusy(true); setNote(null);
    setFollowing(!was); setFollowers((n) => n + (was ? -1 : 1));
    try {
      const r = await apiFetch<{ following: boolean; followers: number }>(`/creators/${handle}/follow`, { method: was ? 'DELETE' : 'POST', body: was ? undefined : {} });
      setFollowing(r.following); setFollowers(r.followers);
    } catch (e) {
      setFollowing(was); setFollowers((n) => n + (was ? 1 : -1));
      setNote(e instanceof ApiError && e.status === 401
        ? <>로그인하면 팔로우할 수 있어요. <Link href={`/login?next=${encodeURIComponent(`/creators/${handle}`)}`}>로그인</Link></>
        : errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-1)' }}>
      <div className="lefa-row">
        <Button variant={following ? 'secondary' : 'primary'} aria-pressed={following} disabled={busy} onClick={toggle}>{following ? '팔로잉' : '팔로우'}</Button>
        <span className="lefa-muted" aria-live="polite">팔로워 {followers}</span>
      </div>
      {note && <p className="actions__note" role="status">{note}</p>}
    </div>
  );
}
