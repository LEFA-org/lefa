import { EmptyState } from '@lefa/ui';
import { Loading } from '@/components/Loading';
import { useApi, useSession } from '@/lib/api';
import type { Comment, CreationDetail } from '@/lib/types';
import { CommentThread } from './CommentThread';

export function DiscussionTab({ detail }: { detail: CreationDetail }) {
  const c = detail.creation;
  const { me } = useSession();
  const r = useApi<{ items: Comment[]; total: number }>(`/creations/${c.id}/comments`);
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="댓글을 불러오지 못했어요">{r.error.message}</EmptyState>;
  return (
    <CommentThread
      creationId={c.id}
      initial={r.data.items}
      total={r.data.total}
      loggedIn={!!me}
      canComment={c.lifecycleStatus === 'active'}
      loginHref={`/login?next=${encodeURIComponent(`/creations/${c.slug}?tab=discussion`)}`}
    />
  );
}
