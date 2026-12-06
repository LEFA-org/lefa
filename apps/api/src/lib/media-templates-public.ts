// Media Lab v2 공개 템플릿 4종 (PRD ML-009 · IA-02 · IA-03): 공개 소개 · 템플릿 목록 · 상세가 읽는 데이터.
// replace with ./media-scene/templates when media-v2-scene lands — 필드 이름 · slug는 그쪽 MEDIA_TEMPLATES와 같다 (import만 바꾸면 된다).
// 길이는 첫 안이다. Instructions Promo Light는 표지 · 작품 정보까지만(PDF 페이지는 P1), Technical Showcase Light는 분해 · 강조까지만(실제 구동은 P2)
import type { MediaAspect } from './media-config';

export type MediaTemplatePurpose = 'showcase' | 'build' | 'instructions' | 'technical';
export type MediaTemplateNeedKind = 'model' | 'model_or_photos' | 'cover' | 'details' | 'names' | 'steps' | 'submodels' | 'link' | 'music';
export type MediaTemplate = {
  slug: string;
  name: string;
  description: string;
  purpose: MediaTemplatePurpose;
  /** 고를 수 있는 비율 — 첫 번째가 기본 */
  aspects: readonly MediaAspect[];
  durationS: number;
  scenes: readonly { name: string; seconds: number; summary: string }[];
  needs: readonly { kind: MediaTemplateNeedKind; optional: boolean; note: string }[];
};

export const MEDIA_TEMPLATE_PURPOSES: readonly MediaTemplatePurpose[] = ['showcase', 'build', 'instructions', 'technical'];

export const MEDIA_TEMPLATES: readonly MediaTemplate[] = [
  {
    slug: 'cinematic-reveal', name: 'Cinematic Reveal', purpose: 'showcase', aspects: ['9:16', '16:9', '1:1', '4:5'], durationS: 20,
    description: 'A slow orbit around the model, a short build-up, and a clean reveal with your name. Good for a first reel.',
    scenes: [
      { name: 'Orbit', seconds: 5, summary: 'slow turn around the model' },
      { name: 'Assembly', seconds: 7, summary: 'bricks build up' },
      { name: 'Reveal', seconds: 8, summary: 'final spin with title and your name' },
    ],
    needs: [
      { kind: 'model_or_photos', optional: false, note: 'With photos only, the orbit is replaced by a gentle zoom.' },
      { kind: 'names', optional: false, note: 'Filled in for you. Change them any time.' },
      { kind: 'music', optional: true, note: 'Add music you own or have permission to use.' },
    ],
  },
  {
    slug: 'satisfying-build', name: 'Satisfying Build', purpose: 'build', aspects: ['9:16', '1:1', '4:5', '16:9'], durationS: 20,
    description: 'The model builds itself brick by brick, then turns once so people see the finished build.',
    scenes: [
      { name: 'First bricks', seconds: 3, summary: 'the base appears' },
      { name: 'Build up', seconds: 12, summary: 'bricks land in build order' },
      { name: 'Spin', seconds: 5, summary: 'one turn of the finished model' },
    ],
    needs: [
      { kind: 'model', optional: false, note: 'Photos can’t be taken apart, so this one needs a 3D model.' },
      { kind: 'steps', optional: true, note: 'With steps in the file, the order follows them. Without, Lefa picks an order for the video. It isn’t a real build guide.' },
      { kind: 'music', optional: true, note: 'Add music you own or have permission to use.' },
    ],
  },
  {
    slug: 'instructions-promo-light', name: 'Instructions Promo Light', purpose: 'instructions', aspects: ['4:5', '9:16', '1:1', '16:9'], durationS: 20,
    description: 'Your cover, the key facts about the build, and where people can get the instructions.',
    scenes: [
      { name: 'Cover', seconds: 5, summary: 'your cover image with the title' },
      { name: 'Facts', seconds: 8, summary: 'part count and what’s in the build' },
      { name: 'Where to get it', seconds: 7, summary: 'your link or shop name' },
    ],
    needs: [
      { kind: 'cover', optional: false, note: 'Uses your cover image. Pages from a PDF come later.' },
      { kind: 'details', optional: false, note: 'Part count comes from the model. You can type the rest.' },
      { kind: 'link', optional: true, note: 'Shown as text at the end. Leave it out if you don’t sell instructions.' },
      { kind: 'music', optional: true, note: 'Add music you own or have permission to use.' },
    ],
  },
  {
    slug: 'technical-showcase-light', name: 'Technical Showcase Light', purpose: 'technical', aspects: ['16:9', '9:16', '1:1', '4:5'], durationS: 20,
    description: 'The model pulls apart to show how it’s made, a few parts get highlighted, and it all comes back together.',
    scenes: [
      { name: 'Overview', seconds: 5, summary: 'the whole model turning slowly' },
      { name: 'Explode', seconds: 8, summary: 'parts pull apart in groups' },
      { name: 'Highlight', seconds: 7, summary: 'parts you pick, then back together' },
    ],
    needs: [
      { kind: 'model', optional: false, note: 'Photos can’t be taken apart, so this one needs a 3D model.' },
      { kind: 'submodels', optional: true, note: 'With submodels, parts move in their groups. Without, Lefa groups them by position.' },
      { kind: 'music', optional: true, note: 'Add music you own or have permission to use.' },
    ],
  },
];

export const mediaTemplate = (slug: string | undefined) => MEDIA_TEMPLATES.find((t) => t.slug === slug) ?? null;
