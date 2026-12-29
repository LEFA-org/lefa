// 장면 상세 (W02, /projects/:id?scene=&point=): 크게 보기 · 이전 · 다음 · 설명 · 작품에서의 자리 · 이 장면의 감상 · 장면 공유
import { ArrowLeft, ArrowRight, Share2 } from 'lucide-react';
import { useEffect } from 'react';
import { Button, useToast } from 'ultima-ds';
import { Comments } from '@/components/Comments';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { shareLink } from '@/components/ShareButton';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { CommentData } from '@api/lib/queries/comments';
import type { StoryFiles } from '@api/lib/story';
import { findScene, sceneHref, type StoryBlockContent } from '@api/lib/story-config';
import { focusTransform } from '@api/lib/web-tour-config';
import { blockTitle, num, Shot } from './StoryView';

export function SceneView({ projectId, workTitle, creator, authorId, blocks, files, scene, comments, signedIn, closed }: {
  projectId: string; workTitle: string; creator: string; authorId: string; blocks: StoryBlockContent[]; files: StoryFiles;
  scene: { blockId: string; pointId: string }; comments: CommentData[]; signedIn: boolean; closed: boolean;
}) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const found = findScene(blocks, scene.blockId, scene.pointId)!;
  const { block, index, point } = found;
  const points = block.data.points!;
  const here = sceneHref(projectId, block.id, point.id);
  const back = `/projects/${projectId}#story-${block.id}`;
  const go = (i: number) => sceneHref(projectId, block.id, points[i]!.id);
  const prev = index > 0 ? go(index - 1) : null;
  const next = index < points.length - 1 ? go(index + 1) : null;
  const mine = comments.filter((c) => c.scene?.blockId === block.id && c.scene.pointId === point.id);
  const count = mine.reduce((n, c) => n + 1 + c.replies.length, 0);
  // 같은 사진 위의 장면들 = "작품에서 여기예요" (확대 자리를 정한 것만)
  const marks = points.map((p, i) => ({ p, i })).filter(({ p }) => p.focus && p.mediaId === point.mediaId);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [role="dialog"], [role="menu"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const to = e.key === 'ArrowLeft' ? prev : e.key === 'ArrowRight' ? next : e.key === 'Escape' ? back : null;
      if (to) router.replace(to, { scroll: e.key === 'Escape' });
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [prev, next, back, router]);

  const share = () => shareLink(here, toast, t('Link copied'), { kind: 'project', id: projectId });
  const step = (to: string | null, label: string, side: 'prev' | 'next') => {
    const icon = side === 'prev' ? <ArrowLeft size={16} /> : <ArrowRight size={16} />;
    const variant = side === 'next' ? 'primary' : 'secondary';
    return to
      ? <Link href={to} replace scroll={false} className="ult-button" data-variant={variant} data-size="md" aria-label={label}>{side === 'prev' && <span className="ult-button__icon" aria-hidden>{icon}</span>}<span className="ult-button__label">{label}</span>{side === 'next' && <span className="ult-button__icon" aria-hidden>{icon}</span>}</Link>
      : <Button variant={variant} disabled leadingIcon={side === 'prev' ? icon : undefined}>{label}</Button>;
  };

  return (
    <main className="lf-scene">
      <div className="lf-scene__stage">
        <header className="lf-scene__bar">
          <Link href={back} className="lf-scene__back" aria-label={t('Back to the work')}><ArrowLeft size={18} aria-hidden /><span>{t('Back to the work')}</span></Link>
          <b className="lf-scene__title">{workTitle}</b>
          <b className="lf-scene__count">{index + 1} / {points.length}</b>
          <span className="lf-scene__share"><Button variant="secondary" leadingIcon={<Share2 size={16} />} onClick={share}>{t('Share this scene')}</Button></span>
          <button type="button" className="lf-scene__sharei" aria-label={t('Share this scene')} onClick={share}><Share2 size={20} /></button>
        </header>
        <div className="lf-scene__photo">
          {point.mediaId ? <Shot file={files[point.mediaId]} focus={point.focus} alt={point.alt || point.title || blockTitle(t, block)} /> : <p className="lf-muted">{point.description}</p>}
        </div>
        <nav className="lf-scene__nav" aria-label={t('Scenes')}>
          {step(prev, t('Previous scene'), 'prev')}
          <ol className="lf-scene__thumbs">
            {points.map((p, i) => (
              <li key={p.id}>
                <Link href={go(i)} replace scroll={false} aria-current={i === index ? 'step' : undefined} aria-label={p.title || num(i)}>
                  {p.mediaId ? <Shot file={files[p.mediaId]} focus={p.focus} alt="" /> : <span>{i + 1}</span>}
                </Link>
              </li>
            ))}
          </ol>
          <b className="lf-scene__navcount">{index + 1} / {points.length}</b>
          {step(next, t('Next scene'), 'next')}
        </nav>
      </div>
      <aside className="lf-scene__side">
        <p className="lf-caption">{workTitle} · {creator}</p>
        <h1>{point.title || `${blockTitle(t, block)} ${num(index)}`}</h1>
        {point.description && <p className="lf-muted">{point.description}</p>}
        {point.focus && point.mediaId && marks.length > 0 && (
          <div className="lf-scene__where">
            <p className="lf-caption">{t('Where it is on the work')}</p>
            <div className="lf-scene__map">
              <Shot file={files[point.mediaId]} alt={t('Whole view of the work')} />
              {marks.map(({ p, i }) => {
                const f = focusTransform(p.focus!);
                return (
                  <Link key={p.id} href={go(i)} replace scroll={false} className="lf-scene__region" data-on={p.id === point.id || undefined} aria-label={t('Scene {n}', { n: i + 1 })}
                    style={{ left: `${(-f.x / f.zoom) * 100}%`, top: `${(-f.y / f.zoom) * 100}%`, width: `${100 / f.zoom}%`, height: `${100 / f.zoom}%` }}>
                    <span aria-hidden>{i + 1}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
        <Comments key={point.id} threads={mine} target={{ kind: 'project', id: projectId, scene }} signedIn={signedIn} authorId={authorId} closed={closed}
          title={t('Thoughts on this scene')} count={count} composerPlaceholder={t('Leave a thought on this scene')} composerSubmit={t('Leave it')} emptyText={t('No thoughts on this scene yet.')} />
        {!point.mediaId && <LinkButton href={back} variant="ghost">{t('Back to the work')}</LinkButton>}
      </aside>
    </main>
  );
}
