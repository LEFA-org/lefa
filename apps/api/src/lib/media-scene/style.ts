// 스타일 (계획 3.3, 문서 4장 · 9장): 목적(템플릿)과 따로 조명 · 배경 · 글자 크기 · 카메라 진폭 · 컷 리듬을 함께 바꾸는 규칙 세트 여섯 개.
// 순수 — Quick Create · 편집기 · 테스트가 같이 쓴다 (서버 전용 import 금지). 숫자는 media-direction-config STYLE_CONFIG (TBD).
// 규칙: 스타일은 모델 · 자산 · 사람이 쓴 글 · 음원을 바꾸지 않는다. 사람이 고친 값(배경 · 조명 · 글자 크기 · 장면 길이 · 고친 카메라)은 남긴다 —
// "지금 스타일(없으면 템플릿)이 정한 값과 같은 것"만 새 스타일 값으로 바꾼다. 그래서 다른 스타일이나 "None"을 고르면 되돌아간다 (되돌리기 한 단계).
// AI는 부르지 않는다: 작품에서 고르기(suggestStyle)와 말에서 고르기(styleFromWords)는 표로 정한다
import { CHECK_CONFIG, DIRECTION_CONFIG, STYLE_CONFIG, STYLE_SLUGS, TITLE_CONFIG, type StyleSlug } from '../media-direction-config';
import { previewTemplateSwitch, retimeClips } from '../media-quick';
import { sceneTextBoxes, type ModelInfo } from './evaluate';
import type { TourOptions } from './director';
import { storyVariantOf, type StoryOptions } from './build-story';
import type { DirectorSpot } from './director-data';
import { DEFAULT_LIGHTING, type Lighting } from './lighting';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { ASM_DEFAULT_STYLE, ASM_SLUG, asmStyleFrom } from '../media-assembly-config';
import { setSceneDuration, type OpResult } from './ops';
import {
  maxTransitionFrames, minSceneFrames, secondsToFrames, sortedScenes,
  type Box, type Clip, type MediaAspect, type MediaBackground, type ProjectDirection, type ProjectSnapshot, type Scene, type Track, type Transition,
} from './schema';
import { ASSEMBLY_ENGINES, type AssemblyChoice, SLOT_STYLE, endingFrames, isLoopTemplate, fitEndingLink, linkBox, linkPlacedAbove, readableOn, sceneFrames, findTemplate, sourceTemplate, titleSlotLines, titleSlotLinesOf, type MediaTemplatePurpose, type MediaTemplateSlug, type RetiredTemplateSlug, type TemplateBuildOptions, type TemplatePart } from './templates';
import { CTA_TRACK, protectInfo } from './ending';
import { carriedDirection } from './direction-carry';
import { withAsmKeep } from './assembly';
import { effectiveAtmosphere, restoreLookMotion, setVariant, stripLookMotion, withAtmosphere } from './look-motion';
import { isCinematicMood } from '../media-cinematic-config';
import { cinematicBackground, cinematicPost, sameCinematicPost } from './cinematic';
import { TPLV3_SHELL_CONFIG } from '../media-tplv3-shell-config';
import type { AtmosphereSlug } from '../media-template-v3-config';
import { safeZoneRect } from './text';
import { rechainTurntable, turntableSpeedOf } from './turntable';
import { lineHeightFrac, refitMovedBoxes } from './text-edit';

export { STYLE_SLUGS, type StyleSlug };
export type MediaStyle = { slug: StyleSlug; name: string; description: string };
/** 고르는 화면의 순서 · 이름 · 한 줄 설명 (영어 — 화면이 t()로 옮긴다) */
export const STYLES: MediaStyle[] = [
  { slug: 'premium-product', name: 'Premium Product', description: 'A dark studio, rim light and a slow turn. For cars, bikes and product-like builds.' },
  { slug: 'architectural-gallery', name: 'Architectural Gallery', description: 'Soft daylight, a low steady camera that keeps walls upright. For buildings and modular streets.' },
  { slug: 'engineering-showcase', name: 'Engineering Showcase', description: 'Even light, a calm side view and bigger facts. For Technic, robots and machines.' },
  { slug: 'playful-build', name: 'Playful Build', description: 'A bright sunny background, a bigger title and quicker moves. For small builds and characters.' },
  { slug: 'cinematic-diorama', name: 'Cinematic Diorama', description: 'Deep side light, a high slow camera and a short dissolve into the last scene. For spaceships, dioramas and big builds.' },
  { slug: 'instruction-preview', name: 'Instruction Preview', description: 'Flat light that keeps colours true, a steady camera and clear facts. For instructions you share or sell.' },
];
export const findStyle = (slug: string | null | undefined): MediaStyle | null => STYLES.find((x) => x.slug === slug) ?? null;
export const isStyleSlug = (x: unknown): x is StyleSlug => (STYLE_SLUGS as readonly unknown[]).includes(x);
/** 지금 고른 스타일 (없으면 null) */
export const styleOf = (s: Pick<ProjectSnapshot, 'direction'>): StyleSlug | null => (isStyleSlug(s.direction?.style) ? s.direction!.style! : null);

