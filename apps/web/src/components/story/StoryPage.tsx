// 게시한 스토리가 있는 작품 화면 (W01): 표지 → 제목 · 작가 → 바로가기 → 본문 블록 → 다음 작품 · 관련 정보 → 구매 정보 → 감상.
// 3D · 부품 · 설명서 · 사진 · 제작 기록 탭은 바로가기 줄에 그대로 둔다. 3D가 없거나 실패해도 본문은 사진과 글만으로 선다
import { ArrowLeft, ArrowRight, ChevronRight, MessageSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import { NativeSelect } from 'ultima-ds';
import { inSeries } from '@/components/creator/SeriesNav';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { STATUS_TEXT } from '@/lib/exhibition';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { SERIES_SCREEN } from '@api/lib/creator-series-config';
import { dayIn, exhibitionStatus } from '@api/lib/creator-series-rules';
import type { CommentData } from '@api/lib/queries/comments';
import type { StoryFiles, StoryRelated } from '@api/lib/story';
import { findScene, sceneHref, type StoryBlockContent } from '@api/lib/story-config';
import { blockTitle, num, StoryView } from './StoryView';
import { tourKinds, type TourSource } from './TourStoryBlock';

export type PublicStoryData = {
  blocks: StoryBlockContent[]; files: StoryFiles; related: StoryRelated; year: number;
  sceneComments: CommentData[]; scene: { blockId: string; pointId: string } | null;
};

export function StoryPage({ projectId, story, cover, title, description, author, meta, actions, mobileBar, sections, galleryHref, creatorHref, purchase, extras, comments, commentCount, tour }: {
  tour?: TourSource;
  projectId: string; story: PublicStoryData; cover: string | null; title: string; description: string; author: ReactNode; meta: string; actions: ReactNode; mobileBar: ReactNode;
  /** 작품의 다른 탭 (3D · 사진 · 부품 · 설명서 …) */
  sections: { href: string; label: string }[]; galleryHref: string | null; creatorHref: string; purchase: ReactNode; extras: ReactNode; comments: ReactNode; commentCount: number;
}) {
  const t = useT(); const router = useRouter();
  const { blocks, files, related } = story;
  const anchors = blocks.filter((b) => b.type !== 'related' && (b.type !== 'tour' || tourKinds(b.data, tour).length)).map((b) => ({ href: `#story-${b.id}`, label: blockTitle(t, b) }));
  if (purchase) anchors.push({ href: '#purchase', label: t('Buying information') });
  anchors.push({ href: '#comments', label: t('Thoughts {n}', { n: commentCount }) });
  // 관련 정보 블록을 숨기면 시리즈 · 전시 칸도 숨는다 (게시본에는 숨긴 블록이 없으므로 S03의 안내와 같다)
  const hasRelated = !!(related.series || related.exhibitions.length);
  const day = (iso: string) => t.date(`${iso}T00:00:00Z`, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  // 상태는 전시 화면과 같은 규칙 (lib/creator-series-rules)
  const status = (s: string | null, e: string | null) => {
    const is = exhibitionStatus(s, e, dayIn(SERIES_SCREEN.timeZone));
    return is && t.ctx(STATUS_TEXT[is], 'exhibition');
  };
  return (
    <article className="lf-story">
      <div className="lf-story__hero" data-bare={cover ? undefined : ''}>
        {cover ? <img src={cover} alt={title} /> : null}
        {mobileBar}
      </div>
      <header className="lf-story__head">
        <div className="lf-grow" style={{ minWidth: 0 }}>
          <h1>{title}</h1>
          <div className="lf-story__author">{author}<span className="lf-caption">{meta}</span></div>
        </div>
        <div className="lf-story__actions">{actions}</div>
      </header>
      <nav className="lf-story__nav lf-scroll-x" aria-label={t('Jump to')}>
        {anchors.map((a) => <a key={a.href} href={a.href}>{a.label}</a>)}
        {sections.map((s) => <Link key={s.href} href={s.href}>{s.label}</Link>)}
      </nav>
      <div className="lf-story__jump">
        <NativeSelect aria-label={t('Jump to')} value="" onChange={(e) => { const v = e.target.value; if (v.startsWith('#')) document.querySelector(v)?.scrollIntoView(); else if (v) router.push(v); }}>
          <option value="">{t('Jump to')}</option>
          {anchors.map((a) => <option key={a.href} value={a.href}>{a.label}</option>)}
          {sections.map((s) => <option key={s.href} value={s.href}>{s.label}</option>)}
        </NativeSelect>
      </div>
      {!blocks.some((b) => b.type === 'statement') && description && <p className="lf-story__desc">{description}</p>}
      <StoryView blocks={blocks} files={files} projectId={projectId} tour={tour} />
      <div className="lf-story__after">
        {related.next && (
          <section className="lf-story__next" aria-label={t('Next in {series}', { series: related.series!.title })}>
            <span className="lf-caption">{t('Next in {series}', { series: related.series!.title })}</span>
            <Link href={inSeries(related.next.id, related.series!.id)} className="lf-story__nextimg" aria-label={related.next.title}>{related.next.cover ? <img src={related.next.cover} alt="" loading="lazy" /> : null}</Link>
            <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
              <div><b>{related.next.title}</b><div className="lf-caption">{related.next.year}</div></div>
              <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                {related.prev && <LinkButton href={inSeries(related.prev.id, related.series!.id)} variant="ghost" icon={<ArrowLeft size={16} />} aria-label={`${t('Previous work')}: ${related.prev.title}`}>{t('Previous work')}</LinkButton>}
                <LinkButton href={inSeries(related.next.id, related.series!.id)} variant="secondary" trailing={<ArrowRight size={16} />}>{t('Next work')}</LinkButton>
              </div>
            </div>
          </section>
        )}
        <section className="lf-story__related" aria-label={t('Related information')}>
          {hasRelated && <span className="lf-caption">{t('Related information')}</span>}
          {[related.series, ...related.moreSeries].map((s) => s && (
            <Link key={s.id} href={`${creatorHref}/series/${s.id}`} className="lf-story__rel">
              {s.cover ? <img src={s.cover} alt="" loading="lazy" /> : <span />}
              <span><span className="lf-caption">{t('Series')}</span><b>{s.title}</b><span className="lf-caption">{t('{i} of {n}', { i: s.position, n: s.count })}</span></span>
              <ChevronRight size={16} aria-hidden />
            </Link>
          ))}
          {related.exhibitions.map((e) => {
            const body = (
              <>
                {e.cover ? <img src={e.cover} alt="" loading="lazy" /> : <span />}
                <span><span className="lf-caption">{t('Exhibition')}</span><b>{e.title}</b><span className="lf-caption">{[e.startsOn && `${day(e.startsOn)}${e.endsOn ? ` – ${day(e.endsOn)}` : ''}`, status(e.startsOn, e.endsOn)].filter(Boolean).join(' · ')}</span></span>
              </>
            );
            // "이력만" 전시는 관람 페이지가 없다
            return e.page
              ? <Link key={e.id} href={`/exhibitions/${e.id}`} className="lf-story__rel">{body}<ChevronRight size={16} aria-hidden /></Link>
              : <div key={e.id} className="lf-story__rel">{body}</div>;
          })}
          <LinkButton href={creatorHref} variant="secondary" full trailing={<ArrowRight size={16} />}>{t('See the artist’s hall')}</LinkButton>
          {galleryHref && <LinkButton href={galleryHref} variant="ghost" full>{t('All photos')}</LinkButton>}
        </section>
      </div>
      {purchase}
      <div className="lf-story__extras">{extras}</div>
      <div className="lf-story__talk">
        {story.sceneComments.length > 0 && (
          <section className="lf-story__scenetalk" aria-label={t('Thoughts on scenes')}>
            <h2 className="lf-h2">{t('Thoughts on scenes')}</h2>
            <ul>
              {story.sceneComments.map((c) => {
                const found = findScene(blocks, c.scene!.blockId, c.scene!.pointId)!;
                return (
                  <li key={c.id}>
                    <span className="lf-row" style={{ gap: 8 }}>
                      <b>{c.author.displayName}</b>
                      <Link href={sceneHref(projectId, c.scene!.blockId, c.scene!.pointId)} className="lf-story__chip"><MessageSquare size={12} aria-hidden />{num(found.index)} {found.point.title || blockTitle(t, found.block)}</Link>
                    </span>
                    <p>{c.body}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {comments}
      </div>
    </article>
  );
}
