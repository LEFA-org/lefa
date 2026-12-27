// Media Lab 소개 (MED01): 무엇을 만들 수 있는지 · 비율 넷 · 세 단계 · 무료 한도 · 질문. 공개 화면
import { ArrowRight, Box, Check, Clapperboard, Clock, Download, Image as ImageIcon, SlidersHorizontal, Video } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Accordion, AccordionItem } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ASPECT_INFO } from '@/lib/media/labels';
import { MediaCard, MediaStack } from '@/components/media/Showcase';
import { MediaLabIntroV2 } from '@/components/media/IntroV2';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useRoot } from '@/lib/root';
import { MEDIA_ASPECTS, MEDIA_CONFIG, type MediaBackground } from '@api/lib/media-config';
import { outputSize } from '@api/lib/media-layout';
import type { load } from '@api/loaders/tools-media';

export { ToolsMediaError as ErrorBoundary } from '@/components/media/ToolsMediaError'; // MEDIA_LAB=0이면 준비 중 안내
export const loader = apiLoader<typeof load>('tools-media');
// MEDIA_LAB_V2가 켜져 있으면 새 소개 (MLP01 — components/media/IntroV2)
export const meta = ({ loaderData: data }: { loaderData?: { v2: unknown } }) => (data?.v2
  ? title('Media Lab', { description: 'Turn your MOC into a reel: pick a template, change anything, and export an MP4 or image made on your device.' })
  : title('Media Lab', { description: 'Turn your brick build into posts and videos: four sizes, backgrounds and angles, rendered in your browser.' }));

const CARD_BG: MediaBackground[] = ['studio_dark', 'studio_light', 'brick_red', 'sky'];

