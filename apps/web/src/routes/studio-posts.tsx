import { Box, ExternalLink, Import, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { MenuItem, MenuSeparator } from 'ultima-ds';
import { deletePost } from '@/actions/studio';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { KIND_LABEL } from '@/components/PostCard';
import { QuerySearch, QuerySelect, QueryTabs, RowMenu, shortDate } from '@/components/studio/Bits';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { EmptyState, Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/studio-posts';

export const clientLoader = apiClientLoader<typeof load>('studio-posts');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Posts');
const VIS: Record<string, string> = { public: 'Public', followers: 'Followers', private: 'Only me' };
const recent = (iso: string) => { const d = (Date.now() - new Date(iso).getTime()) / 86400_000; return d < 1 ? `${timeAgo(iso)} ago`.replace('now ago', 'just now') : d < 7 ? `${Math.floor(d)}d ago` : shortDate(iso); };
const titleOf = (body: string) => body.split('\n')[0]!.trim();

export default function StudioPosts() {
  const { list, counts, tab, q, type, project, projects } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between"><h1 className="lf-title">Posts</h1><div className="lf-row" style={{ gap: 8 }}><LinkButton href="/studio/import/new" variant="secondary" icon={<Import size={16} />}>Import external posts</LinkButton><LinkButton href="/studio/posts/new" variant="primary" icon={<Plus size={16} />}>New post</LinkButton></div></div>
      <QueryTabs name="status" value={tab} label="Post status" tabs={[['all', 'All', counts.all], ['published', 'Published', counts.published], ['draft', 'Drafts', counts.draft], ['private', 'Private', counts.private]]} />
      <div className="lf-row lf-row--wrap" style={{ gap: 12 }}>
        <QuerySearch value={q} placeholder="Search your posts" />
        <QuerySelect name="type" value={type} label="Type" options={[['', 'All types'], ['progress', 'Progress'], ['showcase', 'Showcase'], ['general', 'General']]} />
        <QuerySelect name="project" value={project} label="Project" options={[['', 'All projects'], ...projects.map((p) => [p.id, p.title] as [string, string]), ['none', 'No project']]} />
      </div>
      {list.length === 0 ? (counts.all === 0
        ? <EmptyState title="No posts yet" description="Share progress, ask for feedback, or show the finished build." actions={<LinkButton href="/studio/posts/new" variant="primary">New post</LinkButton>} />
        : <EmptyState title="No posts match" description="Try another word or filter." actions={<LinkButton href="/studio/posts">Clear filters</LinkButton>} />) : (
        <div className="lf-sp__tablewrap">
          <table className="lf-table lf-sp__table">
            <thead><tr><th>Post</th><th>Type</th><th>Project</th><th>3D</th><th>Visibility</th><th>Updated</th><th aria-label="Actions" /></tr></thead>
            <tbody>{list.map((p) => (
              <tr key={p.id}>
                <td><Link href={`/studio/posts/${p.id}`} className="lf-row" style={{ gap: 12 }}><span className="lf-thumb" style={{ width: 48, height: 36, flex: 'none' }}>{p.thumb && <img src={p.thumb} alt="" />}</span>
                  <span className="lf-clamp1" style={{ maxWidth: 360, fontWeight: 500 }}>{titleOf(p.body) || <i className="lf-muted">No text</i>}</span></Link></td>
                <td><Tag color="neutral">{KIND_LABEL[p.kind as keyof typeof KIND_LABEL]}</Tag></td>
                <td>{p.project ?? <span className="lf-caption">—</span>}</td>
                <td>{p.revision ? <span className="lf-row" style={{ gap: 6 }}><Box size={14} />v{p.revision}{p.pins ? ` · ${p.pins} pin${p.pins === 1 ? '' : 's'}` : ''}</span> : <span className="lf-caption">—</span>}</td>
                <td>{p.visibility === 'draft' ? <Tag color="neutral" dot>Draft</Tag> : VIS[p.visibility]}</td>
                <td className="lf-caption">{recent(p.editedAt ?? p.createdAt)}</td>
                <td className="lf-sp__actions">
                  <LinkButton href={`/studio/posts/${p.id}`} size="sm">Edit</LinkButton>
                  <RowMenu label="More for this post">
                    <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/posts/${p.id}`)}>Edit</MenuItem>
                    {p.visibility !== 'draft' && <MenuItem icon={<ExternalLink size={16} />} onClick={() => router.push(`/posts/${p.id}`)}>View post</MenuItem>}
                    <MenuSeparator />
                    <MenuItem icon={<Trash2 size={16} />} onClick={async () => { if (window.confirm('Delete this post and its comments?')) await deletePost(p.id); }}>Delete</MenuItem>
                  </RowMenu>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
