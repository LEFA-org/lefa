// Media Lab v2 공개 템플릿 (PRD ML-009 · IA-02 · IA-03): 공개 소개 · 템플릿 목록 · 상세가 읽는 데이터.
// 데이터의 원본은 장면 핵심(media-scene/templates.ts)이다 — 공개 화면과 편집기가 같은 4종을 읽는다. 여기서는 공개 화면용 이름만 다시 내보낸다
import { MEDIA_TEMPLATES, findTemplate, type MediaTemplate } from './media-scene/templates';

export { MEDIA_TEMPLATES };
export type { MediaTemplate };
export type MediaTemplatePurpose = MediaTemplate['purpose'];
export const MEDIA_TEMPLATE_PURPOSES: readonly MediaTemplatePurpose[] = ['showcase', 'build', 'instructions', 'technical'];
export const mediaTemplate = (slug: string | undefined) => (slug ? findTemplate(slug) ?? null : null);
