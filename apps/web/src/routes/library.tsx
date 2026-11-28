import { Bookmark, Boxes, ListChecks } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { AddPart, ImportParts, InventoryTable } from '@/components/parts/PartsClient';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { Alert, EmptyState, Progress } from '@/ui';
import { plural, timeAgo, type FeedPostData, type ProjectCardData } from '@api/lib/view';
import type { load } from '@api/loaders/library';

export const clientLoader = apiClientLoader<typeof load>('library');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Library');
const TABS = [['projects', 'Projects'], ['posts', 'Posts'], ['parts', 'My parts'], ['wanted', 'Wanted lists']] as const;
type Tab = (typeof TABS)[number][0];
type Data = Loaded<typeof load>;
type Parts = Extract<Data, { tab: 'parts' }>;
type WantedData = Extract<Data, { tab: 'wanted' }>;

export default function LibraryPage() {
  const d = useLoaderData<typeof clientLoader>();
  const tab = d.tab as Tab;
  const href = (t: Tab) => (t === 'projects' ? '/library' : `/library?tab=${t}`);
  return (
    <main className="lf-page">
      <h1 className="lf-title" style={{ marginBottom: 16 }}>Library</h1>
      <nav className="lf-tabnav lf-row lf-scroll-x" aria-label="Library">
        {TABS.map(([t, l]) => <LinkButton key={t} href={href(t)} variant={tab === t ? 'soft' : 'ghost'} aria-current={tab === t ? 'page' : undefined}>{l}</LinkButton>)}
      </nav>
      {d.tab === 'projects' && <SavedProjects projects={d.projects} />}
      {d.tab === 'posts' && <SavedPosts posts={d.posts} userId={d.userId} />}
      {d.tab === 'parts' && <MyParts inv={d.inv} build={d.build} colors={d.colors} />}
      {d.tab === 'wanted' && <Wanted lists={d.lists} />}
    </main>
  );
}

function SavedProjects({ projects }: { projects: ProjectCardData[] }) {
  return projects.length ? <div className="lf-grid">{projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
    : <EmptyState icon={<Bookmark size={20} />} title="Nothing saved yet" description="Tap the bookmark on any project to keep it here." actions={<LinkButton href="/explore?view=gallery" variant="primary">Browse the gallery</LinkButton>} />;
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
