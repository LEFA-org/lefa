// Build Story (템플릿 개편 S14 · 계약서 3장 ⑧): 실제 조립 단계를 그 순서 그대로 기록하는 25초. 순수 — 서버(처음 모습) · 웹(카드 · 템플릿 바꾸기 · Motion 묶음) · 테스트가 같이 쓴다.
//
// Satisfying Build(S10)와 목적이 다르다: 거기는 연출용 순서이고 여기는 실제 순서가 필수다 — 모델에 조립 단계(build-step)가 없으면 이 템플릿은 고를 수 없고(template-state 잠금),
// 장면 엔진은 순서를 지어내지 않는다. 구성: Intro(완성 모델) · Build(단계마다 부품이 내려앉는다 — 카메라가 부드럽게 따라간다) · Outro(완성 모델 + 엔딩 카드 자리).
// 새 스키마 필드는 카메라 옵션 stepFocus(build-follow가 읽는다)와 direction.story(사람이 켠 선택)뿐이다. 조립은 기존 assemble(order: 'build-step') 트랙을 묶음마다 하나씩.
//  - 단계 묶음 압축: 단계 수 > 묶음 수 상한이면 이웃한 단계끼리 묶는다 (순서는 그대로, 묶음 안은 단계 순서). 묶음 시간 ∝ 부품 수 ^ weightPower.
//  - 카메라: 이어진 턴테이블(천천히) + build-follow(놓인 부품 전체를 맞추는 거리) + stepFocus(지금 놓이는 부품 쪽으로 바라보는 점을 옮김) — 키프레임으로 굳히지 않아 카메라 도크 · 모델 버전 교체가 그대로 된다.
//  - 이전 부품 반투명(선택): 키프레임(opacity) 한 줄 — 단계마다 키 셋. 단계가 많으면(fade.maxSteps) 끄고 이유를 보인다.
//  - 서브모델 완성 시점에서 잠깐 멈춤(선택): 그 묶음 뒤에 아무 부품도 오지 않는 쉼. 단계 표시(선택): 묶음마다 "Step n / total" 글자 (step-number).
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../media-direction-config';
import { STORY_CONFIG as C, STORY_DEFAULT_VARIANT, STORY_SLUG, STORY_VARIANTS, type StoryVariant } from '../media-story-config';
import type { FeelSlug } from '../media-template-v3-config';
import { isFeelSlug } from './build';
import { type ModelInfo, type ModelInstanceInfo } from './evaluate';
import { modelProfile } from './model-facts';
import { motionFeel } from './motion-engine';
import { dioramaAllocate, dioramaGroups } from './build-story-diorama';
import { createAnimationTrack, createScene } from './ops';
import { minSceneFrames, secondsToFrames, type AnimationTrack, type Keyframe, type LightKey, type MediaBackground, type ProjectDirection, type ProjectSnapshot, type Scene } from './schema';
import { stepNumberContent } from './text';

export { STORY_SLUG, STORY_VARIANTS, STORY_DEFAULT_VARIANT, type StoryVariant };
/** 저장된 · 넘어온 Variant 이름을 읽는다: 모르는 값(다른 템플릿의 이름 · 빈 값)은 classic */
export const storyVariantFrom = (v: unknown): StoryVariant => (v === 'diorama' ? 'diorama' : STORY_DEFAULT_VARIANT);
/** 프로젝트가 고른 Variant (direction.motion.variant — 저장은 diorama만, 없으면 classic) */
export const storyVariantOf = (s: { direction?: ProjectDirection } | ProjectDirection | undefined | null): StoryVariant => {
  const d = s && 'direction' in s ? s.direction : (s as ProjectDirection | undefined | null) ?? undefined;
  return storyVariantFrom(d?.motion?.variant);
};
/** Build Story의 총 길이 (초): Variant가 정한다 */
export const storyTotalSeconds = (variant: StoryVariant): number => (variant === 'diorama' ? C.diorama.seconds.total : C.seconds.total);
/** 이 템플릿의 부품 순서는 실제 조립 단계다 (점검 · 화면이 연출용 순서와 구별한다) */
export const isStoryTemplate = (slug: string | null | undefined): boolean => slug === STORY_SLUG;
/** 장면 이름 (영어 = 번역 키) */
export const STORY_SCENE_NAMES = ['Finished model', 'Build steps', 'Finished again'] as const;

