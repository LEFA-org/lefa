import { Bookmark, Boxes, ListChecks, MapPin } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { AddPart, ImportParts, InventoryTable } from '@/components/parts/PartsClient';
import { CollectionsStrip } from '@/components/Collections';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { Alert, Button, Chip, EmptyState, NativeSelect, Progress, Tab, TabList, TabPanel, Tabs } from '@/ui';
import { plural, timeAgo, type FeedPostData } from '@api/lib/view';
import type { load } from '@api/loaders/library';

export const clientLoader = apiClientLoader<typeof load>('library');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Library');
const TABS = [['projects', 'Projects'], ['posts', 'Posts'], ['parts', 'My parts'], ['wanted', 'Wanted lists']] as const;
type Tab = (typeof TABS)[number][0];
type Data = Loaded<typeof load>;
type Parts = Extract<Data, { tab: 'parts' }>;
type WantedData = Extract<Data, { tab: 'wanted' }>;
type Saved = Extract<Data, { tab: 'projects' }>;

export default function LibraryPage() {
  const d = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const tab = d.tab as Tab;
  const href = (t: Tab) => (t === 'projects' ? '/library' : `/library?tab=${t}`);
  return (
    <main className="lf-page">
      <div className="lf-libhead"><h1 className="lf-title">Library</h1><span className="lf-caption">Things you saved</span></div>
      <Tabs value={tab} defaultValue="projects" onValueChange={(t) => router.push(href(t as Tab), { scroll: false })} className="lf-libtabs">
        <TabList aria-label="Library">{TABS.map(([t, l]) => <Tab key={t} value={t} count={d.counts[t] || undefined}>{l}</Tab>)}</TabList>
        {/* 탭 내용은 탭 패널 안에 (탭의 aria-controls가 가리키는 곳, 01-04) */}
        <TabPanel value={tab} className="lf-libpanel">
      {(tab === 'projects' || tab === 'posts') && (
        <p className="lf-libhint"><MapPin size={16} aria-hidden /><span><span className="lf-hide-mobile">Looking for a 3D comment? Open it from its notification or a shared link — it takes you to the exact pin.</span><span className="lf-mobile-only">3D comments open from their notification or a shared link.</span></span></p>
      )}
      {d.tab === 'projects' && <SavedProjects d={d} />}
      {d.tab === 'posts' && <SavedPosts posts={d.posts} userId={d.userId} />}
      {d.tab === 'parts' && <MyParts inv={d.inv} build={d.build} colors={d.colors} />}
      {d.tab === 'wanted' && <Wanted lists={d.lists} />}
        </TabPanel>
      </Tabs>
    </main>
  );
}

/** 저장한 프로젝트 거르기: 카테고리 · Buildable · 3D + 정렬. 상태는 주소에 */
function LibraryToolbar({ categories, sort }: { categories: string[]; sort: Saved['sort'] }) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams();
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (!v) n.delete(k); else n.set(k, v); router.replace(`${path}?${n}`, { scroll: false }); };
  const has3d = sp.get('3d') === '1'; const buildable = sp.get('buildable') === '1';
  return (
    <div className="lf-toolbar__row lf-libtools">
      <div className="lf-scroll-x">
        <NativeSelect aria-label="Category" value={sp.get('category') ?? ''} onChange={(e) => set('category', e.target.value)} style={{ width: 170 }}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </NativeSelect>
        <Chip selected={buildable} onClick={() => set('buildable', buildable ? null : '1')}>Buildable</Chip>
        <Chip selected={has3d} onClick={() => set('3d', has3d ? null : '1')}>3D available</Chip>
      </div>
      <NativeSelect aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value === 'saved' ? null : e.target.value)} style={{ width: 160 }}>
        <option value="saved">Recently saved</option><option value="updated">Recently updated</option><option value="title">Title</option>
      </NativeSelect>
    </div>
  );
}

