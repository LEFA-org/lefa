// 기본 템플릿 4종 (ML-008 · ML-009 · MLP02 · MLP03 · MLQ01) + 디렉터 레시피 4종 (계획 3.2 — director.ts). MEDIA_TEMPLATES는 공개 화면도 읽는 순수 JSON 데이터 — 함수를 넣지 않는다.
// 템플릿은 처음 프로젝트 그래프를 만드는 입력일 뿐, 이후 사용자가 고친 글자 · 자산 · 음원을 덮어쓰지 않는다 (PRD 4.1)
import { APPROACH_CONFIG } from '../media-approach-config';
import { MEDIA_CONFIG } from '../media-config';
import { CHECK_CONFIG, DIRECTION_CONFIG, ENDING_CONFIG, TITLE_CONFIG } from '../media-direction-config';
import { RECIPES, PURPOSE_OF, compileScenes, modelFacts, pickSpots, planShots, planTourOf, type DirectorRecipe, type TourOptions } from './director';
import type { DirectorSpot } from './director-data';
import { assemblyMotionOf, type ModelInfo } from './evaluate';
import { LOOP_CONFIG, LOOP_SHOWN_VARIANTS } from '../media-loop-config';
import { buildLoopScenes, fitLoopMusic, loopVariantFrom, type LoopVariant } from './loop';
import { carryCameraPaths } from './camera-path';
import { explodedScenes, withExplodedCamera, isExplodedVariant, EXPLODED_DEFAULT_VARIANT } from './exploded';
import { buildScenes, isBuildVariant, isFeelSlug } from './build';
import { dioramaPost, storyBuild, storyToSave, storyTotalSeconds, storyVariantFrom, storyVariantOf, type StoryOptions } from './build-story';
import { STORY_CONFIG, STORY_DEFAULT_VARIANT, STORY_SLUG, STORY_VARIANTS } from '../media-story-config';
import { BUILD_CONFIG, BUILD_DEFAULT_FEEL, BUILD_DEFAULT_VARIANT, BUILD_SLUG, BUILD_VARIANTS } from '../media-build-config';
import { detailEditScenes, withDetailCamera } from './detail-edit';
import { DETAIL_CONFIG, DETAIL_SLUG } from '../media-detail-config';
import { cinematicBackground, cinematicMoodFrom, cinematicPost, cinematicScenes, sameCinematicPost } from './cinematic';
import { SHOWCASE_PACE_CONFIG, SHOWCASE_TOTAL_SECONDS } from '../media-showcase-pace-config';
import { CINEMATIC_CONFIG, CINEMATIC_DEFAULT_MOOD, templateOwnLengthS, WIZARD_DEFAULT_LENGTH_S } from '../media-cinematic-config';
import { instructionsCta, instructionsFactsOf, instructionsScenes, type InstructionsRole } from './instructions';
import { INSTRUCTIONS_CONFIG, INSTRUCTIONS_SLUG } from '../media-instructions-config';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { EXA_CONFIG, EXA_SLUG, isExplodeLevel } from '../media-exploded-assembly-config';
import { explodedAssemblyScenes } from './exploded-assembly';
import { DYA_CONFIG, DYA_SLUG } from '../media-dynamic-assembly-config';
import { dynamicAssemblyScenes } from './dynamic-assembly';
import { ASM_CONFIG, ASM_SLUG, ASM_STYLES, ASM_STYLE_NAMES, asmStyleFrom, ASM_DEFAULT_STYLE, ASM_HIDDEN_3D, ASM_CARD_ORDER } from '../media-assembly-config';
import { anchorEndingTexts } from './ending-anchor';
import { asmGroupsOf, asmKeepOf, asmSpeedOf, buildAssemblyScenes } from './assembly';
import type { AssemblyGroup } from './assembly-sequence';
import { isFilmSlug } from '../media-film-config';
import { turntableOptions, type TurntableSpan } from './turntable';
import { isDarkBackground } from './lighting';
import { createAnimationTrack, createClip, createScene, createTrack, EMPTY_WORK, uniqueId } from './ops';
import { setLength } from '../media-quick';
import { lengthCustomMaxSecondsFor, maxTotalSecondsFor, type ProjectLength } from '../media-length-config';
import { buildPhotoTemplate, CREDIT_TRACK, fitClipsToTotal, isPhotoTemplate, stacksWhenPulled, type PhotoTemplateSlug } from './photo-templates';
import type { PhotoBuild } from './photo-templates';
import { buildDetailReveal, buildFinalBrick, photoCreditOf, setPhotoCredit } from './photo-p2';
import { buildTechnique, isTechniqueTemplate, techniqueOf } from './photo-p3';
import { P3_CONFIG } from '../media-physical-p3-config';
import { EXPLODED_CONFIG, EXPLODED_VARIANTS } from '../media-exploded-config';
import { P2_CONFIG } from '../media-physical-p2-config';
import { backgroundImageIds } from './background-image';
import { PHYSICAL_CONFIG, type PhysicalSpeed } from '../media-physical-p1-config';
import {
  DEFAULT_CAMERA_OPTIONS, DEFAULT_FPS, MEDIA_ASPECTS, SCENE_LIMITS, SCENE_SCHEMA_VERSION, minSceneFrames, secondsToFrames, sortedScenes,
  type AnimationTrack, type AssetRef, type Box, type CameraPreset, type CameraPresetOptions, type Clip, type MediaAspect, type MediaBackground,
  type ProjectDirection, type ProjectSnapshot, type Scene, type TextBinding, type TextStyle, type Track, type TransitionType, type WorkInfo,
} from './schema';
import { hasManualSize, safeZoneRect } from './text';
import { TEXT_STYLE_CONFIG, type TextAnim } from '../media-text-style-config';
import { elementBox } from './media-clip';
import { reflowSnapshot } from './reflow';
import { CTA_TRACK, endingSpan, protectInfo, protectLast } from './ending';
import { carriedDirection } from './direction-carry';
import { fitsOnTrack, lineHeightFrac, refitMovedBoxes } from './text-edit';
import { SLOT_STYLE, textRulesOf, titleLinesIn, titleNeededLines, titleSlotLines, titleSlotLinesOf, type Slot } from './title-slot';
export { SLOT_STYLE, textRulesOf, titleLinesIn, titleNeededLines, titleSlotLines, titleSlotLinesOf } from './title-slot';
import { endingLinkBox, linkBox, linkNeededLines } from './text-home';
export { linkBox, linkNeededLines } from './text-home';

/** 지금 템플릿 (목록 · 공개 화면). 디렉터 레시피 중 detail-shorts · gallery-walk는 지운 것 (템플릿 통합 B — 모델 투어의 배치 · 첫 컷) */
export type MediaTemplateSlug = TemplateRegistrySlug;
// 등록부(template-registry)가 옛 4종 · 디렉터 레시피 · 사진 템플릿을 모두 담는다 — 하나라도 빠지면 컴파일 오류 (새 템플릿은 등록부에 한 줄)
const _registryCoversKnown: ('cinematic-reveal' | 'exploded-assembly' | 'dynamic-assembly' | Exclude<DirectorRecipe, RetiredTemplateSlug> | PhotoTemplateSlug) extends TemplateRegistrySlug ? true : never = true; void _registryCoversKnown;
import type { TemplateRegistrySlug } from './template-registry';
import type { QualityRule } from './quality';
import type { AtmosphereSlug, FeelSlug } from '../media-template-v3-config';
import { TEMPLATE_ALIASES, isRetiredTemplate as isRetired, resolveTemplateSlug, type RetiredTemplateSlug } from './template-aliases';
export { CURRENT_TEMPLATE_SLUGS, TEMPLATE_ALIASES, resolveTemplateSlug, type RetiredTemplateSlug } from './template-aliases';
export type MediaTemplatePurpose = 'showcase' | 'build' | 'instructions' | 'technical';
export type MediaTemplateNeedKind = 'model-or-media' | 'model' | 'work-info' | 'build-steps' | 'cover-image' | 'link-text' | 'music' | 'part-groups';
export type MediaTemplate = {
  slug: MediaTemplateSlug; name: string;
  /** 카드의 한 줄 (MLP02) */
  tagline: string;
  /** 상세의 설명 (MLP03) */
  description: string;
  purpose: MediaTemplatePurpose;
  /** 고를 수 있는 비율 — 첫 번째가 추천 */
  aspects: MediaAspect[];
  durationS: number;
  background: MediaBackground;
  scenes: { name: string; seconds: number; summary: string }[];
  /** 필요한 것 (MLP03 "What it needs"). optional이면 없어도 만들어진다 */
  needs: { kind: MediaTemplateNeedKind; label: string; optional: boolean; note: string }[];
  /** 디렉터 레시피 (director.ts): 장면을 샷 계획으로 만든다. 목적 고르기 칩에는 나오지 않는다 (기본 4종만) */
  director?: true;
  /**
   * 사진으로 시작하는 템플릿 (실물 창작자 P1 — ./photo-templates): 3D 모델 없이 사진만으로 만든다. 사진 프로젝트(모델 없음)의 갤러리 맨 앞에 나오고, 공개 템플릿 화면에는 나오지 않는다.
   * durationMaxS = 길이가 사진 수 × Speed로 정해져서 카드에는 durationS–durationMaxS로 적는다 (TBD — media-physical-p1-config)
   */
  photoFirst?: true; durationMaxS?: number;
  /** 카드에 "{a}–{b} scenes"로 적을 때의 위쪽 끝 (점 수에 따라 장면 수가 바뀌는 Detail Reveal — 실물 창작자 P2) */
  scenesMax?: number;
  // ── 템플릿 개편 메타 (S1 — 모두 선택, JSON만). 안 채우면 지금과 똑같이 동작한다 (아래 templateMetaOf의 기본값이 현재 동작)
  /** 추천 Mood · Feel · Variant. 사람이 고르기 전의 템플릿 모습이다 — 스냅샷에는 사람이 고른 값만 저장하고, 이것은 템플릿을 만들 때 장면에 굽는다 */
  defaults?: TemplateDefaults;
  /** 고를 수 있는 Variant (이름은 영어 키 — 화면이 t()로). defaults.variant는 이 안의 것이다 */
  variants?: TemplateVariant[];
  /** 내보내기 패널의 엔딩 크레딧 기본 체크. 없으면 'on'(전역 기본 OUTRO_CONFIG.defaultOn). 루프는 'off' */
  outroDefault?: 'on' | 'off';
  /** 품질 점검 예외: 이 템플릿에서는 끄는 규칙 (예: 글자 · 엔딩이 없는 루프의 ending · rhythm) */
  checks?: { skip?: QualityRule[] };
  /** 갤러리 · 공개 화면에 보이는지. 없으면 true. 'v3' = MEDIA_TEMPLATES_V3가 켜졌을 때만, 'asm' = MEDIA_ASSEMBLY_V1이 켜졌을 때만 (조립 재설계 S2), false = 목록에 안 나오고 열기만 된다 */
  listed?: boolean | 'v3' | 'asm';
  /** 루프 영상 (첫 프레임과 끝이 이어진다 — 이음새 검사 · 엔딩 끔 안내) */
  loop?: true;
  /** 장면을 만들 때 모델 정보(부품 위치 · 서브모델)를 읽는 템플릿 (디렉터 레시피처럼 — 서버가 모델 패키지를 읽어 넘긴다). 디렉터 레시피가 아닌 것만 적는다 */
  modelInfo?: true;
};
export type TemplateVariant = { slug: string; name: string };
export type TemplateDefaults = { atmosphere?: AtmosphereSlug; feel?: FeelSlug; variant?: string; /** 이벤트 효과음 기본 켬 · 끔 (S8 — 사람이 direction.sfx를 고르기 전) */ sfx?: boolean };
/** 템플릿 메타를 기본값으로 채운 것 (안 채운 템플릿 = 지금 동작: 추천 없음 · Variant 없음 · 엔딩 켬 · 점검 예외 없음 · 보임 · 루프 아님) */
export type TemplateMeta = { defaults: TemplateDefaults; variants: readonly TemplateVariant[]; outroDefault: 'on' | 'off'; skipChecks: readonly QualityRule[]; listed: boolean | 'v3' | 'asm'; loop: boolean };
export function templateMetaOf(t: Pick<MediaTemplate, 'defaults' | 'variants' | 'outroDefault' | 'checks' | 'listed' | 'loop'> | null | undefined): TemplateMeta {
  return { defaults: t?.defaults ?? {}, variants: t?.variants ?? [], outroDefault: t?.outroDefault ?? 'on', skipChecks: t?.checks?.skip ?? [], listed: t?.listed ?? true, loop: t?.loop === true };
}

const MUSIC_NEED = { kind: 'music', label: 'Music isn’t included', optional: true, note: 'Add music you own or have permission to use.' } as const;
const PART_GROUPS_NEED = { kind: 'part-groups', label: 'Submodels or build steps', optional: true, note: 'Details are picked from them. Without them, the video shows the whole model.' } as const;
/** 옛 조립 장면 템플릿의 안내 (지운 Satisfying Build — 옛 프로젝트를 다시 만들 때만 쓴다) */
const OLD_BUILD_STEPS_NEED = { kind: 'build-steps', label: 'Build steps in the file', optional: true, note: 'Without steps, this part shows the outside of the model instead. You can turn on a visual build, which shows the look, not the real order.' } as const;
/** 쇼케이스의 조립 장면 (템플릿 통합 S2): 단계가 없으면 완성된 모델의 짧은 컷 — "Build the model first"를 켜면 보여주기용 조립(아래 → 위) */
const BUILD_STEPS_NEED = { kind: 'build-steps', label: 'Build steps in the file', optional: true, note: 'Without steps, this part shows quick cuts of the finished model. Turn on “Build the model first” for a build that shows the look, not the real order.' } as const;
const WORK_NEED = { kind: 'work-info', label: 'Your work name and creator name', optional: true, note: 'Filled in for you. Change them any time.' } as const;

