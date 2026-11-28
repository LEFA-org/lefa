import { ArrowRight, Box, MapPin } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { StatusTag } from '@/components/studio/StatusTag';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { EmptyState, Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/studio';

export const clientLoader = apiClientLoader<typeof load>('studio');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle();

export default function StudioHome() {
  const { displayName, s, projects, todo } = useLoaderData<typeof clientLoader>();
  const open = todo.filter((f) => f.status !== 'resolved').slice(0, 5);
  const stats: [string, number, string?][] = [['Projects', s.projects, `${s.published} published`], ['Posts', s.posts], ['Followers', s.followers], ['Likes · 30 days', s.likes30], ['Open feedback', s.open + s.review, s.review ? `${s.review} need a check` : undefined]];
  return (
    <div className="lf-stack" style={{ gap: 32 }}>
      <div className="lf-row lf-row--between lf-row--wrap"><h1 className="lf-title">Welcome back, {displayName.split(' ')[0]}</h1><LinkButton href="/studio/posts/new" icon={<ArrowRight size={16} />}>Post an update</LinkButton></div>
      <div className="lf-stats">{stats.map(([l, n, sub]) => <div key={l} className="lf-panel"><div className="lf-caption">{l}</div><div className="lf-stat">{n.toLocaleString('en')}</div>{sub && <div className="lf-caption">{sub}</div>}</div>)}</div>
      <div className="lf-two-col">
        <section className="lf-stack" aria-label="Feedback to handle">
          <div className="lf-row lf-row--between"><h2 className="lf-h2">Feedback to handle</h2><Link href="/studio/feedback" className="lf-caption">See all</Link></div>
          {open.length === 0 ? <p className="lf-caption">Nothing open. Pinned 3D comments on your projects show up here.</p> : open.map((f) => (
            <Link key={f.commentId} href={`/studio/feedback#f-${f.commentId}`} className="lf-panel lf-row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <CreatorAvatar c={f.author} size="sm" />
              <div className="lf-grow"><div className="lf-row" style={{ gap: 6 }}><b style={{ fontSize: 14, fontWeight: 500 }}>{f.author.displayName}</b><span className="lf-caption">on {f.projectTitle} · #{f.number} · {timeAgo(f.createdAt)}</span></div>
                <p className="lf-clamp2" style={{ fontSize: 14 }}>{f.body}</p></div>
              {f.status === 'needs_review' && <Tag color="warning" dot>Check</Tag>}
            </Link>
          ))}
        </section>
        <section className="lf-stack" aria-label="Your projects">
          <div className="lf-row lf-row--between"><h2 className="lf-h2">Your projects</h2><Link href="/studio/projects" className="lf-caption">See all</Link></div>
          {projects.length === 0 ? <EmptyState icon={<Box size={20} />} title="No projects yet" description="Start a project, add photos, and upload a model from Studio, LDraw or Litor." actions={<LinkButton href="/studio/projects/new" variant="primary">New project</LinkButton>} />
            : projects.slice(0, 5).map((p) => (
              <Link key={p.id} href={`/studio/projects/${p.id}`} className="lf-panel lf-row" style={{ gap: 12 }}>
                <span className="lf-thumb" style={{ width: 56, height: 42, flex: 'none' }}>{p.cover && <img src={p.cover} alt="" />}</span>
                <div className="lf-grow"><div style={{ fontWeight: 500, fontSize: 14 }}>{p.title}</div><div className="lf-caption">{p.current ? `v${p.current}` : 'No model yet'} · updated {timeAgo(p.updatedAt)}</div></div>
                {p.open + p.review > 0 && <span className="lf-row lf-caption" style={{ gap: 4 }}><MapPin size={14} />{p.open + p.review}</span>}
                <StatusTag status={p.status} />
              </Link>
            ))}
        </section>
      </div>
    </div>
  );
}