// ── 선택 (direction.story) ──
export type StoryOptions = { stepLabel: boolean; fadePrevious: boolean; pause: boolean };
/** 사람이 켠 값 (없으면 기본 — 꺼짐) */
export const storyOptionsOf = (s: { direction?: ProjectDirection } | ProjectDirection | undefined | null): StoryOptions => {
  const d = s && 'direction' in s ? s.direction : (s as ProjectDirection | undefined | null) ?? undefined;
  const x = d?.story;
  return { stepLabel: x?.stepLabel ?? C.defaults.stepLabel, fadePrevious: x?.fadePrevious ?? C.defaults.fadePrevious, pause: x?.pause ?? C.defaults.pauseAtSubmodels };
};
/** direction.story로 저장할 값: 기본(꺼짐)과 다른 것만. 비면 null */
export const storyToSave = (o: Partial<StoryOptions> | undefined): NonNullable<ProjectDirection['story']> | null => {
  if (!o) return null;
  const out: NonNullable<ProjectDirection['story']> = {};
  if (o.stepLabel !== undefined && o.stepLabel !== C.defaults.stepLabel) out.stepLabel = o.stepLabel;
  if (o.fadePrevious !== undefined && o.fadePrevious !== C.defaults.fadePrevious) out.fadePrevious = o.fadePrevious;
  if (o.pause !== undefined && o.pause !== C.defaults.pauseAtSubmodels) out.pause = o.pause;
  return Object.keys(out).length ? out : null;
};

// ── 단계 ──
/** 모델의 실제 단계 번호 (오름차순, 중복 없음). 단계가 없는 부품은 세지 않는다 */
export function storySteps(model: ModelInfo | null | undefined): number[] {
  if (!model) return [];
  return [...new Set(model.instances.map((i) => i.step).filter((s): s is number => typeof s === 'number'))].sort((a, b) => a - b);
}
/** 이 모델로 Build Story를 만들 수 있나: 실제 단계가 둘 이상 (단계가 하나뿐이면 이야기가 되지 않는다) */
export const storyPossible = (model: ModelInfo | null | undefined): boolean => storySteps(model).length >= 2;

export type StoryGroup = {
  /** 묶음 안의 실제 단계 번호 (오름차순) */
  steps: number[];
  /** 묶음의 부품 수 */
  parts: number;
  /** 이 묶음에서 마지막 부품이 놓이는 서브모델 (서브모델 완성 시점 — 멈춤 후보) */
  completes: number[];
};
/**
 * 단계 묶음: 단계를 이웃끼리 maxGroups개 이하로 (같은 수씩 — 순서는 그대로). 묶음 수 = min(단계 수, 상한, 길이 ÷ 묶음 최소 시간).
 * 단계가 많아도 순서는 실제 단계 순서이고, 묶음 안 부품은 단계 순서대로 놓인다
 */
export function storyGroups(model: ModelInfo, buildSeconds: number): StoryGroup[] {
  const steps = storySteps(model); const S = steps.length;
  if (!S) return [];
  const by = new Map<number, ModelInstanceInfo[]>();
  for (const i of model.instances) if (typeof i.step === 'number') { const l = by.get(i.step); if (l) l.push(i); else by.set(i.step, [i]); }
  const G = Math.max(1, Math.min(S, C.groups.max, Math.floor(buildSeconds / C.groups.minSeconds)));
  // 서브모델마다 마지막 단계 (그 서브모델이 완성되는 시점)
  const lastStep = new Map<number, number>();
  for (const i of model.instances) if (typeof i.step === 'number' && typeof i.submodel === 'number') lastStep.set(i.submodel, Math.max(lastStep.get(i.submodel) ?? -Infinity, i.step));
  const groups: StoryGroup[] = [];
  for (let g = 0; g < G; g++) {
    const list = steps.slice(Math.floor((g * S) / G), Math.floor(((g + 1) * S) / G));
    if (!list.length) continue;
    const completes = [...lastStep].filter(([, st]) => st >= list[0]! && st <= list.at(-1)!).map(([sub]) => sub).sort((a, b) => a - b);
    groups.push({ steps: list, parts: list.reduce((n, s) => n + by.get(s)!.length, 0), completes });
  }
  return groups;
}