type Slot = keyof typeof SLOT_STYLE;
const SLOTS: Slot[] = ['title', 'sub', 'detail'];
type TextRule = Record<Slot, { size: number; weight: 400 | 500 | 700 }>;
/** 스타일(없으면 템플릿)이 정하는 값 한 벌 */
type Rules = {
  background: MediaBackground; lighting: Lighting; text: TextRule;
  camera: { orbit: number; push: number; elevationDeg: number; fill: number };
  moodWeight: number; lastDissolveS: number | null;
};
/** 템플릿에서 분위기 장면(모델이 움직이는 조립 · 분해 장면)의 순번 — 나머지는 정보 장면 */
const MOOD_SCENES: Record<MediaTemplateSlug | RetiredTemplateSlug, number[]> = {
  'cinematic-reveal': [1], 'satisfying-build': [1], 'instructions-promo-light': [], 'technical-showcase-light': [1],
  // 디렉터 템플릿: 모델이 움직이는 장면은 조립 미리보기의 단계 장면뿐 (나머지는 전부 정보 장면)
  'hero-reveal': [], 'detail-shorts': [], 'gallery-walk': [], 'assembly-preview': [1, 2, 3],
  // 사진 템플릿 (실물 창작자 P1): 모델이 움직이는 장면이 없다
  'build-timelapse': [], 'before-after': [], 'detail-reveal': [], 'final-brick': [], 'technique-tutorial': [], 'photo-carousel': [],
  // Exploded View (템플릿 개편 S3): 분해 · 검사 · 재결합이 이어지는 가운데 장면이 분위기 장면
  'exploded-view': [1],
  // Infinite Loop (S4): 장면 길이는 루프 전체가 정한다 (리듬 가중치 없음)
  'infinite-loop': [],
  // Satisfying Build (S10): 조립이 이어지는 Build 장면이 분위기 장면
  'satisfying-build-v2': [0],
  // Build Story (S14): 조립이 이어지는 Build 장면이 분위기 장면
  'build-story': [1],
  // Exploded Assembly · Dynamic Assembly: 조립이 이어지는 Assembly 장면이 분위기 장면 (Dynamic은 조립 구간이 여럿이라 첫 구간)
  'exploded-assembly': [1], 'dynamic-assembly': [1], [ASM_SLUG]: [1],
  // Cinematic (S9): 컷 길이는 엔진이 정한다 (조립 · 분해가 없다 — 리듬 가중치 없음)
  cinematic: [],
  // Detail Edit (S12): 컷 길이는 엔진이 정한다 (박자 격자 — 리듬 가중치 없음)
  'detail-edit': [],
  // Instructions Promo (S13): 컷 길이는 엔진이 정한다 (조립은 일부만 — 리듬 가중치 없음)
  'instructions-promo': [],
  // Cinematic Assembly (지운 템플릿 — 옛 프로젝트만): 조립이 이어지는 Assembly 장면이 분위기 장면
  'cinematic-assembly': [1],
};
/** 템플릿이 없을 때(빈 프로젝트)의 배경 — 새 장면의 기본값 (ops createScene) */
const BLANK_BACKGROUND: MediaBackground = 'studio_dark';

function rulesOf(s: Pick<ProjectSnapshot, 'templateSlug' | 'direction'>, slug: StyleSlug | null): Rules {
  const r = styleRules(s, slug);
  // Mood가 정해져 있으면 배경 · 조명은 Mood 것이다 (Mood는 Style 위 — 템플릿 개편 S2. 글자 · 카메라 · 리듬은 Style 그대로)
  const mood = TPLV3_SHELL_CONFIG.atmosphere[s.direction?.atmosphere as AtmosphereSlug];
  return mood ? { ...r, background: mood.background, lighting: { ...mood.lighting } } : r;
}
function styleRules(s: Pick<ProjectSnapshot, 'templateSlug'>, slug: StyleSlug | null): Rules {
  if (slug) { const c = STYLE_CONFIG.styles[slug]; return { ...c, lighting: { ...c.lighting } }; }
  return {
    background: sourceTemplate(s.templateSlug)?.background ?? BLANK_BACKGROUND, lighting: ASSEMBLY_ENGINES.includes(s.templateSlug ?? '') ? { ...ATPL_CONFIG.lighting } : { ...DEFAULT_LIGHTING }, text: SLOT_STYLE, // 조립 엔진 템플릿(Exploded · Dynamic Assembly)은 자기 조명(어두운 극적 조명)이 템플릿의 기본이다 — 스타일을 빼면 돌아오는 모습
    camera: { orbit: 1, push: 1, elevationDeg: 0, fill: DIRECTION_CONFIG.fill.target }, moodWeight: 1, lastDissolveS: null,
  };
}

// ── 글자 자리: 템플릿과 같은 규칙 (제목 · 둘째 줄은 안전영역 아래, 세부는 위), 크기만 스타일 것
export function styleSlotBox(aspect: MediaAspect, slot: Slot, text: TextRule, titleLines = 1): Box {
  const z = safeZoneRect(aspect);
  const sub = lineHeightFrac(aspect, text.sub.size), title = lineHeightFrac(aspect, text.title.size) * titleLines, detail = lineHeightFrac(aspect, text.detail.size);
  if (slot === 'detail') return { x: z.x, y: z.y, w: z.w, h: detail };
  if (slot === 'sub') return { x: z.x, y: z.y + z.h - sub, w: z.w, h: sub };
  return { x: z.x, y: z.y + z.h - sub - title, w: z.w, h: title };
}
const TRACK_SLOT: Record<string, Slot> = { 'track-text-title': 'title', 'track-text-sub': 'sub', 'track-text-detail': 'detail' };
const NAME_SLOT: Record<string, Slot> = { Title: 'title', 'Second line': 'sub', Details: 'detail' };
/** 템플릿 · Quick의 "Show in the video"가 만든 글자 줄이면 그 자리 */
const slotOf = (t: Track): Slot | null => TRACK_SLOT[t.id] ?? (/^track-text-\d+$/.test(t.id) ? NAME_SLOT[t.name] ?? null : null);
/** 상자 비교의 여유 (비율을 바꾼 뒤 다시 놓은 자리도 같은 자리로 본다) */
const BOX_SLACK = 0.03;
const near = (a: Box, b: Box) => Math.abs(a.x - b.x) <= BOX_SLACK && Math.abs(a.y - b.y) <= BOX_SLACK && Math.abs(a.w - b.w) <= BOX_SLACK && Math.abs(a.h - b.h) <= BOX_SLACK;
/** 제목 자리의 줄 수 (결정 7 — 긴 제목은 두 줄): 1 … maxLines */
const LINE_COUNTS = Array.from({ length: TITLE_CONFIG.maxLines }, (_, i) => i + 1);
/** 이 규칙이 둔 그대로인 글자 (크기 · 굵기 · 자리 — 제목 자리는 몇 줄이든) — 사람이 고친 글자 · 끌어 옮긴 글자(Clip.moved — 여유 BOX_SLACK 안에서 조금 옮긴 것도)는 아니다 */
function placedBy(c: Clip, aspect: MediaAspect, slot: Slot, text: TextRule): boolean {
  const st = c.textStyle; const r = text[slot];
  return !!st && !!c.box && !c.moved && st.size === r.size && st.weight === r.weight && (slot === 'title' ? LINE_COUNTS : [1]).some((n) => near(c.box!, styleSlotBox(aspect, slot, text, n)));
}

