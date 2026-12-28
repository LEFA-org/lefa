// Media Lab v2 공개 소개 (MLP01 · IA-01 · 4.1): 머리(실제 렌더) · 템플릿 4종 · 세 단계 · Quick vs Advanced · 시작 전에 알 것 · 마지막 버튼.
// MEDIA_LAB_V2가 켜져 있을 때만 routes/tools-media.tsx가 그린다. 가짜 조회수 · 성과 숫자는 넣지 않는다. 샘플 작품이 없으면 샘플 체험 버튼을 숨긴다
import { AlertTriangle, ArrowRight, CheckCircle2, Download, Gauge, Play, SlidersHorizontal, Sparkles, Upload, WandSparkles } from 'lucide-react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { LoopGroupProvider } from '@/components/media/TemplateLoop';
import { PREVIEW_CREDIT, TemplateCard, previewOf } from '@/components/media/Templates';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import type { TemplatePreviewModel } from '@api/lib/media-tplpreview';
import type { MediaTemplate } from '@api/lib/media-templates-public';

export function MediaLabIntroV2({ templates, preview, limits, hasSamples }: { templates: readonly MediaTemplate[]; preview: TemplatePreviewModel | null; limits: { videos: number; images: number }; hasSamples: boolean }) {
  const t = useT(); const { viewer } = useRoot();
  const create = viewer ? '/studio/media/new' : `/signup?next=${encodeURIComponent('/studio/media/new')}`;
  const shot = (slug: string, shape: 'card' | 'tall') => previewOf(slug, shape);
  return (
    <main className="lf-page lf-mlab lf-mlp">
      <section className="lf-mlp__hero">
        <div className="lf-stack" style={{ gap: 16 }}>
          <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/tools">{t('Tools')}</Link><span aria-hidden>›</span><span aria-current="page">{t('Media Lab')}</span></nav>
          <h1 className="lf-mlab__title">{t('Turn your MOC into a reel.')}</h1>
          <p className="lf-muted lf-mlab__lead">{t('Make a video or image of your build in minutes. Start from a 3D file, a work on Lefa, or just photos and videos. Everything stays private until you decide.')}</p>
          <div className="lf-row lf-row--wrap">
            <LinkButton href={create} variant="primary" trailing={<ArrowRight size={16} />}>{t('Create video')}</LinkButton>
            {hasSamples && <LinkButton href="/tools/media/try" icon={<Play size={16} />}>{t('Try the sample')}</LinkButton>}
          </div>
          {hasSamples && <p className="lf-caption">{t('No sign-up for the sample. Your own builds need a free account.')}</p>}
        </div>
        <div className="lf-mlp__stack" aria-hidden>
          {shot('cinematic-reveal', 'tall') && <img className="lf-mlp__tall" src={shot('cinematic-reveal', 'tall')!} alt="" width={540} height={960} />}
          {shot('assembly-preview', 'card') && <img src={shot('assembly-preview', 'card')!} alt="" width={540} height={675} />}
        </div>
      </section>

      <section className="lf-stack lf-mlab__sec">
        <span className="lf-caption">{t('What you can make')}</span>
        <h2 className="lf-mlab__h" style={{ marginBottom: 0 }}>{t('{n} ways to show a build', { n: templates.length })}</h2>
        <p className="lf-muted">{t('Every picture here is a real render of a real model. Pick a template, then change anything.')}</p>
        <LoopGroupProvider surface="public"><div className="lf-mlp__grid">{templates.map((tpl) => <TemplateCard key={tpl.slug} tpl={tpl} signedIn={!!viewer} preview={preview} />)}</div></LoopGroupProvider>
        {/* 머리의 그림은 늘 Voltron, 카드의 미리보기는 샘플 작품의 모델 — 둘의 출처를 모두 밝힌다 */}
        {preview && <p className="lf-caption" data-testid="preview-credit">{t('Preview model: {credit}', { credit: preview.credit?.replace(/^Model:\s*/, '') ?? `${preview.title}, ${preview.creator}` })}</p>}
        <p className="lf-caption">{t(PREVIEW_CREDIT)} <Link href="/tools/media/templates" className="lf-link">{t('See all templates')}</Link></p>
      </section>

      <section className="lf-stack lf-mlab__sec">
        <span className="lf-caption">{t('How it works')}</span>
        <h2 className="lf-mlab__h">{t('Upload, customise, export')}</h2>
        <ol className="lf-mlab__steps">
          <li className="lf-panel"><span className="lf-mlab__icon" aria-hidden><Upload size={18} /></span><h3 className="lf-h2">{t('1. Start from what you have')}</h3><p className="lf-muted">{t('A work on Lefa, a BrickLink Studio or LDraw file, or photos and videos.')}</p></li>
          <li className="lf-panel"><span className="lf-mlab__icon" aria-hidden><WandSparkles size={18} /></span><h3 className="lf-h2">{t('2. Pick a template and adjust')}</h3><p className="lf-muted">{t('Scenes, camera, text and music are ready to change.')}</p></li>
          <li className="lf-panel"><span className="lf-mlab__icon" aria-hidden><Download size={18} /></span><h3 className="lf-h2">{t('3. Export an MP4 or image')}</h3><p className="lf-muted">{t('Made on your device. Download it and post it where you like.')}</p></li>
        </ol>
      </section>

      <section className="lf-mlab__two" aria-label={t('Two ways to make one')}>
        <article className="lf-panel lf-stack" style={{ gap: 8 }}>
          <Sparkles size={20} aria-hidden /><h2 className="lf-mlab__h" style={{ fontSize: 24, margin: 0 }}>{t('Template')}</h2>
          <p className="lf-muted">{t('Choose a template and fill in a few details. Lefa builds the scenes for you.')}</p>
        </article>
        <article className="lf-panel lf-stack" style={{ gap: 8 }}>
          <SlidersHorizontal size={20} aria-hidden /><h2 className="lf-mlab__h" style={{ fontSize: 24, margin: 0 }}>{t('Advanced editor')}</h2>
          <p className="lf-muted">{t('Open the same project to change scenes, camera, text, sound and timing yourself.')}</p>
        </article>
      </section>

      <section className="lf-panel lf-stack lf-mlp__before">
        <h2 className="lf-mlab__h" style={{ fontSize: 24, margin: 0 }}>{t('Before you start')}</h2>
        <ul className="lf-checks">
          <li><CheckCircle2 size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('Works with your real builds too')}<span className="lf-caption">{t('Photos and videos only? No 3D file needed.')}</span></span></li>
          <li><CheckCircle2 size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('Private by default')}<span className="lf-caption">{t('Your files and videos aren’t shared unless you choose to.')}</span></span></li>
          <li><CheckCircle2 size={16} aria-hidden /><span>{t('Files: BrickLink Studio (.io), LDraw (.ldr, .mpd), JPG, PNG, MP4')}</span></li>
          <li><AlertTriangle size={16} aria-hidden className="lf-warn-icon" /><span className="lf-stack" style={{ gap: 2 }}>{t('Best on a recent computer with Chrome or Edge')}<span className="lf-caption">{t('Videos are made in your browser. Some browsers make WebM instead of MP4, or only images.')}</span></span></li>
          <li><Gauge size={16} aria-hidden className="lf-mlp__neutral" /><span data-testid="media-free-limits">{t('Free plan limits: {videos} videos and {images} images a month', { videos: limits.videos, images: limits.images })}</span></li>
        </ul>
      </section>

      <section className="lf-stack lf-mlp__end">
        <h2 className="lf-mlab__h" style={{ fontSize: 28, margin: 0 }}>{t('Ready to make your first one?')}</h2>
        <div><LinkButton href={create} variant="primary" trailing={<ArrowRight size={16} />}>{t('Create video')}</LinkButton></div>
      </section>
      <p className="lf-caption" data-testid="lego-trademark">{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.')}</p>
    </main>
  );
}
