import { Link } from '@/components/Link';
import { Badge, Card, Placeholder, StatusBadge } from '@lefa/ui';
import { LifecycleBadge } from './LifecycleBadge';
import { BUILD_STATUS_LABEL, CATEGORY_LABEL } from '@/lib/labels';
import type { Creation } from '@/lib/types';

/**
 * Work card (PRD S1 §6): cover, title, creator, category, build status.
 * Difficulty / part counts are never shown as estimates; "만들 수 있는 작품" only when a release is published.
 */
export function CreationCard({ c, href, showStatus, note }: { c: Creation; href?: string; showStatus?: boolean; note?: string }) {
  const status = c.lifecycleStatus === 'archived' ? 'archived' : c.buildStatus;
  return (
    <Card
      as={Link}
      href={href ?? `/creations/${c.slug}`}
      media={c.coverThumbUrl
        ? <img src={c.coverThumbUrl} alt="" loading="lazy" decoding="async" width={640} height={480} />
        : <Placeholder label={c.title} seed={c.slug} />}
      title={c.title}
      meta={<>{CATEGORY_LABEL[c.category] ?? c.category}{c.owner && <> · @{c.owner.handle}</>}</>}
    >
      <div className="card-badges">
        {status && <Badge tone={status === 'completed' ? 'success' : 'neutral'}>{BUILD_STATUS_LABEL[status] ?? status}</Badge>}
        {c.buildable && <Badge tone="info">만들 수 있는 작품</Badge>}
        {!!c.likeCount && c.likeCount > 0 && <span className="card-likes" aria-label={`좋아요 ${c.likeCount}개`}>♥ {c.likeCount}</span>}
      </div>
      {note && <p className="lefa-muted card-note">{note}</p>}
      {showStatus && (
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)', marginTop: 'var(--lefa-space-1)' }}>
          <LifecycleBadge status={c.lifecycleStatus} />
          <StatusBadge status={c.visibility} />
          {typeof c.mediaCount === 'number' && <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>사진 {c.mediaCount}장</span>}
        </div>
      )}
    </Card>
  );
}
