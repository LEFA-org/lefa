import type { Metadata } from 'next';
import Link from 'next/link';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { FollowButton } from '@/components/SocialButtons';
import { getViewer } from '@/lib/auth';
import { creators, type CreatorSort } from '@/lib/queries/creators';
import { profileHref } from '@/lib/view';
import { EmptyState } from '@/ui';

export const metadata: Metadata = { title: 'Creators' };
const SORTS: [CreatorSort, string][] = [['recommended', 'Recommended'], ['popular', 'Popular'], ['new', 'New']];

export default async function CreatorsPage({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const sp = await searchParams;
  const sort = (SORTS.find(([s]) => s === sp.sort)?.[0] ?? 'recommended') as CreatorSort;
  const viewer = await getViewer();
  const list = await creators(viewer?.id ?? null, sort);
  return (
    <main className="lf-page">
      <div className="lf-explore-bar">
        <h1 className="lf-title">Creators</h1>
        <nav className="ult-segmented lf-seg" aria-label="Sort">
          {SORTS.map(([s, l]) => <LinkButton key={s} href={s === 'recommended' ? '/creators' : `/creators?sort=${s}`} variant={sort === s ? 'soft' : 'ghost'} aria-current={sort === s ? 'page' : undefined}>{l}</LinkButton>)}
        </nav>
      </div>
      {list.length === 0 ? <EmptyState title="No creators yet" /> : (
        <div className="lf-grid">
          {list.map((c) => (
            <article key={c.id} className="lf-panel lf-creator">
              <Link href={profileHref(c)} className="lf-creator__works" aria-label={`${c.displayName}’s work`}>
                {[0, 1, 2].map((i) => c.works[i] ? <img key={i} src={c.works[i]!.url} alt="" loading="lazy" /> : <span key={i} />)}
              </Link>
              <div className="lf-row" style={{ gap: 12 }}>
                <Link href={profileHref(c)}><CreatorAvatar c={c} size="lg" /></Link>
                <Link href={profileHref(c)} className="lf-grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{c.displayName}</div>
                  <div className="lf-caption">{[c.topCategory, `${c.followers} followers`, `${c.projects} projects`].filter(Boolean).join(' · ')}</div>
                </Link>
                {viewer?.id !== c.id && <FollowButton userId={c.id} following={c.following} />}
              </div>
              {c.bio && <p className="lf-caption lf-clamp2">{c.bio}</p>}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
