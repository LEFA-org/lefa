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
import { UrlTabs } from '@/components/UrlTabs';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { profileHref } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/search';

export const loader = apiLoader<typeof load>('search');
export const meta = ({ loaderData }: { loaderData?: { q: string } }) => title(loaderData?.q ? `“${loaderData.q}” — Search` : 'Search');
const TABS = [['posts', 'Posts'], ['projects', 'Projects'], ['creators', 'Creators']] as const;

export default function SearchPage() {
  const { q, typed, tab, tags, vid, counts, projects, posts, people, cats, popular, tryWords } = useLoaderData<typeof loader>();
  const t = useT();
  if (!q || !counts) {
    return (
      <main className="lf-page">
        <MobileSearch />
        <h1 className="lf-title" style={{ marginBottom: 16 }}>{t('Search')}</h1>
        <p className="lf-caption" style={{ marginBottom: 12 }}>{t('Try a tag')}</p>
        <div className="lf-tagwrap" style={{ marginBottom: 32 }}>{(tags ?? []).map((tag) => <ChipLink key={tag} href={`/search?q=${encodeURIComponent(tag)}`}>#{tag}</ChipLink>)}</div>
        {popular && popular.length > 0 && <PopularProjects items={popular} />}
      </main>
    );
  }
  const href = (k: string) => `/search?q=${encodeURIComponent(q)}&tab=${k}`;
  const total = counts.posts + counts.projects + counts.creators;
  return (
    <main className="lf-page">
      <MobileSearch initial={q} />
      <div className="lf-search-head">
        <h1 className="lf-title">{t('Results for “{q}”', { q })}</h1>
        <span className="lf-caption">{t.plural(total, 'result')}</span>
      </div>
      {typed && (
        <p className="lf-search-fixed" role="status">
          {t('Nothing matched “{typed}”, so these are results for “{q}”.', { typed, q })} <Link href={`/search?q=${encodeURIComponent(typed)}&exact=1`}>{t('Search for “{typed}” instead', { typed })}</Link>
        </p>
      )}
      <UrlTabs label={t('Result types')} current={tab} tabs={TABS.map(([k, l]) => ({ key: k, label: t(l), href: href(k), count: counts[k] }))} />
      {total === 0 ? (
        <div className="lf-search-empty">
          <EmptyState icon={<Search size={20} />} title={t('No results for “{q}”', { q })} description={t('Check the spelling, or try a broader word.')}
            actions={<><LinkButton href="/search">{t('Clear search')}</LinkButton><LinkButton href="/explore" variant="primary">{t('Browse explore')}</LinkButton></>} />
          {tryWords.length > 0 && (
            <div className="lf-search-try"><span className="lf-caption">{t('Try')}</span>{tryWords.map((w) => <ChipLink key={w} href={`/search?q=${encodeURIComponent(w)}`}>{w}</ChipLink>)}</div>
          )}
          {popular && popular.length > 0 && <PopularProjects items={popular} />}
        </div>
      ) : (
        <div className="lf-search-body">
          {tab === 'projects' && projects && cats && <GalleryToolbar categories={cats.map((c) => c.name)} total={projects.total} keep={['q', 'tab']} />}
          {tab === 'projects' && projects && (projects.items.length > 0
            ? <div className="lf-grid">{projects.items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
            : <EmptyState icon={<Search size={20} />} title={t('No projects match these filters')} description={t('Remove a filter to see more.')} />)}
          {tab === 'creators' && people && (people.length > 0
            ? <div className="lf-people">{people.map((c) => (
              <div key={c.id} className="lf-row lf-panel" style={{ gap: 12 }}>
                <Link href={profileHref(c)}><CreatorAvatar c={c} size="md" /></Link>
                <Link href={profileHref(c)} className="lf-grow" style={{ minWidth: 0 }}><div style={{ fontWeight: 500, fontSize: 14 }}>{c.displayName}</div><div className="lf-caption">{[c.topCategory ?? t('Creator'), t.plural(c.followers, 'follower')].join(' · ')}</div></Link>
                {vid !== c.id && <FollowButton userId={c.id} following={c.following} />}
              </div>))}</div>
            : <EmptyState icon={<Search size={20} />} title={t('No creators match “{q}”', { q })} description={t('Try the Projects or Posts tab.')} />)}
          {tab === 'posts' && posts && (posts.length > 0
            ? <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={vid} />)}</div>
            : <EmptyState icon={<Search size={20} />} title={t('No posts match “{q}”', { q })} description={t('Try the Projects or Creators tab.')} />)}
        </div>
      )}
    </main>
  );
}

function PopularProjects({ items }: { items: Parameters<typeof ProjectCard>[0]['p'][] }) {
  const t = useT();
  return (
    <section className="lf-stack" aria-label={t('Popular projects')} style={{ marginTop: 48 }}>
      <h2 className="lf-h2">{t('Popular projects')}</h2>
      <div className="lf-grid">{items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
    </section>
  );
}
