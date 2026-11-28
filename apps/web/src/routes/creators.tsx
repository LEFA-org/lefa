import { Boxes } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { FollowButton } from '@/components/SocialButtons';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import type { CreatorSort } from '@api/lib/queries/creators';
import { plural, profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/creators';

export const loader = apiLoader<typeof load>('creators');
export const meta = () => title('Creators');
const SORTS: [CreatorSort, string][] = [['recommended', 'Recommended'], ['popular', 'Popular'], ['new', 'New']];

export default function CreatorsPage() {
  const { sort, viewerId, list } = useLoaderData<typeof loader>();
  return (
    <main className="lf-page">
      <div className="lf-explore-bar">
        <h1 className="lf-title">Creators</h1>
        <nav className="ult-segmented lf-seg" aria-label="Sort">
          {SORTS.map(([s, l]) => <LinkButton key={s} href={s === 'recommended' ? '/creators' : `/creators?sort=${s}`} variant={sort === s ? 'soft' : 'ghost'} aria-current={sort === s ? 'page' : undefined}>{l}</LinkButton>)}
        </nav>
      </div>
      {list.length === 0 ? <EmptyState title="No creators yet" /> : (
        <div className="lf-people">
          {list.map((c) => (
            <article key={c.id} className="lf-panel lf-creator">
              <Link href={profileHref(c)} className="lf-creator__works" data-count={Math.min(c.works.length, 3)} aria-label={`${c.displayName}’s work`}>
                {c.works.length ? c.works.slice(0, 3).map((w) => <img key={w.url} src={w.url} alt="" loading="lazy" />) : <span className="lf-creator__empty"><Boxes size={24} aria-hidden /></span>}
              </Link>
              <div className="lf-row" style={{ gap: 12 }}>
                <Link href={profileHref(c)}><CreatorAvatar c={c} size="lg" /></Link>
                <Link href={profileHref(c)} className="lf-grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{c.displayName}</div>
                  <div className="lf-caption">{[c.topCategory, plural(c.followers, 'follower'), plural(c.projects, 'project')].filter(Boolean).join(' · ')}</div>
                </Link>
                {viewerId !== c.id && <FollowButton userId={c.id} following={c.following} />}
              </div>
              {c.bio && <p className="lf-caption lf-clamp2">{c.bio}</p>}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