/** 주소 줄이 이 규칙이 둔 그대로면 어느 글자 위인지 (아니면 null — 사람이 옮기거나 고친 것) */
function linkPlacedBy(c: Clip, aspect: MediaAspect, text: TextRule): 'title' | 'sub' | null {
  const st = c.textStyle;
  if (!st || !c.box || c.moved || st.size !== text.sub.size || st.weight !== text.sub.weight) return null;
  return linkPlacedAbove(aspect, c.box, text);
}
/** 제목 자리 글자의 글 (작품 이름 · 사람이 쓴 글). 그 밖의 바인딩은 짧아 한 줄로 본다 */
const titleTextOf = (s: ProjectSnapshot, c: Clip) => (c.text?.binding === 'title' ? s.work.title : c.text?.binding === 'custom' ? c.text.content : null);

// ── 컷 리듬: 템플릿의 장면 길이(같은 전체 길이)에 무게를 곱하고 전체 길이를 정확히 지킨다 (끝점 반올림, 최소 길이는 가장 긴 장면에서 빌린다)
/** 장면마다 보이는 글자가 있는지 (템플릿이 장면 길이를 정할 때와 같은 판단 — 짧은 영상의 글자 장면 최소 길이) */
const textScenes = (s: ProjectSnapshot) => sortedScenes(s.scenes).map((sc) => sceneTextBoxes(s, sc, null).length > 0);
function baseFrames(s: ProjectSnapshot, info: boolean[]): number[] | null {
  const t = sourceTemplate(s.templateSlug); // 이 스냅샷을 만든 템플릿 그대로 (옛 slug면 지운 템플릿)
  if (!t || s.scenes.length !== t.scenes.length) return null;
  const out = sceneFrames(t, s.durationFrames / s.fps, s.fps, info);
  return out.reduce((a, b) => a + b, 0) === s.durationFrames ? out : null;
}
function rhythmFrames(base: number[], mood: number[], weight: number, fps: number, info: boolean[]): number[] {
  const total = base.reduce((a, b) => a + b, 0); const min = minSceneFrames(fps);
  const w = base.map((f, i) => f * (mood.includes(i) ? weight : 1)); const sum = w.reduce((a, b) => a + b, 0);
  let acc = 0; const ends = w.map((x) => { acc += x; return Math.round((acc / sum) * total); });
  const out = ends.map((e, i) => e - (i ? ends[i - 1]! : 0));
  for (let i = 0; i < out.length; i++) while (out[i]! < min) { const j = out.indexOf(Math.max(...out)); out[j]!--; out[i]!++; }
  return protectInfo(out, info, min, secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, fps), endingFrames(fps));
}

const sameLighting = (a: Lighting, b: Lighting) => a.preset === b.preset && a.intensity === b.intensity && a.azimuthDeg === b.azimuthDeg;
const lastTransition = (r: Rules, fps: number): Transition => (r.lastDissolveS ? { type: 'cross-dissolve', durationFrames: secondsToFrames(r.lastDissolveS, fps) } : { type: 'cut', durationFrames: 0 });
const sameTransition = (a: Transition, b: Transition) => a.type === b.type && a.durationFrames === b.durationFrames && !a.kind && !a.dir;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Style(템플릿)이 정하는 배경 · 조명에 이 Mood(null이면 안 입힘)를 입힌 것 — Mood 고르기(look-motion)가 "고른 값을 안 바꾼 장면"을 알아볼 때 */
export function lookWithMood(s: Pick<ProjectSnapshot, 'templateSlug' | 'direction'>, mood: AtmosphereSlug | null): { background: MediaBackground; lighting: Lighting } {
  const r = styleRules(s, styleOf(s)); const m = mood ? TPLV3_SHELL_CONFIG.atmosphere[mood] : undefined;
  return m ? { background: m.background, lighting: { ...m.lighting } } : { background: r.background, lighting: r.lighting };
}
/** 장면의 배경 · 조명 중 `from` 모습 그대로인 장면만 `to` 모습으로 (replaceCustom이면 모두) */
export function repaintLook(s: ProjectSnapshot, from: { background: MediaBackground; lighting: Lighting }, to: { background: MediaBackground; lighting: Lighting }, replaceCustom = false): ProjectSnapshot {
  const scenes = s.scenes.map((sc): Scene => {
    const env = sc.environment;
    const background = replaceCustom || env.background === from.background ? to.background : env.background;
    const lighting = replaceCustom || sameLighting(env.lighting, from.lighting) ? { ...to.lighting } : env.lighting;
    return background === env.background && lighting === env.lighting ? sc : { ...sc, environment: { ...env, background, lighting } };
  });
  if (scenes.every((sc, i) => sc === s.scenes[i])) return { ...s, scenes };
  // 배경이 바뀌었으면 템플릿 글자색(흰색 · 검정)도 그 배경에 맞춘다 — 밝은 Mood(Pure)가 어두운 템플릿 배경 위의 흰 글자를 그대로 두면 제목이 안 보였다. 사람이 고른 다른 색은 그대로 (readableOn)
  const list = sortedScenes(scenes); const bgAt = (f: number): MediaBackground | null => (list.find((sc) => f < sc.startFrame + sc.durationFrames) ?? list.at(-1))?.environment.background ?? null;
  const tracks = s.tracks.map((t) => {
    if (t.type !== 'text') return t;
    const clips = t.clips.map((c) => { const bg = bgAt(c.startFrame); return bg ? readableOn(c, bg) : c; });
    return clips.every((c, i) => c === t.clips[i]) ? t : { ...t, clips };
  });
  return { ...s, scenes, tracks };
}
/** Mood A로 입힌 장면을 Mood B로 (null = 입히지 않은 Style · 템플릿 모습). direction은 건드리지 않는다 */
export const repaintMood = (s: ProjectSnapshot, from: AtmosphereSlug | null, to: AtmosphereSlug | null): ProjectSnapshot => repaintLook(s, lookWithMood(s, from), lookWithMood(s, to));
/** direction에서 정면만 남았으면(정면도 고르지 않음) direction을 지운다 — 아무것도 고르기 전과 같게 */
export function withoutEmptyDirection(d: ProjectDirection): ProjectDirection | undefined {
  return Object.keys(d).length === 1 && d.frontYawDeg === null ? undefined : d;
}