/** 멈춤: 서브모델이 둘 이상일 때, 서브모델이 완성되는 묶음 뒤 (마지막 묶음은 빼고, 부품이 많은 서브모델부터 pause.max개) → 묶음 번호 집합 */
export function storyPauses(model: ModelInfo, groups: readonly StoryGroup[]): Set<number> {
  const subs = new Map<number, number>();
  for (const i of model.instances) if (typeof i.submodel === 'number') subs.set(i.submodel, (subs.get(i.submodel) ?? 0) + 1);
  if (subs.size < C.pause.minSubmodels) return new Set();
  const cand = new Map<number, number>(); // 묶음 번호 → 그 묶음에서 완성되는 서브모델 중 가장 큰 부품 수
  groups.forEach((g, k) => { if (k === groups.length - 1) return; for (const sub of g.completes) cand.set(k, Math.max(cand.get(k) ?? 0, subs.get(sub) ?? 0)); });
  return new Set([...cand].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, C.pause.max).map(([k]) => k));
}

// ── 장면 길이 ──
/** 장면 길이 (프레임) [Intro, Build, Outro]: Intro는 장면 최소 길이 이상 · Outro는 엔딩 카드 목표 길이 이상 · 나머지가 Build. 아주 짧은 영상은 Intro · Outro를 줄여 Build가 장면 최소 길이를 지킨다 */
export function storyFrames(totalFrames: number, fps: number, variant: StoryVariant = 'classic'): [number, number, number] {
  const min = minSceneFrames(fps); const S = variant === 'diorama' ? C.diorama.seconds : C.seconds;
  let a = Math.max(min, secondsToFrames(S.intro, fps));
  let z = Math.max(min, secondsToFrames(S.outro, fps), secondsToFrames(ENDING_CONFIG.targetSeconds, fps));
  while (totalFrames - a - z < min && (a > min || z > min)) { if (z >= a && z > min) z--; else if (a > min) a--; else z--; }
  return [a, totalFrames - a - z, z];
}

// ── Build 장면의 시간표 ──
export type StoryWindow = { /** 묶음이 쓰는 시간 [start, end) — 장면 로컬 프레임. 마지막 부품은 end − 1에 놓인다 */ start: number; end: number; /** 이 묶음 뒤의 멈춤 프레임 수 (0 = 없음) */ pause: number };
export type StoryPlan = {
  groups: StoryGroup[]; windows: StoryWindow[]; totalSteps: number;
  /** 모델 정보가 없거나 단계가 너무 많아 묶음 없이 모델 전체를 한 번에 만들었다 */
  simple: boolean;
  /** 이전 부품 반투명을 켰지만 단계가 너무 많아 만들지 않았다 */
  fadeSkipped: boolean;
  /** 동시에 나는 부품 수 상한 */
  cap: number;
  tracks: AnimationTrack[];
  /** 단계 표시 글자: Build 장면 안 [from, to) 비율과 글자 내용 */
  labels: { from: number; to: number; content: string }[];
};

/** 묶음마다 쓸 시간 (프레임): 최소 시간을 먼저 주고 남는 시간을 부품 수 ^ weightPower에 비례해 나눈다. 합이 정확히 total */
function allocate(groups: readonly StoryGroup[], total: number, minFrames: number): number[] {
  const n = groups.length; const min = Math.min(minFrames, Math.floor(total / n));
  const w = groups.map((g) => Math.max(1, g.parts) ** C.groups.weightPower); const sum = w.reduce((a, b) => a + b, 0);
  const rest = total - min * n; let acc = 0; let given = 0;
  return w.map((x, i) => { acc += x; const end = i === n - 1 ? rest : Math.round((acc / sum) * rest); const f = min + end - given; given = end; return f; });
}

/**
 * Build 장면의 트랙 · 시간표 · 글자. 순서는 늘 실제 단계 순서다 (model.instances의 단계) — 단계가 없는 부품은 조립에 넣지 않고 처음부터 놓여 있다 (순서를 지어내지 않는다).
 * 마지막 부품은 장면의 마지막 프레임에 놓인다 (효과음 final-click이 같은 시각 — arrivalFrames)
 */