export const MEDIA_TEMPLATES: MediaTemplate[] = [
  {
    // Cinematic Showcase (템플릿 통합 S2): 예전 Cinematic Reveal + Satisfying Build. slug는 그대로 — 새 프로젝트의 기본이고 저장값 · 테스트가 이 slug를 쓴다
    slug: 'cinematic-reveal', name: 'Cinematic Showcase', tagline: 'Open, build, reveal.',
    description: 'Opens on a slow turn with the work name, builds the model, then turns to its other side with your name and the part count. Turn the build off for quick cuts of the finished model instead.',
    purpose: 'showcase', aspects: ['9:16', '16:9', '1:1', '4:5'], durationS: SHOWCASE_TOTAL_SECONDS, background: 'studio_dark',
    scenes: [
      { name: 'Opening', seconds: SHOWCASE_PACE_CONFIG.seconds.opening, summary: 'Turns slowly and shows the work name.' },
      { name: 'Build', seconds: SHOWCASE_PACE_CONFIG.seconds.build, summary: 'Builds the model up, or cuts quickly between views of the finished model.' },
      { name: 'Reveal', seconds: SHOWCASE_PACE_CONFIG.seconds.reveal, summary: 'Turns one last time and shows the title, your name and the part count.' },
    ],
    needs: [
      { kind: 'model-or-media', label: 'A 3D model, or photos and videos', optional: false, note: 'With photos only, the orbit is replaced by a gentle zoom.' },
      BUILD_STEPS_NEED, WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // Exploded Assembly (목록 둘째 · 3D 모델만): 공간에 퍼져 있던 부품이 시간차로 제자리에 결합한다. 장면은 media-scene/exploded-assembly (Hook · Assembly · Reveal) — 길이는 모델이 정한다 (자동 · 목표 · Full Build).
    // 개편 플래그(MEDIA_TEMPLATES_V3)와 상관없이 목록에 나오고 열린다 (listed 없음 = 항상). Make it yours: 분해 거리 · 분해로 끝내기(Reveal이 다시 흩어진다)
    slug: EXA_SLUG, name: 'Exploded Assembly', tagline: 'Parts spread out in space, then gather into place.', modelInfo: true, checks: { skip: ['rhythm'] },
    description: 'Opens on a close-up of the finished model, then the parts hover spread out in space and gather into place group by group while the camera moves around the model, and ends on the finished model with your name. You can end by letting it fall apart again.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: EXA_CONFIG.seconds.card, background: ATPL_CONFIG.background,
    scenes: [
      { name: 'Hook', seconds: EXA_CONFIG.seconds.hook, summary: 'A close-up of one detail of the finished model.' },
      { name: 'Assembly', seconds: Math.round((EXA_CONFIG.seconds.card - EXA_CONFIG.seconds.hook - EXA_CONFIG.seconds.reveal) * 10) / 10, summary: 'Parts hover spread out, then gather into place group by group.' },
      { name: 'Reveal', seconds: EXA_CONFIG.seconds.reveal, summary: 'The finished model appears with your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t make this video.' },
      { kind: 'build-steps', label: 'Build steps in the file', optional: true, note: 'With steps, parts gather in the real build order. Without them, parts gather from the bottom up, which is a guess and not the real order.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // Dynamic Assembly (목록 셋째 · 3D 모델만): 한 영상에서 장면마다 다른 조립 시퀀스. 모델의 모습(서브모델 · 단계 · 부품 수)으로 어떤 시퀀스를 쓸지 자동으로 정한다 (media-dynamic-assembly-config의 규칙).
    // 장면은 media-scene/dynamic-assembly (Hook · 조립 구간 1~3 · Reveal) — 길이는 모델이 정한다. 장면마다 시퀀스는 장면 속성에서 바꾼다
    slug: DYA_SLUG, name: 'Dynamic Assembly', tagline: 'Each scene builds a different way.', modelInfo: true, checks: { skip: ['rhythm'] },
    description: 'Opens on a close-up of the finished model, then builds it in a few scenes, each with its own way of assembling that fits your model, then slows down for the last big part and ends on a reveal with your name. You can change how any scene builds.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: DYA_CONFIG.seconds.card, background: ATPL_CONFIG.background,
    scenes: [
      { name: 'Hook', seconds: DYA_CONFIG.seconds.hook, summary: 'A close-up of one detail of the finished model.' },
      { name: 'Assembly', seconds: Math.round((DYA_CONFIG.seconds.card - DYA_CONFIG.seconds.hook - DYA_CONFIG.seconds.reveal) * 10) / 10, summary: 'A few build scenes, each with its own assembly style.' },
      { name: 'Reveal', seconds: DYA_CONFIG.seconds.reveal, summary: 'The camera pulls back to the finished model with your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t make this video.' },
      { kind: 'build-steps', label: 'Build steps in the file', optional: true, note: 'With steps, parts follow the real build order. Without them, parts are shown from the bottom up, which is a guess and not the real order.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  // ── 디렉터 레시피 (문서 5장 A · D · E · C). 장면은 director.ts RECIPES — 여기 장면 목록은 공개 화면용 요약
  {
    // Model Tour (템플릿 통합 B): 예전 Hero Reveal + Detail Shorts + Gallery Walk. slug는 hero-reveal 그대로 (저장값 · 테스트). 배치(Compact · Walk)는 모델로 고르고 (director autoTourLayout),
    // 클로즈업 수 · 어디를 · 첫 컷은 Make it yours의 Tour 묶음에서 (media-scene/tour). 여기 장면 목록은 Compact · 클로즈업 둘(공개 화면 · 카드의 요약)
    slug: 'hero-reveal', name: 'Model Tour', tagline: 'The whole model, close-ups you pick, then the other side.', director: true,
    description: 'Opens on the whole model, cuts close to the parts you pick, then shows its other side and ends on your name. Small models get a compact tour. Buildings and big scenes get a walk around the front, the far side and a wide view.',
    purpose: 'showcase', aspects: ['9:16', '16:9', '1:1', '4:5'], durationS: RECIPES['hero-reveal'].seconds, background: 'studio_dark',
    scenes: [
      { name: 'Hero', seconds: 2, summary: 'Shows the finished model at a three-quarter angle.' },
      { name: 'Silhouette', seconds: 3, summary: 'Shows the model from a low angle with the work name.' },
      { name: 'Detail 1', seconds: 3, summary: 'Moves in close on the first detail.' },
      { name: 'Detail 2', seconds: 3, summary: 'Moves in close on a second detail.' },
      { name: 'Other side', seconds: 4, summary: 'Shows the opposite three-quarter angle with the part count.' },
      { name: 'Ending', seconds: 3, summary: 'Shows the whole model with the work name and your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'With photos only, the details are skipped and each photo gets a gentle zoom.' },
      PART_GROUPS_NEED, WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    slug: 'assembly-preview', name: 'Assembly Preview', tagline: 'The real build steps, start to finish.', director: true,
    description: 'The finished model, then its base, the middle steps and the last steps in the real build order from your file, and the finished model again. Only for files with build steps.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: RECIPES['assembly-preview'].seconds, background: 'studio_light',
    scenes: [
      { name: 'Finished model', seconds: 3, summary: 'Shows the finished model with the work name.' },
      { name: 'Base', seconds: 3, summary: 'Shows the first steps.' },
      { name: 'Build steps', seconds: 6, summary: 'Shows the middle steps in order.' },
      { name: 'Last steps', seconds: 4, summary: 'Shows the last steps.' },
      { name: 'Finished model', seconds: 3, summary: 'Shows the other side with the part count.' },
      { name: 'Ending', seconds: 3, summary: 'Shows the work name and your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t show build steps.' },
      { kind: 'build-steps', label: 'Build steps in the file', optional: false, note: 'Only offered when the file has real build steps. The order is never made up.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  // ── 템플릿 개편 S3 (MEDIA_TEMPLATES_V3 뒤): 부품이 나가 머물고 돌아오는 10초. 장면 엔진은 ./exploded — 여기 장면 목록은 카드 · 공개 화면용 다섯 구간의 요약이고
  // 실제 장면은 Whole · Pull apart(나감 · 검사 · 돌아옴이 한 장면 안에서 이어진다 — 부품 위치는 장면 밖으로 이어지지 않는다) · Ending 셋이다
  {
    slug: 'exploded-view', name: 'Exploded View', tagline: 'Parts pull apart, then snap back.', modelInfo: true, listed: 'v3', checks: { skip: ['rhythm'] },
    description: 'Shows the finished model, pulls its parts apart, moves the camera in between them, then puts every part back and returns to the first view. Choose how it comes apart: from the center, in layers, side to side, or by submodel.',
    purpose: 'technical', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: EXPLODED_CONFIG.seconds.total, background: 'studio_dark',
    defaults: { atmosphere: 'pure', feel: 'calm', variant: EXPLODED_DEFAULT_VARIANT, sfx: true }, // 효과음 켬 — 분리 · 재결합 때 결합음이 어울린다 (S8)
    variants: EXPLODED_VARIANTS.map((v) => ({ slug: v, name: v === 'radial' ? 'Radial' : v === 'vertical' ? 'Vertical' : v === 'horizontal' ? 'Horizontal' : 'Submodel' })),
    scenes: [
      { name: 'Whole', seconds: 2, summary: 'Shows the finished model with the work name.' },
      { name: 'Pull apart', seconds: 1.6, summary: 'The parts move apart.' },
      { name: 'Inspect', seconds: 2.2, summary: 'The camera moves in between the parts.' },
      { name: 'Return', seconds: 1.7, summary: 'The parts come back together.' },
      { name: 'Ending', seconds: 2.5, summary: 'Returns to the first view with your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t show parts moving apart.' },
      { kind: 'part-groups', label: 'Submodels, for the Submodel look', optional: true, note: 'Without them, the parts are grouped by where they sit in the model.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // Infinite Loop (템플릿 개편 S4 · 계약서 3장 ⑥): 6초, 글자 없음, 끝에서 처음으로 이어지는 루프. 장면은 media-scene/loop (Variant: Orbit · Expand & Collapse · Build & Break).
    // 엔딩은 기본 끔(붙이면 루프가 끊긴다 — outroDefault), 엔딩 · 리듬 점검은 이 템플릿에서 끈다. 카드의 장면 목록은 기본 Variant(Orbit)
    slug: 'infinite-loop', name: 'Infinite Loop', tagline: 'A short clip that repeats forever.', modelInfo: true, loop: true, listed: 'v3', outroDefault: 'off', checks: { skip: ['ending', 'rhythm'] },
    description: 'A six-second clip whose last frame leads straight into the first, so it repeats without a jump. Pick Orbit or Expand and collapse. No text, and no ending card by default.',
    purpose: 'showcase', aspects: ['9:16', '1:1', '4:5', '16:9'], durationS: LOOP_CONFIG.seconds, background: 'studio_dark',
    defaults: { variant: LOOP_CONFIG.defaultVariant },
    variants: LOOP_SHOWN_VARIANTS.map((v) => ({ slug: v, name: v === 'orbit' ? 'Orbit' : v === 'expand-collapse' ? 'Expand and collapse' : 'Build and break' })), // Build and break는 첫 공개에서 목록에 숨긴다 (LOOP_HIDDEN_VARIANTS)
    scenes: [{ name: 'Orbit', seconds: LOOP_CONFIG.seconds, summary: 'The camera circles the model once and meets itself. Other variants pull the parts apart or build them again.' }],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t make a loop.' },
      MUSIC_NEED,
    ],
  },
  // ── 템플릿 개편 S10 (MEDIA_TEMPLATES_V3 뒤): 완성 모델이 순식간에 분해되고 부품이 점점 빠르게 붙는 12초. 장면 엔진은 ./build — 여기 장면 목록은 카드 · 공개 화면용 여섯 구간의 요약이고
  // 실제 장면은 Burst(Hook) · Build(Start · Accelerate · Slow down · Final click이 한 장면 안에서 이어진다) · Complete 셋이다. 부품 순서는 연출용이다 (실제 조립 단계가 아니다)
  {
    slug: BUILD_SLUG, name: 'Satisfying Build', tagline: 'Bricks snap together, faster and faster.', modelInfo: true, listed: 'v3', checks: { skip: ['rhythm'] },
    description: 'The finished model bursts apart, then the parts snap back together — slowly at first, then faster, and the last brick clicks into place. Choose how they arrive: rain, layers, magnetic or a wave. The order is made for the video, not your real build steps.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: BUILD_CONFIG.seconds.total, background: 'studio_dark',
    defaults: { atmosphere: 'pure', feel: BUILD_DEFAULT_FEEL, variant: BUILD_DEFAULT_VARIANT, sfx: true }, // 효과음 켬 — 결합음 · 마지막 딸깍(S8)
    variants: BUILD_VARIANTS.map((v) => ({ slug: v, name: v === 'rain' ? 'Rain' : v === 'layer' ? 'Layer' : v === 'magnetic' ? 'Magnetic' : 'Wave' })),
    scenes: [
      { name: 'Burst', seconds: 1, summary: 'The finished model bursts apart.' },
      { name: 'Start', seconds: 1.3, summary: 'The first bricks join, slowly.' },
      { name: 'Accelerate', seconds: 4.7, summary: 'The parts join faster and faster.' },
      { name: 'Slow down', seconds: 1.8, summary: 'The last big parts join one by one.' },
      { name: 'Final click', seconds: 0.7, summary: 'The last brick clicks into place.' },
      { name: 'Complete', seconds: 2.5, summary: 'The finished model returns to the first view with your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t show parts snapping together.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  // ── 템플릿 개편 S14 (MEDIA_TEMPLATES_V3 뒤): 실제 조립 단계를 그 순서대로 기록하는 25초. 장면 엔진은 ./build-story — 여기 장면 목록은 카드 · 공개 화면용 요약이고
  // 실제 장면은 Finished model · Build steps(단계마다 부품이 내려앉는다 — 단계가 많으면 이웃한 단계끼리 묶는다) · Finished again 셋이다. 부품 순서는 실제 조립 단계다 (단계가 없는 파일에는 고를 수 없다 — 순서를 지어내지 않는다)
  {
    slug: STORY_SLUG, name: 'Build Story', tagline: 'Your real build, one step at a time.', modelInfo: true, listed: 'v3', checks: { skip: ['rhythm'] },
    description: 'Shows the finished model, then rebuilds it step by step in the real order from your file. The camera follows the part being added, calmly. You can show the step number, fade the earlier parts, or pause when a submodel is done. Only for files with build steps.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: STORY_CONFIG.seconds.total, background: 'studio_light',
    defaults: { atmosphere: 'pure', feel: 'balanced', variant: STORY_DEFAULT_VARIANT }, // 효과음은 꺼진 채로 시작한다 (주인 결정 2026-12-18: Cinematic · Satisfying Build · Exploded View만 켬) — 켜면 단계마다 결합음 · 마지막 딸깍(S8)
    variants: STORY_VARIANTS.map((v) => ({ slug: v, name: v === 'diorama' ? 'Diorama' : 'Classic' })), // Classic = 지금까지의 모습 (저장하지 않는다) · Diorama = 서브어셈블리가 그 자리에서 자라는 야외 디오라마 (30초)
    scenes: [
      { name: 'Finished model', seconds: 2.5, summary: 'Shows the finished model with the work name.' },
      { name: 'Build steps', seconds: 19, summary: 'Builds it again in the real step order, with the camera on the part being added.' },
      { name: 'Finished again', seconds: 3.5, summary: 'Returns to the finished model with your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t show build steps.' },
      { kind: 'build-steps', label: 'Build steps in the file', optional: false, note: 'Only offered when the file has real build steps. The order is never made up.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // Cinematic (템플릿 개편 S9 · 계약서 3장 ①): 모델은 정지하고 카메라와 빛만 움직이는 18초 제품 광고 (조립 장면 없음). 장면은 media-scene/cinematic — 여기 장면 목록은 카드 · 공개 화면용 요약이고
    // 실제 장면은 디테일 후보에 따라 Detail 1~3이다. Mood(Midnight · Pure · Motorsport — direction.atmosphere)가 배경 · 빛 · 후처리 · 카메라 속도를 정한다. 엔딩 켬이면 새 엔딩이 Signature의 글자를 대신한다
    slug: 'cinematic', name: 'Cinematic', tagline: 'A premium product film in 18 seconds.', modelInfo: true, listed: 'v3', checks: { skip: ['rhythm'] },
    description: 'Opens in the dark with light catching only the edges, moves in on a detail, passes along the side, cuts through a few close-ups, then the lights come up on the whole model. The model stays still and only the camera and the light move. Pick Midnight, Pure or Motorsport.',
    purpose: 'showcase', aspects: ['9:16', '16:9', '1:1', '4:5'], durationS: CINEMATIC_CONFIG.seconds.total, background: 'studio_dark',
    defaults: { atmosphere: CINEMATIC_DEFAULT_MOOD, feel: 'balanced', sfx: CINEMATIC_CONFIG.sfx },
    scenes: [
      { name: 'First glimpse', seconds: CINEMATIC_CONFIG.seconds.glimpse, summary: 'Starts dark, with light catching only the edges.' },
      { name: 'Macro', seconds: CINEMATIC_CONFIG.seconds.macro, summary: 'Moves in close on one detail.' },
      { name: 'Silhouette', seconds: CINEMATIC_CONFIG.seconds.silhouette, summary: 'Shows the model from a low angle with light from behind.' },
      { name: 'Tracking', seconds: CINEMATIC_CONFIG.seconds.tracking, summary: 'Passes along the side while the light sweeps over it.' },
      { name: 'Close-up cuts', seconds: CINEMATIC_CONFIG.seconds.detail * CINEMATIC_CONFIG.maxDetails, summary: 'Cuts quickly between a few close-ups.' },
      { name: 'Hero reveal', seconds: CINEMATIC_CONFIG.seconds.hero, summary: 'The lights come up and the whole model is revealed.' },
      { name: 'Signature', seconds: CINEMATIC_CONFIG.seconds.signature, summary: 'Slows down on the whole model with your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t make this film.' },
      { kind: 'part-groups', label: 'Submodels or build steps', optional: true, note: 'Close-ups are picked from them. Without them, close-ups are picked by where parts sit in the model.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // Detail Edit (템플릿 개편 S12 · 계약서 3장 ④): 박자에 맞춘 9초 릴스 — 모델은 정지하고 카메라만 움직인다. 장면은 media-scene/detail-edit — 여기 장면 목록은 카드 · 공개 화면용 요약이고
    // 실제 장면은 Hook · Detail 1~3 · Side pass · Descent · Reveal · Loop back 여덟이다. 글자(작품 이름 · 만든 이 · 부품 수)는 Reveal 장면에 숨긴 줄로만 둔다. 엔딩 크레딧은 전역 기본(켬) — 끝 프레임이 첫 프레임으로 이어지는 것은 영상 자체다
    slug: DETAIL_SLUG, name: 'Detail Edit', tagline: 'Quick close-ups, cut to the beat.', modelInfo: true, listed: 'v3', checks: { skip: ['rhythm', 'ending'] },
    description: 'Nine seconds of fast cuts that swing from one detail to the next, pass along the side, drop in from above and end on the whole model. The last frame leads into the first, so it plays well on repeat. Pick Midnight, Pure or Motorsport. Your work name stays hidden until you show it.',
    purpose: 'showcase', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: DETAIL_CONFIG.seconds.total, background: 'studio_dark',
    defaults: { atmosphere: 'midnight', feel: 'balanced' }, // 소리는 기본 꺼짐 (주인 결정 2026-12-18 — 켜진 채 시작하는 템플릿은 Cinematic · Build · Exploded View뿐). 켜면 Whip Pan마다 휙 소리
    scenes: [
      { name: 'Hook', seconds: DETAIL_CONFIG.seconds.hook, summary: 'The finished model, shown for a moment.' },
      { name: 'Close-up cuts', seconds: DETAIL_CONFIG.seconds.detail * DETAIL_CONFIG.maxDetails, summary: 'Three quick close-ups, each swept in from the side.' },
      { name: 'Side pass', seconds: DETAIL_CONFIG.seconds.side, summary: 'Slides low along the side of the model.' },
      { name: 'Descent', seconds: DETAIL_CONFIG.seconds.descent, summary: 'Drops in from above.' },
      { name: 'Reveal', seconds: DETAIL_CONFIG.seconds.reveal, summary: 'Shows the whole model.' },
      { name: 'Loop back', seconds: DETAIL_CONFIG.seconds.link, summary: 'Turns back into the first frame.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t make this edit.' },
      { kind: 'part-groups', label: 'Submodels or build steps', optional: true, note: 'Close-ups are picked from them. Without them, close-ups are picked by where parts sit in the model.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  // ── 조립 재설계 S2 (MEDIA_ASSEMBLY_V1 뒤 — listed: 'asm'): "조립" 한 장. 조립 스타일(variants)이 조립 엔진을 고른다 (media-scene/assembly ASSEMBLY_STYLE_ENGINES).
  // 장면은 media-scene/assembly (Hook · Assembly · Reveal) — 길이는 모델이 정한다 (자동 · 목표 · Full Build). 스타일은 direction.motion.variant에 남는다 (기본 "설명서처럼"은 저장하지 않는다)
  {
    slug: ASM_SLUG, name: 'Assembly', tagline: 'Pick how your model comes together.', modelInfo: true, listed: 'asm', checks: { skip: ['rhythm'] },
    description: 'Opens on a close-up of the finished model, builds it up in the style you pick, and ends on the finished model with your name. Pick how it comes together: by the manual, one step at a time, or laid out on the floor and built up beside it.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: ASM_CONFIG.seconds.card, background: ATPL_CONFIG.background,
    defaults: { variant: ASM_DEFAULT_STYLE }, variants: ASM_STYLES.map((v) => ({ slug: v, name: ASM_STYLE_NAMES[v] })),
    scenes: [
      { name: 'Hook', seconds: ASM_CONFIG.seconds.hook, summary: 'A close-up of one detail of the finished model.' },
      { name: 'Assembly', seconds: Math.round((ASM_CONFIG.seconds.card - ASM_CONFIG.seconds.hook - ASM_CONFIG.seconds.reveal) * 10) / 10, summary: 'The model comes together in the style you pick.' },
      { name: 'Reveal', seconds: ASM_CONFIG.seconds.reveal, summary: 'The finished model appears with your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t make this video.' },
      { kind: 'build-steps', label: 'Build steps in the file', optional: true, note: 'With steps, parts follow the real build order. Without them, parts are shown from the bottom up, which is a guess and not the real order.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  // ── 사진 템플릿 (실물 창작자 P1 · D16): 작품의 Build Log 사진으로. 장면 길이는 사진 수 × Speed라 여기 seconds는 카드용 요약 (18장 · Medium 기준)
  {
    slug: 'build-timelapse', name: 'Build Timelapse', tagline: 'Your photos, fast-forwarded', photoFirst: true, durationMaxS: 30,
    description: 'Your progress photos play in order, fast. A Day label counts from the first photo’s date. The first photo opens the video and the last one ends it with your name.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: 10, background: 'warm_paper',
    scenes: [
      { name: 'Open', seconds: PHYSICAL_CONFIG.openS, summary: 'Shows the first photo.' },
      { name: 'Timelapse', seconds: 4.5, summary: 'Plays all your photos in order.' },
      { name: 'Final', seconds: PHYSICAL_CONFIG.holdLastS, summary: 'Shows the last photo with your name.' },
    ],
    needs: [{ kind: 'model-or-media', label: 'Photos from your Build Log', optional: false, note: 'At least 3 photos, oldest first. Their dates make the Day labels.' }, MUSIC_NEED],
  },
  {
    slug: 'before-after', name: 'Before & After', tagline: 'The first photo, then the finish', photoFirst: true,
    description: 'One photo of the start and one of the finish, joined by a dissolve, then your name. Pick which two photos to compare.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: 10, background: 'warm_paper',
    scenes: [
      { name: 'Before', seconds: PHYSICAL_CONFIG.beforeAfter.beforeS, summary: 'Shows the first photo.' },
      { name: 'After', seconds: PHYSICAL_CONFIG.beforeAfter.afterS, summary: 'Shows the finished build.' },
      { name: 'Title', seconds: PHYSICAL_CONFIG.beforeAfter.titleS, summary: 'Shows your name.' },
    ],
    needs: [{ kind: 'model-or-media', label: 'Two photos', optional: false, note: 'The start and the finish of the same build.' }, MUSIC_NEED],
  },
  // ── 사진 템플릿 P2 (실물 창작자 · D17): 사진 한 장으로 가까이 보기 · 마지막 벽돌 + 영상 클립. 길이는 점 수 · 클립 길이로 정해서 카드에는 durationS–durationMaxS
  {
    slug: 'detail-reveal', name: 'Detail Reveal', tagline: 'The whole photo, then close-ups', photoFirst: true, scenesMax: P2_CONFIG.focus.maxPoints + 2, durationMaxS: 2 * P2_CONFIG.focus.wholeS + P2_CONFIG.focus.maxPoints * (P2_CONFIG.focus.moveS + P2_CONFIG.focus.hold.defaultS),
    description: 'Shows the whole photo, then the camera moves slowly to the spots you pick and comes back. Pick one to three spots on the photo.',
    purpose: 'showcase', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: 2 * P2_CONFIG.focus.wholeS + P2_CONFIG.focus.moveS + P2_CONFIG.focus.hold.defaultS, background: 'warm_paper',
    scenes: [
      { name: 'Whole', seconds: P2_CONFIG.focus.wholeS, summary: 'Shows the whole photo.' },
      { name: 'Point 1', seconds: P2_CONFIG.focus.moveS + P2_CONFIG.focus.hold.defaultS, summary: 'Moves in close on the spot you pick.' },
      { name: 'Final', seconds: P2_CONFIG.focus.wholeS, summary: 'Shows the whole photo again, with your name.' },
    ],
    needs: [{ kind: 'model-or-media', label: 'One photo', optional: false, note: 'Any photo of your build. You pick where to look closer.' }, MUSIC_NEED],
  },
  {
    slug: 'final-brick', name: 'Final Brick', tagline: 'The last bricks, then the finish', photoFirst: true, durationMaxS: P2_CONFIG.finalBrick.totalMaxS,
    description: 'The last few progress photos, an optional video of the last brick going on, then the finished photo with your name and a credit line.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: P2_CONFIG.finalBrick.totalMinS, background: 'warm_paper',
    scenes: [
      { name: 'Last bricks', seconds: P2_CONFIG.finalBrick.lastPhotos * P2_CONFIG.finalBrick.perPhotoS, summary: 'Shows the last progress photos.' },
      { name: 'Clip', seconds: 0, summary: 'Plays your video, if you add one.' },
      { name: 'Final', seconds: P2_CONFIG.finalBrick.hold.defaultS, summary: 'Shows the finished photo with your name.' },
    ],
    needs: [{ kind: 'model-or-media', label: 'One photo', optional: false, note: 'The finished build. More photos and a video are optional.' }, MUSIC_NEED],
  },
  // ── 사진 템플릿 P3 (실물 창작자 · D18): 단계 사진에 짧은 설명 · 부품 줄 — 영상 또는 정지 슬라이드. 길이는 단계 수 × 단계 시간이라 카드에는 durationS–durationMaxS
  {
    slug: 'technique-tutorial', name: 'Technique Tutorial', tagline: 'Step photos with short captions', photoFirst: true, scenesMax: P3_CONFIG.steps.max + 2, durationMaxS: P3_CONFIG.cardRangeS.max,
    description: 'A title, one scene for each step with a number, a short caption and the parts used, then the result with your credit. Each photo you add becomes one step.',
    purpose: 'build', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: P3_CONFIG.cardRangeS.min, background: 'warm_paper',
    scenes: [
      { name: 'Title', seconds: P3_CONFIG.titleS, summary: 'Shows the finished build and your name.' },
      { name: 'Step 1', seconds: P3_CONFIG.time.defaultS, summary: 'Shows a step photo with a number, a caption and the parts.' },
      { name: 'Result', seconds: P3_CONFIG.resultS, summary: 'Shows the result with your credit.' },
    ],
    needs: [{ kind: 'model-or-media', label: 'One photo', optional: false, note: 'One photo for each step. Add a short caption to each one.' }, MUSIC_NEED],
  },
  {
    slug: 'photo-carousel', name: 'Photo carousel', tagline: 'Step slides to post as images', photoFirst: true, scenesMax: P3_CONFIG.steps.max + 2, durationMaxS: P3_CONFIG.cardRangeS.max,
    description: 'The same step slides as Technique Tutorial, made to post as pictures. Export them together as a .zip or one by one. Made on your device and counted as one image.',
    purpose: 'build', aspects: [P3_CONFIG.carousel.defaultAspect, '1:1', '9:16', '16:9'], durationS: P3_CONFIG.cardRangeS.min, background: 'warm_paper',
    scenes: [
      { name: 'Cover', seconds: P3_CONFIG.titleS, summary: 'Shows the finished build and your name.' },
      { name: 'Step 1', seconds: P3_CONFIG.time.defaultS, summary: 'Shows a step photo with a number, a caption and the parts.' },
      { name: 'Result', seconds: P3_CONFIG.resultS, summary: 'Shows the result with your credit.' },
    ],
    needs: [{ kind: 'model-or-media', label: 'One photo', optional: false, note: 'One photo for each step. Slides are exported as images.' }],
  },
];

/** 다시 만들 수 있는 옛 템플릿: 지운 것 + 같은 slug의 옛 모습 */
/** (cinematic-assembly는 장면 엔진까지 지웠다 — 옛 프로젝트는 쇼케이스로 열리고 옛 글자를 알아보지는 않는다. 정의가 없다) */
export type PastTemplateSlug = Exclude<RetiredTemplateSlug, 'cinematic-assembly'> | 'cinematic-reveal-v1';
type PastSlug = PastTemplateSlug;
/**
 * 옛 템플릿 (템플릿 통합 A): 목록 · 공개 화면에는 없다. 옛 프로젝트의 글자가 옛 템플릿이 둔 그대로인지 알아보려고(applyTemplate의 was) 그때처럼 다시 만들 때만 쓴다
 * — 이것 없이 템플릿을 바꾸면 옛 제목이 사람 것으로 남고 새 제목이 하나 더 생긴다
 */
const RETIRED_TEMPLATES: (Omit<MediaTemplate, 'slug'> & { slug: PastSlug })[] = [
  {
    // Instructions Promo (템플릿 통합 C · 설계 TPL01 · TPL04): 화면 이름에서 "Light"를 뺐다. slug는 그대로 (저장값 · 공개 주소). 마지막 줄 = 설명서 링크 (Words › Closing line)
    slug: 'instructions-promo-light', name: 'Instructions Promo', tagline: 'Cover, facts and your instructions link.',
    description: 'Your cover image, the part count and size, and your instructions link as the last line. Uses your cover and details only, not PDF pages.',
    purpose: 'instructions', aspects: ['1:1', '4:5', '9:16', '16:9'], durationS: 20, background: 'warm_paper',
    scenes: [
      { name: 'Cover', seconds: 6, summary: 'Shows your cover with the title.' },
      { name: 'Facts', seconds: 8, summary: 'Shows the part count and size while the model turns slowly.' },
      { name: 'Get the instructions', seconds: 6, summary: 'Shows your link text and name.' },
    ],
    needs: [
      { kind: 'cover-image', label: 'A cover image', optional: true, note: 'Without one, the first scene shows the model.' },
      { kind: 'model-or-media', label: 'A 3D model, or photos', optional: false, note: 'The facts scene turns the model, or zooms slowly on a photo.' },
      { kind: 'link-text', label: 'Where people can get it', optional: true, note: 'Your own words, like the shop name. Nothing is added for you.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // Instructions Promo 개편 (템플릿 개편 S13 · 계약서 3장 ⑦): 설명서를 알리는 15초. 옛 Instructions Promo(instructions-promo-light)는 그대로 두고 새 slug로 더한다 (S16 갈아타기 전까지).
    // 이름이 옛것과 겹치면 화면의 이름 찾기(토스트 · 레일)가 둘을 함께 잡아서 새 이름은 Instructions Teaser — S16에서 정한다. 장면은 media-scene/instructions — 여기 장면 목록은 카드 · 공개 화면용 요약이고
    // 실제 장면은 있는 정보에 따라 정해진다 (조립 단계 · 표지 사진이 없으면 그 구간은 디테일 컷). 끝맺는 문구는 Closing line이 맡는다 (기본 "Get the instructions")
    slug: INSTRUCTIONS_SLUG, name: 'Instructions Teaser', tagline: 'Show off the build, then point to your instructions.', modelInfo: true, listed: 'v3', checks: { skip: ['rhythm'] },
    description: 'Opens on the finished model, moves in on a few details, shows part of the real build steps if your model has them, then your cover, the part count and size, and a line that points to your instructions. Only what you have is shown: nothing is made up.',
    purpose: 'instructions', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: INSTRUCTIONS_CONFIG.seconds.total, background: 'studio_light',
    defaults: { atmosphere: 'pure', feel: 'balanced' }, // 효과음은 꺼짐 — 주인 결정(2026-12-18): 켜는 템플릿은 Cinematic · Satisfying Build · Exploded View뿐
    scenes: [
      { name: 'Hero', seconds: INSTRUCTIONS_CONFIG.seconds.hero, summary: 'The finished model, at its best.' },
      { name: 'Close-ups', seconds: INSTRUCTIONS_CONFIG.seconds.detail * INSTRUCTIONS_CONFIG.detailCuts, summary: 'Moves in on the main details.' },
      { name: 'Build', seconds: INSTRUCTIONS_CONFIG.seconds.build, summary: 'Shows the last real build steps, or more close-ups without steps.' },
      { name: 'Cover', seconds: INSTRUCTIONS_CONFIG.seconds.cover, summary: 'Shows your cover, or one more close-up without one.' },
      { name: 'Facts', seconds: INSTRUCTIONS_CONFIG.seconds.facts, summary: 'Shows the part count and size.' },
      { name: 'Get the instructions', seconds: INSTRUCTIONS_CONFIG.seconds.closing, summary: 'The whole model with a line that points to your instructions.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'Photos alone can’t make this video.' },
      { kind: 'build-steps', label: 'Build steps in the file', optional: true, note: 'With steps, part of the real build is shown. Without them, that time goes to close-ups.' },
      { kind: 'cover-image', label: 'A cover image', optional: true, note: 'Without one, that time goes to a close-up.' },
      { kind: 'link-text', label: 'Where people can get it', optional: true, note: 'Pick a line like “Get the instructions”, or write your own.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // 통합 전의 Cinematic Reveal (같은 slug의 옛 모습 — 5 / 7 / 8초, 엔딩에 부품 수 없음). 옛 프로젝트의 글자를 알아볼 때만
    slug: 'cinematic-reveal-v1', name: 'Cinematic Reveal', tagline: 'Slow orbit and a clean reveal.',
    description: 'A slow orbit around the model, a short build-up, and a clean reveal with your name. Good for a first reel.',
    purpose: 'showcase', aspects: ['9:16', '16:9', '1:1', '4:5'], durationS: 20, background: 'studio_dark',
    scenes: [
      { name: 'Orbit', seconds: 5, summary: 'Turns slowly around the model.' },
      { name: 'Assembly', seconds: 7, summary: 'The bricks build up.' },
      { name: 'Reveal', seconds: 8, summary: 'Turns one last time and shows the title and your name.' },
    ],
    needs: [],
  },
  {
    slug: 'satisfying-build', name: 'Satisfying Build', tagline: 'Bricks assemble, then a spin.',
    description: 'Every brick lands in build order, then the finished model turns to its other side with its part count.',
    purpose: 'build', aspects: ['9:16', '1:1', '4:5', '16:9'], durationS: 20, background: 'studio_light',
    scenes: [
      { name: 'Start', seconds: 2, summary: 'Shows the stage and your title.' },
      { name: 'Build', seconds: 13, summary: 'The bricks land one after another.' },
      { name: 'Spin', seconds: 5, summary: 'Turns a quarter and shows the part count.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'With photos only, each photo gets a gentle zoom instead of the build.' },
      OLD_BUILD_STEPS_NEED,
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    slug: 'technical-showcase-light', name: 'Technical Showcase Light', tagline: 'Explode and highlight parts.',
    description: 'A steady look, the parts moving apart and back, then one part group highlighted while the rest dims. It shows the parts, not how a mechanism moves.',
    purpose: 'technical', aspects: ['16:9', '1:1', '4:5', '9:16'], durationS: 20, background: 'brick_red',
    scenes: [
      { name: 'Overview', seconds: 5, summary: 'Holds a steady three-quarter view.' },
      { name: 'Explode', seconds: 9, summary: 'The parts move apart and come back.' },
      { name: 'Detail', seconds: 6, summary: 'Highlights one part group and dims the rest.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'With photos only, each photo gets a gentle zoom instead.' },
      WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // 템플릿 통합 B에서 모델 투어로 합쳤다 ("Start with a close-up"). 옛 프로젝트의 글자를 알아볼 때만 — 장면은 director RECIPES['detail-shorts']
    slug: 'detail-shorts', name: 'Detail Shorts', tagline: 'Three details, then the whole model.', director: true,
    description: 'Three quick close-ups of the details that stand out, then the whole model with its part count, and an ending with your name. Made for short vertical videos.',
    purpose: 'showcase', aspects: ['9:16', '4:5', '1:1', '16:9'], durationS: RECIPES['detail-shorts'].seconds, background: 'studio_dark',
    scenes: [
      { name: 'Detail 1', seconds: 2, summary: 'Shows the detail that stands out most.' },
      { name: 'Detail 2', seconds: 3, summary: 'Shows a second detail.' },
      { name: 'Detail 3', seconds: 3, summary: 'Shows a third detail.' },
      { name: 'Other side', seconds: 4, summary: 'Goes back to the whole model with the part count.' },
      { name: 'Ending', seconds: 3, summary: 'Shows the work name and your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'With photos only, the details are skipped and each photo gets a gentle zoom.' },
      PART_GROUPS_NEED, WORK_NEED, MUSIC_NEED,
    ],
  },
  {
    // 템플릿 통합 B에서 모델 투어의 Walk 배치로 합쳤다. 옛 프로젝트의 글자를 알아볼 때만 — 장면은 director RECIPES['gallery-walk']
    slug: 'gallery-walk', name: 'Gallery Walk', tagline: 'Front, sides and details of a building.', director: true,
    description: 'For buildings and dioramas: the whole silhouette, the front and its size, a main area, the far side, a close detail and a wide view, then the work name and your name.',
    purpose: 'showcase', aspects: ['16:9', '1:1', '4:5', '9:16'], durationS: RECIPES['gallery-walk'].seconds, background: 'studio_light',
    scenes: [
      { name: 'Silhouette', seconds: 3, summary: 'Shows the whole model from the front.' },
      { name: 'Front and size', seconds: 4, summary: 'Shows a straight front view with the name and size.' },
      { name: 'Detail 1', seconds: 4, summary: 'Shows a main area up close.' },
      { name: 'Far side', seconds: 4, summary: 'Shows the back of the model.' },
      { name: 'Detail 2', seconds: 4, summary: 'Shows a second area up close.' },
      { name: 'Wide view', seconds: 3, summary: 'Shows the whole model from higher up.' },
      { name: 'Ending', seconds: 3, summary: 'Shows the work name and your name.' },
    ],
    needs: [
      { kind: 'model', label: 'A 3D model', optional: false, note: 'With photos only, the details are skipped and each photo gets a gentle zoom.' },
      PART_GROUPS_NEED, WORK_NEED, MUSIC_NEED,
    ],
  },
];
/** 정의를 남기지 않고 지운 템플릿의 옛 이름 (retiredTemplateOf의 안내용) */
const REMOVED_NAMES = { 'cinematic-assembly': 'Cinematic Assembly' } as const;
/** 지운 템플릿이면 그 옛 이름과 옮겨 간 템플릿 (옛 프로젝트 안내 — 한 번만 보인다). 아니면 null */
export function retiredTemplateOf(slug: string | null | undefined): { slug: RetiredTemplateSlug; name: string; to: MediaTemplateSlug; removed: boolean } | null {
  const s = slug ?? ''; if (!isRetired(s)) return null;
  // Technical Showcase Light는 합친 것이 아니라 지운 것 (설계 TPL06 — "That template was removed"). Detail Shorts · Gallery Walk는 모델 투어에 합쳤다 (B)
  return { slug: s, name: RETIRED_TEMPLATES.find((t) => t.slug === s)?.name ?? REMOVED_NAMES[s as 'cinematic-assembly'], to: TEMPLATE_ALIASES[s], removed: s === 'technical-showcase-light' };
}
/** 같은 slug의 옛 모습 (그때 만든 글자도 템플릿 글자로 알아본다 — applyTemplate) */
const PAST_VERSIONS: Partial<Record<string, PastSlug[]>> = { 'cinematic-reveal': ['cinematic-reveal-v1'] };
/** 지금 템플릿 (옛 slug는 옮겨 간 템플릿) — 이름 · 목적 · 갤러리 강조 · 디렉터인지 */
export const findTemplate = (slug: string): MediaTemplate | null => { const to = resolveTemplateSlug(slug); return to ? MEDIA_TEMPLATES.find((t) => t.slug === to)! : null; };
/**
 * 갤러리 · 공개 화면에 보이는 템플릿 (MEDIA_TEMPLATES 순서 그대로). 플래그(MEDIA_TEMPLATES_V3)가 꺼져 있으면 개편 전의 10개와 정확히 같다.
 * 열기 · 이름표 · 템플릿 바꾸기는 이것이 아니라 findTemplate · resolveTemplateSlug를 쓴다 (저장된 프로젝트는 목록에 없어도 열린다)
 */
export const listedTemplates = (o: { v3: boolean; asm?: boolean }): MediaTemplate[] => {
  const list = MEDIA_TEMPLATES.filter((t) => { const l = templateMetaOf(t).listed; return l === true || (l === 'v3' && o.v3) || (l === 'asm' && o.asm === true); });
  // 조립 재설계(MEDIA_ASSEMBLY_V1)가 켜지면 3D 묶음의 앞에 조립 · 모델 투어 순서 (조립이 첫 번째). 숨기는 것은 갤러리가 한다 (hiddenByAssembly — 사진만인 프로젝트는 쇼케이스가 기본 템플릿이라 목록에서 빼지 않는다)
  if (!o.asm) return list;
  const first = ASM_CARD_ORDER.flatMap((slug) => list.filter((t) => t.slug === slug));
  return [...first, ...list.filter((t) => !ASM_CARD_ORDER.includes(t.slug))];
};
/** MEDIA_ASSEMBLY_V1이 켜졌을 때 3D 프로젝트의 새 선택에서 숨기는 옛 3D 템플릿인지 (저장된 프로젝트는 그대로 열리고 저장되고 내보내진다) */
export const hiddenByAssembly = (slug: string): boolean => ASM_HIDDEN_3D.includes(slug);
/** 새 프로젝트를 이 템플릿으로 만들 수 있는지: 개편 플래그 뒤의 템플릿(listed 'v3' · 'asm')은 그 플래그가 켜졌을 때만. 열기 · 저장은 이것을 보지 않는다. slug는 하이픈형 · 밑줄형 모두 */
export const templateUsable = (slug: string, o: { v3: boolean; asm?: boolean }): boolean => {
  const t = findTemplate(slug.replace(/_/g, '-')); const l = t ? templateMetaOf(t).listed : true;
  return !t || (l !== 'v3' && l !== 'asm') || (l === 'v3' && o.v3) || (l === 'asm' && o.asm === true);
};
/** 이 템플릿으로 내보낼 때 엔딩 크레딧의 기본 체크 (템플릿 메타 — 모르는 slug · 옛 slug는 켬) */
// 영상 프리셋(./film)은 템플릿 목록 · 갤러리에 없다. 여기서 필요한 것만: 엔딩 카드는 기본 꺼짐(붙이면 반복이 끊긴다), 리듬 · 끝 장면 검사는 건너뛴다
export const outroDefaultOn = (slug: string | null | undefined): boolean => !isFilmSlug(slug) && templateMetaOf(findTemplate(slug ?? '')).outroDefault === 'on';
/** 이 템플릿에서 품질 점검이 끄는 규칙 */
export const skippedChecksOf = (slug: string | null | undefined): readonly QualityRule[] => isFilmSlug(slug) ? ['rhythm', 'ending'] : templateMetaOf(findTemplate(slug ?? '')).skipChecks;
export const isLoopTemplate = (slug: string | null | undefined): boolean => templateMetaOf(findTemplate(slug ?? '')).loop;
/** 이 스냅샷을 만든 템플릿 그대로 (옛 slug면 지운 템플릿의 정의) — 그 템플릿이 둔 배경 · 장면 길이를 알아볼 때. 모르면 null */
export const sourceTemplate = (slug: string | null | undefined): MediaTemplate | null =>
  (MEDIA_TEMPLATES.find((t) => t.slug === slug) ?? (RETIRED_TEMPLATES.find((t) => t.slug === slug) as MediaTemplate | undefined)) ?? null;

// ── 장면 만드는 법 (공개 데이터와 따로) ──
/** rhythm: false = 장면 길이를 정할 때 글자 장면으로 세지 않는다 (나중에 더한 글자 — 그 템플릿의 장면 길이를 바꾸지 않게) */
type TextPlan = { binding: TextBinding; slot: Slot; from: number; to: number; content?: 'cta'; rhythm?: false; /** 글자 클립의 content를 정해서 넣는다 (Build Story의 단계 표시 — step-number) */ stepContent?: string; /** 나타날 때 서서히 켜지 않는다 (묶음마다 바뀌는 단계 표시) */ noFade?: true };
type AnimPlan = Pick<AnimationTrack, 'kind' | 'order' | 'unit' | 'direction' | 'distanceStuds' | 'distanceFit' | 'easing' | 'spinDeg' | 'dimOthers'> & Partial<Pick<AnimationTrack, 'reach'>> & { from: number; to: number };
type ScenePlan = {
  preset: CameraPreset; camera?: Partial<CameraPresetOptions>; anim?: AnimPlan;
  /** orbit 각도를 장면 길이로 정한다 (부호 = 도는 쪽) */
  sweep?: 1 | -1;
  /** sweep의 빠르기 배수 (없으면 1 — 초당 DIRECTION_CONFIG.orbit.degPerSecond). 쇼케이스만 쓴다 (SHOWCASE_PACE_CONFIG.speed) */
  pace?: number;
  /** 마지막 장면: 영웅 각도에서 반대쪽 3/4까지 */
  final?: true;
  /** 턴테이블 (./turntable): 영상 전체를 도는 하나의 회전의 한 구간 — 각도 · 방향 · 고도 · 이징은 장면 시간이 정한다 (sweep · final · camera.elevationDeg · camera.push는 쓰지 않는다) */
  turntable?: true;
  transition: { type: TransitionType; seconds: number }; texts: TextPlan[]; cover?: boolean;
};
// reach: 부품마다 자리 곁에서 짧게 (2026-12-22 — 쇼케이스 Build가 모델 대각선의 2배 넘게 퍼졌다)
const assemble = (o: Partial<AnimPlan> = {}): AnimPlan => ({ kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceStuds: 40, easing: 'ease-out', spinDeg: 0, dimOthers: 0.6, from: 0, to: 0.9, reach: APPROACH_CONFIG.reach.showcase, ...o });
// 카메라 (계획 3.1 · 3.2, media-direction-config): 모든 모델 장면이 상자 기준 맞춤(fill)으로 글자를 피한 자리를 채우고 영웅 각도(heroAzimuth)에서 시작한다.
// 움직임은 작게: orbit은 장면 길이 × 초당 각도(sweep의 부호 = 도는 쪽), 영웅 · 디테일 장면은 작은 dolly-in(push), 마지막 장면은 반대쪽 3/4까지(final).
// 전환은 모두 하드 컷 — 템플릿 네 개 모두 같은 모델의 각도만 바뀌어 디졸브가 필요한 곳이 없다 (계획 6장 결정 2)
const CUT = { type: 'cut', seconds: 0 } as const;
const D = DIRECTION_CONFIG;
type ClassicSlug = Exclude<MediaTemplateSlug | PastSlug, DirectorRecipe | PhotoTemplateSlug | 'infinite-loop'>; // 루프는 자체 엔진 (media-scene/loop)
const CINEMATIC_OPEN: ScenePlan = { preset: 'orbit', sweep: -1, camera: { elevationDeg: 15 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] };
// 실제 단계로 조립하는 동안 "N% built" (편집기 D5 결정 8 — 장면 길이는 그대로). 단계가 없으면 이 글자를 두지 않는다 (아래 조립 장면)
const CINEMATIC_BUILD: ScenePlan = { preset: 'orbit', sweep: 1, camera: { elevationDeg: 25, easing: 'linear' }, anim: assemble(), transition: CUT, texts: [{ binding: 'build-progress', slot: 'detail', from: 0, to: 1, rhythm: false }] };
// 쇼케이스(현재 버전)만: 도는 빠르기 × SHOWCASE_PACE_CONFIG.speed. 옛 쇼케이스(v1) · 다른 템플릿은 위 둘 그대로
const SHOWCASE_OPEN: ScenePlan = { ...CINEMATIC_OPEN, pace: SHOWCASE_PACE_CONFIG.speed };
const SHOWCASE_BUILD: ScenePlan = { ...CINEMATIC_BUILD, pace: SHOWCASE_PACE_CONFIG.speed };
const PLANS: Record<ClassicSlug, ScenePlan[]> = {
  // Exploded View: 장면은 모델이 있을 때 ./exploded가 만든다 (셋). 이 줄은 모델 없이(사진만) 열었을 때 다른 3D 템플릿처럼 사진 장면으로 이어 가는 다섯 구간 자리
  'exploded-view': [
    { preset: 'orbit', camera: { elevationDeg: 16 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] },
    { preset: 'orbit', camera: { elevationDeg: 16 }, transition: CUT, texts: [] },
    { preset: 'orbit', camera: { elevationDeg: 16 }, transition: CUT, texts: [] },
    { preset: 'orbit', camera: { elevationDeg: 16 }, transition: CUT, texts: [] },
    { preset: 'orbit', final: true, camera: { elevationDeg: 16 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  // Satisfying Build: 장면은 모델이 있을 때 ./build가 만든다 (셋). 이 줄은 모델 없이(사진만) 열었을 때 이어 가는 여섯 구간 자리
  'satisfying-build-v2': [
    { preset: 'orbit', camera: { elevationDeg: 18 }, transition: CUT, texts: [] },
    { preset: 'orbit', camera: { elevationDeg: 18 }, transition: CUT, texts: [] },
    { preset: 'orbit', camera: { elevationDeg: 18 }, transition: CUT, texts: [] },
    { preset: 'orbit', camera: { elevationDeg: 18 }, transition: CUT, texts: [] },
    { preset: 'orbit', camera: { elevationDeg: 18 }, transition: CUT, texts: [] },
    { preset: 'orbit', final: true, camera: { elevationDeg: 18 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  // Build Story: 장면은 모델이 있을 때 ./build-story가 만든다 (셋). 이 줄은 모델 없이(사진만) 열었을 때 이어 가는 자리 (갤러리가 사진 프로젝트에는 이 템플릿을 뺀다)
  'build-story': [
    { preset: 'orbit', camera: { elevationDeg: 22 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] },
    { preset: 'orbit', camera: { elevationDeg: 22 }, transition: CUT, texts: [] },
    { preset: 'orbit', final: true, camera: { elevationDeg: 22 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  // Cinematic: 장면은 모델이 있을 때 ./cinematic이 만든다. 이 줄은 모델 없이(사진만) 열었을 때 다른 3D 템플릿처럼 사진 장면으로 이어 가는 일곱 구간 자리
  cinematic: [
    ...[0, 1, 2, 3, 4, 5].map((i): ScenePlan => ({ preset: 'orbit', camera: { elevationDeg: 10 + i }, transition: CUT, texts: i === 0 ? [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] : [] })),
    { preset: 'orbit', final: true, camera: { elevationDeg: 12 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  // Detail Edit: 장면은 모델이 있을 때 ./detail-edit이 만든다. 이 줄은 모델 없이(사진만) 열었을 때 이어 가는 여섯 구간 자리 (글자 줄은 모두 숨긴다)
  'detail-edit': [
    ...[0, 1, 2, 3, 4].map((i): ScenePlan => ({ preset: 'orbit', camera: { elevationDeg: 10 + i }, transition: CUT, texts: i === 4 ? [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.2, to: 1 }] : [] })),
    { preset: 'orbit', final: true, camera: { elevationDeg: 12 }, transition: CUT, texts: [] },
  ],
  // Exploded Assembly · Dynamic Assembly: 장면은 모델이 있을 때 각자의 엔진이 만든다. 이 줄은 모델 없이(사진만) 열었을 때 이어 가는 자리 (갤러리가 사진 프로젝트에는 이 템플릿을 뺀다)
  'exploded-assembly': [
    { preset: 'orbit', camera: { elevationDeg: 14 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] },
    { preset: 'orbit', camera: { elevationDeg: 20 }, transition: CUT, texts: [] },
    { preset: 'orbit', final: true, camera: { elevationDeg: 14 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  assembly: [
    { preset: 'orbit', camera: { elevationDeg: 14 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] },
    { preset: 'orbit', camera: { elevationDeg: 20 }, transition: CUT, texts: [] },
    { preset: 'orbit', final: true, camera: { elevationDeg: 14 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  'dynamic-assembly': [
    { preset: 'orbit', camera: { elevationDeg: 14 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] },
    { preset: 'orbit', camera: { elevationDeg: 20 }, transition: CUT, texts: [] },
    { preset: 'orbit', final: true, camera: { elevationDeg: 14 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  // Instructions Promo (S13): 장면은 모델이 있을 때 ./instructions가 만든다. 이 줄은 모델 없이(사진만) 열었을 때 다른 3D 템플릿처럼 사진 장면으로 이어 가는 여섯 구간 자리
  'instructions-promo': [
    ...[0, 1, 2, 3, 4].map((i): ScenePlan => ({ preset: 'orbit', camera: { elevationDeg: 10 + i }, transition: CUT, texts: i === 0 ? [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] : [] })),
    { preset: 'orbit', final: true, camera: { elevationDeg: 12 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }, { binding: 'custom', content: 'cta', slot: 'title', from: 0.1, to: 1 }] },
  ],
  // 쇼케이스 (템플릿 통합 S2): 여는 장면 · 조립(스위치를 끄면 완성된 모델의 짧은 컷) · 반대쪽으로 돌며 제목 · 만든 이 · 부품 수 (옛 Satisfying Build의 끝)
  'cinematic-reveal': [
    SHOWCASE_OPEN, SHOWCASE_BUILD,
    // 엔딩: 끝 프레임까지 같은 빠르기로 돈다 (SHOWCASE_PACE_CONFIG.revealEasing — ease-in-out이면 컷 직후 · 끝에서 멈춘 듯 보였다)
    { preset: 'orbit', final: true, camera: { elevationDeg: 12, easing: SHOWCASE_PACE_CONFIG.revealEasing }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }, { binding: 'part-count', slot: 'detail', from: 0.2, to: 1 }] },
  ],
  'cinematic-reveal-v1': [
    CINEMATIC_OPEN, CINEMATIC_BUILD,
    { preset: 'orbit', final: true, camera: { elevationDeg: 12 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] },
  ],
  'satisfying-build': [
    { preset: 'dolly', camera: { push: D.push.hero }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] },
    { preset: 'orbit', sweep: 1, camera: { elevationDeg: 25, easing: 'linear' }, anim: assemble({ distanceStuds: 30, to: 1 }), transition: CUT, texts: [{ binding: 'build-progress', slot: 'detail', from: 0, to: 1 }] },
    { preset: 'orbit', final: true, camera: { elevationDeg: 12 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }, { binding: 'part-count', slot: 'sub', from: 0.2, to: 1 }] },
  ],
  // 설명서 홍보: 표지 · 사실 · 링크가 컷으로 바뀌어도 카메라는 하나의 턴테이블 (이전에는 표지 · 링크 장면은 서 있고 사실 장면만 ease-in-out으로 돌다 컷에서 되돌아갔다)
  'instructions-promo-light': [
    { preset: 'orbit', turntable: true, cover: true, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.2, to: 1 }] },
    { preset: 'orbit', turntable: true, transition: CUT, texts: [{ binding: 'part-count', slot: 'detail', from: 0.1, to: 1 }, { binding: 'dimensions', slot: 'sub', from: 0.2, to: 1 }] },
    { preset: 'orbit', turntable: true, transition: CUT, texts: [{ binding: 'custom', content: 'cta', slot: 'title', from: 0.1, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.2, to: 1 }] },
  ],
  'technical-showcase-light': [
    { preset: 'orbit', sweep: -1, camera: { elevationDeg: 15 }, transition: CUT, texts: [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }] },
    { preset: 'orbit', sweep: 1, camera: { elevationDeg: 20, easing: 'linear' }, anim: { ...assemble(), kind: 'explode', direction: 'outward', distanceStuds: 24, distanceFit: D.explodeFit, easing: 'ease-in-out', from: 0.05, to: 0.95 }, transition: CUT, texts: [{ binding: 'part-count', slot: 'detail', from: 0.1, to: 1 }] },
    { preset: 'dolly', camera: { push: D.push.detail }, anim: { ...assemble(), kind: 'highlight', dimOthers: 0.7, easing: 'ease-in-out', from: 0.1, to: 1 }, transition: CUT, texts: [{ binding: 'creator', slot: 'sub', from: 0.2, to: 1 }] },
  ],
};
/** 장면 길이(초)에 맞춘 orbit 각도 (도, 부호 = 도는 쪽) */
export function orbitSweepDeg(seconds: number, sign: 1 | -1): number {
  const o = DIRECTION_CONFIG.orbit;
  return sign * Math.round(Math.min(o.maxDeg, Math.max(o.minDeg, seconds * o.degPerSecond)));
}
/**
 * 템플릿 장면의 카메라 옵션: 상자 맞춤 + 장면 길이에 맞춘 각도 (마지막 장면은 반대쪽 3/4까지 ease-in-out).
 * 턴테이블 장면(plan.turntable)은 영상 시간 구간(at: 이 장면의 프레임 구간 · 영상 전체 길이)이 각도 · 방향 · 고도를 정한다
 */
function planCamera(plan: ScenePlan, seconds: number, at?: { span: TurntableSpan; totalFrames: number; fps: number }): CameraPresetOptions {
  const turn = plan.final ? { turnDeg: -DIRECTION_CONFIG.finalTurnDeg, easing: plan.camera?.easing ?? ('ease-in-out' as const) } : plan.sweep ? { turnDeg: orbitSweepDeg(seconds * (plan.pace ?? 1), plan.sweep) } : {};
  const tt = plan.turntable && at ? turntableOptions(at.span, at.totalFrames, at.fps) : {};
  return { ...DEFAULT_CAMERA_OPTIONS, fill: DIRECTION_CONFIG.fill.target, ...plan.camera, ...turn, ...tt };
}

/** 템플릿이 정한 글자색: 어두운 배경엔 흰색, 밝은 배경엔 검정 */
export const TEMPLATE_TEXT_COLOR = { dark: '#ffffff', light: '#161616' } as const;
export const textColorOn = (bg: MediaBackground): string => (isDarkBackground(bg) ? TEMPLATE_TEXT_COLOR.dark : TEMPLATE_TEXT_COLOR.light);
/**
 * 배경이 바뀌면 템플릿 글자색(흰색 · 검정)만 배경에 맞춰 바꾼다 — 사용자가 고른 다른 색은 그대로 (Quick Create 배경 · 템플릿 바꾸기).
 * 거의 불투명한 글자 상자(단계 번호 알약) 위의 글자는 장면 배경이 아니라 상자 색에 맞춰 둔 것이라 건드리지 않는다 — 배경에 맞추면 글자가 상자와 같은 색이 되어 안 보인다
 */
export function readableOn(c: Clip, bg: MediaBackground): Clip {
  const color = c.textStyle?.color;
  if (!c.textStyle || (color !== TEMPLATE_TEXT_COLOR.dark && color !== TEMPLATE_TEXT_COLOR.light)) return c;
  if (c.textStyle.background && c.textStyle.background.opacity >= TEXT_STYLE_CONFIG.backdropOpacityMin) return c;
  const next = textColorOn(bg);
  return color === next ? c : { ...c, textStyle: { ...c.textStyle, color: next } };
}
/** 템플릿 글자 자리. titleLines = 제목 자리의 줄 수 (결정 7 — 긴 제목은 두 줄, 아래 끝은 그대로 둘째 줄 바로 위) */
export function slotBox(aspect: MediaAspect, slot: Slot, titleLines = 1): Box {
  const z = safeZoneRect(aspect); const [w, h] = MEDIA_CONFIG.image.size[aspect];
  const u = Math.min(w, h) / 1080; const lh = (px: number) => (px * 1.3 * u) / h;
  const sub = lh(SLOT_STYLE.sub.size), title = lh(SLOT_STYLE.title.size) * titleLines, detail = lh(SLOT_STYLE.detail.size);
  if (slot === 'detail') return { x: z.x, y: z.y, w: z.w, h: detail };
  if (slot === 'sub') return { x: z.x, y: z.y + z.h - sub, w: z.w, h: sub };
  return { x: z.x, y: z.y + z.h - sub - title, w: z.w, h: title };
}


/**
 * 작품 이름이 바뀐 뒤 제목 자리의 줄 수를 맞춘다 (결정 7): 제목 자리 그대로인 작품 이름 글자만 — 아래 끝은 그대로, 높이 = 줄 수 × 줄 높이.
 * 사람이 옮기거나(Clip.moved) 크기를 바꾼 글자 · 잠근 것은 그대로. 바뀌면 엔딩의 주소 줄도 맞춘다 (fitEndingLink). 바뀐 것이 없으면 같은 스냅샷.
 * measureAspect = 줄 수를 잴 비율 (비율을 바꿀 때: 새 비율의 줄 수로 맞춘 뒤 reflowSnapshot이 위아래 순서를 지켜 옮긴다 — media-quick setAspect)
 */
const sameBox = (a: Box | null, b: Box | null) => !!a && !!b && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 && Math.abs(a.w - b.w) < 1e-9 && Math.abs(a.h - b.h) < 1e-9;
export function fitTitleBoxes(s: ProjectSnapshot, measureAspect: MediaAspect = s.aspect): ProjectSnapshot {
  const rules = [textRulesOf(s), SLOT_STYLE];
  let changed = false;
  const tracks = s.tracks.map((t) => {
    if (t.type !== 'text' || t.locked) return t;
    const clips = t.clips.map((c) => {
      if (c.locked || !c.box || !c.textStyle || c.text?.binding !== 'title' || c.targetIds.length) return c;
      if (c.moved) {
        // 사람이 옮긴 제목: 자리(x · y)는 그대로, 높이만 이름의 줄 수에 맞춘다 — 비율마다 따로 둔 자리도 그 비율에서 잰 줄 수로 (줄이지는 않는다)
        const st = c.textStyle;
        const fit = refitMovedBoxes(c, s.aspect, st.size, st.size, (a) => titleSlotLines(a === s.aspect ? measureAspect : a, s.work.title, st));
        if (sameBox(fit.box, c.box) && Object.entries(fit.boxes ?? {}).every(([a, b]) => sameBox(b!, c.boxes?.[a as MediaAspect] ?? null))) return c;
        changed = true; return { ...c, ...fit };
      }
      const rule = rules.find((r) => r.title.size === c.textStyle!.size && titleSlotLinesOf(s.aspect, c.box!, r) !== null);
      if (!rule) return c;
      const want = titleSlotLines(measureAspect, s.work.title, c.textStyle);
      if (want === titleSlotLinesOf(s.aspect, c.box, rule)) return c;
      const h = lineHeightFrac(s.aspect, c.textStyle.size) * want; const bottom = c.box.y + c.box.h;
      changed = true;
      return { ...c, box: { ...c.box, y: bottom - h, h } };
    });
    return clips.every((c, i) => c === t.clips[i]) ? t : { ...t, clips };
  });
  return changed ? fitEndingLink({ ...s, tracks }) : s;
}

/**
 * 상자가 주소 줄 자리(안전영역 폭, 아래 끝이 제목 · 둘째 줄 바로 위)에 놓여 있으면 어느 글자 위인지, 아니면 null (사람이 옮기거나 크기를 바꾼 것).
 * 높이는 줄 수에 따라 달라서 (1..ENDING_CONFIG.linkLines줄) 아래 끝으로 본다. 제목이 두 줄이면 'title'
 */
export function linkPlacedAbove(aspect: MediaAspect, box: Box, text: { title: { size: number }; sub: { size: number } } = SLOT_STYLE, eps = 1e-6): 'title' | 'sub' | null {
  const z = safeZoneRect(aspect); const max = linkBox(aspect, 'sub', text).h;
  if (Math.abs(box.x - z.x) > eps || Math.abs(box.w - z.w) > eps || box.h > max + eps || box.h <= 0) return null;
  const bottom = box.y + box.h; const at = (b: Box) => Math.abs(b.y + b.h - bottom) < eps;
  if (Array.from({ length: TITLE_CONFIG.maxLines }, (_, i) => linkBox(aspect, 'title', text, i + 1)).some(at)) return 'title';
  return at(linkBox(aspect, 'sub', text)) ? 'sub' : null;
}

/**
 * 엔딩의 글자가 바뀐 뒤(Quick "Show in the video"로 작품 이름을 켜고 끔 · 엔딩 문구를 씀 · 주소가 생김) 주소 줄을 맞는 자리로: 엔딩에 작품 이름이 있으면 그 위, 없으면 둘째 줄 위.
 * 높이는 글이 나뉘는 줄 수만큼 (1..ENDING_CONFIG.linkLines — 글이 한 줄이면 한 줄 높이, 아래 끝은 제목에 붙는다). 템플릿 · 스타일이 둔 자리(가로 폭 · 아래 끝)인 주소 줄은
 * 높이가 얼마든 옮긴다 (사람이 옮기거나 크기를 바꾼 것은 그대로)
 */
export function fitEndingLink(s: ProjectSnapshot): ProjectSnapshot {
  const last = sortedScenes(s.scenes).at(-1); if (!last) return s;
  const text = textRulesOf(s);
  const inLast = (c: Clip) => c.startFrame < last.startFrame + last.durationFrames && c.startFrame + c.durationFrames > last.startFrame;
  const eps = 1e-6;
  let changed = false;
  const tracks = s.tracks.map((t) => (t.id !== CTA_TRACK || t.locked ? t : { ...t, clips: t.clips.map((c) => {
    if (c.locked || c.moved || !c.box || !inLast(c) || !linkPlacedAbove(s.aspect, c.box, text)) return c;
    const want = endingLinkBox(s, c, c.textStyle ?? undefined)!;
    if (Math.abs(c.box.y - want.y) < eps && Math.abs(c.box.h - want.h) < eps) return c;
    changed = true; return { ...c, box: want };
  }) }));
  return changed ? { ...s, tracks } : s;
}

export type TemplateNote =
  | 'photo-scenes-instead-of-model' | 'visual-only-assembly' | 'no-media-yet' | 'music-not-included'
  | 'cover-from-model' | 'add-link-text' | 'pick-highlight-part'
  /** 실제 조립 단계가 없어 조립 장면 대신 외관 몽타주 (계획 3.5 — "Show a visual build"를 켜면 아래 → 위로 쌓는다) */
  | 'exterior-instead-of-build'
  /** 디렉터: 디테일로 고를 부품 묶음이 없어 전체 모델 컷만 · 실제 조립 단계가 없어 조립 소개 대신 작품 공개 */
  | 'no-detail-spots' | 'build-steps-needed';
export type TemplateBuildOptions = {
  /** 조립 템플릿의 조립 속도 · Manual 프로젝트를 다시 만들 때 장면 안에 걸기 (media-scene/assembly) */
  asmSpeed?: number; asmSpeedHold?: boolean;
  /** 조립 템플릿의 사용자 덩어리 (assembly-sequence/groups — 없으면 자동 순서) */
  asmGroups?: AssemblyGroup[] | null;
  aspect: MediaAspect;
  durationS?: number;
  /**
   * 영상 길이 설정 (Auto · Target — media-length-config). 템플릿이 자기 Auto 산식을 가졌으면 auto는 모델 · 단계 수로 길이를 정하고 target은 seconds에 맞추며 fullBuild면 모든 부품을 개별로.
   * 지금은 산식을 가진 템플릿이 없다 (AUTO_FORMULA_TEMPLATES가 비었다 — Cinematic Assembly를 지웠다). 조립 템플릿(P1)이 산식을 더하면 auto = 모델의 조립 단위 수 · 중요도가 정하고, target = 구성(그룹 · 구도 · 개별 부품 수)으로 그 초에 맞춘다.
   * 산식이 없는 템플릿은 auto = 템플릿의 고정 길이 그대로, target = 만든 뒤 setLength(장면을 비례해 늘이고 줄인다)로 seconds에 맞춘다. 스냅샷의 length 필드에 남는다. 없으면 지금처럼
   */
  length?: { mode: 'auto' | 'target'; seconds?: number; fullBuild?: boolean };
  hasModel: boolean;
  /** 사진 자산 id (모델이 없을 때의 장면 · 표지) */
  photos?: string[];
  /** 영상 자산 id — 모델이 없으면 사진과 같이 장면이 된다 (사진 다음 차례로). 표지는 사진이 먼저 */
  videos?: string[];
  /** 프로젝트 로고 (사진 자산 id) — 마지막 장면의 안전영역 오른쪽 위에 얹는다 */
  logoAssetId?: string | null;
  title?: string | null; creator?: string | null;
  /** 아래는 있으면 쓴다 */
  modelAssetId?: string;
  hasBuildSteps?: boolean;
  /**
   * 쇼케이스의 "Build the model first" (템플릿 통합 S2): 켜면 실제 단계가 있으면 그 순서로, 없으면 보여주기용 조립(아래 → 위, 순서를 말하지 않는다).
   * 끄면 조립 장면 자리에 완성된 모델의 짧은 컷(외관 몽타주). 기본은 단계가 있을 때만 켬 — 내보낸 영상에는 "실제 순서가 아니에요" 표시가 없어 지어낸 조립을 실제로 오해할 수 있다
   */
  buildFirst?: boolean;
  partCount?: number | null;
  dimensions?: WorkInfo['dimensions'];
  /** "Where to get it" 문구 — 없으면 그 글자는 숨는다 (지어내지 않는다) */
  cta?: string | null;
  musicAssetId?: string | null;
  fps?: number; seed?: number;
  /** 디렉터 템플릿: 불러온 모델 정보 (modelInfoOf — 서브모델 · 색 · 가시성까지). 없으면 디테일 없이 */
  model?: ModelInfo | null;
  /** 디렉터 템플릿: 디테일 칸에 넣을 것 (없으면 점수로 고른다) · 스타일 slug · 고른 정면 (디테일 카메라가 모델 안으로 들어가는지 볼 때) */
  spots?: DirectorSpot[]; style?: string | null; frontYawDeg?: number | null;
  /** Variant — 사람이 고른 값. Exploded View: radial · vertical · horizontal · submodel (모르는 값은 기본 radial), Infinite Loop: orbit · expand-collapse · build-break (모르는 값은 기본 Orbit). direction.motion.variant에 남는다 */
  variant?: string;
  /** Build Story의 선택 (단계 표시 · 이전 부품 반투명 · 서브모델 완성에서 멈춤 — 사람이 켠 것). direction.story에 남는다 */
  story?: Partial<StoryOptions>;
  /** Exploded Assembly의 Make it yours (사람이 고른 값): 분해 거리 · 분해로 끝내기. direction.motion에 남는다 */
  explode?: string; endReverse?: boolean;
  /** Feel (calm · balanced · bold — 사람이 고른 값, 없으면 템플릿 기본). 지금은 Satisfying Build만 읽는다 (조립 트랙의 곡선 · 호 · 속도 편차 · 동시 부품 수). direction.motion.feel에 남는다 */
  feel?: string;
  /** Mood (direction.atmosphere — 사람이 고른 값만 넘긴다): Cinematic은 midnight · pure · motorsport (모르는 값은 기본 Midnight). 배경 · 빛 · 후처리 · 카메라 속도를 정한다 */
  atmosphere?: string;
  /** 모델 투어(hero-reveal)의 배치 · 클로즈업 수 · 첫 컷 (템플릿 통합 B — 없으면 Auto 배치 · 클로즈업 2 · 영웅 컷부터) */
  tour?: TourOptions;
  /** 사진 자산 id → Build Log 글 날짜 (YYYY-MM-DD, 실물 창작자 P1): 자산 목록에 그대로 실어 Day n을 센다. 사진 템플릿이 아니어도 날짜는 잃지 않는다 */
  photoDates?: Record<string, string | undefined>;
  /** 사진 템플릿(P1): Speed · 마지막 사진 멈춤 · 영상 위 글자 · Before / After로 고른 사진 */
  speed?: PhysicalSpeed; hold?: boolean; labels?: boolean; before?: string | null; after?: string | null;
  /** 사진 템플릿 P2: 끝 화면 크레딧 줄 · Detail Reveal의 점 · 머무는 시간(초) · 사진 · Final Brick의 영상 클립 · 원본 길이(영상 자산 id → 초) · 배속 · 마지막 벽돌 느리게 */
  steps?: { photo?: string | null; caption?: string; parts?: string }[]; numberStyle?: 'step' | 'plain' | 'of'; timeS?: number; ending?: 'free' | 'instructions';
  credit?: string | null; focus?: { x: number; y: number; level: 'close' | 'closer' }[]; holdS?: number; photo?: string | null; clip?: string | null; videoSeconds?: Record<string, number>; rate?: number; ramp?: boolean;
};

/** 엔딩 카드의 글자 (계획 3.5): 템플릿 엔딩의 글자에서 "Where to get it"은 행동 유도 자리로 빼고, 작품 이름 · 만든 이가 없으면 더하고, 그 밖의 사실은 세부 자리(위)로 */
function endingTexts(plan: TextPlan[]): TextPlan[] {
  const out = plan.filter((x) => x.content !== 'cta').map((x): TextPlan => (x.binding === 'title' ? { ...x, slot: 'title' } : x.binding === 'creator' ? { ...x, slot: 'sub' } : { ...x, slot: 'detail' }));
  if (!out.some((x) => x.binding === 'title')) out.push({ binding: 'title', slot: 'title', from: 0.1, to: 1 });
  if (!out.some((x) => x.binding === 'creator')) out.push({ binding: 'creator', slot: 'sub', from: 0.2, to: 1 });
  return out;
}

/**
 * 장면 길이 (프레임): 템플릿 비율대로 나누고 끝점을 반올림해 합이 정확히 맞게. 최소 길이를 지킨다.
 * info(장면마다 글자가 보이는지)를 주면 글자 장면은 점검 rhythm의 최소(2초)까지 글자 없는 장면에서 빌린다 (protectInfo — 20 · 30초는 그대로)
 */
export function sceneFrames(t: MediaTemplate, totalS: number, fps: number, info?: readonly boolean[]): number[] {
  const min = minSceneFrames(fps);
  const total = Math.max(secondsToFrames(totalS, fps), min * t.scenes.length);
  let acc = 0; const ends = t.scenes.map((s) => { acc += s.seconds; return Math.round((acc / t.durationS) * total); });
  const out = ends.map((e, i) => e - (i ? ends[i - 1]! : 0));
  // 최소보다 짧은 장면은 가장 긴 장면에서 빌린다
  for (let i = 0; i < out.length; i++) while (out[i]! < min) { const j = out.indexOf(Math.max(...out)); out[j]!--; out[i]!++; }
  // 엔딩 카드는 적어도 ENDING_CONFIG 목표 길이까지 (계획 3.5) — 다른 장면 최소 길이는 지킨다
  const ended = protectLast(out, min, endingFrames(fps));
  return info ? protectInfo(ended, info, min, secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, fps), endingFrames(fps)) : ended;
}
/** 엔딩 카드의 목표 길이 (프레임) */
export const endingFrames = (fps: number) => secondsToFrames(ENDING_CONFIG.targetSeconds, fps);

// ── 조립 장면 (계획 3.5 · 6장 결정 1): 실제 단계가 있으면 그 순서로 쌓고, 없으면 기본은 외관 몽타주 — "Show a visual build"를 켜면 아래 → 위로 쌓는다(순서를 말하지 않는다)
/** 기본 템플릿에서 조립하는 장면의 순번 */
export const ASSEMBLY_SCENE: Partial<Record<string, number>> = { 'cinematic-reveal': 1, 'cinematic-reveal-v1': 1, 'satisfying-build': 1 };
/** 저장된 slug(옛 것 포함 — 그 템플릿이 만든 그대로)의 조립 장면 순번. 없거나 모르면 undefined (스냅샷의 slug는 아무 글이나 될 수 있다 — 객체의 기본 속성을 읽지 않는다) */
export const assemblySceneOf = (slug: string | null | undefined): number | undefined => (slug && Object.hasOwn(ASSEMBLY_SCENE, slug) ? ASSEMBLY_SCENE[slug] : undefined);
/** 몽타주 컷의 장면 id: 첫 컷은 조립 장면의 id 그대로, 다음 컷은 <id>-m2 · -m3 … */
export const montageId = (id: string, k: number) => (k ? `${id}-m${k + 1}` : id);
export const MONTAGE_NAME = 'Exterior';
/** model = 그 모델 정보 (있으면 서브모델이 둘 이상일 때 서브모델 단위 · 바깥쪽에서 — evaluate assemblyMotionOf. 없으면 부품 단위 · 위에서) */
type RegionInput = { slug: string; id: string; name: string; startFrame: number; durationFrames: number; fps: number; modelId: string; environment: Scene['environment']; seed: number; hasBuildSteps: boolean; visualBuild: boolean; model?: ModelInfo | null };
/**
 * 조립 장면 자리의 장면들: 단계가 있거나 보여주기용 조립을 켰으면 템플릿의 조립 장면 하나 (단계가 없으면 아래 → 위),
 * 아니면 외관 몽타주 — 같은 시간을 ENDING_CONFIG.montage.maxShotSeconds 이하의 컷으로 나누고 컷마다 다른 쪽 · 고도의 작은 orbit (조립 애니메이션 없음)
 */
export function assemblyScenes(r: RegionInput): Scene[] {
  const k = assemblySceneOf(r.slug); const plan = k === undefined ? undefined : PLANS[r.slug as ClassicSlug]?.[k];
  if (!plan?.anim) throw new Error(`no assembly scene in ${r.slug}`);
  const base = { order: 0, kind: 'model' as const, assetRefs: [r.modelId], environment: r.environment, mediaMotion: null, transition: { type: 'cut' as const, durationFrames: 0 } };
  if (r.hasBuildSteps || r.visualBuild) {
    const a = plan.anim; const dur = r.durationFrames;
    const start = Math.round(a.from * (dur - 1)); const end = Math.round(a.to * (dur - 1));
    const order = r.hasBuildSteps ? a.order : 'bottom-up';
    return [createScene({ ...base, id: r.id, name: r.name, startFrame: r.startFrame, durationFrames: dur,
      cameraTrack: { preset: plan.preset, options: planCamera(plan, dur / r.fps), keyframes: [] },
      animationTracks: [createAnimationTrack({ ...a, ...assemblyMotionOf(r.model), id: `${r.id}-anim-1`, order, seed: r.seed, startFrame: start, durationFrames: end - start + 1 })] })];
  }
  const M = ENDING_CONFIG.montage;
  const n = Math.max(1, Math.ceil(r.durationFrames / r.fps / M.maxShotSeconds - 1e-9));
  const ends = Array.from({ length: n }, (_, i) => Math.round(((i + 1) / n) * r.durationFrames));
  let at = r.startFrame;
  return ends.map((e, i) => {
    const dur = e - (i ? ends[i - 1]! : 0); const shot = M.shots[i % M.shots.length]!;
    const sc = createScene({ ...base, id: montageId(r.id, i), name: MONTAGE_NAME, startFrame: at, durationFrames: dur,
      cameraTrack: { preset: 'orbit', options: { ...DEFAULT_CAMERA_OPTIONS, fill: DIRECTION_CONFIG.fill.target, elevationDeg: shot.elevationDeg, turnDeg: orbitSweepDeg(dur / r.fps, shot.turn as 1 | -1),
        ...(shot.yaw ? { yawOffsetDeg: shot.yaw } : {}) }, keyframes: [] } });
    at += dur;
    return sc;
  });
}

/** 사진 템플릿 (P1): 사진은 자산 순서 그대로, 모델 · 영상은 장면에 쓰지 않고 자산에만 남긴다. 사진이 모자라면 notes에 'no-media-yet' */
function buildPhotoFromOptions(slug: PhotoTemplateSlug, t: MediaTemplate, o: TemplateBuildOptions): { snapshot: ProjectSnapshot; notes: TemplateNote[] } {
  const photos = o.photos ?? []; const notes: TemplateNote[] = [];
  if (!o.musicAssetId) notes.push('music-not-included');
  if (!photos.length) notes.push('no-media-yet');
  const extra: AssetRef[] = [...(o.hasModel ? [{ id: o.modelAssetId ?? 'model', kind: 'model' as const }] : []), ...(o.videos ?? []).map((id) => ({ id, kind: 'video' as const }))];
  const clip = o.clip !== undefined ? o.clip : (o.videos ?? [])[0] ?? null;
  const build: PhotoBuild = {
    aspect: o.aspect, ...(o.fps ? { fps: o.fps } : {}), photos, ...(o.photoDates ? { dates: o.photoDates } : {}), title: o.title ?? null, creator: o.creator ?? null,
    background: t.background, ...(o.speed ? { speed: o.speed } : {}), ...(o.hold !== undefined ? { hold: o.hold } : {}), ...(o.labels !== undefined ? { labels: o.labels } : {}),
    musicAssetId: o.musicAssetId ?? null, logoAssetId: o.logoAssetId ?? null, extraAssets: extra, before: o.before ?? null, after: o.after ?? null, credit: o.credit ?? null,
    ...(o.steps ? { steps: o.steps } : {}), ...(o.numberStyle ? { numberStyle: o.numberStyle } : {}), ...(o.timeS !== undefined ? { timeS: o.timeS } : {}), ...(o.ending ? { ending: o.ending } : {}),
    ...(o.focus ? { focus: o.focus } : {}), ...(o.holdS !== undefined ? { holdS: o.holdS } : {}), ...(o.photo !== undefined ? { photo: o.photo } : {}),
    clip, clipSeconds: clip ? o.videoSeconds?.[clip] ?? null : null, ...(o.rate !== undefined ? { rate: o.rate } : {}), ...(o.ramp !== undefined ? { ramp: o.ramp } : {}),
  };
  const snapshot = slug === 'detail-reveal' ? buildDetailReveal(build) : slug === 'final-brick' ? buildFinalBrick(build) : slug === 'technique-tutorial' || slug === 'photo-carousel' ? buildTechnique(slug, build) : buildPhotoTemplate(slug, build);
  return { snapshot: { ...snapshot, work: { ...snapshot.work, partCount: o.partCount ?? null, dimensions: o.dimensions ?? null } }, notes };
}

/**
 * Infinite Loop (S4): 모델 하나의 루프. 글자 · 엔딩 카드 없음 (작품 정보는 스냅샷에 남는다), 길이는 LOOP_CONFIG.seconds, 음악은 루프 길이에 맞춘다.
 * 모델이 없으면(사진만) 만들 수 없다 — 갤러리가 이 템플릿을 목록에서 뺀다 (장면 없는 프로젝트가 나오지 않게 notes에 no-media-yet)
 */
function buildLoopFromOptions(t: MediaTemplate, o: TemplateBuildOptions): { snapshot: ProjectSnapshot; notes: TemplateNote[] } {
  const fps = o.fps ?? DEFAULT_FPS; const seed = o.seed ?? 42;
  const total = secondsToFrames(LOOP_CONFIG.seconds, fps);
  const notes = new Set<TemplateNote>();
  const modelId = o.hasModel ? o.modelAssetId ?? 'model' : null;
  const stills = o.photos ?? []; const videos = o.videos ?? [];
  const assets: AssetRef[] = [...(modelId ? [{ id: modelId, kind: 'model' as const }] : []), ...stills.map((id) => ({ id, kind: 'image' as const, ...(o.photoDates?.[id] ? { date: o.photoDates[id]! } : {}) })), ...videos.map((id) => ({ id, kind: 'video' as const }))];
  if (o.musicAssetId) assets.push({ id: o.musicAssetId, kind: 'audio' }); else notes.add('music-not-included');
  if (!modelId) notes.add('no-media-yet');
  const variant: LoopVariant = loopVariantFrom(o.variant);
  const environment: Scene['environment'] = { background: t.background, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } };
  const scenes = modelId ? buildLoopScenes({ fps, totalFrames: total, modelId, environment, variant, seed, hasBuildSteps: !!o.hasBuildSteps, model: o.model ?? null })
    : [createScene({ id: 'scene-1', name: 'Loop', durationFrames: total, kind: 'model', assetRefs: [], environment })];
  const tracks: Track[] = [];
  if (o.musicAssetId) tracks.push(createTrack({ id: 'track-audio-music', type: 'audio', name: 'Music', zIndex: 0, clips: [createClip({ id: 'music-1', type: 'audio', startFrame: 0, durationFrames: total, assetId: o.musicAssetId, audioGain: 0.8 })] }));
  if (o.logoAssetId) {
    if (!assets.some((a) => a.id === o.logoAssetId)) assets.push({ id: o.logoAssetId, kind: 'image' });
    tracks.push(createTrack({ id: 'track-overlay-logo', type: 'overlay', name: 'Logo', zIndex: 30, clips: [createClip({ id: 'logo-1', type: 'overlay', startFrame: 0, durationFrames: total, box: elementBox(o.aspect, 'top-right'), assetId: o.logoAssetId })] }));
  }
  const work: WorkInfo = { ...EMPTY_WORK, title: o.title?.trim() || null, creator: o.creator?.trim() || null, partCount: o.partCount ?? null, dimensions: o.dimensions ?? null };
  // 사람이 고른 Variant만 남긴다 (기본은 적지 않는다 — 고르지 않은 것은 템플릿 모습)
  const chosen = o.variant !== undefined && variant !== LOOP_CONFIG.defaultVariant;
  const direction: ProjectDirection | null = o.frontYawDeg != null || chosen ? { frontYawDeg: o.frontYawDeg ?? null, ...(chosen ? { motion: { variant } } : {}) } : null;
  return { snapshot: { schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: total, work, assets, scenes, tracks, templateSlug: 'infinite-loop', ...(direction ? { direction } : {}) }, notes: [...notes] };
}

/** length 옵션 → 스냅샷의 length 필드 (target은 seconds가 있을 때만) */
const lengthField = (l: NonNullable<TemplateBuildOptions['length']>, slug?: string | null): ProjectLength => {
  const sec = l.mode === 'target' && l.seconds && Number.isFinite(l.seconds) ? Math.min(maxTotalSecondsFor(slug), Math.max(SCENE_LIMITS.minTotalSeconds, Math.round(l.seconds))) : null;
  return { mode: sec ? 'target' : 'auto', ...(sec ? { seconds: sec } : {}), ...(l.fullBuild ? { fullBuild: true } : {}) };
};
/** 목표 길이를 못 맞춘 채(장면이 너무 많아 3초로 줄일 수 없는 등) 목표 그대로 저장하면 칩이 거짓말을 한다 — 실제 길이(초)를 저장한다 (±1프레임 안이면 목표 그대로) */
const truthfulLength = (s: ProjectSnapshot, l: ProjectLength): ProjectLength => (l.mode === 'target' && l.seconds && Math.abs(s.durationFrames - secondsToFrames(l.seconds, s.fps)) > 1 ? { ...l, seconds: Math.round((s.durationFrames / s.fps) * 100) / 100 } : l);
/** 목표 길이(Target)에 맞춘다 (산식이 있는 템플릿은 배속이 아니라 구성으로 맞추고, 산식이 없는 기존 템플릿은 장면을 균일하게 늘이고 줄인다 — 임시): 템플릿이 그 길이로 만들지 못했으면(고정 길이 템플릿) 지금의 setLength로 장면을 비례해 늘이고 줄인다. 못 맞추면(장면이 너무 많아 짧게 못 줄이는 등) 그대로 */
export function fitToTarget(snapshot: ProjectSnapshot, seconds: number): ProjectSnapshot {
  if (snapshot.durationFrames === secondsToFrames(seconds, snapshot.fps)) return snapshot;
  const r = setLength(snapshot, seconds);
  return r.ok ? r.snapshot : snapshot;
}

/** 템플릿으로 편집할 수 있는 프로젝트를 만든다 (Quick Create · New project). notes는 대체 장면 · 빠진 것 안내 */
export function buildProjectFromTemplate(slug: MediaTemplateSlug | PastTemplateSlug, o: TemplateBuildOptions): { snapshot: ProjectSnapshot; notes: TemplateNote[] } {
  const len = o.length ? lengthField(o.length, slug) : null;
  if (!len) return buildProjectCore(slug, o);
  const target = len.mode === 'target' ? len.seconds! : null;
  const built = buildProjectCore(slug, target !== null && o.durationS === undefined ? { ...o, durationS: target } : o);
  const fitted = target !== null ? fitToTarget(built.snapshot, target) : built.snapshot;
  return { ...built, snapshot: { ...fitted, length: truthfulLength(fitted, len) } };
}
function buildProjectCore(slug: MediaTemplateSlug | PastTemplateSlug, o: TemplateBuildOptions): { snapshot: ProjectSnapshot; notes: TemplateNote[] } {
  // 옛 slug는 그 옛 템플릿 그대로 (옛 프로젝트의 글자를 알아볼 때 — applyTemplate). 새 프로젝트 · 템플릿 바꾸기는 지금 slug만 넘긴다
  const t = sourceTemplate(slug); if (!t) throw new Error(`unknown template ${slug}`);
  if (isPhotoTemplate(slug)) return buildPhotoFromOptions(slug, t, o);
  if (slug === 'infinite-loop') return buildLoopFromOptions(t, o);
  const fps = o.fps ?? DEFAULT_FPS; const seed = o.seed ?? 42;
  const totalS = Math.min(maxTotalSecondsFor(slug), Math.max(SCENE_LIMITS.minTotalSeconds, o.durationS ?? t.durationS));
  const notes = new Set<TemplateNote>();
  const stills = o.photos ?? []; const videos = o.videos ?? [];
  // 장면이 되는 사진 · 영상 (사진이 먼저). 사진이 없으면 영상이 표지가 된다
  const photos = [...stills, ...videos];
  const modelId = o.hasModel ? o.modelAssetId ?? 'model' : null;
  const assets: AssetRef[] = [...(modelId ? [{ id: modelId, kind: 'model' as const }] : []), ...stills.map((id) => ({ id, kind: 'image' as const, ...(o.photoDates?.[id] ? { date: o.photoDates[id]! } : {}) })), ...videos.map((id) => ({ id, kind: 'video' as const }))];
  const isVideo = new Set(videos);
  if (o.musicAssetId) assets.push({ id: o.musicAssetId, kind: 'audio' });
  else notes.add('music-not-included');
  if (!modelId) notes.add(photos.length ? 'photo-scenes-instead-of-model' : 'no-media-yet');

  // Instructions Promo는 끝맺는 문구가 늘 있다 (사람이 고르지 않았으면 기본 "Get the instructions") — 그 밖의 템플릿은 쓴 글만
  const cta = slug === INSTRUCTIONS_SLUG ? instructionsCta(o.cta) : o.cta?.trim() ?? '';
  // 화면에 실제로 보일 글자인지 (데이터가 없으면 숨는다 — 장면 길이를 정할 때 글자 장면인지 본다). 주소 줄은 공개한 작품이 있어야 보여 세지 않는다
  const shows = (b: TextBinding, content?: 'cta'): boolean => {
    if (content === 'cta') return !!cta;
    switch (b) {
      case 'title': return !!o.title?.trim();
      case 'creator': return !!o.creator?.trim();
      case 'part-count': return !!modelId && !!o.partCount && o.partCount > 0;
      case 'dimensions': return !!modelId || hasManualSize(o.dimensions ?? null);
      case 'build-progress': return !!modelId && !!o.hasBuildSteps;
      default: return false;
    }
  };
  const texts: Record<Slot, Clip[]> = { title: [], sub: [], detail: [] };
  const plans: { scene: Scene; texts: TextPlan[] }[] = [];
  let direction: ProjectSnapshot['direction'] | undefined;
  let used: string = slug;
  let bg: MediaBackground = t.background;
  if (t.director) {
    // 디렉터 (계획 3.2): 사실 → 샷 계획 → 장면. 디테일 컷에는 글자가 없다
    const facts = modelId ? modelFacts(o.model ?? null, { partCount: o.partCount ?? null }) : null;
    const plan = planShots(facts, PURPOSE_OF[slug as DirectorRecipe], o.style ?? null, o.aspect, totalS, { fps, ...(o.spots ? { spots: o.spots } : {}), ...(o.tour ? { tour: o.tour } : {}), shows: (b) => shows(b) });
    if (modelId) for (const n of plan.notes) if (n === 'no-detail-spots' || n === 'build-steps-needed') notes.add(n);
    // 조립 소개가 작품 공개로 바뀌면 배경도 바뀐 템플릿의 것 (스냅샷의 templateSlug와 같은 템플릿)
    bg = sourceTemplate(plan.recipe)?.background ?? t.background; // 옛 레시피(지운 Gallery Walk)는 그때의 배경
    const built = compileScenes(plan, { aspect: o.aspect, fps, background: bg, modelId, photos, videos: new Set(videos), facts, frontYawDeg: o.frontYawDeg ?? null, seed });
    built.forEach((scene, i) => plans.push({ scene, texts: plan.shots[i]!.overlay.map((x, k) => ({ binding: x.binding, slot: x.slot, from: 0.1 + 0.08 * k, to: 1 })) }));
    direction = { frontYawDeg: o.frontYawDeg ?? null, shots: plan.shots, poi: plan.spots };
    used = plan.recipe; // 조립 소개를 골랐어도 실제 단계가 없으면 작품 공개로 만든다 — 스냅샷도 그렇게 적는다
  } else if (slug === 'cinematic' && modelId) {
    // Cinematic (S9): 장면은 ./cinematic (카메라 · 빛 키프레임 · flash 전환까지) — 글자는 아래의 엔딩 카드(마지막 장면)뿐이다. Mood가 배경을 정한다 (글자색도 그 배경에 맞춘다)
    bg = cinematicBackground(o.atmosphere);
    cinematicScenes({ fps, totalFrames: secondsToFrames(totalS, fps), aspect: o.aspect, modelId: modelId!, model: o.model ?? null, atmosphere: o.atmosphere, frontYawDeg: o.frontYawDeg ?? null }).forEach((scene) => plans.push({ scene, texts: [] }));
    if (o.atmosphere !== undefined) direction = { frontYawDeg: o.frontYawDeg ?? null, atmosphere: cinematicMoodFrom(o.atmosphere) };
  } else if (slug === DETAIL_SLUG && modelId) {
    // Detail Edit (S12): 장면 여덟 (Hook · Detail 1~3 · Side pass · Descent · Reveal · Loop back) — 길이는 9초로 정해져 있다 (Infinite Loop · Satisfying Build처럼).
    // 글자는 Reveal 장면의 작품 이름 · 만든 이 · 부품 수뿐이고 줄을 숨겨 둔다 (아래 tracks). Descent의 카메라는 글자가 놓인 뒤 아래에서 굳힌다 (모델 정보가 있을 때)
    const total = secondsToFrames(DETAIL_CONFIG.seconds.total, fps);
    detailEditScenes({ fps, totalFrames: total, aspect: o.aspect, background: bg, modelId: modelId!, model: o.model ?? null, frontYawDeg: o.frontYawDeg ?? null })
      .forEach((scene) => plans.push({ scene, texts: scene.name === 'Reveal' ? [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.2, to: 1 }, { binding: 'part-count', slot: 'detail', from: 0.2, to: 1 }] : [] }));
  } else if (slug === INSTRUCTIONS_SLUG && modelId) {
    // Instructions Promo (S13): 장면은 ./instructions (있는 정보로 구성 — 조립 단계 · 표지 사진 · 부품 수 · 크기가 없으면 그 구간은 디테일 컷). 글자는 Facts의 부품 수 · 크기(있을 때만)와 마지막 엔딩 카드뿐이다
    const showsFacts = shows('part-count') || shows('dimensions');
    const factsTexts = (role: InstructionsRole): TextPlan[] => role === 'facts' ? ([{ binding: 'part-count', slot: 'detail', from: 0.1, to: 1 }, { binding: 'dimensions', slot: 'sub', from: 0.2, to: 1 }] as TextPlan[]).filter((x) => shows(x.binding)) : [];
    const endTexts: TextPlan[] = [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }, { binding: 'custom', content: 'cta', slot: 'title', from: 0.1, to: 1 }];
    instructionsScenes({ fps, totalFrames: secondsToFrames(totalS, fps), aspect: o.aspect, background: bg, modelId: modelId!, model: o.model ?? null, seed, coverId: stills[0] ?? null, facts: showsFacts, frontYawDeg: o.frontYawDeg ?? null })
      .forEach(({ scene, role }) => plans.push({ scene, texts: role === 'closing' ? endTexts : factsTexts(role) }));
  } else if (slug === EXA_SLUG && modelId) {
    // Exploded Assembly: 장면 셋 (Hook · Assembly · Reveal) — 길이는 모델이 정한다 (o.length). 글자는 마지막(엔딩 카드)에만. 사람이 고른 분해 거리 · 분해로 끝내기만 direction.motion에 남긴다
    const built = explodedAssemblyScenes({ fps, aspect: o.aspect, modelId: modelId!, model: o.model ?? null, frontYawDeg: o.frontYawDeg ?? null, seed, ...(o.length ? { length: o.length } : {}),
      ...(isExplodeLevel(o.explode) ? { explode: o.explode } : {}), ...(o.endReverse === true ? { endReverse: true } : {}) });
    bg = ATPL_CONFIG.background;
    if (o.model && built.sequence.source !== 'build-step') notes.add('visual-only-assembly');
    built.scenes.forEach((scene, i, all) => plans.push({ scene, texts: i === all.length - 1 ? [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }, { binding: 'part-count', slot: 'detail', from: 0.35, to: 1 }] : [] }));
    const motion = { ...(isExplodeLevel(o.explode) && o.explode !== 'normal' ? { explode: o.explode } : {}), ...(o.endReverse === true && o.model ? { endReverse: true as const } : {}) };
    if (Object.keys(motion).length) direction = { frontYawDeg: o.frontYawDeg ?? null, motion };
  } else if (slug === ASM_SLUG && modelId) {
    // 조립 (조립 재설계 S2): 장면 셋 (Hook · Assembly · Reveal) — 스타일이 조립 엔진을 고른다 (assembly ASSEMBLY_STYLE_ENGINES). 길이는 모델이 정한다 (o.length). 글자는 마지막(엔딩 카드)에만.
    // 사람이 고른 스타일만 direction.motion.variant에 남긴다 (기본 "설명서처럼"은 적지 않는다 — 예전 스냅샷과 같은 모양)
    const style = asmStyleFrom(o.variant);
    const built = buildAssemblyScenes({ fps, aspect: o.aspect, modelId: modelId!, model: o.model ?? null, frontYawDeg: o.frontYawDeg ?? null, seed, style, ...(o.length ? { length: o.length } : {}), ...(o.asmSpeed !== undefined ? { speed: o.asmSpeed } : {}), ...(o.asmSpeedHold ? { speedHold: true } : {}), ...(o.asmGroups?.length ? { groups: o.asmGroups } : {}) });
    bg = ATPL_CONFIG.background;
    if (o.model && built.sequence.source !== 'build-step') notes.add('visual-only-assembly');
    built.scenes.forEach((scene, i, all) => plans.push({ scene, texts: i === all.length - 1 ? [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }, { binding: 'part-count', slot: 'detail', from: 0.35, to: 1 }] : [] }));
    if (style !== ASM_DEFAULT_STYLE) direction = { frontYawDeg: o.frontYawDeg ?? null, motion: { variant: style } };
  } else if (slug === DYA_SLUG && modelId) {
    // Dynamic Assembly: 장면 Hook · 조립 구간 1~3 · Reveal — 모델의 모습이 구간 수 · 시퀀스를 정한다 (dynamic-assembly). 글자는 마지막(엔딩 카드)에만
    const built = dynamicAssemblyScenes({ fps, aspect: o.aspect, modelId: modelId!, model: o.model ?? null, frontYawDeg: o.frontYawDeg ?? null, seed, ...(o.length ? { length: o.length } : {}) });
    bg = ATPL_CONFIG.background;
    if (o.model && built.sequences.some((q) => q.source !== 'build-step')) notes.add('visual-only-assembly');
    built.scenes.forEach((scene, i, all) => plans.push({ scene, texts: i === all.length - 1 ? [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }, { binding: 'part-count', slot: 'detail', from: 0.35, to: 1 }] : [] }));
  } else if (slug === 'exploded-view' && modelId) {
    // Exploded View (S3): 장면 셋 (Whole · Pull apart · Ending) — 글자는 작품 이름 한 줄(+ 만든 이)뿐이고 마지막은 엔딩 카드. 카메라는 글자가 놓인 뒤 아래에서 굳힌다 (모델 정보가 있을 때)
    const total = secondsToFrames(totalS, fps);
    explodedScenes({ fps, totalFrames: total, background: bg, modelId: modelId!, model: o.model ?? null, variant: o.variant }).forEach((scene, i) => plans.push({ scene, texts: i === 0 ? [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.2, to: 1 }] : [] }));
    if (o.variant !== undefined) direction = { frontYawDeg: o.frontYawDeg ?? null, motion: { variant: isExplodedVariant(o.variant) ? o.variant : EXPLODED_DEFAULT_VARIANT } };
  } else if (slug === STORY_SLUG && modelId) {
    // Build Story (S14): 장면 셋 (Finished model · Build steps · Finished again) — 글자는 첫 장면의 작품 이름 · 마지막(엔딩 카드)의 이름 + 만든 이, 선택하면 Build 장면에 단계 표시.
    // 길이는 25초로 정해져 있다 (프로젝트의 지금 길이를 따르지 않는다). 부품 순서는 실제 단계 — 단계가 없으면 이 템플릿은 고를 수 없다 (template-state)
    const variant = storyVariantFrom(o.variant); const dio = variant === 'diorama';
    if (dio) bg = STORY_CONFIG.diorama.background; // Diorama: 따뜻한 낮 (글자색도 이 배경에 맞춘다)
    const total = secondsToFrames(storyTotalSeconds(variant), fps);
    const story = storyBuild({ fps, totalFrames: total, background: bg, modelId: modelId!, model: o.model ?? null, options: o.story, feel: o.feel, seed, hasSteps: o.hasBuildSteps, variant });
    // Diorama의 Build 장면 글자: 위쪽에 작은 크레딧 줄(만든 이). 모델이 화면 가운데에 크게 오도록 아래 글자 자리는 비운다 — 단계 표시를 켜면 위쪽 자리는 그것이 쓰니 크레딧은 아래 둘째 줄 자리로 (작품 이름은 처음 · 끝 장면에 있다 — 'title'은 점검이 제목(64px 이상)으로 보므로 작은 줄에 쓰지 않는다)
    const dioText = (labels: boolean): TextPlan[] => [{ binding: 'creator', slot: labels ? 'sub' : 'detail', from: 0.05, to: 1, rhythm: false }];
    story.scenes.forEach((scene, i, all) => plans.push({ scene, texts: i === 0 ? [{ binding: 'title', slot: 'title', from: 0.1, to: 1 }]
      : i === all.length - 1 ? [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }]
      : [...(dio ? dioText(story.plan.labels.length > 0) : []), ...story.plan.labels.map((x): TextPlan => ({ binding: 'step-number', slot: 'detail', from: x.from, to: x.to, stepContent: x.content, noFade: true, rhythm: false }))] }));
    // 저장은 사람이 켠 값만 (기본 꺼짐은 적지 않는다) · Feel은 사람이 고른 값만 · Variant는 diorama만 (classic = 적지 않음 — 기본 모습은 예전 스냅샷과 같다)
    const saved = storyToSave(o.story); const motion = { ...(isFeelSlug(o.feel) ? { feel: o.feel } : {}), ...(dio ? { variant } : {}) };
    if (saved || Object.keys(motion).length) direction = { frontYawDeg: o.frontYawDeg ?? null, ...(Object.keys(motion).length ? { motion } : {}), ...(saved ? { story: saved } : {}) };
  } else if (slug === BUILD_SLUG && modelId) {
    // Satisfying Build (S10): 장면 셋 (Burst · Build · Complete) — 글자는 마지막 장면(완성 · 엔딩 카드)의 작품 이름 한 줄(+ 만든 이)뿐. 카메라는 프리셋(분해 거리만큼 물러나 맞춘다)이라 따로 굳히지 않는다
    const total = secondsToFrames(BUILD_CONFIG.seconds.total, fps); // 길이는 12초로 정해져 있다 (Infinite Loop처럼 — 프로젝트의 지금 길이를 따르지 않는다)
    buildScenes({ fps, totalFrames: total, background: bg, modelId: modelId!, model: o.model ?? null, variant: o.variant, feel: o.feel, seed })
      .forEach((scene, i, all) => plans.push({ scene, texts: i === all.length - 1 ? [{ binding: 'title', slot: 'title', from: 0.15, to: 1 }, { binding: 'creator', slot: 'sub', from: 0.25, to: 1 }] : [] }));
    // 저장은 사람이 고른 값만 (variant · feel을 받았을 때만 — 템플릿 기본은 적지 않는다)
    const motion = { ...(isBuildVariant(o.variant) ? { variant: o.variant } : {}), ...(isFeelSlug(o.feel) ? { feel: o.feel } : {}) }; // 다른 템플릿의 Variant 이름은 기본(Rain)으로 — 적지 않는다
    if (Object.keys(motion).length) direction = { frontYawDeg: o.frontYawDeg ?? null, motion };
  } else {
    const list = PLANS[slug as ClassicSlug];
    const info = list.map((p, i) => (i === list.length - 1 ? endingTexts(p.texts) : p.texts).some((x) => x.rhythm !== false && shows(x.binding, x.content)));
    const frames = sceneFrames(t, totalS, fps, info);
    const maxShot = secondsToFrames(ENDING_CONFIG.montage.maxShotSeconds, fps);
    let begin = 0; let photoAt = 0;
    PLANS[slug as ClassicSlug].forEach((plan, i) => {
      const meta = t.scenes[i]!; const dur = frames[i]!; const id = `scene-${i + 1}`;
      const cover = plan.cover && photos.length ? photos[0]! : null;
      if (plan.cover && !cover && modelId) notes.add('cover-from-model');
      // 사진만인 프로젝트는 장면마다 다음 사진 (표지 장면도 첫 사진을 쓰고 넘어간다 — 같은 사진이 두 장면 이어 나오지 않게)
      const media = !modelId ? photos[photoAt++ % Math.max(1, photos.length)] ?? null : cover;
      // 사진만 있는 프로젝트의 장면 이름은 사진 번호 (편집기 D5 — Orbit · Explode 같은 3D 장면 이름이 사진에 붙지 않게)
      const photoName = !modelId && photos.length ? `Photo ${((photoAt - 1) % photos.length) + 1}` : meta.name;
      const isMedia = !!cover || !modelId;
      const environment: Scene['environment'] = { background: bg, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } };
      const zoom = (pic: string | null, k = 0): Scene['mediaMotion'] => (pic && isVideo.has(pic) ? null : k % 2 ? { zoomFrom: 1.08, zoomTo: 1, easing: 'ease-in-out' } : { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' });
      if (!modelId && photos.length > 1 && !info[i] && i < list.length - 1 && dur > maxShot) {
        // 사진이 여럿인 프로젝트의 글자 없는 긴 장면(조립 · 분해 자리): 한 사진에 13초 확대 대신 4초 이하 컷으로 나눠 다음 사진들을 (확대 · 축소를 번갈아)
        const n = Math.ceil(dur / maxShot - 1e-9); const ends = Array.from({ length: n }, (_, k) => Math.round(((k + 1) / n) * dur));
        let start = begin;
        ends.forEach((e, k) => {
          const d = e - (k ? ends[k - 1]! : 0); const pic = k ? photos[photoAt++ % photos.length]! : media;
          const cutName = !modelId && photos.length ? `Photo ${((photoAt - 1) % photos.length) + 1}` : meta.name;
          plans.push({ scene: createScene({ id: montageId(id, k), name: cutName, order: plans.length, startFrame: start, durationFrames: d, kind: 'media', assetRefs: pic ? [pic] : [], environment,
            cameraTrack: { preset: null, options: planCamera(plan, d / fps), keyframes: [] }, mediaMotion: zoom(pic, k) }), texts: k ? [] : plan.texts });
          start += d;
        });
        begin += dur;
        return;
      }
      if (!isMedia && plan.anim?.kind === 'assemble') {
        // 조립 장면 (계획 3.5 · 템플릿 통합 S2): "Build the model first"(기본 켬)를 켜면 실제 단계 → 그 순서, 없으면 보여주기용 조립(아래 → 위). 끄면 외관 몽타주.
        // 실제 순서로 쌓을 때만 진행률 글자를 둔다 — 보여주기용 조립은 순서를 말하지 않는다
        const on = o.buildFirst ?? !!o.hasBuildSteps; const steps = on && !!o.hasBuildSteps; const visual = on && !o.hasBuildSteps;
        if (!o.hasBuildSteps) notes.add(visual ? 'visual-only-assembly' : 'exterior-instead-of-build');
        const region = assemblyScenes({ slug, id, name: meta.name, startFrame: begin, durationFrames: dur, fps, modelId: modelId!, environment, seed, hasBuildSteps: steps, visualBuild: visual, model: o.model ?? null });
        region.forEach((scene, k) => plans.push({ scene: { ...scene, order: plans.length }, texts: k ? [] : plan.texts.filter((x) => steps || x.binding !== 'build-progress') }));
        begin += dur;
        return;
      }
      const anims: AnimationTrack[] = [];
      if (!isMedia && plan.anim) {
        const a = plan.anim; const start = Math.round(a.from * (dur - 1)); const end = Math.round(a.to * (dur - 1));
        const order = a.order;
        // 강조할 부품 묶음: 모델 정보가 있으면 디렉터가 디테일로 고르는 첫 묶음 (없으면 사람이 고른다 — 그때까지 강조 장면은 모델만 보인다)
        const spot = a.kind === 'highlight' && o.model ? pickSpots(modelFacts(o.model), 1)[0] ?? null : null;
        if (a.kind === 'highlight' && !spot) notes.add('pick-highlight-part');
        anims.push(createAnimationTrack({ ...a, id: `${id}-anim-1`, order, seed, startFrame: start, durationFrames: end - start + 1, ...(spot ? { targetIds: [...spot.targetIds] } : {}) }));
      }
      const scene = createScene({
        id, name: photoName, order: plans.length, startFrame: begin, durationFrames: dur,
        kind: isMedia ? 'media' : 'model', assetRefs: isMedia ? (media ? [media] : []) : [modelId!],
        environment,
        cameraTrack: { preset: isMedia ? null : plan.preset, options: planCamera(plan, dur / fps, isMedia ? undefined : { span: { startFrame: begin, durationFrames: dur }, totalFrames: frames.reduce((n, x) => n + x, 0), fps }), keyframes: [] },
        // 영상은 움직이는 그림이라 느린 확대를 더하지 않는다
        mediaMotion: isMedia ? zoom(media) : null,
        animationTracks: anims,
        transition: { type: plan.transition.type, durationFrames: plan.transition.type === 'cut' ? 0 : Math.min(secondsToFrames(plan.transition.seconds, fps), Math.floor(dur / 2)) },
      });
      plans.push({ scene, texts: plan.texts });
      begin += dur;
    });
  }
  let at = 0;
  const ctas: Clip[] = [];
  const minText = secondsToFrames(ENDING_CONFIG.minSeconds, fps);
  const scenes: Scene[] = plans.map(({ scene, texts: plan }, index) => {
    const dur = scene.durationFrames; const isMedia = scene.kind === 'media';
    // 엔딩 카드 (계획 3.5): 모든 템플릿의 마지막 장면은 작품 이름(제목 자리) · 만든 이(둘째 줄) · 행동 유도 하나(제목 바로 위). 템플릿이 엔딩에 둔
    // 다른 사실(부품 수)은 세부 자리(위)로. 글자는 적어도 ENDING_CONFIG.minSeconds초 보이게 시작을 당긴다.
    // 행동 유도 = 사람이 쓴 "Where to get it"이 있으면 그것, 없으면 작품 페이지 주소 줄 (모델이 있을 때 — 공개한 작품이 없으면 숨는다)
    const ending = index === plans.length - 1;
    if (plan.some((x) => x.content === 'cta') && !cta) notes.add('add-link-text');
    const list = ending && !(slug === DETAIL_SLUG && modelId) ? endingTexts(plan) : plan; // Detail Edit의 글자는 Reveal 장면의 숨긴 줄뿐 (마지막 장면은 루프로 이어진다)
    const startOf = (from: number) => at + (ending ? Math.min(Math.round(from * dur), Math.max(0, dur - minText)) : Math.round(from * dur));
    for (const tx of list) {
      if (tx.binding === 'build-progress' && isMedia) continue; // 사진에는 조립 진행률이 없다
      const start = startOf(tx.from); const end = at + Math.round(tx.to * dur);
      const st = SLOT_STYLE[tx.slot];
      texts[tx.slot].push(createClip({
        id: `text-${tx.slot}-${texts[tx.slot].length + 1}`, type: 'text', startFrame: start, durationFrames: end - start,
        fadeInFrames: tx.noFade ? 0 : Math.min(secondsToFrames(0.3, fps), Math.floor((end - start) / 3)),
        box: slotBox(o.aspect, tx.slot, tx.slot === 'title' ? titleSlotLines(o.aspect, tx.binding === 'title' ? o.title : tx.content === 'cta' ? cta : null) : 1),
        text: { binding: tx.binding, content: tx.content === 'cta' ? cta : tx.stepContent ?? '' },
        textStyle: { size: st.size, weight: st.weight, color: textColorOn(bg), align: 'left' },
      }));
    }
    // 사람이 쓴 "Where to get it"은 그 자리가 있는 템플릿(설명서 홍보)만
    const own = plan.some((x) => x.content === 'cta') ? cta : '';
    if (ending && (own || modelId) && !(slug === DETAIL_SLUG && modelId)) { // Detail Edit은 끝 프레임이 첫 프레임으로 이어진다 — 주소 줄을 두지 않는다
      const start = startOf(0.1); const end = at + dur;
      const st = SLOT_STYLE.sub;
      ctas.push(createClip({
        id: 'text-cta-1', type: 'text', startFrame: start, durationFrames: end - start, fadeInFrames: Math.min(secondsToFrames(0.3, fps), Math.floor((end - start) / 3)),
        box: linkBox(o.aspect, 'title', SLOT_STYLE, titleSlotLines(o.aspect, o.title)), text: own ? { binding: 'custom', content: own } : { binding: 'work-link', content: '' },
        textStyle: { size: st.size, weight: st.weight, color: textColorOn(bg), align: 'left' },
      }));
    }
    at += dur;
    return scene;
  });
  const names: Record<Slot, string> = { title: 'Title', sub: 'Second line', detail: 'Details' };
  const textHidden = slug === DETAIL_SLUG && !!modelId; // Detail Edit: 글자 줄은 기본 숨김 (사람이 켜면 Reveal 장면에 나온다)
  const tracks: Track[] = (['title', 'sub', 'detail'] as Slot[]).filter((s) => texts[s].length).map((s, i) => createTrack({ id: `track-text-${s}`, type: 'text', name: names[s], zIndex: 10 + i, clips: texts[s], ...(textHidden ? { hidden: true } : {}) }));
  if (ctas.length) tracks.push(createTrack({ id: CTA_TRACK, type: 'text', name: 'Call to action', zIndex: 13, clips: ctas }));
  if (o.musicAssetId) {
    tracks.push(createTrack({ id: 'track-audio-music', type: 'audio', name: 'Music', zIndex: 0, clips: [createClip({ id: 'music-1', type: 'audio', startFrame: 0, durationFrames: at, assetId: o.musicAssetId, audioGain: 0.8, fadeOutFrames: secondsToFrames(1, fps) })] }));
  }
  if (o.logoAssetId) {
    if (!assets.some((a) => a.id === o.logoAssetId)) assets.push({ id: o.logoAssetId, kind: 'image' });
    const last = scenes[scenes.length - 1]!;
    tracks.push(createTrack({ id: 'track-overlay-logo', type: 'overlay', name: 'Logo', zIndex: 30, clips: [createClip({
      id: 'logo-1', type: 'overlay', startFrame: last.startFrame, durationFrames: last.durationFrames, box: elementBox(o.aspect, 'top-right'), assetId: o.logoAssetId,
      fadeInFrames: Math.min(secondsToFrames(0.3, fps), Math.floor(last.durationFrames / 3)),
    })] }));
  }
  const work: WorkInfo = { ...EMPTY_WORK, title: o.title?.trim() || null, creator: o.creator?.trim() || null, partCount: o.partCount ?? null, dimensions: o.dimensions ?? null };
  // 기본(단계가 있으면 켬)과 다르게 고른 것만 남긴다 (기본은 적지 않는다 — 예전 스냅샷과 같은 모양. 그 밖은 장면이 말한다: buildFirstOf)
  if (!t.director && o.buildFirst !== undefined && o.buildFirst !== !!o.hasBuildSteps && modelId && assemblySceneOf(slug) !== undefined) direction = { frontYawDeg: o.frontYawDeg ?? null, buildFirst: o.buildFirst };
  // Cinematic: Mood의 후처리 기본값(비네트 · 그레인)을 구워 둔다 — 사람이 켠 값과 구별하려고 Mood의 기본값 그대로면 템플릿을 바꿀 때 따라가지 않는다 (applyTemplate)
  const post = slug === 'cinematic' && modelId ? cinematicPost(o.atmosphere) : slug === STORY_SLUG && modelId && storyVariantFrom(o.variant) === 'diorama' ? dioramaPost() : (slug === EXA_SLUG || slug === DYA_SLUG || slug === ASM_SLUG) && modelId ? { ...ATPL_CONFIG.post } : null; // Diorama도 가장자리 비네트를 구워 둔다
  let built: ProjectSnapshot = { schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: at, work, assets, scenes, tracks, templateSlug: used, ...(direction ? { direction } : {}), ...(post ? { post } : {}) };
  // Exploded View: 글자까지 놓인 스냅샷에서 카메라를 굳힌다 (Whole의 끝 · Ending의 처음 자세에 이어지고, 검사 구간에서 부품 사이로 다가간다)
  if (slug === 'exploded-view' && o.model) built = withExplodedCamera(built, o.model, modelId!);
  // Detail Edit: Hook · Loop back(루프 이음새)과 Descent(위에서 내려오는 컷)의 카메라를 굳힌다
  if (slug === DETAIL_SLUG && modelId) built = withDetailCamera(built, o.model ?? null);
  return { snapshot: built, notes: [...notes] };
}

/** camera-path = 사람이 고른 카메라 경로 (Quick "Camera path" — 남았거나 Auto로 돌아갔을 때만 나온다) */
export type TemplatePart = 'scenes' | 'camera' | 'model-animation' | 'transitions' | 'background' | 'text' | 'overlays' | 'music' | 'assets' | 'work-info' | 'aspect' | 'length' | 'camera-path';

/**
 * 다른 템플릿으로 바꾸기 — 글자 · 오버레이 · 음원 · 자산 · 작품 정보 · 비율 · 길이는 그대로, 장면 · 카메라 · 애니메이션 · 전환은 새로.
 * 배경: 지금 템플릿이 그 장면에 줬을 배경과 다르면 사람이 고른 것이라 남긴다 (템플릿이 없거나 모르는 것이면 모두 사람 것).
 * 새 장면은 같은 순번의 옛 장면을 따르고, 옛 장면보다 많으면 마지막 옛 장면을 따른다. 그 밖의 장면은 새 템플릿의 배경.
 * 글자의 템플릿 글자색(흰색 · 검정)은 글자가 시작하는 장면의 배경에 맞춘다 (Quick Create 배경과 같은 규칙).
 * 사용자 편집을 덮어쓰지 않는다: 모두 바꾸려면 새 프로젝트(복제)에서 buildProjectFromTemplate을 쓴다
 */
/** 조립 템플릿의 사람이 고른 값 (분해 거리 · 분해로 끝내기) — 템플릿을 다시 만드는 함수들이 그대로 넘긴다. 길이는 TemplateBuildOptions.length 하나다 */
export type AssemblyChoice = { explode?: string; endReverse?: boolean; /** 조립 템플릿의 조립 속도 (ASM_PACE) */ asmSpeed?: number; /** 조립 템플릿의 사용자 덩어리 (null = 지운다 → 자동 순서. 없으면 저장된 것을 이어 간다) */ asmGroups?: AssemblyGroup[] | null };
/** 조립 엔진 템플릿(모델이 길이를 정한다)의 자동 길이 — 사람이 고른 길이가 아니라 모델이 정한 길이라 다른 템플릿으로 바꿀 때 새 템플릿의 길이를 따른다 */
const engineLengthOf = (s: ProjectSnapshot): boolean => ASSEMBLY_ENGINES.includes(s.templateSlug ?? '') && (s.length?.mode ?? 'auto') === 'auto' && !s.length?.fullBuild;
export function applyTemplate(existing: ProjectSnapshot, slug: MediaTemplateSlug, mode: 'keep-content', o: AssemblyChoice & { hasBuildSteps?: boolean; seed?: number; model?: ModelInfo | null; buildFirst?: boolean; variant?: string; feel?: string; /** Build Story의 선택 (사람이 켠 것 전부 — 이번에 넘기면 옛 선택을 덮는다) */ story?: Partial<StoryOptions>; atmosphere?: string; tour?: TourOptions; spots?: DirectorSpot[]; videoSeconds?: Record<string, number>; /** Technique Tutorial · Photo carousel: 사람이 고른 단계 사진 (P3) */ steps?: { photo: string | null; caption?: string; parts?: string }[]; /** 영상 길이 설정 — 사람이 칩으로 고른 것 (auto = 새 프로젝트를 길이 없이 만들 때의 처음 길이(템플릿이 따로 가진 길이, 없으면 20초)로 다시, target = 그 초로). 없으면 지금 길이를 이어 가고 snapshot.length도 그대로 */ length?: TemplateBuildOptions['length'] } = {}): { snapshot: ProjectSnapshot; kept: TemplatePart[]; reset: TemplatePart[]; notes: TemplateNote[] } {
  void mode;
  const usedModel = existing.scenes.find((s) => s.kind === 'model' && s.assetRefs[0])?.assetRefs[0];
  const model = usedModel ?? existing.assets.find((a) => a.kind === 'model')?.id;
  // 얹은 그림(로고 등)으로만 쓰는 사진은 장면에 넣지 않는다
  const sceneUse = new Set(existing.scenes.flatMap((sc) => sc.assetRefs));
  const overlayOnly = new Set(existing.tracks.flatMap((t) => (t.type === 'overlay' ? t.clips.map((c) => c.assetId) : [])).concat(backgroundImageIds(existing)).filter((id): id is string => !!id && !sceneUse.has(id))); // 배경 사진도 장면 사진이 아니다
  const stills = existing.assets.filter((a) => a.kind === 'image' && !overlayOnly.has(a.id));
  // 사진 템플릿(P1)은 날짜가 있는 사진(Build Log)이 있으면 그것만 — 작품 사진이 날짜 없이 섞이면 Day 글자를 못 쓴다
  const photos = (isPhotoTemplate(slug) && stills.some((a) => a.date) ? stills.filter((a) => a.date) : stills).map((a) => a.id);
  const photoDates = Object.fromEntries(existing.assets.flatMap((a) => (a.date ? [[a.id, a.date] as const] : [])));
  const videos = existing.assets.filter((a) => a.kind === 'video').map((a) => a.id);
  // 길이: 사람이 정하지 않은 길이(옛 템플릿의 기본 길이 그대로)는 새 템플릿의 기본 길이를 따른다 — 마법사 길이 선택이 10 · 20 · 30초뿐이라 Cinematic의 18초가 반영되지 않던 일 (S9 후속).
  // 모든 템플릿이 아니라 TEMPLATE_OWN_LENGTH_S에 든 것만 (나머지는 지금처럼 길이를 그대로 둔다)
  const nowS = existing.durationFrames / existing.fps;
  const prevDefaultS = sourceTemplate(existing.templateSlug ?? '')?.durationS;
  const followsTemplate = templateOwnLengthS(slug) !== null && existing.templateSlug !== slug && (Math.round(nowS) === WIZARD_DEFAULT_LENGTH_S || (prevDefaultS !== undefined && Math.round(nowS) === Math.round(prevDefaultS)) || engineLengthOf(existing));
  // 칩으로 고른 길이(o.length): target = 그 초, auto = 템플릿의 길이 (사람이 고친 글자 · 배경 · 카메라는 아래에서 그대로 남는다). 안 골랐으면 지금 길이 · 옛 프로젝트의 length는 따라간다
  // 조립(본편 600초)에서 나올 때: 길고 긴 길이를 새 템플릿의 한도에 맞춰 줄인다 (안 그러면 장면 검증이 저장을 거부한다)
  const bodyMax = lengthCustomMaxSecondsFor(slug);
  const fitLen = (l: ProjectLength | undefined): ProjectLength | undefined => (l?.mode === 'target' && l.seconds !== undefined && l.seconds > bodyMax ? { ...l, seconds: bodyMax } : l);
  const asked = o.length ? lengthField(o.length, slug) : null; const carriedLen: ProjectLength | undefined = asked ?? fitLen(existing.length);
  const lengthS = Math.min(asked?.mode === 'target' ? asked.seconds! : asked ? templateOwnLengthS(slug) ?? WIZARD_DEFAULT_LENGTH_S : followsTemplate ? findTemplate(slug)!.durationS : nowS, bodyMax);
  const input: TemplateBuildOptions = {
    aspect: existing.aspect, fps: existing.fps, durationS: lengthS,
    hasModel: !!model, ...(model ? { modelAssetId: model } : {}), photos, videos, photoDates, partCount: existing.work.partCount, frontYawDeg: existing.direction?.frontYawDeg ?? null,
    // 작품 정보는 새 스냅샷에 그대로 남는다 (아래) — 여기서는 어떤 글자가 보일지(장면 길이)를 새로 만든 것과 같게 정하려고 넘긴다
    title: existing.work.title, creator: existing.work.creator, dimensions: existing.work.dimensions,
    ...(buildFirstChosen(existing) !== undefined ? { buildFirst: buildFirstChosen(existing)! } : {}),
    // 사람이 고른 Variant는 템플릿을 바꿔도 따라간다 (새 템플릿에 없는 이름이면 그 템플릿의 기본 — Exploded의 variant 해석)
    ...(existing.direction?.motion?.variant ? { variant: existing.direction.motion.variant } : {}),
    // 사람이 고른 Feel도 따라간다 (Satisfying Build가 읽는다)
    ...(existing.direction?.motion?.feel ? { feel: existing.direction.motion.feel } : {}),
    // 조립 템플릿의 선택 (분해 거리 · 분해로 끝내기)도 같다
    ...(existing.direction?.motion?.explode ? { explode: existing.direction.motion.explode } : {}), ...(existing.direction?.motion?.endReverse ? { endReverse: true } : {}),
    // Build Story의 선택(단계 표시 · 반투명 · 멈춤)은 같은 템플릿을 다시 만들 때 남는다 (이번에 넘긴 값이 먼저)
    ...(existing.direction?.story ? { story: existing.direction.story } : {}), ...o,
    // 템플릿이 자기 길이 산식을 가졌으면 읽는다 (Manual은 산식이 아니라 지금 장면 길이를 그대로 둔다)
    ...(carriedLen && carriedLen.mode !== 'manual' ? { length: carriedLen as NonNullable<TemplateBuildOptions['length']> } : { length: undefined }),
  };
  // 조립 템플릿의 조립 속도는 장면에 남아 있다 (SequenceSettings.speed) — 다시 만들 때(스타일 · 길이 칩) 이어 가고, 이번에 넘긴 값이 먼저.
  // 새로 고른 길이가 Manual일 때만 장면 안에 건다 (Manual에서 Auto · 목표 칩을 고르면 속도는 장면 길이에 한 번만 걸린다)
  const wasSpeed = asmSpeedOf(existing);
  const keep = existing.templateSlug === ASM_SLUG ? undefined : asmKeepOf(existing); // 모델 투어 등에 있는 동안 기억해 둔 덩어리 · 속도 (direction.asmKeep) — 조립으로 돌아오면 그대로 적용
  if (slug === ASM_SLUG) { if (input.asmSpeed === undefined && wasSpeed !== 1) input.asmSpeed = wasSpeed; else if (input.asmSpeed === undefined && keep?.speed) input.asmSpeed = keep.speed; if (carriedLen?.mode === 'manual') input.asmSpeedHold = true; }
  // 사용자 덩어리도 장면에 남아 있다 (SequenceSettings.groups) — 다시 만들 때 이어 가고, 이번에 넘긴 값(null = 지우기)이 먼저
  const wasGroups = asmGroupsOf(existing);
  if (slug === ASM_SLUG && input.asmGroups === undefined && (wasGroups ?? keep?.groups)) input.asmGroups = (wasGroups ?? keep?.groups)!;
  if (slug !== ASM_SLUG || !input.asmGroups?.length) delete input.asmGroups;
  // 조립 템플릿은 길이를 모델이 정한다. 사람이 장면 길이를 손으로 맞춘(Manual) 프로젝트는 지금 길이를 잃지 않게 목표 길이로 넘긴다 (length가 없는 옛 프로젝트는 다른 템플릿과 같이 새 템플릿의 길이를 따른다)
  if (!input.length && ASSEMBLY_ENGINES.includes(slug) && existing.length?.mode === 'manual') input.length = { mode: 'target', seconds: Math.round(nowS) };
  if (!input.length) delete input.length;
  // Cinematic: 사람이 고른 Mood(direction.atmosphere — 다른 템플릿에서 고른 것도 이어 간다)는 새로 만들 때 따른다 (이번에 넘긴 값이 먼저)
  if (slug === 'cinematic' && o.atmosphere === undefined && existing.direction?.atmosphere !== undefined) input.atmosphere = existing.direction.atmosphere;
  // 모델 투어: 사람이 고른 배치(direction.tourLayout)는 다시 만들어도 그대로 (이번에 배치를 정해 넘기지 않았으면)
  const chosenLayout = existing.direction?.tourLayout;
  if (slug === 'hero-reveal' && chosenLayout && !o.tour?.layout) input.tour = { ...o.tour, layout: chosenLayout };
  // Technique Tutorial ↔ Photo carousel: 같은 단계라 설명 · 부품 · 번호 모양 · 시간 · Ending을 이어 간다 (P3)
  const carried = isTechniqueTemplate(slug) ? techniqueOf(existing) : null;
  if (o.steps && isTechniqueTemplate(slug)) input.steps = o.steps;
  else if (carried) Object.assign(input, { steps: carried.steps.map((x) => ({ photo: x.photo, caption: x.caption, parts: x.parts })), numberStyle: carried.numberStyle, timeS: carried.timeS, ending: carried.ending === 'instructions' ? 'instructions' : 'free' });
  // Infinite Loop: Variant는 고른 것, 없으면 템플릿을 바꿔도 남은 direction.motion.variant (다른 템플릿의 이름이면 buildLoop이 기본으로 돌린다)
  if (slug === 'infinite-loop') { const v = o.variant ?? existing.direction?.motion?.variant; if (v !== undefined) input.variant = v; }
  const built = buildProjectFromTemplate(slug, input);
  // 옛 템플릿이 둔 그대로인 글자는 새 템플릿의 글자로 바꾼다 — 옛 장면 시간에 남으면 새 디테일 컷 · 다른 장면 위에 얹힌다. 사람이 고친 글자는 그대로
  // 옛 템플릿을 지금 비율로, 그리고 다른 비율로 만든 뒤 지금 비율로 다시 놓은 것 (Quick에서 비율을 한 번 바꾼 프로젝트도 알아본다)
  // 옛 템플릿은 그때처럼 — 실제 단계로 조립하는 장면이 있었으면 단계가 있던 것 (변환 중에 만든 것 · 이번에 단계를 넘기지 않은 것도 같은 글자로 다시 만든다)
  // 옛 slug(지운 템플릿)는 그 옛 템플릿으로, 같은 slug의 옛 모습(통합 전 Cinematic Reveal)도 함께 — 별칭의 새 구조로 다시 만들면 옛 제목을 사람 것으로 보고 제목이 하나 더 생긴다
  const was = existing.templateSlug ?? '';
  // 디렉터 템플릿은 그때의 계획대로 — 투어의 배치 · 클로즈업 칸 수 · 첫 컷(planTourOf)과 고른 칸(poi). 이번에 바꾸려는 값(o.tour · o.spots)이 아니다
  const was0 = planTourOf(existing); const poi = existing.direction?.poi;
  const wasInput: TemplateBuildOptions = { ...input, durationS: nowS, hasBuildSteps: existing.scenes.some((sc) => sc.animationTracks.some((a) => a.kind === 'assemble' && a.order === 'build-step')),
    tour: was0 ?? {}, ...(poi ? { spots: poi } : {}) };
  if (!poi) delete wasInput.spots;
  delete wasInput.length; // 옛 템플릿은 지금 길이(nowS)로 만든다 — 이번에 고른 목표 길이에 맞추면 옛 글자를 알아보지 못한다
  // 조립 템플릿은 길이를 모델이 정해서 durationS가 아니라 length를 읽는다 — 그때의 목표 길이 · Full Build로 만들어야 그때의 글자(마지막 장면의 제목 · 만든 사람)를 알아본다.
  // 못 알아보면 글자가 사람 것으로 남아 옛 시간에 붙은 채 새 장면(조립 중간)으로 간다. Manual은 지금 길이를 목표로
  if (ASSEMBLY_ENGINES.includes(existing.templateSlug as MediaTemplateSlug) && existing.length) wasInput.length = existing.length.mode === 'manual' ? { mode: 'target', seconds: Math.round(nowS) } : { mode: existing.length.mode, ...(existing.length.seconds ? { seconds: existing.length.seconds } : {}), ...(existing.length.fullBuild ? { fullBuild: true } : {}) };
  // 조립의 옛 스타일 · 옛 속도도 그때 그대로 (새 값으로 만들면 장면 길이가 달라 옛 엔딩 글자를 템플릿 것으로 알아보지 못한다)
  delete wasInput.asmSpeed; delete wasInput.asmSpeedHold; delete wasInput.asmGroups; if (was === ASM_SLUG && wasGroups) wasInput.asmGroups = wasGroups;
  // Manual의 속도는 장면 안에만 걸려 장면 길이 · 글자의 때는 1×의 것이다
  if (was === ASM_SLUG) { if (wasSpeed !== 1 && existing.length?.mode !== 'manual') wasInput.asmSpeed = wasSpeed; if (existing.direction?.motion?.variant) wasInput.variant = existing.direction.motion.variant; else delete wasInput.variant; }
  // 옛 템플릿은 옛 선택대로 (Build Story의 단계 표시 글자가 옛 것과 같아야 알아본다)
  if (existing.direction?.story) wasInput.story = existing.direction.story; else delete wasInput.story;
  // Build Story의 옛 Variant도 그때 그대로 (Diorama의 Build 글자 줄이 Classic에는 없다 — 새 Variant로 만들면 옛 글자를 템플릿 것으로 알아보지 못한다)
  if (was === STORY_SLUG) { if (existing.direction?.motion?.variant) wasInput.variant = existing.direction.motion.variant; else delete wasInput.variant; }
  const versions = sourceTemplate(was) ? [was as MediaTemplateSlug | PastSlug, ...(PAST_VERSIONS[was] ?? [])] : [];
  // Manual 조립은 장면 길이를 사람이 손봤을 수 있어도 대개는 Auto에서 Manual 표시만 단 것이다 — Auto 길이로 만든 글자도 함께 알아본다
  const wasInputs: TemplateBuildOptions[] = [wasInput];
  if (ASSEMBLY_ENGINES.includes(existing.templateSlug as MediaTemplateSlug) && existing.length?.mode === 'manual') wasInputs.push({ ...wasInput, length: { mode: 'auto', ...(existing.length.fullBuild ? { fullBuild: true } : {}) } });
  const before = wasInputs.flatMap((wi) => versions.flatMap((v) => MEDIA_ASPECTS.map((a) => (a === existing.aspect ? buildProjectFromTemplate(v, wi).snapshot : reflowSnapshot(buildProjectFromTemplate(v, { ...wi, aspect: a }).snapshot, existing.aspect)))));
  const texts = swapTemplateTexts(existing, before, built.snapshot);
  texts.tracks = keepEndingLine(texts.tracks, built.snapshot);
  texts.tracks = retimeShownEnding(texts.tracks, existing, built.snapshot);
  // 루프에는 템플릿 글자가 없었다 — 새 템플릿의 글자를 그대로 더한다 (사람이 쓴 글은 그대로 두고, 같은 줄 id가 있으면 건너뛴다)
  if (isLoopTemplate(existing.templateSlug) && !texts.replaced) {
    const taken = new Set(texts.tracks.map((t) => t.id));
    texts.tracks = [...texts.tracks, ...built.snapshot.tracks.filter((t) => t.type === 'text' && !taken.has(t.id))]; texts.replaced = true;
  }
  const have = new Set(existing.assets.map((a) => a.id));
  const assets = [...existing.assets, ...built.snapshot.assets.filter((a) => !have.has(a.id))];
  // 사람이 고른 배경은 남긴다
  // Cinematic은 Mood가 배경을 둔다 (템플릿 정의의 배경이 아니다 — 안 그러면 Pure의 흰 배경이 사람이 고른 배경으로 남는다)
  // Build Story · Diorama도 Variant가 배경을 둔다 (안 그러면 Diorama의 밝은 노랑이 사람이 고른 배경으로 남아 Classic으로 돌아가도 그대로다)
  const templateBg = existing.templateSlug === 'cinematic' ? cinematicBackground(existing.direction?.atmosphere)
    : existing.templateSlug === STORY_SLUG && storyVariantOf(existing) === 'diorama' ? STORY_CONFIG.diorama.background : sourceTemplate(existing.templateSlug)?.background ?? null;
  // 지운 템플릿으로 만든 옛 프로젝트를 옮겨 간 템플릿으로 다시 만들 때(모델 투어 편집 등)는 그때 배경을 사람이 고른 것처럼 남긴다 — 옛 Gallery Walk의 밝은 배경이 편집 한 번에 어두워지지 않게
  const was0Slug = existing.templateSlug ?? '';
  const sameFamily = isRetired(was0Slug) && TEMPLATE_ALIASES[was0Slug] === slug;
  const old = sortedScenes(existing.scenes);
  let keptBackground = false;
  const scenes = sortedScenes(built.snapshot.scenes).map((sc, i) => {
    const was = old[Math.min(i, old.length - 1)]?.environment; const mine = was?.background;
    const photo = was?.backgroundImage; // 사람이 고른 배경 사진도 그대로 (배경 프리셋과 따로)
    if (!mine || (mine === templateBg && !sameFamily)) return photo ? { ...sc, environment: { ...sc.environment, backgroundImage: photo } } : sc;
    keptBackground = true;
    return { ...sc, environment: { ...sc.environment, background: mine, ...(photo ? { backgroundImage: photo } : {}) } };
  });
  const bgAt = (frame: number) => (scenes.find((sc) => frame < sc.startFrame + sc.durationFrames) ?? scenes.at(-1)!).environment.background;
  const tracks = texts.tracks.map((t) => {
    if (t.type !== 'text') return t;
    const clips = t.clips.map((c) => readableOn(c, bgAt(c.startFrame)));
    return clips.every((c, i) => c === t.clips[i]) ? t : { ...t, clips };
  });
  const placed: ProjectSnapshot = { ...built.snapshot, scenes, work: existing.work, assets, tracks: tracks.every((t, i) => t === existing.tracks[i]) && tracks.length === existing.tracks.length ? existing.tracks : tracks,
    ...(existing.brand !== undefined ? { brand: existing.brand } : {}), // 적용한 브랜드(글자 · 로고와 함께 남는다)
    // Cinematic이 Mood의 기본값으로 굽은 후처리는 사람이 켠 값이 아니다 — 새 템플릿(또는 새 Mood)의 것을 따른다
    // Build Story · Diorama가 구워 둔 비네트도 같다 (Variant를 바꾸면 새 Variant의 것)
    ...(existing.post && !(existing.templateSlug === 'cinematic' && sameCinematicPost(existing.post, cinematicPost(existing.direction?.atmosphere)))
      && !(existing.templateSlug === STORY_SLUG && storyVariantOf(existing) === 'diorama' && sameCinematicPost(existing.post, dioramaPost())) ? { post: existing.post } : {}), // 프레임 후처리(S6)도 남는다 (사람이 켠 값)
    ...(existing.photoEdits ? { photoEdits: existing.photoEdits } : {}), // 사진 편집(자르기 · 밝기)은 사진의 것이라 템플릿을 바꿔도 남는다
    // 관람 포인트도 사람이 적은 것 — 남긴다. viewpointFormat은 "이 작업이 포인트에서 만든 형식"이라 새 템플릿에는 옮기지 않는다
    ...(existing.viewpoints ? { viewpoints: existing.viewpoints } : {}),
    ...(existing.viewpointNoWhole !== undefined ? { viewpointNoWhole: existing.viewpointNoWhole } : {}),
    ...(existing.viewpointTitleOnly !== undefined ? { viewpointTitleOnly: existing.viewpointTitleOnly } : {}),
    ...(existing.retouch ? { retouch: existing.retouch } : {}), // 이미지 보정(Retouch)도 남는다 (안전망 — 새 스냅샷을 만들 때 선택 필드가 떨어지지 않게)
    ...(existing.markers?.some((m) => m.frame < built.snapshot.durationFrames) ? { markers: existing.markers.filter((m) => m.frame < built.snapshot.durationFrames) } : {}), // 사용자 마커(나만 보는 표시)는 템플릿을 바꿔도 남는다 — 새 길이 밖의 것만 뺀다
    ...keptDirection(existing, built.snapshot) };
  // 사람이 고른 카메라 경로: 컷 수 · 컷 종류가 같으면 컷마다 남기고, 다르면 모두 Auto (camera-path carryCameraPaths — 요약 알림에 남은 · 바뀐 것으로)
  const paths = carryCameraPaths(existing, texts.replaced ? fitEndingLink(placed) : placed);
  // 사진 템플릿은 길이가 사진 수 × Speed라 옛 길이와 다르다: 글자 · 음악이 새 끝을 넘지 않게
  let snapshot = isPhotoTemplate(slug) || slug === 'infinite-loop' || slug === BUILD_SLUG || slug === STORY_SLUG || slug === DETAIL_SLUG || ASSEMBLY_ENGINES.includes(slug) || followsTemplate || paths.snapshot.durationFrames < existing.durationFrames ? fitClipsToTotal(paths.snapshot) : paths.snapshot; // 길이가 정해진 템플릿은 음악 · 글자를 새 길이로 맞춘다
  // 루프: 음악은 루프 길이로 자르고 끝에서 줄이지 않는다 (이음새가 들리지 않게 — loop.fitLoopMusic)
  if (slug === 'infinite-loop') snapshot = { ...snapshot, tracks: fitLoopMusic(snapshot.tracks, snapshot.durationFrames) };
  // 크레딧 줄 (P2): 마지막 장면 위의 글자라 새 마지막 장면으로 다시 놓는다 (옛 장면 시간에 남지 않게)
  if (isPhotoTemplate(slug) && existing.tracks.some((t) => t.id === CREDIT_TRACK)) {
    const text = photoCreditOf(existing); const bare = { ...snapshot, tracks: snapshot.tracks.filter((t) => t.id !== CREDIT_TRACK) };
    const again = setPhotoCredit(bare, text); snapshot = again.ok ? again.snapshot : bare;
  }
  // 영상 길이 설정: 목표 길이는 고정 길이 템플릿도 setLength로 맞추고, 설정(length)은 스냅샷에 남는다 (Manual · 옛 프로젝트는 지금 길이 그대로)
  if (carriedLen) {
    if (carriedLen.mode === 'target' && carriedLen.seconds) snapshot = fitToTarget(snapshot, carriedLen.seconds);
    snapshot = { ...snapshot, length: truthfulLength(snapshot, carriedLen) };
  }
  if (slug === ASM_SLUG && snapshot.scenes.some((x) => x.animationTracks.some((a) => a.kind === 'assemble'))) snapshot = anchorEndingTexts(snapshot); // 사진만 있는 영상에는 조립이 없어 템플릿 자리 그대로 // 조립의 작품 정보 글자는 언제나 마지막 장면에
  const anyClip = (type: Track['type']) => existing.tracks.some((t) => t.type === type && t.clips.length > 0);
  const kept: TemplatePart[] = [];
  if (texts.mine) kept.push('text');
  if (anyClip('overlay')) kept.push('overlays');
  if (anyClip('audio')) kept.push('music');
  if (existing.assets.length) kept.push('assets');
  if (keptBackground) kept.push('background');
  if (paths.kept) kept.push('camera-path');
  const lengthChanged = Math.round(snapshot.durationFrames / snapshot.fps) !== Math.round(nowS);
  kept.push('work-info', 'aspect', ...(lengthChanged ? [] : ['length' as const]));
  const reset: TemplatePart[] = [...(lengthChanged ? ['length' as const] : []), 'scenes', 'camera', 'model-animation', 'transitions', ...(keptBackground ? [] : ['background' as const]), ...(texts.replaced && !texts.mine ? ['text' as const] : []), ...(paths.dropped ? ['camera-path' as const] : [])];
  const notes = built.notes.filter((n) => n !== 'music-not-included' || !anyClip('audio')).filter((n) => n !== 'add-link-text');
  return { snapshot, kept, reset, notes };
}

/** 사람이 쓴 엔딩 문구(Closing line)가 있는지: 행동 유도 줄(CTA_TRACK)의 직접 쓴 글 */
const hasEndingLine = (tracks: Track[]) => tracks.some((t) => t.id === CTA_TRACK && t.clips.some((c) => c.text?.binding === 'custom' && !!c.text.content.trim()));
/**
 * 템플릿을 바꿔도 사람이 쓴 엔딩 문구는 새 엔딩에 남긴다: 문구는 새 마지막 장면의 때로 옮기고, 같은 줄의 주소 줄은 뺀다 (한 화면에 행동 유도는 하나).
 * 문구가 여럿이면 원래 순서대로 엔딩 시간을 나눠 가진다 (같은 때에 겹치면 저장이 거절된다). 잠근 줄은 그대로. 문구가 없으면 같은 배열
 */
function keepEndingLine(tracks: Track[], built: ProjectSnapshot): Track[] {
  const span = endingSpan(built);
  if (!span || !hasEndingLine(tracks)) return tracks;
  const mine = (c: Clip) => c.text?.binding === 'custom' && !!c.text.content.trim() && !c.locked;
  return tracks.map((t) => {
    if (t.id !== CTA_TRACK || t.locked) return t;
    const order = t.clips.filter(mine).sort((a, b) => a.startFrame - b.startFrame);
    const each = Math.floor(span.durationFrames / Math.max(1, order.length));
    return { ...t, clips: t.clips.flatMap((c): Clip[] => {
      if (c.text?.binding === 'work-link') return [];
      const i = order.indexOf(c);
      if (i < 0) return [c];
      const startFrame = span.startFrame + i * each;
      const durationFrames = i === order.length - 1 ? span.durationFrames - i * each : each;
      return [{ ...c, startFrame, durationFrames, outFrame: c.inFrame + durationFrames, fadeInFrames: Math.min(span.fadeInFrames, Math.floor(durationFrames / 3)), fadeOutFrames: Math.min(c.fadeOutFrames, durationFrames) }];
    }) };
  });
}

/**
 * Size 같은 "보이기" 글자(setShown)는 마지막 장면의 15%부터 끝까지에 놓인다. 템플릿을 바꿔 길이 · 마지막 장면이 달라지면(길이를 모델이 정하는 템플릿 — 산식 템플릿)
 * 옛 때에 남아 가운데 장면에 걸리지 않게 새 마지막 장면의 같은 자리로 옮긴다. 옛 끝 · 시작 때가 정확히 그 모양인 글자만 (사람이 옮기거나 다듬은 것은 그대로)
 */
function retimeShownEnding(tracks: Track[], existing: ProjectSnapshot, built: ProjectSnapshot): Track[] {
  const oldLast = sortedScenes(existing.scenes).at(-1); const newLast = sortedScenes(built.scenes).at(-1);
  if (!oldLast || !newLast || (oldLast.startFrame === newLast.startFrame && oldLast.durationFrames === newLast.durationFrames)) return tracks;
  const oldStart = oldLast.startFrame + Math.round(oldLast.durationFrames * 0.15); const oldEnd = oldLast.startFrame + oldLast.durationFrames;
  const start = newLast.startFrame + Math.round(newLast.durationFrames * 0.15); const dur = newLast.startFrame + newLast.durationFrames - start;
  const same = (c: Clip) => c.type === 'text' && !c.locked && !c.moved && c.text?.binding === 'dimensions' && c.startFrame === oldStart && c.startFrame + c.durationFrames === oldEnd;
  if (!tracks.some((t) => t.type === 'text' && !t.locked && t.clips.some(same))) return tracks;
  return tracks.map((t) => (t.type !== 'text' || t.locked || !t.clips.some(same) ? t : { ...t, clips: t.clips.map((c) => (!same(c) ? c : { ...c, startFrame: start, durationFrames: dur, outFrame: c.inFrame + dur, fadeInFrames: Math.min(c.fadeInFrames, Math.floor(dur / 3)), fadeOutFrames: Math.min(c.fadeOutFrames, dur) })) }));
}

/** 글자가 옛 템플릿이 둔 그대로인지 볼 때의 여유: 때(프레임 — 전체 길이를 바꾼 뒤의 반올림) · 자리(화면 비율 — 계산 오차만. 사람이 조금 옮긴 것도 사람 것) */
/** 템플릿을 바꿀 때 새 글자가 옛 글자에서 이어받는 모양: 색 · 굵기 · 정렬 + 사람이 더한 외곽선 · 그림자 · 배경 상자 · 글꼴(슬라이스 C), 그리고 글자 움직임(textAnim — 예전 페이드는 그대로 템플릿 것) */
type LookCarry = { style: Pick<TextStyle, 'color' | 'weight' | 'align' | 'stroke' | 'shadow' | 'background' | 'family'>; anim?: TextAnim };
function lookCarry(c: Clip): LookCarry {
  const t = c.textStyle!;
  return { style: { color: t.color, weight: t.weight, align: t.align, ...(t.stroke ? { stroke: t.stroke } : {}), ...(t.shadow ? { shadow: t.shadow } : {}), ...(t.background ? { background: t.background } : {}), ...(t.family ? { family: t.family } : {}) },
    ...(c.textAnim ? { anim: c.textAnim } : {}) };
}
const SAME_TEXT = { frames: 2, box: 1e-3 } as const;
/**
 * 템플릿 바꾸기의 글자 (계획 3.1 — 글자가 모델 · 디테일 컷을 덮지 않게): 옛 템플릿이 둔 그대로인 글자(같은 입력으로 다시 만든 옛 템플릿에 같은 id · 줄 · 글 ·
 * 크기 · 자리 · 때로 있는 것 — 색 · 굵기 · 정렬은 브랜드 · 배경이 바꾸므로 보지 않는다)는 빼고 새 템플릿의 글자를 넣는다. 새 글자는 같은 바인딩의 옛 글자의
 * 색 · 굵기 · 정렬을 이어받는다. 사람이 끈 정보(옛 템플릿에는 있는데 지금 없는 바인딩)는 다시 켜지 않는다. 사람이 고치거나 더한 글자 · 잠근 줄은 그대로.
 * 옛 템플릿을 모르면(빈 프로젝트 · 모르는 slug) 모두 사람 것으로 본다 (예전과 같다)
 */
function swapTemplateTexts(existing: ProjectSnapshot, before: ProjectSnapshot[], built: ProjectSnapshot): { tracks: Track[]; replaced: boolean; mine: boolean } {
  const isText = (t: Track) => t.type === 'text';
  const all = existing.tracks.filter(isText).flatMap((t) => t.clips);
  if (!before.length) return { tracks: existing.tracks, replaced: false, mine: all.length > 0 };
  const refs = before.map((b) => new Map(b.tracks.filter(isText).flatMap((t) => t.clips.map((c) => [`${t.id}\u0000${c.id}`, c] as const))));
  const near = (a: Box | null, b: Box | null) => !!a && !!b && Math.abs(a.x - b.x) <= SAME_TEXT.box && Math.abs(a.y - b.y) <= SAME_TEXT.box && Math.abs(a.w - b.w) <= SAME_TEXT.box && Math.abs(a.h - b.h) <= SAME_TEXT.box;
  // 제목 자리 · 주소 줄은 줄 수만 다를 수 있다 (결정 7 — 긴 제목은 두 줄): 예전에 한 줄로 만든 것 · 이름을 바꾼 뒤의 것도 템플릿 글자로 본다
  const slotted = (t: Track, x: Clip) => !!x.box && (x.text?.binding === 'title' ? titleSlotLinesOf(existing.aspect, x.box) !== null : t.id === CTA_TRACK && linkPlacedAbove(existing.aspect, x.box!) !== null);
  const same = (t: Track, c: Clip) => refs.some((ref) => {
    const b = ref.get(`${t.id}\u0000${c.id}`);
    return !!b && !t.locked && !c.locked && !!c.text && !!b.text && c.text.binding === b.text.binding && c.text.content === b.text.content && c.textStyle?.size === b.textStyle?.size
      && (c.moved || near(c.box, b.box) || (slotted(t, c) && slotted(t, b)))
      && Math.abs(c.startFrame - b.startFrame) <= SAME_TEXT.frames && Math.abs(c.startFrame + c.durationFrames - b.startFrame - b.durationFrames) <= SAME_TEXT.frames;
  });
  // 빼는 글자의 색 · 굵기 · 정렬: 바인딩마다 시간 순서로 — 새 템플릿의 같은 바인딩 n번째 글자가 n번째(없으면 마지막) 것을 이어받는다
  // 사람이 끌어 옮긴 템플릿 글자(Clip.moved)도 새 글자로 바꾸되 자리는 이어받는다 — 같은 바인딩 n번째 새 글자가 n번째 옛 글자의 자리 (안전영역은 안내일 뿐)
  const gone = new Set<string>(); const look = new Map<string, LookCarry[]>();
  const spot = new Map<string, (Pick<Clip, 'box' | 'boxes' | 'autoBoxes'> & { size: number } | null)[]>();
  for (const t of existing.tracks) if (isText(t)) for (const c of [...t.clips].sort((x, y) => x.startFrame - y.startFrame)) if (same(t, c)) {
    gone.add(c.id);
    if (c.textStyle) look.set(c.text!.binding, [...(look.get(c.text!.binding) ?? []), lookCarry(c)]);
    spot.set(c.text!.binding, [...(spot.get(c.text!.binding) ?? []), c.moved ? { box: c.box, ...(c.boxes ? { boxes: c.boxes } : {}), ...(c.autoBoxes ? { autoBoxes: c.autoBoxes } : {}), size: c.textStyle?.size ?? SLOT_STYLE.title.size } : null]);
  }
  if (!gone.size) return { tracks: existing.tracks, replaced: false, mine: all.length > 0 };
  const has = new Set(all.map((c) => c.text?.binding));
  // 조립 진행률은 끄는 스위치가 없다 — 예전 Cinematic Reveal(진행률 없이 만든 것)에 없다고 끈 것으로 보지 않는다 (결정 8)
  const off = new Set(before[0]!.tracks.filter(isText).flatMap((t) => t.clips.map((c) => c.text?.binding)).filter((b) => !has.has(b) && b !== 'build-progress'));
  // 옛 글자를 빼고, 그래서 빈 줄은 없앤다 (처음부터 빈 줄 · 다른 종류 줄은 그대로)
  let tracks: Track[] = existing.tracks.flatMap((t) => {
    if (!isText(t) || !t.clips.some((c) => gone.has(c.id))) return [t];
    const clips = t.clips.filter((c) => !gone.has(c.id));
    return clips.length ? [{ ...t, clips }] : [];
  });
  const free = (id: string) => (tracks.some((t) => t.id === id || t.clips.some((c) => c.id === id)) ? uniqueId({ ...existing, tracks }, id) : id);
  let carried = false;
  // 사람이 쓴 엔딩 문구(Closing line)가 남아 있으면 새 템플릿의 주소 줄은 더하지 않는다 (keepEndingLine이 문구를 새 엔딩으로 옮긴다)
  const closing = hasEndingLine(tracks);
  const adds = built.tracks.filter(isText).flatMap((nt) => nt.clips.filter((nc) => !(closing && nt.id === CTA_TRACK) && !(nc.text && off.has(nc.text.binding))).map((nc) => ({ nt, nc })));
  // 새 글자도 바인딩마다 시간 순서로 센다 — 옛 글자(시간 순서)의 n번째와 짝
  const nth = new Map<Clip, number>(); const seen = new Map<string, number>();
  for (const { nc } of [...adds].sort((x, y) => x.nc.startFrame - y.nc.startFrame)) { const b = nc.text?.binding ?? ''; const k = seen.get(b) ?? 0; seen.set(b, k + 1); nth.set(nc, k); }
  /** 이어받은 자리: 위치(x · y)는 그대로, 높이는 줄 수 × 새 크기의 줄 높이 — 화면 안에만 */
  for (const { nt, nc } of adds) {
    const list = nc.text ? look.get(nc.text.binding) ?? [] : []; const k = nth.get(nc) ?? 0;
    const st = list[Math.min(k, list.length - 1)];
    const at = nc.text ? spot.get(nc.text.binding)?.[k] ?? null : null;
    if (at) carried = true;
    const to = nc.textStyle?.size ?? at?.size ?? SLOT_STYLE.title.size;
    // 비율 바꾸기가 저절로 남긴 자리 표시(autoBoxes)도 이어받는다 — 사람이 둔 자리로 바뀌지 않게
    const kept = at?.box ? { ...refitMovedBoxes(at, existing.aspect, at.size, to), ...(at.autoBoxes ? { autoBoxes: at.autoBoxes } : {}), moved: true } : {};
    const clip: Clip = { ...nc, id: free(nc.id), ...(st && nc.textStyle ? { textStyle: { ...nc.textStyle, ...st.style } } : {}), ...(st?.anim ? { textAnim: st.anim } : {}), ...kept };
    const own = tracks.find((t) => t.id === nt.id);
    if (!own) { tracks = [...tracks, { ...nt, clips: [clip] }]; continue; }
    // 새 길이 밖의 사람 글은 끝 안으로 당겨진다 (fitClipsToTotal) — 그 뒤에 겹칠 줄에는 새 글을 넣지 않는다 (새 글은 새 장면의 때 그대로 둔다)
    if (own.type === 'text' && fitsOnTrack(own, clip.startFrame, clip.durationFrames) && !stacksWhenPulled([...own.clips, clip], built.durationFrames)) { tracks = tracks.map((t) => (t === own ? { ...t, clips: [...t.clips, clip] } : t)); continue; }
    tracks = [...tracks, { ...nt, id: free(nt.id), clips: [clip] }];
  }
  return { tracks, replaced: true, mine: carried || all.some((c) => !gone.has(c.id)) };
}

/**
 * 템플릿을 바꿔도 연출의 사람 선택(정면 · 스타일 등)은 남긴다. 샷 계획 · 디테일은 새 템플릿의 것 (기본 템플릿이면 없앤다).
 * 둘 다 없으면 direction을 넣지 않는다 (예전 스냅샷 그대로)
 */
/** 조립 템플릿이 direction.motion에 남기는 열쇠 (사람이 고른 값만) */
const OWNED_MOTION = ['explode', 'endReverse'] as const;
const ownedOf = (m: ProjectDirection['motion'] | undefined): NonNullable<ProjectDirection['motion']> => Object.fromEntries(OWNED_MOTION.filter((k) => m?.[k] !== undefined).map((k) => [k, m![k]]));
/** 길이를 모델이 정하는 조립 엔진 템플릿 (AUTO_FORMULA_TEMPLATES와 같은 목록 — 테스트가 맞춰 본다) */
export const ASSEMBLY_ENGINES: readonly string[] = [EXA_SLUG, DYA_SLUG, ASM_SLUG];
function keptDirection(existing: ProjectSnapshot, built: ProjectSnapshot): Pick<ProjectSnapshot, 'direction'> | Record<string, never> {
  if (!existing.direction && !built.direction) return {};
  // 변환 중에 만든 표시는 다시 적용하면 지운다 (결정 9 — 새 템플릿은 지금 모델로 만든다)
  // 남는 것 = DIRECTION_CARRY의 carry (정면 · 스타일 · Mood · Feel · 효과음 · 조립 스위치). 샷 계획 · 디테일 · 변환 중 표시 · 투어 배치는 새 템플릿의 것
  const mine: ProjectDirection = carriedDirection(existing.direction);
  // 투어 배치는 투어에만 (다른 템플릿으로 바꾸면 지운다)
  const tourLayout = existing.direction?.tourLayout;
  if (tourLayout && built.templateSlug === 'hero-reveal') mine.tourLayout = tourLayout;
  // 루프의 Variant는 새로 만든 쪽이 정한다 (Orbit = 적지 않음) — 옛 Variant 이름을 그대로 이어 붙이지 않는다. 사람이 고른 Feel은 남는다
  if (built.templateSlug === 'infinite-loop' || built.templateSlug === BUILD_SLUG || built.templateSlug === STORY_SLUG || ASSEMBLY_ENGINES.includes(built.templateSlug ?? '')) {
    const { variant: _v, ...feel } = mine.motion ?? {}; void _v;
    const motion = { ...feel, ...(built.direction?.motion?.variant ? { variant: built.direction.motion.variant } : {}) };
    if (Object.keys(motion).length) mine.motion = motion; else delete mine.motion;
  }
  // 조립 템플릿의 선택(Exploded Assembly: 분해 거리 · 분해로 끝내기)은 새로 만든 쪽이 말한다 — 기본으로 돌리면 적지 않고, 다른 템플릿으로 바꾸면 지운다 (만드는 쪽은 자기 열쇠만 쓴다)
  // 지운 Cinematic Assembly가 저장해 둔 선택(motion.spotlight · camera)은 지금 어느 템플릿도 읽지 않는다 — 템플릿을 바꾸면 남기지 않는다
  if (mine.motion && ('spotlight' in mine.motion || 'camera' in mine.motion)) {
    const { spotlight: _s, camera: _c, ...rest } = mine.motion as typeof mine.motion & { spotlight?: unknown; camera?: unknown }; void _s; void _c;
    if (Object.keys(rest).length) mine.motion = rest; else delete mine.motion;
  }
  const owned = (m: ProjectDirection['motion'] | undefined) => OWNED_MOTION.some((k) => m?.[k] !== undefined);
  if (mine.motion && owned(mine.motion)) {
    const rest = { ...mine.motion }; for (const k of OWNED_MOTION) delete rest[k];
    const motion = { ...rest, ...ownedOf(built.direction?.motion) };
    if (Object.keys(motion).length) mine.motion = motion; else delete mine.motion;
  } else if (owned(built.direction?.motion)) {
    mine.motion = { ...(mine.motion ?? {}), ...ownedOf(built.direction?.motion) };
  }
  // Build Story의 선택은 새로 만든 쪽이 말한다 (다른 템플릿으로 바꾸면 지운다)
  if (built.direction?.story) mine.story = built.direction.story;
  return { direction: { ...mine, frontYawDeg: existing.direction?.frontYawDeg ?? null, ...(built.direction?.shots ? { shots: built.direction.shots, poi: built.direction.poi ?? [] } : {}),
    ...(built.direction?.visualBuild !== undefined ? { visualBuild: built.direction.visualBuild } : {}),
    ...(built.direction?.buildFirst !== undefined ? { buildFirst: built.direction.buildFirst } : {}) } };
}

/**
 * "Build the model first"를 고른 값 (쇼케이스 스위치 — 템플릿 통합 S2): 적은 값, 없으면 템플릿 조립 장면이 조립하는지 —
 * 예전 프로젝트(단계 없는 모델의 외관 몽타주)는 꺼진 것, 실제 단계 · 아래 → 위로 쌓던 것은 켜진 것. 조립 장면이 없으면 모른다(undefined — 새 템플릿의 기본: 단계가 있으면 켬)
 */
function buildFirstChoice(s: Pick<ProjectSnapshot, 'direction' | 'templateSlug' | 'scenes'>): boolean | undefined {
  if (typeof s.direction?.buildFirst === 'boolean') return s.direction.buildFirst;
  const k = assemblySceneOf(s.templateSlug); if (k === undefined) return undefined;
  const sc = s.scenes.find((x) => x.id === `scene-${k + 1}`);
  if (!sc || sc.kind !== 'model') return undefined;
  return sc.animationTracks.some((a) => a.kind === 'assemble');
}
/**
 * 사람이 고른 것으로 볼 값 (템플릿을 바꿀 때 넘긴다): 적은 값, 없으면 아래 → 위로 쌓은 조립(예전 "Show a visual build"를 켠 것 — 기본이 아니다)만 켬.
 * 외관 몽타주 · 실제 단계 조립은 그때의 기본이라 고른 것이 아니다 (undefined — 새 템플릿이 지금 단계로 기본을 정한다: 변환 뒤 다시 적용하면 단계대로 조립)
 */
export function buildFirstChosen(s: Pick<ProjectSnapshot, 'direction' | 'templateSlug' | 'scenes'>): boolean | undefined {
  if (typeof s.direction?.buildFirst === 'boolean') return s.direction.buildFirst;
  if (s.direction?.visualBuild === true) return true;
  const k = assemblySceneOf(s.templateSlug); if (k === undefined) return undefined;
  return s.scenes.some((x) => x.id === `scene-${k + 1}` && x.animationTracks.some((a) => a.kind === 'assemble' && a.order === 'bottom-up')) ? true : undefined;
}
/** 스위치에 보일 값 (조립 장면이 있을 때 쓴다 — 없으면 꺼진 것으로) */
export const buildFirstOf = (s: Pick<ProjectSnapshot, 'direction' | 'templateSlug' | 'scenes'>): boolean => buildFirstChoice(s) ?? false;