/** 사람이 스타일 · 템플릿 값에서 바꿔 둔 것 중 이 스타일이 바꾸려는 것 — 화면은 이것이 있을 때만 먼저 묻는다 */
export type StyleConflict = 'background' | 'lighting';
export function styleConflicts(s0: ProjectSnapshot, slug: StyleSlug | null): StyleConflict[] {
  const baked = bakedMood(s0); const s = baked ? repaintMood(s0, baked, null) : s0;
  const cur = rulesOf(s, styleOf(s)); const next = rulesOf(s, slug);
  const out: StyleConflict[] = [];
  if (s.scenes.some((sc) => sc.environment.background !== cur.background && sc.environment.background !== next.background)) out.push('background');
  if (s.scenes.some((sc) => !sameLighting(sc.environment.lighting, cur.lighting) && !sameLighting(sc.environment.lighting, next.lighting))) out.push('lighting');
  return out;
}

/**
 * 스타일 고르기 (null = None: 템플릿 모습으로). 한 번이 되돌리기 한 단계. replaceCustom이면 사람이 고른 배경 · 조명도 스타일 것으로 (화면이 물은 뒤).
 * 바꾸는 것: 장면마다 배경 · 조명, 템플릿 글자 자리의 크기 · 굵기 · 상자(글자색은 배경에 맞춘 흰색 · 검정만), 프리셋 카메라의 orbit 각도 · 밀기 · 고도 · 채우는 비율,
 * 템플릿 그대로인 장면 길이(전체 길이 그대로), 마지막 장면으로 들어가는 전환(스타일이 정했을 때만, 나머지는 하드 컷 그대로). direction.style에 slug를 남긴다
 */