export function storyPlan(model: ModelInfo | null | undefined, frames: number, fps: number, o: StoryOptions, feelIn?: unknown, seed = 42, hasSteps?: boolean, idPrefix = 'scene-2', variant: StoryVariant = 'classic'): StoryPlan {
  const dio = variant === 'diorama'; const F = dio ? C.diorama.flight : C.flight;
  const feel: FeelSlug = isFeelSlug(feelIn) ? feelIn : 'balanced'; const mf = motionFeel(feel);
  const sizeClass = model ? modelProfile(model)?.sizeClass ?? 'medium' : 'medium';
  const cap = Math.max(1, Math.floor((mf.maxMovingParts ?? 260) * C.capScale[sizeClass]));
  const mk = (id: string, p: Partial<AnimationTrack> & Pick<AnimationTrack, 'kind' | 'durationFrames'>) => createAnimationTrack({ id: `${idPrefix}-${id}`, seed, ...p });
  const common = { kind: 'assemble' as const, unit: 'part' as const, direction: 'above' as const, distanceStuds: 400, distanceFit: F.distanceFit, order: 'build-step' as const, easing: C.flight.curve, ...(dio ? { curve: C.diorama.flight.curve } : {}), spinDeg: 0, maxMovingParts: cap };
  const steps = storySteps(model); const total = steps.length;
  const simple = !model || !storyPossible(model) || model.instances.length > C.maxTargetIds || total > C.maxTargetIds;
  if (simple) {
    // 묶음 없이 모델 전체를 한 번에: 단계를 읽을 수 없을 때 (모델 정보가 아직 없다 — 변환 중인데 파일에 단계가 있다고 알려진 것) · 단계가 하나뿐 · 부품이 너무 많을 때.
    // 단계가 없는 모델은 조립을 만들지 않는다 — 순서를 지어내지 않는다 (템플릿은 단계가 없으면 잠겨 있어 이 모양은 안전망이다)
    const honest = model ? total >= 1 : hasSteps === true;
    return { groups: [], windows: [], totalSteps: total, simple: true, fadeSkipped: false, cap, labels: [], tracks: honest ? [mk('build-1', { ...common, name: 'Build up', startFrame: 0, durationFrames: Math.max(1, frames) })] : [] };
  }
  // Diorama: 서브어셈블리 단위 묶음 + 서브어셈블리가 끝난 뒤의 쉼은 늘 있다 (사람이 켜는 "서브모델 완성에서 멈춤"은 이 Variant에서는 따로 없다)
  const dg = dio ? dioramaGroups(model, frames / fps) : null;
  const groups = dg ? dg.groups : storyGroups(model, frames / fps);
  const pauses = dg ? new Set(dg.ends) : o.pause ? storyPauses(model, groups) : new Set<number>();
  const pauseF = Math.max(0, Math.round((dio ? C.diorama.rest.seconds : C.pause.seconds) * fps));
  // 멈춤이 시간을 다 먹지 않게: 묶음마다 최소 시간은 남긴다
  const minF = Math.max(2, Math.round(C.groups.minSeconds * fps));
  let pauseTotal = pauses.size * pauseF;
  while (pauseTotal > 0 && frames - pauseTotal < groups.length * minF) { pauseTotal -= pauseF; pauses.delete([...pauses].at(-1)!); }
  const lens = dio ? dioramaAllocate(groups, frames - pauseTotal, minF) : allocate(groups, frames - pauseTotal, minF);
  const windows: StoryWindow[] = []; let at = 0;
  groups.forEach((_, k) => { const pause = pauses.has(k) ? pauseF : 0; windows.push({ start: at, end: at + lens[k]!, pause }); at += lens[k]! + pause; });
  const fl = Math.max(2, Math.round(F.maxSeconds * fps));
  const tracks: AnimationTrack[] = [];
  groups.forEach((g, k) => {
    const w = windows[k]!; const len = Math.min(w.end - w.start, fl);
    tracks.push(mk(`g${k + 1}`, { ...common, name: 'Build up', targetIds: g.steps.map((s) => `step:${s}`), startFrame: w.end - len, durationFrames: len }));
  });
  // 이전 부품 반투명: 다음 묶음이 날기 시작하면 앞 묶음의 단계가 흐려지고, 마지막에 모두 다시 또렷하게 (Outro로 넘어가는 때 번쩍이지 않게)
  let fadeSkipped = false;
  if (o.fadePrevious) {
    if (total > C.fade.maxSteps || groups.length < 2) fadeSkipped = total > C.fade.maxSteps;
    else {
      const ff = Math.max(1, Math.round(C.fade.fadeSeconds * fps)); const end = frames - 1; const back = Math.max(1, Math.min(ff, Math.floor(frames / 4)));
      const keys: Keyframe[] = [];
      groups.forEach((g, k) => {
        if (k === groups.length - 1) return;
        const a = tracks[k + 1]!.startFrame; const b = Math.min(a + ff, end - back - 1);
        if (b <= a) return;
        for (const s of g.steps) keys.push(
          { targetId: `step:${s}`, property: 'opacity', frame: a, value: 1, easing: 'ease-out' }, { targetId: `step:${s}`, property: 'opacity', frame: b, value: C.fade.opacity, easing: 'ease-out' },
          { targetId: `step:${s}`, property: 'opacity', frame: end - back, value: C.fade.opacity, easing: 'ease-in-out' }, { targetId: `step:${s}`, property: 'opacity', frame: end, value: 1, easing: 'ease-in-out' });
      });
      if (keys.length) tracks.push(mk('fade', { kind: 'keyframes', name: 'Fade earlier parts', startFrame: 0, durationFrames: frames, targetIds: ['*'], keyframes: keys }));
    }
  }
  // 단계 표시: 묶음마다 마지막 단계의 번호 (실제 단계 번호가 아니라 몇 번째 단계인지 — 단계는 1부터 센다)
  const labels = o.stepLabel ? groups.map((g, k) => {
    const n = steps.indexOf(g.steps.at(-1)!) + 1; const w = windows[k]!;
    return { from: (k === 0 ? 0 : w.start) / frames, to: (w.end + w.pause) / frames, content: stepNumberContent('step-of', n, total) };
  }) : [];
  return { groups, windows, totalSteps: total, simple: false, fadeSkipped, cap, tracks, labels };
}

