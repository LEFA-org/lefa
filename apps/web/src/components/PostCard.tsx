import { Box, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import Link from '@/components/Link';
import { Tag } from '@/ui';
import { compact, profileHref, type FeedPostData } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { CreatorAvatar } from './CreatorChip';
import { PostMenu } from './PostMenu';
import { LinkButton } from './LinkButton';
import { ShareButton } from './ShareButton';
import { LikeButton, SaveButton } from './SocialButtons';
import { OriginLine } from '@/components/OriginLine';
import { FORM_LABEL, MADE_LABEL, SceneTeaser } from './ExploreHome';
import type { WorkMeta } from '@api/lib/explore-home';

export const KIND_LABEL = { progress: 'Progress', showcase: 'Showcase', general: 'General' } as const;

/** work를 주면 탐색 첫 화면의 모양 (E01): 작가 밑에 제작 방식 · 감상 방식, 사진 아래 작품 제목, 다음 장면 */
export function PostCard({ p, viewerId, work }: { p: FeedPostData; viewerId: string | null; work?: WorkMeta | null }) {
  // 사진이 없고 3D가 붙어 있으면 프로젝트 표지를 대신 보여 준다
  const first = p.media[0] ?? (p.has3d ? p.project?.cover ?? undefined : undefined);
  const href = `/posts/${p.id}`; const t = useT();
  return (
    <article className="lf-post">
      <div className="lf-post__head">
        <Link href={profileHref(p.author)}><CreatorAvatar c={p.author} size="md" /></Link>
        {work !== undefined ? (
          <div className="lf-ex-meta">
            <Link href={profileHref(p.author)}><b>{p.author.displayName}</b></Link>
            <span className="lf-caption">{[t.ago(p.createdAt), work?.made && t(MADE_LABEL[work.made]!), ...(work?.forms ?? []).map((f) => t(FORM_LABEL[f]))].filter(Boolean).join(' · ')}</span>
            <OriginLine origin={p.origin} />
          </div>
        ) : (
          <div className="lf-post__by">
            <Link href={profileHref(p.author)}><b>{p.author.displayName}</b></Link>
            <span className="lf-caption">{p.author.handle ? `@${p.author.handle} · ` : ''}{t.ago(p.createdAt)}</span>
            <Tag color="neutral">{t(KIND_LABEL[p.kind])}</Tag>
            <OriginLine origin={p.origin} />
          </div>
        )}
        <PostMenu postId={p.id} mine={viewerId === p.author.id} author={p.author} />
      </div>
      {work === undefined && p.body && <Link href={href} className="lf-post__body">{p.body}</Link>}
      {first && <FeedMedia p={p} first={first} href={href} />}
      {work !== undefined && p.project && <Link href={`/projects/${p.project.id}`} className="lf-ex-title">{p.project.title}</Link>}
      {work !== undefined && p.body && <Link href={href} className="lf-post__body">{p.body}</Link>}
      {work?.scene && <SceneTeaser scene={work.scene} />}
      {work === undefined && p.project && (
        <Link href={`/projects/${p.project.id}`} className="lf-post__project">
          {p.project.cover && <img src={p.project.cover.url} alt="" />}
          <div className="lf-grow"><div style={{ fontWeight: 500 }}>{p.project.title}</div><div className="lf-caption">{t(p.project.kind === 'buildable' ? 'Buildable' : 'Showcase')} · {t('View work')}</div></div>
          <ChevronRight size={16} className="lf-muted" />
        </Link>
      )}
      <div className="lf-post__actions">
        <LikeButton postId={p.id} liked={p.liked} count={p.likes} />
        <LinkButton href={`${href}#comments`} variant="ghost" size="sm" icon={<MessageCircle size={16} />} aria-label={t.plural(p.comments, 'comment')}>{compact(p.comments)}</LinkButton>
        <ShareButton path={href} />
        <span className="lf-grow" />
        <SaveButton kind="post" id={p.id} saved={p.saved} />
      </div>
      {work === undefined && p.topComment && <p className="lf-post__comment"><b>{p.topComment.author}</b>{p.topComment.body}</p>}
      {work === undefined && p.comments > 1 && <Link href={`${href}#comments`} className="lf-caption">{t('View all {n} comments', { n: p.comments })}</Link>}
    </article>
  );
}

/** 피드 카드의 사진: 여러 장이면 넘겨 본다 (번호 · 화살표 · 점) */
function FeedMedia({ p, first, href }: { p: FeedPostData; first: NonNullable<FeedPostData['media'][number]>; href: string }) {
  const [i, setI] = useState(0); const t = useT();
  const n = p.media.length;
  const cur = n ? p.media[Math.min(i, n - 1)]! : first;
  const step = (d: number) => (e: React.MouseEvent) => { e.preventDefault(); setI((x) => (x + d + n) % n); };
  return (
    <div className="lf-thumb lf-post__media">
      <Link href={href} aria-label={t('Open post')}><img src={cur.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></Link>
      {n > 1 && <>
        <span className="lf-pill" style={{ top: 12, right: 12 }}>{i + 1} / {n}</span>
        {i > 0 && <button type="button" className="lf-carousel__arrow" data-side="prev" aria-label={t('Previous photo')} onClick={step(-1)}><ChevronLeft size={16} /></button>}
        {i < n - 1 && <button type="button" className="lf-carousel__arrow" data-side="next" aria-label={t('Next photo')} onClick={step(1)}><ChevronRight size={16} /></button>}
        <span className="lf-carousel__dots" aria-hidden>{p.media.map((m, k) => <span key={m.id} data-on={k === i || undefined} />)}</span>
      </>}
      {p.has3d && <Link href={`${href}?mode=3d`} className="lf-view3d"><span className="lf-pill" style={{ position: 'static', height: 32, padding: '0 12px', fontSize: 14 }}><Box size={16} />{t('View in 3D')}</span></Link>}
      {cur.credit && <span className="lf-credit">{cur.credit}</span>}
    </div>
  );
}
