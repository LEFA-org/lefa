import { Search } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { ChipLink } from '@/components/ChipLink';
import { CreatorAvatar } from '@/components/CreatorChip';
import { GalleryToolbar } from '@/components/GalleryToolbar';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { MobileSearch } from '@/components/MobileSearch';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { FollowButton } from '@/components/SocialButtons';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { plural, profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/search';

export const loader = apiLoader<typeof load>('search');
export const meta = ({ loaderData }: { loaderData?: { q: string } }) => title(loaderData?.q ? `“${loaderData.q}” — Search` : 'Search');
const TABS = [['all', 'All'], ['projects', 'Projects'], ['posts', 'Posts'], ['creators', 'Creators']] as const;

export default function SearchPage() {
  const { q, tab, tags, vid, projects, posts, people, cats } = useLoaderData<typeof loader>();
  if (!q) {
    return (
      <main className="lf-page lf-narrow">
        <MobileSearch />
        <h1 className="lf-title" style={{ marginBottom: 16 }}>Search</h1>
        <p className="lf-caption" style={{ marginBottom: 12 }}>Try a tag</p>
        <div className="lf-tagwrap">{(tags ?? []).map((t) => <ChipLink key={t} href={`/search?q=${encodeURIComponent(t)}`}>#{t}</ChipLink>)}</div>
      </main>
    );
  }
  const href = (t: string) => `/search?q=${encodeURIComponent(q)}${t === 'all' ? '' : `&tab=${t}`}`;
  const none = !projects?.items.length && !posts?.length && !people?.length;
  return (
    <main className="lf-page">
      <MobileSearch initial={q} />
      <h1 className="lf-title" style={{ marginBottom: 16 }}>Results for “{q}”</h1>
      <nav className="lf-tabnav lf-scroll-x" aria-label="Result types">
        {TABS.map(([t, l]) => <LinkButton key={t} href={href(t)} variant={tab === t ? 'soft' : 'ghost'} aria-current={tab === t ? 'page' : undefined}>{l}</LinkButton>)}
      </nav>
      {none && <EmptyState icon={<Search size={20} />} title={`Nothing found for “${q}”`} description="Check the spelling, try a shorter word, or browse the gallery." actions={<LinkButton href="/explore?view=gallery" variant="primary">Browse the gallery</LinkButton>} />}
      {tab === 'projects' && projects && cats && <GalleryToolbar categories={cats.map((c) => c.name)} total={projects.total} />}
      {projects && projects.items.length > 0 && (
        <section className="lf-stack" style={{ marginBottom: 32 }} aria-label="Projects">
          {tab === 'all' && <div className="lf-row lf-row--between"><h2 className="lf-h2">Projects <span className="lf-muted" style={{ fontWeight: 400 }}>{projects.total}</span></h2>{projects.total > projects.items.length && <Link href={href('projects')} className="lf-caption">See all</Link>}</div>}
          <div className="lf-grid">{projects.items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        </section>
      )}
      {people && people.length > 0 && (
        <section className="lf-stack" style={{ marginBottom: 32 }} aria-label="Creators">
          {tab === 'all' && <div className="lf-row lf-row--between"><h2 className="lf-h2">Creators</h2><Link href={href('creators')} className="lf-caption">See all</Link></div>}
          <div className="lf-people">{people.map((c) => (
            <div key={c.id} className="lf-row lf-panel" style={{ gap: 12 }}>
              <Link href={profileHref(c)}><CreatorAvatar c={c} size="md" /></Link>
              <Link href={profileHref(c)} className="lf-grow" style={{ minWidth: 0 }}><div style={{ fontWeight: 500, fontSize: 14 }}>{c.displayName}</div><div className="lf-caption">@{c.handle} · {plural(c.followers, 'follower')}</div></Link>
              {vid !== c.id && <FollowButton userId={c.id} following={c.following} />}
            </div>))}</div>
        </section>
      )}
      {posts && posts.length > 0 && (
        <section className="lf-stack" aria-label="Posts">
          {tab === 'all' && <div className="lf-row lf-row--between"><h2 className="lf-h2">Posts</h2><Link href={href('posts')} className="lf-caption">See all</Link></div>}
          <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={vid} />)}</div>
        </section>
      )}
    </main>
  );
}
