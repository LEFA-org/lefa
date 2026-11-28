import { Box, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { BackButton } from '@/components/BackButton';
import { Comments } from '@/components/Comments';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { MediaCarousel } from '@/components/MediaCarousel';
import { ModelStage } from '@/components/ModelStage';
import { KIND_LABEL } from '@/components/PostCard';
import { PostMenu } from '@/components/PostMenu';
import { ShareButton } from '@/components/ShareButton';
import { FollowButton, LikeButton, SaveButton } from '@/components/SocialButtons';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { Tag } from '@/ui';
import { plural, profileHref, timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/post';

export const loader = apiLoader<typeof load>('post');
type Data = Awaited<ReturnType<typeof load>>;

export const meta = ({ loaderData: d }: { loaderData?: Data }) => {
  if (!d) return title('Post');
  const p = d.p;
  const t = p.project ? `${p.project.title} by ${p.author.displayName}` : `Post by ${p.author.displayName}`;
  return [...title(t, { description: p.body.slice(0, 160), image: p.media[0]?.url }), { property: 'og:title', content: t }, { property: 'og:description', content: p.body.slice(0, 160) }];
};

export default function PostPage() {
  const { p, comments, pins, access, mode, signedIn, mine, pin, pose } = useLoaderData<typeof loader>();
  const base = `/posts/${p.id}`;
  return (
    <main className="lf-page lf-detail">
      <div className="lf-detail__top">
        <BackButton fallback="/explore" />
        {p.has3d && p.media.length > 0 && (
          <nav className="lf-tabs" aria-label="View">
            <LinkButton href={base} variant={mode === 'photos' ? 'soft' : 'ghost'} icon={<ImageIcon size={16} />} aria-current={mode === 'photos' ? 'page' : undefined}>Photos</LinkButton>
            <LinkButton href={`${base}?mode=3d`} variant={mode === '3d' ? 'soft' : 'ghost'} icon={<Box size={16} />} aria-current={mode === '3d' ? 'page' : undefined}>3D model</LinkButton>
          </nav>
        )}
      </div>
      <div className="lf-detail__grid">
        <div className="lf-detail__stage">
          {mode === '3d' && p.revision
            ? <ModelStage revisionId={p.revision.id} target={{ kind: 'post', id: p.id }} pins={pins} pin={pin ? Number(pin) : undefined} signedIn={signedIn}
                canAnnotate={!!access?.canComment3d && signedIn} outdated={!p.revision.isCurrent && p.project ? { latestHref: `/projects/${p.project.id}?tab=3d` } : null} initialPose={pose} />
            : p.media.length > 0 ? <MediaCarousel media={p.media} alt={p.project?.title ?? 'Post photo'} />
            : <div className="lf-detail__text">{p.body}</div>}
        </div>
        <aside className="lf-detail__side">
          <div className="lf-row" style={{ gap: 12 }}>
            <Link href={profileHref(p.author)}><CreatorAvatar c={p.author} size="md" /></Link>
            <div className="lf-grow" style={{ minWidth: 0 }}>
              <Link href={profileHref(p.author)} style={{ fontWeight: 500 }}>{p.author.displayName}</Link>
              <div className="lf-caption">{p.author.handle && `@${p.author.handle} · `}{timeAgo(p.createdAt)}{p.editedAt && ' · edited'}</div>
            </div>
            {!mine && <FollowButton userId={p.author.id} following={p.authorFollowed} />}
            <PostMenu postId={p.id} mine={mine} />
          </div>
          <div className="lf-row"><Tag color="neutral">{KIND_LABEL[p.kind]}</Tag>{p.revision && <Tag color={p.revision.isCurrent ? 'info' : 'neutral'}>v{p.revision.number}{p.revision.isCurrent ? '' : ' · older version'}</Tag>}</div>
          {(p.media.length > 0 || mode === '3d') && <p className="lf-detail__body">{p.body}</p>}
          {p.project && (
            <Link href={`/projects/${p.project.id}`} className="lf-post__project lf-panel" style={{ padding: 12 }}>
              {p.project.cover && <img src={p.project.cover.url} alt="" />}
              <div className="lf-grow"><div style={{ fontWeight: 500 }}>{p.project.title}</div><div className="lf-caption">{p.project.kind === 'buildable' ? 'Buildable' : 'Showcase'}{p.project.partCount ? ` · ${plural(p.project.partCount, 'part')}` : ''}</div></div>
              <ChevronRight size={16} className="lf-muted" />
            </Link>
          )}
          <div className="lf-post__actions">
            <LikeButton postId={p.id} liked={p.liked} count={p.likes} />
            <ShareButton path={base} />
            <span className="lf-grow" />
            <SaveButton kind="post" id={p.id} saved={p.saved} />
          </div>
          <Comments threads={comments} target={{ kind: 'post', id: p.id }} signedIn={signedIn} pinBase={p.has3d ? `${base}?mode=3d&pin=` : undefined} />
        </aside>
      </div>
    </main>
  );
}