function applyStyleCore(s: ProjectSnapshot, slug: StyleSlug | null, o: { replaceCustom?: boolean } = {}): OpResult {
  if (slug !== null && !isStyleSlug(slug)) return { ok: false, reason: 'out-of-range' };
  const was = styleOf(s);
  if (was === slug && !o.replaceCustom) return { ok: true, snapshot: s };
  const cur = rulesOf(s, was); const next = rulesOf(s, slug);

  // 1. 장면 길이: 지금 길이가 지금 스타일(또는 템플릿)의 리듬 그대로일 때만
  let timed = s;
  const info = textScenes(s); const base = baseFrames(s, info); const scenes0 = sortedScenes(s.scenes);
  if (base) {
    const mood = (s.templateSlug && Object.hasOwn(MOOD_SCENES, s.templateSlug) ? MOOD_SCENES[s.templateSlug as MediaTemplateSlug] : null) ?? [];
    const want = rhythmFrames(base, mood, cur.moodWeight, s.fps, info);
    const untouched = scenes0.every((sc, i) => Math.abs(sc.durationFrames - want[i]!) <= STYLE_CONFIG.lengthToleranceFrames);
    const to = rhythmFrames(base, mood, next.moodWeight, s.fps, info);
    if (untouched && scenes0.some((sc, i) => sc.durationFrames !== to[i])) {
      // 장면 길이 바꾸기(애니메이션 · 키프레임도 같은 비율로)를 클립 없이 — 줄이는 장면부터 (중간에 전체 한도를 넘지 않게). 클립은 장면에 붙여 옮긴다
      let x: ProjectSnapshot = { ...s, tracks: [] }; let fits = true;
      for (const i of scenes0.map((_, j) => j).sort((a, b) => (to[a]! - scenes0[a]!.durationFrames) - (to[b]! - scenes0[b]!.durationFrames))) {
        const r = setSceneDuration(x, scenes0[i]!.id, to[i]!);
        if (!r.ok) { fits = false; break; }
        x = r.snapshot;
      }
      if (fits) timed = retimeClips(s, x);
    }
  }
  const oldDur = new Map(s.scenes.map((sc) => [sc.id, sc.durationFrames]));

  // 2. 장면마다: 배경 · 조명 · 카메라 · 마지막 전환
  const ordered = sortedScenes(timed.scenes); const lastId = ordered.length > 1 ? ordered.at(-1)!.id : null;
  const prevOfLast = ordered.length > 1 ? ordered.at(-2)! : null;
  const scenes = timed.scenes.map((sc): Scene => {
    const env = sc.environment;
    const background = o.replaceCustom || env.background === cur.background ? next.background : env.background;
    const lighting = o.replaceCustom || sameLighting(env.lighting, cur.lighting) ? { ...next.lighting } : env.lighting;
    let cameraTrack = sc.cameraTrack;
    // 루프(Infinite Loop)의 카메라는 한 바퀴 · 고정이 이음새를 만든다 — 스타일이 각도 · 고도 · 거리를 곱하면 이어지지 않으니 건드리지 않는다
    if (sc.kind === 'model' && sc.cameraTrack.preset && !sc.cameraTrack.keyframes.length && !isLoopTemplate(s.templateSlug)) {
      const op = sc.cameraTrack.options; const k = sc.durationFrames / (oldDur.get(sc.id) ?? sc.durationFrames);
      const options = {
        ...op,
        turnDeg: clamp(op.turnDeg * (next.camera.orbit / cur.camera.orbit) * k, -1080, 1080),
        // 디테일(focus) 컷의 고도는 카메라가 모델 밖에 있도록 디렉터가 올려 둔 값이다 — 스타일이 낮추면 모델 안으로 들어간다 (그대로 둔다)
        elevationDeg: sc.cameraTrack.preset === 'focus' ? op.elevationDeg : clamp(op.elevationDeg - cur.camera.elevationDeg + next.camera.elevationDeg, -89, 89),
        ...(op.push !== undefined ? { push: clamp(op.push * (next.camera.push / cur.camera.push), 0, 1) } : {}),
        ...(op.fill !== undefined && (o.replaceCustom || Math.abs(op.fill - cur.camera.fill) < 1e-9) ? { fill: next.camera.fill } : {}),
      };
      cameraTrack = { ...sc.cameraTrack, options };
    }
    let transition = sc.transition;
    if (sc.id === lastId && sameTransition(sc.transition, lastTransition(cur, s.fps))) {
      const t = lastTransition(next, s.fps);
      transition = t.type === 'cut' ? t : { ...t, durationFrames: Math.min(t.durationFrames, maxTransitionFrames(s.fps), sc.durationFrames, prevOfLast!.durationFrames) };
    }
    return { ...sc, environment: { ...sc.environment, background, lighting }, cameraTrack, transition };
  });
  // 턴테이블 장면 (조립 미리보기 · 설명서 홍보): 장면마다 각도를 스타일 배수로 곱하면 길이가 다른 장면 사이에서 이어진 회전이 끊긴다 — 초당 각도를 바꾸고 이어서 다시 맞춘다
  const spin = turntableSpeedOf(s.scenes, s.fps);
  const scenesTurned = !spin ? scenes : rechainTurntable(scenes, s.fps, { from: spin, to: (spin * next.camera.orbit) / cur.camera.orbit });

  // 3. 글자: 템플릿 · 지금 스타일이 둔 그대로인 글자만 크기 · 굵기 · 자리를 새 스타일 것으로. 글자색은 시작하는 장면의 배경에 맞춘다 (템플릿 흰색 · 검정만)
  const bgAt = (frame: number) => (sortedScenes(scenes).find((sc) => frame < sc.startFrame + sc.durationFrames) ?? sortedScenes(scenes).at(-1)!).environment.background;
  const restyled = timed.tracks.map((t) => {
    if (t.type !== 'text' || t.locked) return t;
    const slot = slotOf(t);
    const clips = t.clips.map((c) => {
      if (c.locked) return c;
      let x = c;
      if (slot && c.moved && c.box && c.textStyle && [cur.text, SLOT_STYLE].some((r) => c.textStyle!.size === r[slot].size && c.textStyle!.weight === r[slot].weight)) {
        // 사람이 옮긴 템플릿 글자: 자리(x · y)는 그대로, 크기 · 굵기와 높이(줄 수 × 새 줄 높이)만 새 스타일 것으로 — 화면 안에만
        const r = next.text[slot];
        // 비율마다 따로 둔 자리도 같이 (제목은 그 비율에서 잰 줄 수, 사람이 늘린 줄 수는 줄이지 않는다)
        x = { ...c, textStyle: { ...c.textStyle, size: r.size, weight: r.weight }, ...refitMovedBoxes(c, s.aspect, c.textStyle.size, r.size, slot === 'title' ? (a) => titleSlotLines(a, titleTextOf(s, c), r) : undefined) };
      } else if (slot && c.textStyle && (placedBy(c, s.aspect, slot, cur.text) || placedBy(c, s.aspect, slot, SLOT_STYLE))) {
        const r = next.text[slot];
        // 제목 자리: 새 크기에서 한 줄 · 두 줄을 다시 잰다 (결정 7)
        const lines = slot === 'title' ? titleSlotLines(s.aspect, titleTextOf(s, c), r) : 1;
        x = { ...c, textStyle: { ...c.textStyle, size: r.size, weight: r.weight }, box: styleSlotBox(s.aspect, slot, next.text, lines) };
      }
      return readableOn(x, bgAt(x.startFrame));
    });
    return clips.every((c, i) => c === t.clips[i]) ? t : { ...t, clips };
  });
  // 엔딩 카드의 주소 줄 (계획 3.5): 둘째 줄 크기 · 제목(또는 둘째 줄) 바로 위 — 템플릿 · 지금 스타일이 둔 그대로면 새 크기 · 자리로. 제목이 두 줄이면 그 위
  const last = ordered.at(-1);
  const inLast = (c: Clip) => !!last && c.startFrame < last.startFrame + last.durationFrames && c.startFrame + c.durationFrames > last.startFrame;
  const endTitle = restyled.filter((t) => t.type === 'text' && !t.hidden).flatMap((t) => t.clips).find((c) => c.text?.binding === 'title' && inLast(c));
  const endLines = endTitle?.box ? titleSlotLinesOf(s.aspect, endTitle.box, next.text) ?? 1 : 1;
  const tracks = restyled.map((t) => {
    if (t.id !== CTA_TRACK || t.locked) return t;
    const clips = t.clips.map((c) => {
      // 사람이 옮긴 주소 줄 · 엔딩 문구: 자리는 그대로, 크기 · 굵기 · 높이만
      if (!c.locked && c.moved && c.box && c.textStyle && [cur.text, SLOT_STYLE].some((r) => c.textStyle!.size === r.sub.size && c.textStyle!.weight === r.sub.weight)) {
        return { ...c, textStyle: { ...c.textStyle, size: next.text.sub.size, weight: next.text.sub.weight }, ...refitMovedBoxes(c, s.aspect, c.textStyle.size, next.text.sub.size) };
      }
      const above = !c.locked && c.textStyle ? linkPlacedBy(c, s.aspect, cur.text) ?? linkPlacedBy(c, s.aspect, SLOT_STYLE) : null;
      return above && c.textStyle ? { ...c, textStyle: { ...c.textStyle, size: next.text.sub.size, weight: next.text.sub.weight }, box: linkBox(s.aspect, above, next.text, above === 'title' ? endLines : 1) } : c;
    });
    return clips.every((c, i) => c === t.clips[i]) ? t : { ...t, clips };
  });

  return { ok: true, snapshot: fitEndingLink({ ...timed, scenes: scenesTurned, tracks, direction: withStyle(s.direction, slug) }) };
}

/**
 * 템플릿이 추천한 Mood가 장면에 구워져 있고(사람이 고른 것은 아님 — direction.atmosphere 없음) Style을 바꾸면, 구운 배경 · 조명을 사람이 고른 값으로 오해하지 않게
 * 잠깐 벗기고(템플릿 · Style 모습) Style을 바꾼 뒤 다시 굽는다. 사람이 고른 Mood는 rulesOf가 그대로 본다
 */
