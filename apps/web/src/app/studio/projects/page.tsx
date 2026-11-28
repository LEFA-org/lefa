import { MapPin, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LinkButton } from '@/components/LinkButton';
import { requireViewer } from '@/lib/auth';
import { studioProjects } from '@/lib/queries/studio';
import { timeAgo } from '@/lib/view';
import { EmptyState, Tag } from '@/ui';
import { StatusTag } from '@/components/studio/StatusTag';

export const metadata: Metadata = { title: 'Projects' };

export default async function StudioProjects() {
  const v = await requireViewer('/studio/projects');
  const list = await studioProjects(v.id);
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
