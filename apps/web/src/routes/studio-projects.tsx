import { MapPin, Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { StatusTag } from '@/components/studio/StatusTag';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { EmptyState, Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/studio-projects';

export const clientLoader = apiClientLoader<typeof load>('studio-projects');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Projects');

export default function StudioProjects() {
  const { list } = useLoaderData<typeof clientLoader>();
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between"><h1 className="lf-title">Projects</h1><LinkButton href="/studio/projects/new" variant="primary" icon={<Plus size={16} />}>New project</LinkButton></div>
      {list.length === 0 ? <EmptyState title="No projects yet" description="A project holds your photos, the 3D model and its versions, and the feedback people leave on it." actions={<LinkButton href="/studio/projects/new" variant="primary">New project</LinkButton>} /> : (
        <table className="lf-table">
          <thead><tr><th>Project</th><th>Status</th><th>3D model</th><th className="lf-num">Feedback</th><th className="lf-num">Saves</th><th>Updated</th></tr></thead>
          <tbody>{list.map((p) => (
            <tr key={p.id}>
              <td><Link href={`/studio/projects/${p.id}`} className="lf-row" style={{ gap: 12 }}><span className="lf-thumb" style={{ width: 56, height: 42, flex: 'none' }}>{p.cover && <img src={p.cover} alt="" />}</span><span><b style={{ fontWeight: 500 }}>{p.title}</b><br /><span className="lf-caption">{p.category || '—'} · {p.kind === 'buildable' ? 'Buildable' : 'Showcase'}</span></span></Link></td>
              <td><StatusTag status={p.status} /></td>
              <td>{p.converting ? <Tag color="info" dot>Converting</Tag> : p.failed && !p.current ? <Tag color="danger" dot>Failed</Tag> : p.current ? `v${p.current}${p.versions > 1 ? ` of ${p.versions}` : ''}` : <span className="lf-caption">None</span>}</td>
              <td className="lf-num">{p.open + p.review > 0 ? <Link href={`/studio/feedback?project=${p.id}`} className="lf-row" style={{ gap: 4, justifyContent: 'flex-end' }}><MapPin size={14} />{p.open + p.review}</Link> : <span className="lf-caption">0</span>}</td>
              <td className="lf-num">{p.saves}</td>
              <td className="lf-caption">{timeAgo(p.updatedAt)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
