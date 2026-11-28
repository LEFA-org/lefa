import { Link2, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { ShareButton } from '@/components/ShareButton';
import { FollowButton } from '@/components/SocialButtons';
import { getViewer } from '@/lib/auth';
import { profileByHandle } from '@/lib/queries/creators';
import { postsByAuthor } from '@/lib/queries/posts';
import { galleryProjects } from '@/lib/queries/projects';
import { profileHref } from '@/lib/view';
import { EmptyState } from '@/ui';

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<{ tab?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await profileByHandle(null, decodeURIComponent((await params).handle));
  return p ? { title: `${p.displayName}${p.handle ? ` (@${p.handle})` : ''}`, description: p.bio.slice(0, 160) } : { title: 'Profile' };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const handle = decodeURIComponent((await params).handle); const sp = await searchParams;
  const viewer = await getViewer();
  const p = await profileByHandle(viewer?.id ?? null, handle);
  if (!p) notFound();
  const tab = sp.tab === 'posts' ? 'posts' : 'projects';
  const base = profileHref(p);
  const [projects, posts] = await Promise.all([
    tab === 'projects' ? galleryProjects(viewer?.id ?? null, { ownerId: p.id, sort: 'recent' }, 60) : null,
    tab === 'posts' ? postsByAuthor(viewer?.id ?? null, p.id) : null,
  ]);
  return (
    <main className="lf-page">
      <div className="lf-profile-cover">{p.cover && <img src={p.cover.url} alt="" />}</div>
      <header className="lf-profile-head">
        <div className="lf-profile-head__top">
          <CreatorAvatar c={p} size="xl" />
          <div className="lf-row">
            {p.isMe ? <LinkButton href="/settings/profile">Edit profile</LinkButton> : <FollowButton userId={p.id} following={p.following} size="md" primary />}
            <ShareButton path={base} />
          </div>
        </div>
        <div className="lf-stack" style={{ gap: 6, minWidth: 0 }}>
          <h1 className="lf-title">{p.displayName}</h1>
          {p.handle && <div className="lf-caption">@{p.handle}</div>}
          {p.bio && <p style={{ fontSize: 14, lineHeight: '20px', maxWidth: 640, margin: '4px 0 0' }}>{p.bio}</p>}
          {(p.location || p.links.length > 0) && <div className="lf-row lf-row--wrap lf-caption" style={{ gap: 14 }}>
            {p.location && <span className="lf-row" style={{ gap: 4 }}><MapPin size={14} />{p.location}</span>}
            {p.links.map((l) => <a key={l} href={/^https?:/.test(l) ? l : `https://${l}`} rel="noopener nofollow ugc" target="_blank" className="lf-row" style={{ gap: 4 }}><Link2 size={14} />{l}</a>)}
          </div>}
          <div className="lf-row lf-row--wrap" style={{ gap: 16, fontSize: 14, marginTop: 4 }}>
            <Stat n={p.projects} word="project" />
            <Stat n={p.followers} word="follower" />
            <span><b style={{ fontWeight: 500 }}>{p.followingCount.toLocaleString('en')}</b> <span className="lf-muted">following</span></span>
          </div>
        </div>
      </header>
      <nav className="lf-tabnav lf-row" aria-label="Profile sections">
        <LinkButton href={base} variant={tab === 'projects' ? 'soft' : 'ghost'} aria-current={tab === 'projects' ? 'page' : undefined}>Projects</LinkButton>
        <LinkButton href={`${base}?tab=posts`} variant={tab === 'posts' ? 'soft' : 'ghost'} aria-current={tab === 'posts' ? 'page' : undefined}>Posts</LinkButton>
      </nav>
      {projects && (projects.items.length ? <div className="lf-grid">{projects.items.map((x) => <ProjectCard key={x.id} p={x} showStatus={p.isMe} />)}</div>
        : <EmptyState title={p.isMe ? 'Share your first build' : 'No projects yet'} description={p.isMe ? 'Projects collect photos, a 3D model and build steps in one place.' : undefined} actions={p.isMe ? <LinkButton href="/studio/projects/new" variant="primary">New project</LinkButton> : undefined} />)}
      {posts && (posts.length ? <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((x) => <PostCard key={x.id} p={x} viewerId={viewer?.id ?? null} />)}</div> : <EmptyState title="No posts yet" />)}
    </main>
  );
}

function Stat({ n, word }: { n: number; word: string }) {
  return <span><b style={{ fontWeight: 500 }}>{n.toLocaleString('en')}</b> <span className="lf-muted">{n === 1 ? word : `${word}s`}</span></span>;
}
