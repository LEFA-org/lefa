import { Heart, MessageCircle, Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { KIND_LABEL } from '@/components/PostCard';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { EmptyState, Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/studio-posts';

export const clientLoader = apiClientLoader<typeof load>('studio-posts');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Posts');
const VIS: Record<string, string> = { public: 'Everyone', followers: 'Followers', private: 'Only me', draft: 'Draft' };

export default function StudioPosts() {
  const { list } = useLoaderData<typeof clientLoader>();
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between"><h1 className="lf-title">Posts</h1><LinkButton href="/studio/posts/new" variant="primary" icon={<Plus size={16} />}>New post</LinkButton></div>
      {list.length === 0 ? <EmptyState title="No posts yet" description="Share progress, ask for feedback, or show the finished build." actions={<LinkButton href="/studio/posts/new" variant="primary">New post</LinkButton>} /> : (
        <table className="lf-table">
          <thead><tr><th>Post</th><th>Type</th><th>Visible to</th><th className="lf-num">Activity</th><th>Posted</th></tr></thead>
          <tbody>{list.map((p) => (
            <tr key={p.id}>
              <td><Link href={`/studio/posts/${p.id}`} className="lf-row" style={{ gap: 12 }}><span className="lf-thumb" style={{ width: 56, height: 42, flex: 'none' }}>{p.thumb && <img src={p.thumb} alt="" />}</span>
                <span style={{ minWidth: 0 }}><span className="lf-clamp1" style={{ display: 'block', maxWidth: 420 }}>{p.body || <i className="lf-muted">No text</i>}</span>{p.project && <span className="lf-caption">{p.project}</span>}</span></Link></td>
              <td><Tag color="neutral">{KIND_LABEL[p.kind as keyof typeof KIND_LABEL]}</Tag></td>
              <td>{p.visibility === 'draft' ? <Tag color="warning" dot>Draft</Tag> : VIS[p.visibility]}</td>
              <td className="lf-num"><span className="lf-row" style={{ gap: 10, justifyContent: 'flex-end' }}><span className="lf-row" style={{ gap: 4 }}><Heart size={14} />{p.likes}</span><span className="lf-row" style={{ gap: 4 }}><MessageCircle size={14} />{p.comments}</span></span></td>
              <td className="lf-caption">{p.visibility === 'draft' ? 'Not posted' : <Link href={`/posts/${p.id}`}>{timeAgo(p.createdAt)}</Link>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
