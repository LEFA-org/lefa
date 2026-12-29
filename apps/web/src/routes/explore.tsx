import { Shapes, SlidersHorizontal } from 'lucide-react';
import { CAT_ICON } from '@/components/InterestPicker';
import { useLoaderData, useLocation, useNavigation } from 'react-router';
import { ChipLink } from '@/components/ChipLink';
import { CreatorAvatar } from '@/components/CreatorChip';
import { ExploreBar } from '@/components/ExploreBar';
import { ExploreFilters, ExploreIntro, MoreBlocks, PickedScenes } from '@/components/ExploreHome';
import { ExploreFirstVisit } from '@/components/ExploreFirstVisit';
import { GalleryToolbar } from '@/components/GalleryToolbar';
import { LegalLinks } from '@/components/LegalLinks';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { PostCard } from '@/components/PostCard';
import { WelcomeImport } from '@/components/WelcomeImport';
import { ProjectCard } from '@/components/ProjectCard';
import { FeedColumnSkeleton } from '@/components/Skeletons';
import { FollowButton } from '@/components/SocialButtons';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { profileHref } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/explore';

export const loader = apiLoader<typeof load>('explore');
export const meta = () => title('Explore');

const withoutPage = (search: string) => { const q = new URLSearchParams(search); q.delete('page'); return q.toString(); };
// 같은 화면 안에서 탭 · 거르기를 바꾸는 중인지 (피드 칸만 뼈대로). 더 보기는 지금 목록을 그대로 둔다
function useSwitching() {
  const nav = useNavigation(); const here = useLocation();
  return nav.state === 'loading' && nav.location?.pathname === '/explore' && here.pathname === '/explore' && withoutPage(nav.location.search) !== withoutPage(here.search);
}

/** 다음 쪽까지 보여 주는 링크 (03-01) — 스크롤은 그대로 */
function ShowMore({ page }: { page: number }) {
  const here = useLocation(); const nav = useNavigation();
  const q = new URLSearchParams(here.search); q.set('page', String(page + 1));
  const t = useT();
  const loading = nav.state === 'loading' && nav.location?.pathname === '/explore' && new URLSearchParams(nav.location.search).get('page') === String(page + 1);
  return <div className="lf-more"><LinkButton href={`/explore?${q}`} scroll={false} aria-label={t('Show more')}>{loading ? t('Loading…') : t('Show more')}</LinkButton></div>;
}

