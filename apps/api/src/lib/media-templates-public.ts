// Media Lab v2 공개 템플릿 (PRD ML-009 · IA-02 · IA-03): 공개 소개 · 템플릿 목록 · 상세가 읽는 데이터.
// 데이터의 원본은 장면 핵심(media-scene/templates.ts)이다 — 공개 화면과 편집기가 같은 4종을 읽는다. 여기서는 공개 화면용 이름만 다시 내보낸다
import { findTemplate, listedTemplates, retiredTemplateOf, type MediaTemplate } from './media-scene/templates';
import { mediaTemplatesV3On } from './media-v2';

/**
 * 공개 화면에 보이는 3D 템플릿 — 사진으로 시작하는 템플릿(photoFirst, 실물 창작자 P1)은 작품의 Build Log가 있는 편집기 갤러리에서만 나온다.
 * 템플릿 개편 플래그(MEDIA_TEMPLATES_V3)가 꺼져 있으면 개편 전과 같다 (loader · sitemap은 이 함수를 부른다 — 요청마다 플래그를 읽는다)
 */
export const publicTemplates = (o: { v3: boolean } = { v3: mediaTemplatesV3On() }): MediaTemplate[] => listedTemplates(o).filter((t) => !t.photoFirst);
/** 플래그 꺼짐 기준의 공개 목록 (개편 전 4종 — 정적 값이 필요한 곳 · 테스트) */
export const MEDIA_TEMPLATES = publicTemplates({ v3: false });
export type { MediaTemplate };
export type MediaTemplatePurpose = MediaTemplate['purpose'];
// 'technical'은 템플릿 통합(A)으로, 'instructions'는 옛 Instructions Promo가 Cinematic Assembly(build)로 옮겨 가 그 목적의 템플릿이 없어 거르는 칩에서 뺐다 (옛 ?purpose=technical · instructions는 전체 목록)
export const MEDIA_TEMPLATE_PURPOSES: readonly MediaTemplatePurpose[] = ['showcase', 'build'];
/** 공개 상세: 목록에 보이는 템플릿만 (플래그 꺼짐 + 새 템플릿 · 목록에서 뺀 것 · 사진 템플릿은 null — 404) */
export const mediaTemplate = (slug: string | undefined) => { const t = slug ? findTemplate(slug) ?? null : null; return t && publicTemplates().some((x) => x.slug === t.slug) ? t : null; };
/** 지운 템플릿의 옛 주소(/tools/media/templates/satisfying-build)는 옮겨 간 템플릿으로 보낸다. 지금 slug면 null */
export const movedTemplate = (slug: string | undefined): string | null => (slug && retiredTemplateOf(slug) ? retiredTemplateOf(slug)!.to : null);
