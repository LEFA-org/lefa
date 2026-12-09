import { Box } from 'lucide-react';
import Link from '@/components/Link';
import { Tag } from '@/ui';
import { useT } from '@/lib/i18n';
import type { ProjectCardData } from '@api/lib/view';
import { CreatorLink } from './CreatorChip';
import { FoundingIcon } from './FoundingBadge';
import { SaveButton } from './SocialButtons';

export function ProjectCard({ p, showStatus }: { p: ProjectCardData; showStatus?: boolean }) {
  const t = useT();
  return (
    <article className="lf-pcard">
      <Link href={`/projects/${p.id}`} className="lf-thumb" aria-label={p.title}>
        {p.cover && <img src={p.cover.url} alt="" loading="lazy" />}
        <div className="lf-pcard__badges">
          {p.has3d && <span className="lf-pill" style={{ position: 'static' }}><Box size={12} />3D</span>}
          <Tag color={p.kind === 'buildable' ? 'success' : 'neutral'} dot>{p.kind === 'buildable' ? t('Buildable') : t('Showcase')}</Tag>
          {showStatus && p.status !== 'published' && <Tag color="neutral">{t.ctx(p.status, 'status')}</Tag>}
          {showStatus && p.status === 'published' && p.visibility === 'unlisted' && <Tag color="info" dot={false}>{t('Link-only')}</Tag>}
        </div>
        <div className="lf-pcard__title">{p.title}</div>
      </Link>
      <SaveButton kind="project" id={p.id} saved={p.saved} overlay />
      <div className="lf-pcard__meta">
        <span className="lf-row" style={{ gap: 4, minWidth: 0 }}><CreatorLink c={p.owner} />{p.owner.founding && <FoundingIcon />}</span>
        {p.category && <span className="lf-caption">{t(p.category)}</span>}
      </div>
    </article>
  );
}
