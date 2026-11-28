import { Box } from 'lucide-react';
import Link from '@/components/Link';
import { Tag } from '@/ui';
import type { ProjectCardData } from '@api/lib/view';
import { CreatorLink } from './CreatorChip';
import { SaveButton } from './SocialButtons';

export function ProjectCard({ p, showStatus }: { p: ProjectCardData; showStatus?: boolean }) {
  return (
    <article className="lf-pcard">
      <Link href={`/projects/${p.id}`} className="lf-thumb" aria-label={p.title}>
        {p.cover && <img src={p.cover.url} alt="" loading="lazy" />}
        <div className="lf-pcard__badges">
          {p.has3d && <span className="lf-pill" style={{ position: 'static' }}><Box size={12} />3D</span>}
          <Tag color={p.kind === 'buildable' ? 'success' : 'neutral'} dot>{p.kind === 'buildable' ? 'Buildable' : 'Showcase'}</Tag>
          {showStatus && p.status !== 'published' && <Tag color="neutral">{p.status}</Tag>}
        </div>
        <div className="lf-pcard__title">{p.title}</div>
      </Link>
      <SaveButton kind="project" id={p.id} saved={p.saved} overlay />
      <div className="lf-pcard__meta">
        <CreatorLink c={p.owner} />
        {p.category && <span className="lf-caption">{p.category}</span>}
      </div>
    </article>
  );
}
