import { ArrowLeft, ArrowRight, Box, ChevronLeft, ChevronRight, Expand, MapPin, MessageCircle, MessagesSquare, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { BackButton } from '@/components/BackButton';
import { HiddenBanner } from '@/components/Moderation';
import { Comments } from '@/components/Comments';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { ModelStage, type StageApi } from '@/components/ModelStage';
import { KIND_LABEL } from '@/components/PostCard';
import { PostMenu } from '@/components/PostMenu';
import { ShareButton } from '@/components/ShareButton';
import { FollowButton, LikeButton, SaveButton } from '@/components/SocialButtons';
import { addComment } from '@/actions/comments';
import { useLoginPrompt } from '@/components/LoginPrompt';
import { apiLoader } from '@/lib/api.server';
import { originOf, share, title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Button, IconButton, Tag, Textarea, useToast } from '@/ui';
import { compact, profileHref, type MediaRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/post';
import { OriginLine } from '@/components/OriginLine';

export const loader = apiLoader<typeof load>('post');
type Data = Awaited<ReturnType<typeof load>>;

// 공유 카드: 작품에 단 글이면 그 작품의 카드, 아니면 첫 사진, 없으면 기본 카드
export const meta = ({ loaderData: d, matches }: { loaderData?: Data; matches: Parameters<typeof originOf>[0] }) => {
  if (!d) return title('Post');
  const p = d.p;
  const t = p.project ? `${p.project.title} by ${p.author.displayName}` : `Post by ${p.author.displayName}`;
  const photo = p.media.find((m) => m.kind === 'image')?.url;
  return [...title(t, { description: p.body.slice(0, 160) }),
    ...share({ origin: originOf(matches), path: `/posts/${p.id}`, title: t, description: p.body.slice(0, 160), type: 'article', image: p.project ? `/og/projects/${p.project.id}.png` : photo }),
    ...(d.indexable ? [] : [{ name: 'robots', content: 'noindex' }])]; // 누구에게나 공개된 글만 색인 (S1)
};

export default function PostPage() {
  const d = useLoaderData<typeof loader>();
  return d.mode === '3d' && d.p.revision ? <Focus d={d} /> : <Article d={d} />;
}

// ── 글 (P01 · M03): 한 단 글 + 오른쪽 작가 · 프로젝트 · 더 보기
function Article({ d }: { d: Data }) {
  const { p, comments, signedIn, mine, tags, author, more, steps, resolverId } = d; const t = useT();
  const base = `/posts/${p.id}`;
  const count = comments.reduce((n, th) => n + 1 + th.replies.length, 0);
  const can3d = p.has3d && !!d.access?.canView;
  const attachHref = can3d ? `${base}?mode=3d&attach=1` : undefined;
  return (
    <main className="lf-page lf-postpage">
      {d.hidden && <HiddenBanner kind="post" id={p.id} hidden={d.hidden} />}
      <header className="lf-mtitle">
        <BackButton fallback="/explore" />
        <b>{t.ctx('Post', 'noun')}</b>
        <span className="lf-grow" />
        <ShareButton path={base} target={{ kind: 'post', id: p.id }} />
        <PostMenu postId={p.id} mine={mine} author={p.author} />
      </header>
      <div className="lf-postpage__grid">
        <article className="lf-postpage__article">
          <BackLink />
          <div className="lf-row lf-postpage__author">
            <Link href={profileHref(p.author)}><CreatorAvatar c={p.author} size="md" /></Link>
            <div className="lf-grow" style={{ minWidth: 0 }}>
              <div className="lf-row" style={{ gap: 8 }}><Link href={profileHref(p.author)} style={{ fontWeight: 500 }}>{p.author.displayName}</Link><Tag color="neutral">{t(KIND_LABEL[p.kind])}</Tag>{p.revision && <Tag color={p.revision.isCurrent ? 'info' : 'neutral'}>{p.revision.isCurrent ? `v${p.revision.number}` : t('v{n} · older version', { n: p.revision.number })}</Tag>}</div>
              <div className="lf-caption">{t.date(p.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })} · {t.ago(p.createdAt)}{p.editedAt ? ` · ${t('Edited')}` : ''}</div>
              <OriginLine origin={p.origin} />
            </div>
            {!mine && <span className="lf-show-mobile"><FollowButton userId={p.author.id} following={p.authorFollowed} /></span>}
          </div>
          {can3d && p.media.length > 0 && (
            <nav className="lf-seg lf-postpage__view" aria-label={t('View')}>
              <Link href={base} aria-current="page">{t('Images')} · {p.media.length}</Link>
              <Link href={`${base}?mode=3d`}>{t('3D model')}</Link>
            </nav>
          )}
          {p.media.length > 0 && <PostGallery media={p.media} alt={p.project?.title ?? t('Post photo')} view3d={can3d ? `${base}?mode=3d` : null} />}
          {can3d && p.media.length === 0 && <Link href={`${base}?mode=3d`} className="lf-postpage__3dcta"><Box size={18} />{t('Open the 3D model')}</Link>}
          <div className="lf-row lf-postpage__mstats">
            <LikeButton postId={p.id} liked={p.liked} count={p.likes} />
            <a href="#comments" className="lf-postpage__ccount" aria-label={t.plural(count, 'comment')}><MessageCircle size={16} />{compact(count)}</a>
            <span className="lf-grow" />
            <SaveButton kind="post" id={p.id} saved={p.saved} />
          </div>
          <div className="lf-postpage__body">{p.body}</div>
          {tags.length > 0 && <div className="lf-tagwrap">{tags.map((tag) => <Link key={tag} href={`/search?q=${encodeURIComponent(tag)}&tab=projects`} className="ult-chip">#{tag}</Link>)}</div>}
          <div className="lf-post__actions lf-postpage__actions">
            <LikeButton postId={p.id} liked={p.liked} count={p.likes} />
            <a href="#comments" className="ult-button" data-variant="ghost" data-size="sm" aria-label={t.plural(count, 'comment')}><span className="ult-button__icon" aria-hidden><MessageCircle size={16} /></span><span className="ult-button__label">{compact(count)}</span></a>
            <ShareButton path={base} target={{ kind: 'post', id: p.id }} />
            <span className="lf-grow" />
            <SaveButton kind="post" id={p.id} saved={p.saved} />
            <PostMenu postId={p.id} mine={mine} author={p.author} />
          </div>
          {can3d && p.project && (
            <p className="lf-caption lf-postpage__where"><Box size={12} aria-hidden />{' '}
              {d.modelPins
                ? t('{n} 3D comments on this model live on the work “{title}”.', { n: d.modelPins, title: p.project.title })
                : t('3D comments on this model go on the work “{title}”.', { title: p.project.title })}{' '}
              <Link href={`${base}?mode=3d`} className="lf-link">{t('Open in 3D')}</Link></p>
          )}
          <Comments threads={comments} target={{ kind: 'post', id: p.id }} signedIn={signedIn} title={t('Comments on this post')}
            authorId={p.author.id} resolverId={resolverId} attachHref={attachHref} />
        </article>
        <aside className="lf-postpage__side">
          <section className="lf-panel lf-stack lf-authorcard" aria-label={t('Author')}>
            <div className="lf-row" style={{ gap: 12 }}>
              <Link href={profileHref(p.author)}><CreatorAvatar c={p.author} size="md" /></Link>
              <div className="lf-grow" style={{ minWidth: 0 }}>
                <Link href={profileHref(p.author)} style={{ fontWeight: 500 }}>{p.author.displayName}</Link>
                {author && <div className="lf-caption">{[author.topCategory && t(author.topCategory), t.plural(author.followers, 'follower'), t.plural(author.projects, 'work')].filter(Boolean).join(' · ')}</div>}
              </div>
            </div>
            {author?.bio && <p className="lf-caption lf-authorcard__bio">{author.bio}</p>}
            {!mine && <FollowButton userId={p.author.id} following={p.authorFollowed} size="md" primary full />}
          </section>
          {p.project && (
            <section className="lf-panel lf-stack lf-linked" aria-label={t.ctx('Linked work', 'post')}>
              <span className="lf-caption">{t.ctx('Linked work', 'post')}</span>
              {p.project.cover && <Link href={`/projects/${p.project.id}`} className="lf-linked__cover"><img src={p.project.cover.url} alt="" /></Link>}
              <b>{p.project.title}</b>
              <div className="lf-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <Tag color={p.project.kind === 'buildable' ? 'success' : 'neutral'} dot>{t(p.project.kind === 'buildable' ? 'Buildable' : 'Showcase')}</Tag>
                <span className="lf-caption">{[p.project.partCount ? t.plural(p.project.partCount, 'piece') : null, steps ? t.plural(steps, 'step') : null].filter(Boolean).join(' · ')}</span>
              </div>
              <Link href={`/projects/${p.project.id}`} className="ult-button" data-variant="secondary" data-size="md" data-full><span className="ult-button__label">{t('View work')}</span><span className="ult-button__icon" aria-hidden><ArrowRight size={16} /></span></Link>
            </section>
          )}
          {more.length > 0 && (
            <section className="lf-panel lf-stack" aria-label={t('More from {name}', { name: p.author.displayName })}>
              <b style={{ fontSize: 14, fontWeight: 500 }}>{t('More from {name}', { name: p.author.displayName })}</b>
              {more.map((m) => (
                <Link key={m.id} href={`/projects/${m.id}`} className="lf-row lf-morefrom">
                  {m.cover ? <img src={m.cover.url} alt="" /> : <span className="lf-morefrom__ph"><Box size={16} /></span>}
                  <div style={{ minWidth: 0 }}><div className="lf-clamp1" style={{ fontSize: 14, fontWeight: 500 }}>{m.title}</div><div className="lf-caption">{t(m.status === 'draft' ? 'WIP' : m.kind === 'buildable' ? 'Buildable' : 'Showcase')} · {t('{time} ago', { time: t.ago(m.updatedAt) })}</div></div>
                </Link>
              ))}
            </section>
          )}
        </aside>
      </div>
      <MobileComposer postId={p.id} signedIn={signedIn} attachHref={attachHref} />
    </main>
  );
}

function BackLink() {
  const router = useRouter(); const t = useT();
  const back = () => { if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) router.back(); else router.push('/explore'); };
  return <button type="button" className="lf-textbtn lf-row lf-backlink" onClick={back}><ArrowLeft size={14} />{t('Back to feed')}</button>;
}

// 사진: 큰 사진 + 1/4 · 확대 · View in 3D + 썸네일 줄 (모바일은 점)
function PostGallery({ media, alt, view3d }: { media: MediaRef[]; alt: string; view3d: string | null }) {
  const [i, setI] = useState(0); const [zoom, setZoom] = useState(false); const t = useT();
  const m = media[i]!;
  useEffect(() => {
    if (!zoom) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(false); if (e.key === 'ArrowRight') setI((x) => Math.min(media.length - 1, x + 1)); if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [zoom, media.length]);
  const show = (x: MediaRef, cls?: string) => x.kind === 'video' ? <video src={x.url} poster={x.poster ?? undefined} controls playsInline preload="metadata" className={cls} /> : <img src={x.url} alt={alt} className={cls} />;
  return (
    <div className="lf-pgal">
      <div className="lf-pgal__main" style={m.width && m.height ? { aspectRatio: `${m.width} / ${m.height}` } : undefined}>
        {show(m)}
        {media.length > 1 && <span className="lf-pgal__count">{i + 1} / {media.length}</span>}
        <button type="button" className="lf-overlay-btn lf-pgal__zoom" aria-label={t('View full size')} onClick={() => setZoom(true)}><Expand size={16} /></button>
        {view3d && <Link href={view3d} className="lf-pgal__3d"><Box size={16} />{t('View in 3D')}</Link>}
        {i > 0 && <button type="button" className="lf-overlay-btn lf-pgal__prev" aria-label={t('Previous photo')} onClick={() => setI(i - 1)}><ChevronLeft size={18} /></button>}
        {i < media.length - 1 && <button type="button" className="lf-overlay-btn lf-pgal__next" aria-label={t('Next photo')} onClick={() => setI(i + 1)}><ChevronRight size={18} /></button>}
        {media.length > 1 && <div className="lf-pgal__dots" aria-hidden>{media.map((x, k) => <i key={x.id} data-on={k === i || undefined} />)}</div>}
        {m.credit && <span className="lf-pgal__credit">{m.credit}</span>}
      </div>
      {media.length > 1 && (
        <div className="lf-pgal__thumbs" role="tablist" aria-label={t('Photos')}>
          {media.map((x, k) => <button key={x.id} type="button" role="tab" aria-selected={k === i} aria-label={t('Photo {n}', { n: k + 1 })} onClick={() => setI(k)}>{x.kind === 'video' ? <video src={x.url} muted /> : <img src={x.url} alt="" />}</button>)}
        </div>
      )}
      {zoom && (
        <div className="lf-lightbox" role="dialog" aria-modal="true" aria-label={t('Photo')} onClick={() => setZoom(false)}>
          <div onClick={(e) => e.stopPropagation()} className="lf-lightbox__img">{show(m)}</div>
          <IconButton className="lf-lightbox__close" icon={<X size={18} />} aria-label={t('Close')} onClick={() => setZoom(false)} />
          {media.length > 1 && <span className="lf-lightbox__count">{i + 1} / {media.length}</span>}
        </div>
      )}
    </div>
  );
}

// 모바일: 화면 아래 붙은 댓글 칸 (핀 아이콘 → 3D 댓글)
function MobileComposer({ postId, signedIn, attachHref }: { postId: string; signedIn: boolean; attachHref?: string }) {
  const [body, setBody] = useState(''); const [pending, setPending] = useState(false);
  const prompt = useLoginPrompt(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const send = async () => {
    if (!signedIn) { prompt('comment'); return; }
    setPending(true); const r = await addComment('post', postId, body); setPending(false);
    if (!r.ok) { if (r.needLogin) prompt('comment'); else toast({ title: r.error ?? t('Could not post'), tone: 'danger' }); return; }
    setBody(''); router.refresh();
  };
  return (
    <div className="lf-mcomposer">
      {attachHref ? <Link href={attachHref} className="lf-mcomposer__pin" aria-label={t('Attach to 3D')}><MapPin size={20} /></Link> : <span className="lf-mcomposer__pin" aria-hidden><MapPin size={20} /></span>}
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={1} placeholder={t('Add a comment...')} aria-label={t('Add a comment (mobile)')} onFocus={() => !signedIn && prompt('comment')} />
      <Button variant="secondary" size="sm" disabled={!body.trim()} loading={pending} onClick={send}>{t.ctx('Post', 'verb')}</Button>
    </div>
  );
}

// ── 3D 집중 (P01 3D · M04): 꽉 찬 무대 + 토론 패널 (모바일은 아래에서 올라오는 시트)
type Sheet = 'collapsed' | 'half' | 'expanded';
function Focus({ d }: { d: Data }) {
  const { p, modelThreads, pins, access, signedIn, resolverId, pin, pose } = d;
  // 3D 댓글은 프로젝트에 모인다 — 이 화면의 토론 패널은 그 프로젝트의 3D 토론이다
  const comments = modelThreads;
  const router = useRouter(); const t = useT();
  const stage = useRef<StageApi | null>(null);
  const [panel, setPanel] = useState(true);
  const [sheet, setSheet] = useState<Sheet>('half');
  const [active, setActive] = useState<number | null>(pin ? Number(pin) : null);
  const base = `/posts/${p.id}`;
  const search = useSearchParams();
  const replies = Object.fromEntries(comments.map((th) => [th.id, th.replies.length]));
  const toPhotos = p.media.length ? () => router.push(base) : undefined;
  const drag = useRef<{ y: number; at: Sheet } | null>(null);
  const ORDER: Sheet[] = ['collapsed', 'half', 'expanded'];
  const count = comments.reduce((n, th) => n + 1 + th.replies.length, 0);
  return (
    <main className="lf-focus" data-panel={panel || undefined}>
      <div className="lf-focus__stage">
        <div className="lf-focus__back"><BackButton fallback={p.media.length ? base : '/explore'} label={t('Back to post')} /></div>
        <ModelStage revisionId={p.revision!.id} target={{ kind: 'project', id: p.project!.id }} origin={{ postId: p.id, projectTitle: p.project!.title }} pins={pins} pin={pin ? Number(pin) : undefined} signedIn={signedIn}
          canAnnotate={!!access?.canComment3d && signedIn} outdated={!p.revision!.isCurrent && p.project ? { latestHref: `/projects/${p.project.id}?tab=3d` } : null} initialPose={pose}
          poster={p.media[0]?.url ?? p.project?.cover?.url ?? null} onExit={toPhotos} api={stage} onPinOpen={(n) => { setActive(n); if (n !== null) { setPanel(true); setSheet((s) => (s === 'collapsed' ? 'half' : s)); } }}
          replies={replies} isCurrent={p.revision!.isCurrent} initialView={search.get('view') ?? undefined} defaultView={p.revision!.camera ?? null} startInComment={search.get('attach') === '1'} edges={p.project?.edges} />
        {!panel && <Button className="lf-focus__open" variant="secondary" size="sm" leadingIcon={<MessagesSquare size={16} />} onClick={() => setPanel(true)}>{t('Feedback')} · {count}</Button>}
      </div>
      {panel && (
        <aside className="lf-focus__panel" data-sheet={sheet} aria-label={t('Feedback')}>
          <button type="button" className="lf-sheet__handle" aria-label={t(sheet === 'expanded' ? 'Collapse feedback' : 'Expand feedback')}
            onPointerDown={(e) => { drag.current = { y: e.clientY, at: sheet }; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
            onPointerUp={(e) => {
              const g = drag.current; drag.current = null; if (!g) return;
              const dy = e.clientY - g.y; const k = ORDER.indexOf(g.at);
              if (Math.abs(dy) < 8) setSheet(ORDER[(k + 1) % 3]!); else setSheet(ORDER[Math.max(0, Math.min(2, k + (dy < 0 ? 1 : -1)))]!);
            }}><i /></button>
          <p className="lf-caption lf-focus__where"><Box size={12} aria-hidden /> {t('3D comments live on the work “{title}”, so everyone finds them in one place. Comments on the post itself are under the post.', { title: p.project!.title })}</p>
          <Comments variant="panel" threads={comments} target={{ kind: 'project', id: p.project!.id }} signedIn={signedIn} title={t('3D comments on {title}', { title: p.project!.title })}
            authorId={p.author.id} resolverId={resolverId} stageRevisionId={p.revision!.id}
            onAttach={() => { setSheet('collapsed'); stage.current?.startComment(); }} onAttachReply={(r) => { setSheet('collapsed'); stage.current?.startComment(r); }} activePin={active}
            onOpenPin={(n) => { setActive(n); stage.current?.openPin(n); }} onClose={() => setPanel(false)} />
        </aside>
      )}
    </main>
  );
}