// ── 장면 ──
export type StoryBuild = { fps: number; totalFrames: number; background: MediaBackground; modelId: string; model: ModelInfo | null; options?: Partial<StoryOptions>; feel?: unknown; seed?: number; /** 모델 정보가 없을 때(변환 중) 파일에 실제 단계가 있다고 알려졌나 */ hasSteps?: boolean; /** Variant (없으면 classic) */ variant?: StoryVariant };
/** 이어진 턴테이블의 한 장면 카메라 옵션 (turntable.turntableOptions와 같은 식 — 초당 각도만 이 템플릿의 값) */
export function storyCamera(span: { startFrame: number; durationFrames: number }, totalFrames: number, fps: number, followStep: boolean) {
  const w = C.camera.degPerSecond;
  return { fov: C.camera.fov, fill: C.camera.fill, margin: 1.15, turnDeg: (w * Math.max(0, span.durationFrames - 1)) / fps, yawOffsetDeg: (w * (span.startFrame - totalFrames / 2)) / fps,
    easing: 'linear' as const, elevationDeg: C.camera.elevationDeg, turntable: true as const, ...(followStep ? { stepFocus: C.camera.stepFocus } : {}) };
}
/**
 * Diorama의 카메라: 영상 전체에서 한 바퀴(totalTurnDeg)를 고르게 돈다 — 첫 프레임과 끝이 같은 방위라 끝이 시작 구도로 돌아온다 (시작 방위는 영웅 각도 + startYawDeg).
 * Build 장면은 지금 놓이는 부품을 바짝 따라간다 (stepFocus 1 · stepZoom 1 — build-follow: 가까이 → 서브어셈블리가 끝나는 쉼에서 물러남)
 */