const bakedMood = (s: ProjectSnapshot): AtmosphereSlug | null => (s.direction?.atmosphere ? null : effectiveAtmosphere(s));
export function applyStyle(s: ProjectSnapshot, slug: StyleSlug | null, o: { replaceCustom?: boolean } = {}): OpResult {
  const baked = bakedMood(s);
  if (!baked) return applyStyleCore(s, slug, o);
  const r = applyStyleCore(repaintMood(s, baked, null), slug, o);
  // 사람이 고른 Style은 템플릿이 추천하는 Mood(저장 안 된 값)보다 앞선다 — Style을 입히면 추천 Mood는 비키고, Style을 빼면 다시 구워진다. 사람이 고른 Mood는 Style보다 앞선다(rulesOf)
  return r.ok ? { ok: true, snapshot: slug ? r.snapshot : repaintMood(r.snapshot, null, baked) } : r;
}
/** direction에 스타일을 넣거나 뺀다. 빼서 아무것도 남지 않으면(정면도 고르지 않음) direction을 지운다 — 스타일을 고르기 전과 같게 */
function withStyle(d: ProjectDirection | undefined, slug: StyleSlug | null): ProjectDirection | undefined {
  const rest: ProjectDirection = { ...(d ?? { frontYawDeg: null }) }; delete rest.style;
  if (slug) return { ...rest, style: slug };
  return Object.keys(rest).length === 1 && rest.frontYawDeg === null ? undefined : rest;
}

/**
 * 템플릿 바꾸기 (Quick · 편집기 레일의 확인 대화상자): 스타일과 정면은 남긴다. 지금 스타일을 먼저 벗기고(템플릿 모습 — 사람이 고른 배경만 남는다)
 * 템플릿을 바꾼 다음 같은 스타일을 다시 입힌다. kept · reset은 media-quick previewTemplateSwitch 그대로
 */
export function previewTemplateSwitchStyled(s: ProjectSnapshot, slug: MediaTemplateSlug | 'blank', o: AssemblyChoice & { hasBuildSteps?: boolean; model?: ModelInfo | null; /** Build Story의 선택 */ story?: Partial<StoryOptions>; tour?: TourOptions; spots?: DirectorSpot[]; videoSeconds?: Record<string, number>; /** Technique Tutorial · Photo carousel: 사람이 고른 단계 사진 (P3) */ steps?: { photo: string | null; caption?: string; parts?: string }[]; /** Infinite Loop의 Variant */ variant?: string; /** Cinematic의 Mood (direction.atmosphere) */ atmosphere?: string; /** 영상 길이 설정 (칩으로 고른 것 — media-scene/length) */ length?: TemplateBuildOptions['length'] } = {}): { snapshot: ProjectSnapshot; kept: TemplatePart[]; reset: TemplatePart[]; style: StyleSlug | null } {
  const style = styleOf(s);
  // 벗기는 순서: Feel · Mood(고른 것 · 템플릿 추천 모두) → Style. 다시 입힐 때는 Style → Mood · Feel (템플릿 개편 S2). 사람이 고른 값만 저장돼 있으니 그것만 다시 저장한다
  const mood = s.direction?.atmosphere ?? null; const feel = s.direction?.motion?.feel ?? null;
  let from = stripLookMotion(s);
  // Cinematic을 떠날 때: Mood가 준 후처리(비네트 · 그레인)는 사람이 켠 값이 아니다. 위에서 direction.atmosphere가 벗겨져 아래(applyTemplate)는 Mood를 모르니, 여기서 먼저 뺀다
  if (s.templateSlug === 'cinematic' && s.post && sameCinematicPost(s.post, cinematicPost(s.direction?.atmosphere))) { const { post: _post, ...rest } = from; void _post; from = rest as ProjectSnapshot; }
  const bare = style ? applyStyle(from, null) : null;
  if (bare?.ok) from = bare.snapshot;
  // Cinematic은 사람이 고른 Mood가 장면(빛 · 카메라 속도 · 후처리)을 정한다: 위에서 벗긴 direction에는 없으니 새로 만들 때 따로 넘긴다 (이번에 넘긴 값이 먼저)
  const r = previewTemplateSwitch(from, slug, slug === 'cinematic' && mood && o.atmosphere === undefined ? { ...o, atmosphere: mood } : o);
  // applyTemplate는 스냅샷을 새로 만든다 — 정면 · 스타일(direction)은 옛 것에서, 샷 계획 · 디테일 칸은 새 템플릿이 만든 것에서 가져온다
  let snapshot: ProjectSnapshot = { ...r.snapshot };
  const { shots, poi, visualBuild, buildFirst, tourLayout } = r.snapshot.direction ?? {};
  if (from.direction || shots || poi || visualBuild !== undefined || buildFirst !== undefined || tourLayout || r.snapshot.direction?.motion || r.snapshot.direction?.story) {
    // 사람이 고른 값(DIRECTION_CARRY의 carry — 정면 · 스타일 · Mood · Feel · 효과음 …)은 옛 것에서, 샷 계획 · 디테일 칸 · 배치는 새 템플릿이 만든 것에서
    // (조립 스위치 visualBuild · buildFirst는 새 스냅샷의 것만 — 빈 프로젝트로 바꾸면 없다)
    const { visualBuild: _v, buildFirst: _b, ...kept } = carriedDirection(from.direction); void _v; void _b;
    const dir: NonNullable<ProjectSnapshot['direction']> = kept;
    if (shots) dir.shots = shots;
    if (poi) dir.poi = poi;
    if (visualBuild !== undefined) dir.visualBuild = visualBuild;
    if (buildFirst !== undefined) dir.buildFirst = buildFirst;
    if (tourLayout) dir.tourLayout = tourLayout;
    if (r.snapshot.direction?.story) dir.story = r.snapshot.direction.story; // Build Story의 선택은 새로 만든 쪽 (다른 템플릿으로 바꾸면 없다)
    // 루프: Variant는 새로 만든 스냅샷이 말한다 (applyTemplate keptDirection이 옛 Feel을 이어 붙여 둔다)
    if ((slug === 'infinite-loop' || slug === 'satisfying-build-v2' || slug === 'build-story' || slug === 'exploded-assembly' || slug === 'dynamic-assembly' || slug === ASM_SLUG) && r.snapshot.direction) { if (r.snapshot.direction.motion) dir.motion = r.snapshot.direction.motion; else delete dir.motion; }
    snapshot.direction = dir;
    // Build Story: Diorama에서 Classic으로 돌아오면 남는 게 없다 — 정면도 고르지 않았으면 direction을 지운다 (Classic은 처음부터 direction이 없었다)
    if (slug === 'build-story') { if (!r.snapshot.direction) delete dir.motion; if (dir.frontYawDeg == null && Object.keys(dir).every((k) => k === 'frontYawDeg')) delete snapshot.direction; }
  } else delete snapshot.direction;
  if (style) { const again = applyStyle(snapshot, style); if (again.ok) snapshot = again.snapshot; }
  // 사람이 고른 Mood · Feel을 새 템플릿 위에 다시 입힌다. 안 골랐으면 새 템플릿이 추천한 값을 굽는다 (저장하지 않는다 — 사람이 고른 값만 저장)
  snapshot = restoreLookMotion(snapshot, { atmosphere: mood, feel });
  // Variant는 템플릿마다 목록이 달라서, 새 템플릿에 같은 이름이 없으면 새 템플릿 기본으로 돌아간다 (화면이 알린다 — kept · reset과 같은 방식)
  const variant = snapshot.direction?.motion?.variant;
  if (variant && !(slug !== 'blank' && (findTemplate(slug)?.variants ?? []).some((v) => v.slug === variant))) { const x = setVariant(snapshot, null, true); if (x.ok) snapshot = x.snapshot; }
  return { ...r, snapshot: withAsmKeep(s, snapshot), style };
}

