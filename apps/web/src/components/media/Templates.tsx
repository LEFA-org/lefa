// Media Lab v2 공개 화면(MLP01 ~ 03)이 함께 쓰는 것: 템플릿 카드 · 그림 · 목적 이름 · "Use template" 주소.
// 그림은 샘플 모델(Voltron, LDraw OMR · CC BY 2.0)을 Media Lab 렌더러로 찍은 정지 화면이다 (apps/web/public/media-lab, scripts/media-lab-previews.mjs).
// 진짜 영상이 없으니 재생 표시는 붙이지 않는다
import { ArrowRight } from 'lucide-react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import type { MediaTemplate, MediaTemplatePurpose } from '@api/lib/media-templates-public';

export const PURPOSE_NAME: Record<MediaTemplatePurpose, string> = { showcase: 'Showcase', build: 'Build', instructions: 'Instructions', technical: 'Technical' };

/** 템플릿마다 한 가지 모습 (배경) — 카드는 4:5, 상세 · 소개 머리는 9:16 */
const LOOK: Record<string, string> = {
  'cinematic-reveal': 'studio-dark', 'satisfying-build': 'studio-light', 'instructions-promo-light': 'warm-paper', 'technical-showcase-light': 'brick-red',
  // 디렉터 레시피: 같은 배경의 그림을 쓴다 (영상 연출 3.2 — 새 그림은 만들지 않았다)
  'hero-reveal': 'studio-dark', 'detail-shorts': 'studio-dark', 'gallery-walk': 'studio-light', 'assembly-preview': 'studio-light',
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

export function TemplateCard({ tpl, signedIn, headingLevel = 3 }: { tpl: MediaTemplate; signedIn: boolean; headingLevel?: 2 | 3 }) {
  const t = useT(); const img = previewOf(tpl.slug, 'card'); const H = `h${headingLevel}` as 'h2' | 'h3';
  const href = `/tools/media/templates/${tpl.slug}`;
  return (
    <article className="lf-mlp__card" data-purpose={tpl.purpose}>
      <Link href={href} className="lf-mlp__shot" tabIndex={-1} aria-hidden>{img ? <img src={img} alt="" loading="lazy" width={540} height={675} /> : null}</Link>
      <H className="lf-mlp__name"><Link href={href}>{t(tpl.name)}</Link></H>
      <p className="lf-muted lf-mlp__line">{t(tpl.description)}</p>
      <TemplateChips tpl={tpl} />
      <div><LinkButton href={templateHref(tpl.slug, signedIn)} size="sm" trailing={<ArrowRight size={14} aria-hidden />} aria-label={t('Use template: {name}', { name: t(tpl.name) })}>{t('Use template')}</LinkButton></div>
    </article>
  );
}
