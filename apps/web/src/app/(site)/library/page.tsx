import { Bookmark, Boxes, ListChecks } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LinkButton } from '@/components/LinkButton';
import { AddPart, ImportParts, InventoryTable } from '@/components/parts/PartsClient';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { requireViewer } from '@/lib/auth';
import { catalog } from '@/lib/parts/catalog';
import { LDRAW_TO_BRICKLINK } from '@/lib/parts/colors';
import { canBuild, myParts, wantedListsOf } from '@/lib/queries/parts';
import { savedPosts } from '@/lib/queries/posts';
import { galleryProjects } from '@/lib/queries/projects';
import { plural, timeAgo } from '@/lib/view';
import { Alert, EmptyState, Progress } from '@/ui';

export const metadata: Metadata = { title: 'Library' };
const TABS = [['projects', 'Projects'], ['posts', 'Posts'], ['parts', 'My parts'], ['wanted', 'Wanted lists']] as const;
type Tab = (typeof TABS)[number][0];

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requireViewer('/library');
  const sp = await searchParams;
  const tab = (TABS.find(([t]) => t === sp.tab)?.[0] ?? 'projects') as Tab;
  const href = (t: Tab) => (t === 'projects' ? '/library' : `/library?tab=${t}`);
  return (
    <main className="lf-page">
      <h1 className="lf-title" style={{ marginBottom: 16 }}>Library</h1>
      <nav className="lf-tabnav lf-row lf-scroll-x" aria-label="Library">
        {TABS.map(([t, l]) => <LinkButton key={t} href={href(t)} variant={tab === t ? 'soft' : 'ghost'} aria-current={tab === t ? 'page' : undefined}>{l}</LinkButton>)}
      </nav>
      {tab === 'projects' && <SavedProjects userId={viewer.id} />}
      {tab === 'posts' && <SavedPosts userId={viewer.id} />}
      {tab === 'parts' && <MyParts userId={viewer.id} />}
      {tab === 'wanted' && <Wanted userId={viewer.id} />}
    </main>
  );
}

async function SavedProjects({ userId }: { userId: string }) {
  const projects = await galleryProjects(userId, { savedBy: userId }, 100);
  return projects.items.length ? <div className="lf-grid">{projects.items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
    : <EmptyState icon={<Bookmark size={20} />} title="Nothing saved yet" description="Tap the bookmark on any project to keep it here." actions={<LinkButton href="/explore?view=gallery" variant="primary">Browse the gallery</LinkButton>} />;
}

async function SavedPosts({ userId }: { userId: string }) {
  const posts = await savedPosts(userId);
  return posts.length ? <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={userId} />)}</div>
    : <EmptyState icon={<Bookmark size={20} />} title="No saved posts" description="Save posts to read them later." />;
}

async function MyParts({ userId }: { userId: string }) {
  const [inv, build, cat] = await Promise.all([myParts(userId), canBuild(userId), catalog()]);
  const common = new Set(Object.keys(LDRAW_TO_BRICKLINK).map(Number));
  const colors = Object.entries(cat.colors).map(([code, [name]]) => ({ code: Number(code), name })).filter((c) => c.code !== 16 && c.code !== 24)
    .sort((a, b) => Number(common.has(b.code)) - Number(common.has(a.code)) || a.name.localeCompare(b.name));
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      {inv.checks > 0 && <Alert tone="warning" title={`${plural(inv.checks, 'line needs', 'lines need')} a check`}>We couldn’t match them to one part for sure. Until you confirm them, they don’t count toward “Build this”.</Alert>}
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 2 }}><h2 className="lf-h2">{plural(inv.pieces, 'piece')} · {plural(inv.kinds, 'kind')}</h2><p className="lf-caption">Parts you own. Build this on any project compares its parts list with these.</p></div>
        <div className="lf-row" style={{ gap: 8 }}><AddPart colors={colors} /><ImportParts /></div>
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

async function Wanted({ userId }: { userId: string }) {
  const lists = await wantedListsOf(userId);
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
