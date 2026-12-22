// 템플릿 별칭표 (템플릿 통합 A) — 의존성 없는 한 곳. 프로젝트 설정(media-project-config, 클라이언트 화면도 읽는다)이 장면 엔진(templates · director · evaluate)을
// 끌어오지 않게 따로 둔다. templates.ts가 그대로 다시 내보낸다
import type { MediaTemplateSlug } from './templates';
import { REGISTRY_SLUGS } from './template-registry';

/** 템플릿 통합(A · B)에서 지운 템플릿: 옛 프로젝트의 templateSlug에만 남는다 — TEMPLATE_ALIASES가 지금 템플릿으로 잇는다 */
export type RetiredTemplateSlug = 'satisfying-build' | 'technical-showcase-light' | 'detail-shorts' | 'gallery-walk' | 'instructions-promo-light' | 'instructions-promo' | 'cinematic-assembly';
/** 지금 템플릿 slug — 등록부(template-registry) 한 곳에서 (MEDIA_TEMPLATES와 같은 목록 — media-tplmerge.test가 맞춰 본다). 플래그와 상관없이 열 수 있는 것 전부 */
export const CURRENT_TEMPLATE_SLUGS: readonly MediaTemplateSlug[] = REGISTRY_SLUGS;
/**
 * 옛 slug → 지금 템플릿 (한 곳). 옛 프로젝트는 저장된 장면 그대로 열리고, 이름표 · 갤러리 강조 · 조립 스위치 · 다음 템플릿 바꾸기만 이 표를 따른다.
 * B: Detail Shorts · Gallery Walk는 모델 투어(slug hero-reveal 그대로 — 화면 이름만 Model Tour)의 "Start with a close-up" · Walk 배치가 되었다
 * 설명서 홍보 둘(Instructions Promo · Instructions Teaser)과 Cinematic Assembly(2026-12-22에 코드까지 지움)는 쇼케이스로 열린다 — 옛 프로젝트는 저장된 장면 그대로 열린다
 */
export const TEMPLATE_ALIASES: Readonly<Record<RetiredTemplateSlug, MediaTemplateSlug>> = {
  'satisfying-build': 'cinematic-reveal', 'technical-showcase-light': 'cinematic-reveal', 'detail-shorts': 'hero-reveal', 'gallery-walk': 'hero-reveal',
  'instructions-promo-light': 'cinematic-reveal', 'instructions-promo': 'cinematic-reveal', 'cinematic-assembly': 'cinematic-reveal',
};
export const isRetiredTemplate = (slug: string): slug is RetiredTemplateSlug => Object.hasOwn(TEMPLATE_ALIASES, slug);
/** 저장된 slug(하이픈형)를 지금 템플릿 slug로: 지운 것은 별칭, 지금 것은 그대로, 모르는 것 · 빈 것은 null (객체의 기본 속성을 읽지 않는다) */
export const resolveTemplateSlug = (slug: string | null | undefined): MediaTemplateSlug | null => {
  const s = slug ?? ''; const to = isRetiredTemplate(s) ? TEMPLATE_ALIASES[s] : s;
  return (CURRENT_TEMPLATE_SLUGS as readonly string[]).includes(to) ? (to as MediaTemplateSlug) : null;
};