export default function ExplorePage() {
  const d = useLoaderData<typeof loader>();
  const switching = useSwitching(); const t = useT();
  if (d.view === 'gallery') {
    const { tab, items, total, cats, page, hasMore, starter, creator } = d;
    return (
      <main className="lf-page">
        <ExploreBar view="gallery" tab={tab} space={!!creator} left={<h1 className="lf-title">{t('Gallery')}</h1>} />
        {creator && <ExploreFilters filters={creator.filters} />}
        <GalleryToolbar categories={cats.map((c) => c.name)} total={total} />
        {items.length ? (
          <><div className="lf-grid" data-pending={switching || undefined}>{items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>{hasMore && <ShowMore page={page} />}</>
        ) : starter ? <ExploreFirstVisit starter={starter} signedIn={d.signedIn} /> : (
          <EmptyState icon={<SlidersHorizontal size={20} />} title={t('No works match these filters')} description={t('Remove a filter, or search with a different word.')}
            actions={<LinkButton href="/explore?view=gallery" variant="primary">{t('Clear filters')}</LinkButton>} />
        )}
        <LegalLinks />
      </main>
    );
  }

  const { tab, filters, posts, page, hasMore, suggested, cats, tags, tagsTrending, viewerId, signedIn, welcome, starter, creator } = d;
  const blocks = creator?.blocks;
  // 추천 묶음은 게시물 사이에: 첫 글 뒤에 장면, 둘째 글 뒤에 나머지. 글이 모자라면 끝에 모은다
  const scenesAt = blocks ? Math.min(1, posts.length) : -1; const moreAt = blocks ? Math.min(2, posts.length) : -1;
  const inserted = (n: number) => <>{n === scenesAt && <PickedScenes scenes={blocks!.scenes} />}{n === moreAt && <MoreBlocks blocks={blocks!} />}</>;
  const suggestInline = suggested.length > 0 && (
    <section className="lf-suggest" aria-label={t('Suggested creators')}>
      <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Suggested creators')}</h2><Link href="/creators" className="lf-caption">{t('See all')}</Link></div>
      <div className="lf-scroll-x">{suggested.map((c) => (
        <div key={c.id} className="lf-panel" style={{ padding: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, background: 'var(--color-bg-surface-2)' }}>
          <Link href={profileHref(c)}><CreatorAvatar c={c} size="lg" /></Link><b style={{ fontSize: 14, fontWeight: 500 }}>{c.displayName}</b>
          <span className="lf-caption">{c.topCategory ? t(c.topCategory) : t('Creator')}</span><FollowButton userId={c.id} following={c.following} />
        </div>))}</div>
    </section>
  );
  return (
    <main className="lf-page">
      {creator && !signedIn && <ExploreIntro samples={creator.samples} />}
      <ExploreBar view="feed" tab={tab} categories={cats.map((c) => c.name)} space={!!creator} />
      {creator && <ExploreFilters filters={creator.filters} />}
      <div className="lf-feed-layout">
        {switching ? <FeedColumnSkeleton /> : <div className="lf-feed-col">
          {welcome && <WelcomeImport name={welcome.name} />}
          {posts.length === 0 && (tab === 'following'
            ? <EmptyState title={signedIn ? t('Follow creators to fill this tab') : t('Log in to see who you follow')} description={t('Posts from creators you follow show up here.')} actions={<LinkButton href={signedIn ? '/creators' : '/login?next=/explore?tab=following'} variant="primary">{signedIn ? t('Find creators') : t('Log in')}</LinkButton>} />
            : filters.kind || filters.has3d || filters.category || filters.topic || filters.made
              ? <EmptyState icon={<SlidersHorizontal size={20} />} title={t('No posts match these filters')} description={t('Remove a filter to see more builds.')} actions={<LinkButton href={tab === 'for-you' ? '/explore' : `/explore?tab=${tab}`} variant="primary">{t('Clear filters')}</LinkButton>} />
              : starter ? <ExploreFirstVisit starter={starter} signedIn={signedIn} />
              : <EmptyState title={t('Nothing here yet')} description={t('Be the first to post a build.')} />)}
          {inserted(0)}
          {posts.map((p, i) => (
            <div key={p.id} style={{ display: 'contents' }}>
              <PostCard p={p} viewerId={viewerId} work={creator ? creator.extras[p.id] ?? null : undefined} />
              {!creator && i === 0 && suggestInline}
              {inserted(i + 1)}
            </div>
          ))}
          {creator && suggestInline}
          {hasMore && <ShowMore page={page} />}
        </div>}
        <aside className="lf-aside">
          {suggested.length > 0 && (
            <section className="lf-panel lf-stack" aria-label={t('Suggested creators')}>
              <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Suggested creators')}</h2><Link href="/creators" className="lf-caption">{t('See all')}</Link></div>
              {suggested.map((c) => (
                <div key={c.id} className="lf-row" style={{ gap: 12 }}>
                  <Link href={profileHref(c)}><CreatorAvatar c={c} size="md" /></Link>
                  <Link href={profileHref(c)} className="lf-grow"><div style={{ fontSize: 14, fontWeight: 500 }}>{c.displayName}</div><div className="lf-caption">{[c.topCategory && t(c.topCategory), t.plural(c.followers, 'follower')].filter(Boolean).join(' · ')}</div></Link>
                  <FollowButton userId={c.id} following={c.following} />
                </div>
              ))}
            </section>
          )}
          <section className="lf-panel lf-stack" aria-label={t('Categories')}>
            <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Categories')}</h2><Link href="/explore?view=gallery" className="lf-caption">{t('See all')}</Link></div>
            <div className="lf-cats">{cats.slice(0, 6).map((c) => { const I = CAT_ICON[c.name] ?? Shapes; return <Link key={c.name} href={`/explore?view=gallery&category=${encodeURIComponent(c.name)}`} className="lf-cat"><I size={16} className="lf-muted" />{t(c.name)}</Link>; })}</div>
          </section>
          <section className="lf-panel lf-stack" aria-label={tagsTrending ? t('Trending tags') : t('Tags to try')}>
            <h2 className="lf-h2" style={{ fontSize: 16 }}>{tagsTrending ? t('Trending tags') : t('Tags to try')}</h2>
            <div className="lf-tagwrap">{tags.map((tag) => <ChipLink key={tag} href={`/search?q=${encodeURIComponent(tag)}&tab=projects`}>#{tag}</ChipLink>)}</div>
          </section>
          <p className="lf-caption"><Link href="/about">{t('About')}</Link> · <Link href="/help">{t('Help')}</Link> · <Link href="/terms">{t('Terms')}</Link> · <Link href="/privacy">{t('Privacy')}</Link> · <Link href="/copyright">{t('Copyright')}</Link> · <Link href="/licenses">{t('Open-source notices')}</Link></p>
        </aside>
      </div>
      <LegalLinks />
    </main>
  );
}
