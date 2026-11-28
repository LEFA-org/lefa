import { Bookmark } from 'lucide-react';
import type { Metadata } from 'next';
import { LinkButton } from '@/components/LinkButton';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { requireViewer } from '@/lib/auth';
import { savedPosts } from '@/lib/queries/posts';
import { galleryProjects } from '@/lib/queries/projects';
import { EmptyState } from '@/ui';

export const metadata: Metadata = { title: 'Library' };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requireViewer('/library');
  const tab = (await searchParams).tab === 'posts' ? 'posts' : 'projects';
  const [projects, posts] = await Promise.all([galleryProjects(viewer.id, { savedBy: viewer.id }, 100), savedPosts(viewer.id)]);
  return (
    <main className="lf-page">
      <h1 className="lf-title" style={{ marginBottom: 16 }}>Library</h1>
      <nav className="lf-tabnav lf-row" aria-label="Saved">
        <LinkButton href="/library" variant={tab === 'projects' ? 'soft' : 'ghost'} aria-current={tab === 'projects' ? 'page' : undefined}>Projects <span className="lf-muted">{projects.total}</span></LinkButton>
        <LinkButton href="/library?tab=posts" variant={tab === 'posts' ? 'soft' : 'ghost'} aria-current={tab === 'posts' ? 'page' : undefined}>Posts <span className="lf-muted">{posts.length}</span></LinkButton>
      </nav>
      {tab === 'projects' && (projects.items.length ? <div className="lf-grid">{projects.items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        : <EmptyState icon={<Bookmark size={20} />} title="Nothing saved yet" description="Tap the bookmark on any project to keep it here." actions={<LinkButton href="/explore?view=gallery" variant="primary">Browse the gallery</LinkButton>} />)}
      {tab === 'posts' && (posts.length ? <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={viewer.id} />)}</div>
        : <EmptyState icon={<Bookmark size={20} />} title="No saved posts" description="Save posts to read them later." />)}
    </main>
  );
}
