import { Box, ChevronRight, MessageCircle } from 'lucide-react';
import Link from '@/components/Link';
import { Tag } from '@/ui';
import { compact, plural, profileHref, timeAgo, type FeedPostData } from '@api/lib/view';
import { CreatorAvatar } from './CreatorChip';
import { PostMenu } from './PostMenu';
import { LinkButton } from './LinkButton';
import { ShareButton } from './ShareButton';
import { LikeButton, SaveButton } from './SocialButtons';

export const KIND_LABEL = { progress: 'Progress', showcase: 'Showcase', general: 'General' } as const;

export function PostCard({ p, viewerId }: { p: FeedPostData; viewerId: string | null }) {
  // 사진이 없고 3D가 붙어 있으면 프로젝트 표지를 대신 보여 준다
  const first = p.media[0] ?? (p.has3d ? p.project?.cover ?? undefined : undefined);
  const href = `/posts/${p.id}`;
  return (
    <article className="lf-post">
      <div className="lf-post__head">
        <Link href={profileHref(p.author)}><CreatorAvatar c={p.author} size="md" /></Link>
        <div className="lf-post__by">
          <Link href={profileHref(p.author)}><b>{p.author.displayName}</b></Link>
          <span className="lf-caption">{p.author.handle ? `@${p.author.handle} · ` : ''}{timeAgo(p.createdAt)}</span>
          <Tag color="neutral">{KIND_LABEL[p.kind]}</Tag>
        </div>
        <PostMenu postId={p.id} mine={viewerId === p.author.id} />
      </div>
      {p.body && <Link href={href} className="lf-post__body">{p.body}</Link>}
      {first && (
        <div className="lf-thumb lf-post__media">
          <Link href={p.media[0] ? href : `${href}?mode=3d`} aria-label="Open post"><img src={first.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></Link>
          {p.media.length > 1 && <span className="lf-pill" style={{ top: 12, right: 12 }}>1 / {p.media.length}</span>}
          {p.has3d && <Link href={`${href}?mode=3d`} className="lf-view3d"><span className="lf-pill" style={{ position: 'static', height: 32, padding: '0 12px', fontSize: 14 }}><Box size={16} />View in 3D</span></Link>}
          {first.credit && <span className="lf-credit">{first.credit}</span>}
        </div>
      )}
      {p.project && (
        <Link href={`/projects/${p.project.id}`} className="lf-post__project">
          {p.project.cover && <img src={p.project.cover.url} alt="" />}
          <div className="lf-grow"><div style={{ fontWeight: 500 }}>{p.project.title}</div><div className="lf-caption">{p.project.kind === 'buildable' ? 'Buildable' : 'Showcase'} · View project</div></div>
          <ChevronRight size={16} className="lf-muted" />
        </Link>
      )}
      <div className="lf-post__actions">
        <LikeButton postId={p.id} liked={p.liked} count={p.likes} />
        <LinkButton href={`${href}#comments`} variant="ghost" size="sm" icon={<MessageCircle size={16} />} aria-label={plural(p.comments, 'comment')}>{compact(p.comments)}</LinkButton>
        <ShareButton path={href} />
        <span className="lf-grow" />
        <SaveButton kind="post" id={p.id} saved={p.saved} />
      </div>
      {p.topComment && <p className="lf-post__comment"><b>{p.topComment.author}</b>{p.topComment.body}</p>}
      {p.comments > 1 && <Link href={`${href}#comments`} className="lf-caption">View all {p.comments} comments</Link>}
    </article>
  );
}