/**
 * 편집기 Motion의 Reset에서 Variant를 템플릿 기본으로: 보통은 저장한 값만 지운다(setVariant null).
 * Build Story의 Diorama는 길이 · 배경 · 비네트 · 카메라까지 장면에 구워져 있어서, Classic 템플릿으로 장면을 다시 짠다 (Variant 칩과 같은 경로 — 사람이 고른 단계 표시 · Style은 그대로)
 */
export function resetVariant(s: ProjectSnapshot, o: { hasBuildSteps?: boolean; model?: ModelInfo | null }): OpResult {
  // 조립: 고른 스타일은 장면에 구워져 있다 — 기본(설명서처럼)으로 장면을 다시 짠다 (글자 · 배경 · 길이는 그대로)
  if (s.templateSlug === ASM_SLUG && asmStyleFrom(s.direction?.motion?.variant) !== ASM_DEFAULT_STYLE) return { ok: true, snapshot: previewTemplateSwitchStyled(s, ASM_SLUG, { ...o, variant: ASM_DEFAULT_STYLE }).snapshot };
  if (s.templateSlug === 'build-story' && storyVariantOf(s) === 'diorama') return { ok: true, snapshot: previewTemplateSwitchStyled(s, 'build-story', { ...o, variant: 'classic' }).snapshot };
  return setVariant(s, null);
}

/**
 * Cinematic의 Mood 고르기 (null = Default → 템플릿 추천 Midnight): 이 템플릿은 Mood가 장면의 빛 · 카메라 속도 · 후처리까지 정하므로
 * 배경 · 조명만 다시 칠하지 않고 direction.atmosphere에 쓴 뒤 템플릿을 다시 짠다 (템플릿 바꾸기와 같은 경로 — 정면 · Style · 사람이 고른 배경은 남는다)
 */
export function applyCinematicMood(s: ProjectSnapshot, slug: AtmosphereSlug | null, o: { hasBuildSteps?: boolean; model?: ModelInfo | null } = {}): OpResult {
  if (slug !== null && !isCinematicMood(slug)) return { ok: false, reason: 'out-of-range' };
  if (s.templateSlug !== 'cinematic') return { ok: false, reason: 'out-of-range' };
  const d = withAtmosphere(s.direction, slug);
  const from: ProjectSnapshot = { ...s }; if (d) from.direction = d; else delete from.direction;
  // 옛 Mood의 기본 후처리는 사람이 켠 값이 아니다 — 새 Mood의 것으로 바뀌게 먼저 뺀다 (사람이 켠 값은 남는다)
  if (s.post && sameCinematicPost(s.post, cinematicPost(s.direction?.atmosphere))) delete from.post;
  // 옛 Mood의 배경도 템플릿이 준 것이지 사람이 고른 배경이 아니다 — 새 Mood의 배경으로 먼저 바꿔 둔다 (사람이 고른 배경은 남는다)
  const oldBg = cinematicBackground(s.direction?.atmosphere); const newBg = cinematicBackground(slug);
  if (oldBg !== newBg) from.scenes = from.scenes.map((sc) => (sc.environment.background === oldBg ? { ...sc, environment: { ...sc.environment, background: newBg } } : sc));
  return { ok: true, snapshot: previewTemplateSwitchStyled(from, 'cinematic', o).snapshot };
}

// ── "What this changes": 스타일이 실제로 바꾸는 설정 (문서 9장 — 추상 요청을 카메라 · 배경 · 조명 · 글자 · 템포 설정으로)
export type StyleChange =
  | { kind: 'background'; background: MediaBackground }
  | { kind: 'lighting'; preset: Lighting['preset']; intensity: number }
  | { kind: 'text'; title: number; sub: number; detail: number }
  | { kind: 'camera'; orbit: number; push: number; elevationDeg: number; fill: number }
  | { kind: 'rhythm'; moodWeight: number }
  | { kind: 'transition'; lastDissolveS: number | null };
export function styleChanges(slug: StyleSlug): StyleChange[] {
  const c = STYLE_CONFIG.styles[slug];
  return [
    { kind: 'background', background: c.background },
    { kind: 'lighting', preset: c.lighting.preset, intensity: c.lighting.intensity },
    { kind: 'text', title: c.text.title.size, sub: c.text.sub.size, detail: c.text.detail.size },
    { kind: 'camera', ...c.camera },
    { kind: 'rhythm', moodWeight: c.moodWeight },
    { kind: 'transition', lastDissolveS: c.lastDissolveS },
  ];
}