export function dioramaCamera(span: { startFrame: number; durationFrames: number }, totalFrames: number, fps: number, followStep: boolean) {
  const K = C.diorama.camera; const w = K.totalTurnDeg / (totalFrames / fps);
  return { fov: K.fov, fill: K.fill, margin: 1.15, turnDeg: (w * Math.max(0, span.durationFrames - 1)) / fps, yawOffsetDeg: K.startYawDeg + (w * span.startFrame) / fps,
    easing: 'linear' as const, elevationDeg: K.elevationDeg, turntable: true as const, ...(followStep ? { stepFocus: K.stepFocus, stepZoom: K.stepZoom } : {}) };
}
/** Diorama의 빛 키 하나 (따뜻한 낮 — 장면 셋이 같은 키라 컷에서 빛이 튀지 않는다) */
const dioramaLightKeys = (): LightKey[] => [{ frame: 0, intensity: C.diorama.lighting.intensity, azimuthDeg: C.diorama.lighting.azimuthDeg, warmth: C.diorama.lighting.warmth }];
/** Diorama가 구워 두는 후처리 (사람이 켠 값과 구별하려고 이것과 같으면 Variant를 바꿀 때 따라가지 않는다 — templates) */
export const dioramaPost = (): NonNullable<ProjectSnapshot['post']> => ({ ...C.diorama.post });
/** 이전 부품 반투명을 만들 수 있나: 단계가 fade.maxSteps 이하 (그보다 많으면 키프레임이 폭증해 만들지 않는다 — 화면이 이유를 보인다) */
export const storyFadeAllowed = (model: ModelInfo | null | undefined): boolean => storySteps(model).length <= C.fade.maxSteps;

/** 장면 셋 (Intro · Build · Outro) + 계획 (글자 · 시간표): 카메라는 모두 하나의 느린 턴테이블 (build-follow가 Build의 거리 · 바라보는 점을 맞춘다). 글자는 templates가 얹는다 */
export function storyBuild(o: StoryBuild): { scenes: Scene[]; plan: StoryPlan } {
  const variant = o.variant ?? 'classic'; const dio = variant === 'diorama';
  const [f0, f1, f2] = storyFrames(o.totalFrames, o.fps, variant);
  const environment: Scene['environment'] = dio ? { background: o.background, lighting: { preset: C.diorama.lighting.preset, intensity: C.diorama.lighting.intensity, azimuthDeg: C.diorama.lighting.azimuthDeg } }
    : { background: o.background, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } };
  const opts: StoryOptions = { ...storyOptionsOf(undefined), ...(o.options ?? {}) };
  const plan = storyPlan(o.model, f1, o.fps, opts, o.feel, o.seed ?? 42, o.hasSteps, 'scene-2', variant);
  const base = { kind: 'model' as const, assetRefs: [o.modelId], environment, mediaMotion: null, transition: { type: 'cut' as const, durationFrames: 0 }, ...(dio ? { lightKeys: dioramaLightKeys() } : {}) };
  const cam = (startFrame: number, durationFrames: number, follow: boolean) => ({ preset: 'orbit' as const, options: (dio ? dioramaCamera : storyCamera)({ startFrame, durationFrames }, o.totalFrames, o.fps, follow), keyframes: [] });
  // 피사계 심도는 Build 장면에만 (초점 = 카메라가 바라보는 곳 — 지금 만드는 서브어셈블리)
  const lens = dio ? { lens: { dof: { aperture: C.diorama.lens.aperture, focus: [{ frame: 0, at: 'target' as const }] } } } : {};
  const scenes = [
    createScene({ ...base, id: 'scene-1', name: STORY_SCENE_NAMES[0], order: 0, startFrame: 0, durationFrames: f0, cameraTrack: cam(0, f0, false), animationTracks: [] }),
    createScene({ ...base, ...lens, id: 'scene-2', name: STORY_SCENE_NAMES[1], order: 1, startFrame: f0, durationFrames: f1, cameraTrack: cam(f0, f1, true), animationTracks: plan.tracks }),
    createScene({ ...base, id: 'scene-3', name: STORY_SCENE_NAMES[2], order: 2, startFrame: f0 + f1, durationFrames: f2, cameraTrack: cam(f0 + f1, f2, false), animationTracks: [] }),
  ];
  return { scenes, plan };
}
