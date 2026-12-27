// Media Lab v2 공개 화면(MLP01 ~ 03)이 함께 쓰는 것: 템플릿 카드 · 그림 · 목적 이름 · "Use template" 주소.
// 그림은 샘플 모델(Voltron, LDraw OMR · CC BY 2.0)을 Media Lab 렌더러로 찍은 정지 화면이다 (apps/web/public/media-lab, scripts/media-lab-previews.mjs).
// 샘플 모델로 그린 정지 화면 위에, 로그인 없이도 되는 짧은 반복 미리보기가 (같은 샘플 모델 · 같은 그리기로) 움직인다 — components/media/TemplateLoop. 샘플이 없으면 정지 화면만
import { ArrowRight } from 'lucide-react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { LoopButton, LoopCanvas, useStillPoster, useTemplateLoop } from '@/components/media/TemplateLoop';
import { loopSize } from '@/lib/media/tplpreview-core';
import type { TemplateThumbInput } from '@/lib/media/thumbs';
import { TPLPREVIEW_CONFIG } from '@/lib/media-tplpreview-config';
import type { MediaAspect } from '@api/lib/media-config';
import type { MediaTemplateSlug } from '@api/lib/media-scene';
import type { TemplatePreviewModel } from '@api/lib/media-tplpreview';
import type { MediaTemplate, MediaTemplatePurpose } from '@api/lib/media-templates-public';

export const PURPOSE_NAME: Record<MediaTemplatePurpose, string> = { showcase: 'Showcase', build: 'Build', instructions: 'Instructions', technical: 'Technical' };

/** 템플릿마다 한 가지 모습 (배경) — 카드는 4:5, 상세 · 소개 머리는 9:16 */
const LOOK: Record<string, string> = {
  'cinematic-reveal': 'studio-dark', 'exploded-assembly': 'studio-dark', 'dynamic-assembly': 'studio-dark',
  // 디렉터 레시피: 같은 배경의 그림을 쓴다 (영상 연출 3.2 — 새 그림은 만들지 않았다)
  'hero-reveal': 'studio-dark', 'assembly-preview': 'studio-light',
  // 개편(V3) 템플릿: 샘플 모델로 그리기 전 · 그리지 못할 때의 정지 그림 (같은 그림을 다시 쓴다)
  'exploded-view': 'studio-dark', 'infinite-loop': 'studio-dark', 'satisfying-build-v2': 'studio-light', 'build-story': 'studio-light', 'cinematic': 'studio-dark', 'detail-edit': 'studio-dark',
};
export const previewOf = (slug: string, shape: 'card' | 'tall') => (LOOK[slug] ? `/media-lab/${LOOK[slug]}-${shape === 'card' ? '4x5' : '9x16'}.webp` : null);
/** 그림 속 모델의 출처 (CC BY 2.0은 출처를 밝혀야 한다) */
export const PREVIEW_CREDIT = 'Sample model: Voltron (21311-1) from the LDraw Official Model Repository, modelled by Orion Pobursky, CC BY 2.0.';

/** "Use template": 로그인했으면 새 미디어로 바로, 아니면 가입 뒤 그리로 */
export const templateHref = (slug: string, signedIn: boolean) => {
  const to = `/studio/media/new?template=${encodeURIComponent(slug)}`;
  return signedIn ? to : `/signup?next=${encodeURIComponent(to)}`;
};

export function TemplateChips({ tpl }: { tpl: MediaTemplate }) {
  const t = useT();
  return (
    <ul className="lf-mlp__chips" aria-label={t('About this template')}>
      <li>{t(PURPOSE_NAME[tpl.purpose])}</li><li>{tpl.aspects[0]}</li><li>{t('about {n} s', { n: tpl.durationS })}</li>
    </ul>
  );
}

/** 공개 화면의 반복 미리보기 입력: 공식 샘플 모델 + 그 템플릿 (샘플이 없으면 null — 정지 그림만) */
export function loopInputOf(slug: string, m: TemplatePreviewModel | null, aspect: MediaAspect): TemplateThumbInput | null {
  return m ? { slug: slug as MediaTemplateSlug, model: { revisionId: m.revisionId, credit: m.credit }, aspect, size: loopSize(aspect, TPLPREVIEW_CONFIG.short.desktop), work: { title: m.title, creator: m.creator, partCount: m.parts } } : null;
}

/** 그림 한 칸: 옛 정지 그림 → (샘플 모델로 그린 정지 그림) → 움직이는 캔버스 순으로 겹치고, 오른쪽 아래에 재생 · 멈춤 단추. link가 있으면 그림을 누르면 그리로 */
export function LoopShot({ slug, name, input, fallback, href, shape, loop, alt }: { alt?: string; slug: string; name: string; input: TemplateThumbInput | null; fallback: string | null; href?: string; shape: 'card' | 'tall'; loop: ReturnType<typeof useTemplateLoop> }) {
  const poster = useStillPoster(input, loop.seen);
  const inner = (
    <>
      {fallback ? <img src={fallback} alt="" loading="lazy" width={540} height={shape === 'card' ? 675 : 960} /> : null}
      {poster && <img className="lf-tpl-loop__still" data-on src={poster} alt="" />}
      <LoopCanvas loop={loop} slug={slug} />
    </>
  );
  return (
    <div className="lf-tpl-loop__shotbox" ref={loop.shotRef as React.RefObject<HTMLDivElement>} data-loading={loop.status === 'loading' || undefined}>
      {href ? <Link href={href} className="lf-mlp__shot" tabIndex={-1} aria-hidden>{inner}</Link> : <div className="lf-mlp__shot lf-mlp__shot--tall" {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}>{inner}</div>}
      {input && loop.status !== 'failed' && <LoopButton loop={loop} name={name} slug={slug} />}
    </div>
  );
}

export function TemplateCard({ tpl, signedIn, headingLevel = 3, preview = null }: { tpl: MediaTemplate; signedIn: boolean; headingLevel?: 2 | 3; preview?: TemplatePreviewModel | null }) {
  const t = useT(); const img = previewOf(tpl.slug, 'card'); const H = `h${headingLevel}` as 'h2' | 'h3';
  const href = `/tools/media/templates/${tpl.slug}`;
  const input = loopInputOf(tpl.slug, preview, '4:5');
  const loop = useTemplateLoop({ id: tpl.slug, input, surface: 'public' });
  return (
    <article className="lf-mlp__card" data-purpose={tpl.purpose} {...loop.hover}>
      <LoopShot slug={tpl.slug} name={t(tpl.name)} input={input} fallback={img} href={href} shape="card" loop={loop} />
      <H className="lf-mlp__name"><Link href={href}>{t(tpl.name)}</Link></H>
      <p className="lf-muted lf-mlp__line">{t(tpl.description)}</p>
      <TemplateChips tpl={tpl} />
      <div><LinkButton href={templateHref(tpl.slug, signedIn)} size="sm" trailing={<ArrowRight size={14} aria-hidden />} aria-label={t('Use template: {name}', { name: t(tpl.name) })}>{t('Use template')}</LinkButton></div>
    </article>
  );
}