function SavedProjects({ d }: { d: Saved }) {
  const router = useRouter();
  if (!d.counts.projects) return <EmptyState icon={<Bookmark size={20} />} title="Nothing saved yet" description="Tap the bookmark on any project to keep it here." actions={<LinkButton href="/explore?view=gallery" variant="primary">Browse the gallery</LinkButton>} />;
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <CollectionsStrip list={d.collections} mine />
      <LibraryToolbar categories={d.categories} sort={d.sort} />
      {d.projects.length ? <div className="lf-grid">{d.projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        : <EmptyState icon={<Bookmark size={20} />} title="No saved projects match" description="Remove a filter to see everything you saved." actions={<Button variant="primary" onClick={() => router.replace('/library', { scroll: false })}>Clear filters</Button>} />}
    </div>
  );
}

function SavedPosts({ posts, userId }: { posts: FeedPostData[]; userId: string }) {
  return posts.length ? <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={userId} />)}</div>
    : <EmptyState icon={<Bookmark size={20} />} title="No saved posts" description="Save posts to read them later." />;
}

function MyParts({ inv, build, colors }: Pick<Parts, 'inv' | 'build' | 'colors'>) {
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      {inv.checks > 0 && <Alert tone="warning" title={`${plural(inv.checks, 'line needs', 'lines need')} a check`}>We couldn’t match them to one part for sure. Until you confirm them, they don’t count toward “Build this”.</Alert>}
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 2 }}><h2 className="lf-h2">{plural(inv.pieces, 'piece')} · {plural(inv.kinds, 'kind')}</h2><p className="lf-caption">Parts you own. Build this on any project compares its parts list with these.</p></div>
        <div className="lf-row" style={{ gap: 8 }}><LinkButton href="/parts" variant="ghost">Find parts</LinkButton><AddPart colors={colors} /><ImportParts /></div>
      </div>
      <div className="lf-two-col">
        <div style={{ minWidth: 0 }}>{inv.rows.length ? <InventoryTable rows={inv.rows} />
          : <EmptyState icon={<Boxes size={20} />} title="No parts yet" description="Import a BrickLink or Rebrickable list, add parts by hand, or use “I built this” on a project." />}</div>
        <aside className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" style={{ gap: 14 }} aria-label="What you can build">
            <h2 className="lf-h2">What you can build</h2>
            {build.length ? build.map((b) => (
              <Link key={b.id} href={`/projects/${b.id}?tab=parts`} className="lf-canbuild">
                <span className="lf-row lf-row--between"><span style={{ fontSize: 14, fontWeight: 500 }}>{b.title}</span><span className="lf-caption">{b.owned}%</span></span>
                <Progress value={b.owned} tone={b.owned === 100 ? 'success' : 'neutral'} label={`${b.title}: pieces you own`} />
                <span className="lf-caption">{b.missing ? `${plural(b.missing, 'piece')} missing` : 'You have every piece'}</span>
              </Link>
            )) : <p className="lf-caption">Save projects with a 3D model to see how much of each you can build.</p>}
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label="About matching">
            <h2 className="lf-h2">How matching works</h2>
            <p className="lf-caption">Parts use LDraw numbers and colours, the same as 3D models on Lefa. BrickLink numbers are matched through the LDraw library; anything we can’t match for sure is marked “Needs a check”.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Wanted({ lists }: { lists: WantedData['lists'] }) {
  if (!lists.length) return <EmptyState icon={<ListChecks size={20} />} title="No Wanted Lists yet" description="Open a project’s Parts tab and choose “Save as Wanted List” to collect what you’re missing." actions={<LinkButton href="/library?tab=parts" variant="primary">My parts</LinkButton>} />;
  return (
    <div className="lf-stack" style={{ gap: 12, maxWidth: 760 }}>
      {lists.map((l) => (
        <Link key={l.id} href={`/library/wanted/${l.id}`} className="lf-panel lf-row lf-row--between" style={{ gap: 16 }}>
          <span className="lf-stack" style={{ gap: 4, minWidth: 0 }}>
            <span style={{ fontWeight: 500 }}>{l.name}</span>
            <span className="lf-caption">{plural(l.kinds, 'kind')} · {plural(l.pieces, 'piece')}{l.received ? ` · ${l.received.toLocaleString('en')} received` : ''} · updated {timeAgo(l.updatedAt)}</span>
          </span>
          <span className="lf-caption">{l.received >= l.pieces ? 'Done' : 'Open'}</span>
        </Link>
      ))}
    </div>
  );
}