export default function MediaLabIntro() {
  const { sample, hasSamples, limits, v2 } = useLoaderData<typeof loader>(); const t = useT(); const { viewer } = useRoot();
  if (v2) return <MediaLabIntroV2 templates={v2.templates} preview={v2.preview} limits={limits} hasSamples={hasSamples} />;
  const shown = sample ? { title: sample.title, creator: sample.creator, cover: sample.cover } : null;
  const v = outputSize('video', '9:16');
  const turn = MEDIA_CONFIG.video.turnSeconds;
  return (
    <main className="lf-page lf-mlab">
      <section className="lf-mlab__hero">
        <div className="lf-stack" style={{ gap: 16 }}>
          <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/tools">{t('Tools')}</Link><span aria-hidden>›</span><span aria-current="page">{t('Media Lab')}</span></nav>
          <span className="lf-tool__chip"><Clapperboard size={14} aria-hidden />{t('Media Lab')}</span>
          <h1 className="lf-mlab__title">{t('Turn your build into posts and videos.')}</h1>
          <p className="lf-muted lf-mlab__lead">{t('Pick a size for where you post, a background and an angle. Lefa renders a still image or a turntable video in your browser — and the preview is exactly the file you get.')}</p>
          <div className="lf-row lf-row--wrap">
            {hasSamples && <LinkButton href="/tools/media/try" variant="primary" trailing={<ArrowRight size={16} />}>{t('Try with a sample')}</LinkButton>}
            <LinkButton href={viewer ? '/studio/media/new' : '/signup?next=/studio/media/new'} variant={hasSamples ? undefined : 'primary'}>{t('Use your own work')}</LinkButton>
          </div>
          {hasSamples && <p className="lf-caption">{t('Samples need no account. Your own works need a free Lefa account.')}</p>}
        </div>
        <MediaStack sample={shown} />
      </section>

      <section className="lf-stack lf-mlab__sec">
        <span className="lf-caption">{t('What you can make')}</span>
        <h2 className="lf-mlab__h">{t('A still image or one full turn on video.')}</h2>
        <div className="lf-mlab__two">
          <article className="lf-panel lf-stack" style={{ gap: 10 }}>
            <span className="lf-mlab__icon" aria-hidden><ImageIcon size={18} /></span><h3 className="lf-h2">{t('Image')}</h3>
            <p className="lf-muted">{t('For a feed post, a shop listing or your portfolio.')}</p>
            <ul className="lf-checks"><li><Check size={16} aria-hidden />{t('PNG or JPG')}</li><li><Check size={16} aria-hidden />{t('PNG can have a transparent background')}</li><li><Check size={16} aria-hidden />{t('{n} px wide', { n: '1080' })}</li></ul>
          </article>
          <article className="lf-panel lf-stack" style={{ gap: 10 }}>
            <span className="lf-mlab__icon" aria-hidden><Video size={18} /></span><h3 className="lf-h2">{t('Turntable video')}</h3>
            <p className="lf-muted">{t('The model turns once, slowly, at the angle you set.')}</p>
            <ul className="lf-checks">
              <li><Check size={16} aria-hidden />{t('MP4 — or WebM where the browser can’t make MP4')}</li>
              <li><Clock size={16} aria-hidden className="lf-warn-icon" />{t('{w} × {h}, {fps} fps, one turn in {slow}, {medium} or {fast} seconds', { w: v.width, h: v.height, fps: MEDIA_CONFIG.video.fps, slow: turn.slow, medium: turn.medium, fast: turn.fast })}</li>
              <li><Check size={16} aria-hidden />{t('Speed and direction you choose')}</li>
            </ul>
          </article>
        </div>
      </section>

      <section className="lf-stack lf-mlab__sec">
        <span className="lf-caption">{t('Sizes for where you post')}</span>
        <h2 className="lf-mlab__h">{t('Four aspect ratios, ready for each app.')}</h2>
        <ul className="lf-mlab__sizes">
          {MEDIA_ASPECTS.map((a, i) => (
            <li key={a}>
              <MediaCard sample={shown} bg={CARD_BG[i]!} aspect={a} />
              <b>{a} · {t(ASPECT_INFO[a].name)}</b><span className="lf-caption">{t(ASPECT_INFO[a].use)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="lf-stack lf-mlab__sec">
        <span className="lf-caption">{t('How it works')}</span>
        <h2 className="lf-mlab__h">{t('Three steps, about a minute.')}</h2>
        <ol className="lf-mlab__steps">
          <li className="lf-panel"><span className="lf-mlab__icon" aria-hidden><Box size={18} /></span><span className="lf-mlab__n" aria-hidden>1</span><h3 className="lf-h2">{t('Pick a work')}</h3><p className="lf-muted">{t('Any work with a 3D model — public, link-only or private.')}</p></li>
          <li className="lf-panel"><span className="lf-mlab__icon" aria-hidden><SlidersHorizontal size={18} /></span><span className="lf-mlab__n" aria-hidden>2</span><h3 className="lf-h2">{t('Set it up')}</h3><p className="lf-muted">{t('Size, background, camera angle, and whether your name and the work’s name show.')}</p></li>
          <li className="lf-panel"><span className="lf-mlab__icon" aria-hidden><Download size={18} /></span><span className="lf-mlab__n" aria-hidden>3</span><h3 className="lf-h2">{t('Download')}</h3><p className="lf-muted">{t('The preview is the file. Images are instant; a video takes about as long as it plays, or a bit more.')}</p></li>
        </ol>
      </section>

      <section className="lf-panel lf-mlab__free">
        <div className="lf-stack" style={{ gap: 6 }}>
          <h2 className="lf-mlab__h" style={{ fontSize: 24 }}>{t('Free with a Lefa account')}</h2>
          <p>{t('{videos} videos and {images} images a month', { videos: limits.videos, images: limits.images })}</p>
          <p className="lf-caption">{t('Founding Creators get more for the first months. Limits reset on the 1st.')}</p>
        </div>
        <div className="lf-row lf-row--wrap">
          {hasSamples && <LinkButton href="/tools/media/try" variant="primary" trailing={<ArrowRight size={16} />}>{t('Try with a sample')}</LinkButton>}
          <LinkButton href="/founding-creators">{t('Founding Creators')}</LinkButton>
        </div>
      </section>

      <section className="lf-stack lf-mlab__faq">
        <h2 className="lf-mlab__h" style={{ fontSize: 24 }}>{t('Questions')}</h2>
        <Accordion type="single" collapsible defaultValue="upload">
          <AccordionItem value="upload" headingLevel={3} title={t('Is my model uploaded anywhere to make these?')}>
            <p className="lf-muted">{t('No. Your browser renders it from the same 3D model visitors already see on Lefa. The finished file stays in that browser for {n} days so you can download it again from Studio › Media.', { n: MEDIA_CONFIG.keepDays })}</p>
          </AccordionItem>
          <AccordionItem value="webm" headingLevel={3} title={t('Why did I get a WebM video instead of MP4?')}>
            <p className="lf-muted">{t('Some browsers can’t make MP4 files. Lefa then makes WebM, which plays in most browsers, and tells you before you start. For MP4, use a recent Chrome, Edge or Safari.')}</p>
          </AccordionItem>
          <AccordionItem value="photos" headingLevel={3} title={t('Can I make media from a work that only has photos?')}>
            <p className="lf-muted">{t('Not yet. Media Lab renders the 3D model, so the work needs one. Add a model in Work editor › Overview.')}</p>
          </AccordionItem>
          <AccordionItem value="cancel" headingLevel={3} title={t('Do videos I cancel count toward my limit?')}>
            <p className="lf-muted">{t('No. Only finished files count. Cancelled, failed and interrupted ones don’t.')}</p>
          </AccordionItem>
        </Accordion>
      </section>
      <p className="lf-caption" data-testid="lego-trademark">{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.')}</p>
    </main>
  );
}
