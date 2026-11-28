import { Bot, Car, Castle, Dices, Landmark, Rabbit, Rocket, SlidersHorizontal } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CreatorAvatar } from '@/components/CreatorChip';
import { ExploreBar, type ExploreTab } from '@/components/ExploreBar';
import { GalleryToolbar } from '@/components/GalleryToolbar';
import { LinkButton } from '@/components/LinkButton';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { FollowButton } from '@/components/SocialButtons';
import { getViewer } from '@/lib/auth';
import { creators } from '@/lib/queries/creators';
import { trendingTags } from '@/lib/queries/discovery';
import { feedPosts } from '@/lib/queries/posts';
import { categories, galleryProjects } from '@/lib/queries/projects';
import { plural, profileHref } from '@/lib/view';
import { EmptyState } from '@/ui';
import { ChipLink } from '@/components/ChipLink';

export const metadata: Metadata = { title: 'Explore' };
const CAT_ICON: Record<string, typeof Car> = { Vehicles: Car, Architecture: Landmark, Creatures: Rabbit, Space: Rocket, Mecha: Bot, Castle: Castle, Games: Dices };

type SP = Promise<Record<string, string | undefined>>;

export default async function ExplorePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const view = sp.view === 'gallery' ? 'gallery' : 'feed';
  const tab = (['for-you', 'following', 'trending'].includes(sp.tab ?? '') ? sp.tab : 'for-you') as ExploreTab;

  if (view === 'gallery') {
    const [{ items, total }, cats] = await Promise.all([
      galleryProjects(viewer?.id ?? null, { category: sp.category, has3d: sp['3d'] === '1', buildable: sp.buildable === '1', sort: (sp.sort as 'recent' | 'popular') ?? 'recommended' }),
      categories(),
    ]);
    return (
      <main className="lf-page">
        <ExploreBar view="gallery" tab={tab} left={<h1 className="lf-h2">Gallery</h1>} />
        <GalleryToolbar categories={cats.map((c) => c.name)} total={total} />
        {items.length ? (
          <div className="lf-grid">{items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        ) : (
          <EmptyState icon={<SlidersHorizontal size={20} />} title="No projects match these filters" description="Remove a filter, or search with a different word."
            actions={<LinkButton href="/explore?view=gallery" variant="primary">Clear filters</LinkButton>} />
        )}
      </main>
    );
  }

  const [posts, suggested, cats, tags] = await Promise.all([feedPosts(viewer?.id ?? null, tab), creators(viewer?.id ?? null, 'recommended', undefined, 4), categories(), trendingTags()]);
  return (
    <main className="lf-page">
      <ExploreBar view="feed" tab={tab} />
      <div className="lf-feed-layout">
        <div className="lf-feed-col">
          {posts.length === 0 && (tab === 'following'
            ? <EmptyState title={viewer ? 'Follow creators to fill this tab' : 'Log in to see who you follow'} description="Posts from creators you follow show up here." actions={<LinkButton href={viewer ? '/creators' : '/login?next=/explore?tab=following'} variant="primary">{viewer ? 'Find creators' : 'Log in'}</LinkButton>} />
            : <EmptyState title="Nothing here yet" description="Be the first to post a build." />)}
          {posts.map((p, i) => (
            <div key={p.id} style={{ display: 'contents' }}>
              <PostCard p={p} viewerId={viewer?.id ?? null} />
              {i === 0 && suggested.length > 0 && (
                <section className="lf-suggest" aria-label="Suggested creators">
                  <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>Suggested creators</h2><Link href="/creators" className="lf-caption">See all</Link></div>
                  <div className="lf-scroll-x">{suggested.map((c) => (
                    <div key={c.id} className="lf-panel" style={{ padding: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, background: 'var(--color-bg-surface-2)' }}>
                      <Link href={profileHref(c)}><CreatorAvatar c={c} size="lg" /></Link><b style={{ fontSize: 14, fontWeight: 500 }}>{c.displayName}</b>
                      <span className="lf-caption">{c.topCategory ?? 'Creator'}</span><FollowButton userId={c.id} following={c.following} />
                    </div>))}</div>
                </section>
              )}
            </div>
          ))}
        </div>
        <aside className="lf-aside">
          {suggested.length > 0 && (
            <section className="lf-panel lf-stack" aria-label="Suggested creators">
              <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>Suggested creators</h2><Link href="/creators" className="lf-caption">See all</Link></div>
              {suggested.map((c) => (
                <div key={c.id} className="lf-row" style={{ gap: 12 }}>
                  <Link href={profileHref(c)}><CreatorAvatar c={c} size="md" /></Link>
                  <Link href={profileHref(c)} className="lf-grow"><div style={{ fontSize: 14, fontWeight: 500 }}>{c.displayName}</div><div className="lf-caption">{[c.topCategory, plural(c.followers, 'follower')].filter(Boolean).join(' · ')}</div></Link>
                  <FollowButton userId={c.id} following={c.following} />
                </div>
              ))}
            </section>
          )}
          <section className="lf-panel lf-stack" aria-label="Categories">
            <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>Categories</h2><Link href="/explore?view=gallery" className="lf-caption">See all</Link></div>
            <div className="lf-cats">{cats.slice(0, 6).map((c) => { const I = CAT_ICON[c.name] ?? Rabbit; return <Link key={c.name} href={`/explore?view=gallery&category=${encodeURIComponent(c.name)}`} className="lf-cat"><I size={16} className="lf-muted" />{c.name}</Link>; })}</div>
          </section>
          <section className="lf-panel lf-stack" aria-label="Trending tags">
            <h2 className="lf-h2" style={{ fontSize: 16 }}>Trending tags</h2>
            <div className="lf-tagwrap">{tags.map((t) => <ChipLink key={t} href={`/search?q=${encodeURIComponent(t)}&tab=projects`}>#{t}</ChipLink>)}</div>
          </section>
          <p className="lf-caption"><Link href="/about">About</Link> · <Link href="/help">Help</Link> · <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link></p>
        </aside>
      </div>
    </main>
  );
}
