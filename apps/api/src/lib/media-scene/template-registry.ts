// 템플릿 slug 등록부 (템플릿 개편 S1) — 의존성 없는 한 곳. 새 템플릿은 여기 한 줄을 더하면 별칭표(template-aliases CURRENT_TEMPLATE_SLUGS) ·
// 프로젝트 열의 slug 표(media-project-config TEMPLATES · DIRECTOR_TEMPLATES · PHOTO_TEMPLATES)가 이것에서 만들어진다.
// MEDIA_TEMPLATES(templates.ts — 이름 · 장면 · 필요한 것)는 정의를 들고 있어 따로 쓰고, media-tplmerge 테스트가 여기와 맞는지 본다 (slug · 이름 · 목적 · 종류).
// 클라이언트 화면(media-project-config)도 읽으니 장면 엔진을 끌어오지 않는다.
// 여기 있는 것 = "열 수 있는" 템플릿 (플래그와 상관없이 — 저장된 프로젝트를 보호한다). 갤러리 · 공개 화면에 "보이는지"는 템플릿의 listed(templates.ts listedTemplates)가 정한다.
//
// family: showcase = 새 프로젝트의 기본 템플릿 · instructions = 설명서 홍보 · director = 디렉터 레시피(모델 필수) · photo = 사진으로 시작 · engine = 전용 장면 엔진 3D 템플릿(모델 필수, 디렉터 레시피가 아니다 — 템플릿 개편의 새 3D 템플릿)
export type TemplateFamily = 'showcase' | 'instructions' | 'director' | 'photo' | 'engine';
export type TemplateEntry = { readonly slug: string; readonly name: string; readonly purpose: 'showcase' | 'build' | 'instructions' | 'technical'; readonly family: TemplateFamily; readonly v3?: true };

export const TEMPLATE_REGISTRY = [
  { slug: 'cinematic-reveal', name: 'Cinematic Showcase', purpose: 'showcase', family: 'showcase' },
  { slug: 'hero-reveal', name: 'Model Tour', purpose: 'showcase', family: 'director' },
  { slug: 'instructions-promo-light', name: 'Instructions Promo', purpose: 'instructions', family: 'instructions' },
  { slug: 'assembly-preview', name: 'Assembly Preview', purpose: 'build', family: 'director' },
  // 템플릿 개편 (MEDIA_TEMPLATES_V3 뒤 — 정의의 listed: 'v3'): 새 3D 템플릿은 사진 템플릿 앞, 3D 묶음 끝에
  { slug: 'exploded-view', name: 'Exploded View', purpose: 'technical', family: 'engine', v3: true },
  { slug: 'infinite-loop', name: 'Infinite Loop', purpose: 'showcase', family: 'director', v3: true },
  { slug: 'satisfying-build-v2', name: 'Satisfying Build', purpose: 'build', family: 'engine', v3: true },
  { slug: 'build-story', name: 'Build Story', purpose: 'build', family: 'engine', v3: true },
  { slug: 'cinematic', name: 'Cinematic', purpose: 'showcase', family: 'engine', v3: true },
  { slug: 'detail-edit', name: 'Detail Edit', purpose: 'showcase', family: 'engine', v3: true },
  { slug: 'instructions-promo', name: 'Instructions Teaser', purpose: 'instructions', family: 'engine', v3: true },
  { slug: 'build-timelapse', name: 'Build Timelapse', purpose: 'build', family: 'photo' },
  { slug: 'before-after', name: 'Before & After', purpose: 'build', family: 'photo' },
  { slug: 'detail-reveal', name: 'Detail Reveal', purpose: 'showcase', family: 'photo' },
  { slug: 'final-brick', name: 'Final Brick', purpose: 'build', family: 'photo' },
  { slug: 'technique-tutorial', name: 'Technique Tutorial', purpose: 'build', family: 'photo' },
  { slug: 'photo-carousel', name: 'Photo carousel', purpose: 'build', family: 'photo' },
] as const satisfies readonly TemplateEntry[];

export type TemplateRegistrySlug = (typeof TEMPLATE_REGISTRY)[number]['slug'];
/** 모든 등록 slug (목록 순서 그대로). 플래그와 상관없이 "열 수 있는" 것 — 목록에 보이는지는 listedTemplates */
export const REGISTRY_SLUGS: readonly TemplateRegistrySlug[] = TEMPLATE_REGISTRY.map((t) => t.slug);
export const registryEntry = (slug: string): TemplateEntry | null => (TEMPLATE_REGISTRY as readonly TemplateEntry[]).find((t) => t.slug === slug) ?? null;
const underscore = (slug: string) => slug.replace(/-/g, '_');
/** 프로젝트 열(밑줄형)의 slug 표: family별 — media-project-config가 TEMPLATES · DIRECTOR_TEMPLATES · PHOTO_TEMPLATES를 이것으로 만든다 */
export const columnTemplates = (family: TemplateFamily): Record<string, { purpose: TemplateEntry['purpose']; name: string }> =>
  Object.fromEntries((TEMPLATE_REGISTRY as readonly TemplateEntry[]).filter((t) => t.family === family).map((t) => [underscore(t.slug), { purpose: t.purpose, name: t.name }]));
/** 이 family의 첫 템플릿 (showcase · instructions — 새 프로젝트의 기본 · 설명서 템플릿) */
export const firstOfFamily = (family: TemplateFamily): { slug: string; name: string } => {
  const t = (TEMPLATE_REGISTRY as readonly TemplateEntry[]).find((x) => x.family === family)!; return { slug: underscore(t.slug), name: t.name };
};