// ── 작품에서 스타일 고르기 (규칙 — AI 없음)
export type StyleHints = {
  category?: string | null; tags?: readonly string[] | null; hasSteps?: boolean | null; partCount?: number | null; title?: string | null;
  /** 템플릿의 목적 — 설명서(instructions)면 Instruction Preview */
  purpose?: MediaTemplatePurpose | null;
};
export type StyleSuggestion = { style: StyleSlug; because: 'purpose' | 'category' | 'tag' | 'title' | 'size' | 'steps' };
/** 작품 분류 (categories.ts) → 스타일. 없는 분류(Art · Games · Nature · Pop culture · Other)는 태그 · 이름 · 크기로 */
export const CATEGORY_STYLE: Record<string, StyleSlug> = {
  Vehicles: 'premium-product', Trains: 'premium-product',
  Architecture: 'architectural-gallery', Town: 'architectural-gallery', Castle: 'architectural-gallery',
  Technic: 'engineering-showcase', Mecha: 'engineering-showcase',
  Minifigures: 'playful-build', Creatures: 'playful-build',
  Space: 'cinematic-diorama', Dioramas: 'cinematic-diorama', Fantasy: 'cinematic-diorama', Historical: 'cinematic-diorama',
};
/** 태그 · 작품 이름의 낱말 → 스타일 (소문자, 하이픈 · 띄어쓰기 같이 본다) */
const WORK_WORDS: [StyleSlug, string[]][] = [
  ['engineering-showcase', ['technic', 'robot', 'mecha', 'machine', 'gearbox', 'gear', 'crane', 'motorized', 'pneumatic', 'walker', 'exosuit', 'excavator', 'power functions']],
  ['premium-product', ['car', 'supercar', 'sports car', 'motorcycle', 'motorbike', 'bike', 'truck', 'vehicle', 'racing', 'race car', 'f1', 'hot rod', 'locomotive', 'train']],
  ['architectural-gallery', ['architecture', 'building', 'modular', 'modular building', 'city', 'town', 'house', 'skyscraper', 'landmark', 'street', 'tower', 'castle', 'temple', 'cathedral', 'bridge']],
  ['cinematic-diorama', ['spaceship', 'starship', 'starfighter', 'space station', 'space', 'diorama', 'landscape', 'battle', 'miniland', 'ucs', 'vignette']],
  ['playful-build', ['character', 'minifig', 'minifigure', 'brickheadz', 'chibi', 'cute', 'animal', 'creature', 'mascot', 'figure']],
];
const words = (x: string) => ` ${x.toLowerCase().replace(/[-_/]+/g, ' ').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
function wordStyle(text: string): StyleSlug | null {
  const w = words(text);
  for (const [style, list] of WORK_WORDS) if (list.some((k) => w.includes(` ${k} `) || w.includes(` ${k}s `))) return style;
  return null;
}

/**
 * 작품으로 고르는 스타일 (Quick Create의 "Suggested"). 순서: 설명서 목적 → 분류 → 태그 → 작품 이름 → 크기(부품 수) → 실제 조립 단계가 있는 조립 영상. 모르면 null (지어내지 않는다)
 */
export function suggestStyle(h: StyleHints): StyleSuggestion | null {
  if (h.purpose === 'instructions') return { style: 'instruction-preview', because: 'purpose' };
  const cat = h.category ? CATEGORY_STYLE[h.category] : undefined;
  if (cat) return { style: cat, because: 'category' };
  for (const tag of h.tags ?? []) { const x = wordStyle(tag); if (x) return { style: x, because: 'tag' }; }
  const fromTitle = h.title ? wordStyle(h.title) : null;
  if (fromTitle) return { style: fromTitle, because: 'title' };
  const n = h.partCount ?? null; const sz = STYLE_CONFIG.suggest;
  if (n !== null && n >= sz.largeParts) return { style: 'cinematic-diorama', because: 'size' };
  if (n !== null && n > 0 && n < sz.smallParts) return { style: 'playful-build', because: 'size' };
  if (h.purpose === 'build' && h.hasSteps) return { style: 'instruction-preview', because: 'steps' };
  return null;
}

// ── 말에서 스타일 고르기 ("고급스럽게" 같은 추상 요청 → 스타일과 그 스타일이 바꾸는 설정). 영어 · 한국어 · 일본어 낱말표
const STYLE_WORDS: Record<StyleSlug, string[]> = {
  'premium-product': ['luxury', 'luxurious', 'premium', 'elegant', 'sleek', 'glossy', 'high-end', 'classy', 'refined', '고급', '럭셔리', '세련', '우아', '프리미엄', '高級', 'ラグジュアリー', '上品', 'エレガント', 'プレミアム'],
  'architectural-gallery': ['architecture', 'architectural', 'gallery', 'clean', 'minimal', 'calm', 'tidy', '건축', '갤러리', '깔끔', '미니멀', '차분', '정갈', '建築', 'ギャラリー', 'シンプル', 'ミニマル', '落ち着'],
  'engineering-showcase': ['technical', 'engineering', 'mechanical', 'precise', 'industrial', 'machine', '기계', '공학', '정밀', '테크니컬', '기술적', '技術', 'メカ', '機械', '精密', 'エンジニア'],
  'playful-build': ['cute', 'fun', 'playful', 'bright', 'cheerful', 'colorful', 'colourful', 'happy', 'bouncy', '귀여', '귀엽', '재미', '발랄', '밝게', '밝은', '경쾌', '신나', 'かわいい', '可愛', '楽しい', 'ポップ', '明るい'],
  'cinematic-diorama': ['dramatic', 'cinematic', 'epic', 'moody', 'atmospheric', 'movie', 'film', 'grand', '드라마틱', '웅장', '영화', '시네마틱', '분위기', '장엄', '壮大', 'ドラマチック', 'シネマ', '映画', '迫力'],
  'instruction-preview': ['instructions', 'instruction', 'tutorial', 'step by step', 'how to build', 'clear', '설명서', '조립법', '인스트럭션', '단계별', '説明書', '組み立て', 'インストラクション', '手順'],
};
const ascii = (k: string) => /^[\x20-\x7e]+$/.test(k);
/**
 * 추상 요청 → 스타일과 그 스타일이 바꾸는 설정 (styleChanges). 맞는 낱말이 가장 많은 스타일, 같으면 STYLES 순서. 없으면 null.
 * 영어 낱말은 낱말 단위로(fun ≠ function), 한국어 · 일본어는 글자 이어짐으로 본다 ("고급스럽게" ⊃ "고급")
 */
export function styleFromWords(text: string): { style: StyleSlug; matched: string[]; changes: StyleChange[] } | null {
  const w = words(text.normalize('NFKC'));
  let best: { style: StyleSlug; matched: string[] } | null = null;
  for (const st of STYLES) {
    const matched = STYLE_WORDS[st.slug].filter((k) => (ascii(k) ? w.includes(` ${words(k).trim()} `) : w.includes(k)));
    if (matched.length && (!best || matched.length > best.matched.length)) best = { style: st.slug, matched };
  }
  return best ? { ...best, changes: styleChanges(best.style) } : null;
}
