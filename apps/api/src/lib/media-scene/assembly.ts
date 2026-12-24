// "조립" 템플릿 (slug assembly — 조립 재설계 S2, 플래그 MEDIA_ASSEMBLY_V1): 장면은 시작(완성 모델의 한 컷) → 조립 → 완성 공개 셋. 조립 스타일(direction.motion.variant)이 조립 엔진을 고른다.
// 스타일 → 엔진 매핑은 이 파일의 ASSEMBLY_STYLE_ENGINES 한 곳이다:
//   guided(설명서처럼, 기본) → 사람 조립 규칙 모듈 guided (./assembly-sequence/guided). Auto 길이도 이 모듈의 자연 길이(guidedNaturalFrames)다.
//   exploded(퍼져서 모이기)   → 기존 Exploded Assembly 장면 엔진 (./exploded-assembly — 그대로, 출력도 같다)
// 순수 · 결정적. 숫자는 ../media-assembly-config (TBD).
import { ASM_CONFIG as C, ASM_DEFAULT_STYLE, ASM_PACE, ASM_SLUG, asmSpeedFrom, type AsmStyle } from '../media-assembly-config';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { ENDING_CONFIG } from '../media-direction-config';
import { LENGTH_CUSTOM_MAX_SECONDS } from '../media-length-config';
import { buildSequence, emptySequence, guidedNaturalFrames, orderParts, type AssemblySequence, type SequenceKind } from './assembly-sequence';
import { camOf, hookScene, revealScene, sweepOf, threeWay, TPL_SCENE_NAMES, type TemplateLength, type ThreeWay } from './assembly-template';
import { explodedAssemblyScenes } from './exploded-assembly';
import type { ModelInfo } from './evaluate';
import { dofClose } from './lens';
import { createAnimationTrack, createScene } from './ops';
import { heroEndView, withSequence } from './scene-sequence';
import { DEFAULT_FPS, type MediaAspect, type ProjectSnapshot, type Scene } from './schema';

export const ASM_SCENE_NAMES = TPL_SCENE_NAMES;
export type AssemblyBuild = {
  fps: number; aspect: MediaAspect; modelId: string; model: ModelInfo | null; frontYawDeg?: number | null; seed: number; length?: TemplateLength; style?: AsmStyle;
  /** 조립 속도 (ASM_PACE — 없으면 1). Auto는 조립 구간을 나누고, Target은 저장만 한다 */
  speed?: number;
  /** 사람이 길이를 손으로 정한(Manual) 프로젝트를 다시 만드는 중: 속도는 조립 장면 안에 건다 (조립이 먼저 끝나고 완성 모습이 남는다) */
  speedHold?: boolean;
};
export type AssemblyLengths = ThreeWay & { naturalAssemblyS: number };
export type AssemblyResult = {
  scenes: Scene[]; lengths: AssemblyLengths;
  /** 조립 구간의 시퀀스 (모델이 없으면 빈 시퀀스) — 템플릿이 "실제 순서가 아니에요" 알림(visual-only-assembly)을 낼지 본다 */
  sequence: AssemblySequence;
};
/** 스타일 하나의 조립 엔진: 같은 입력 → 같은 장면들 (순수 · 결정적) */
export type AssemblyEngine = (o: AssemblyBuild) => AssemblyResult;

// ── guided — 구조는 Exploded Assembly와 같다: Hook · 조립 · Reveal
/** 조립 구간의 자연 길이 (초): guided가 이 모델에 잡는 길이(guidedNaturalFrames — 끝 구도로 돌아오는 시간까지). fullBuild면 모든 부품이 따로 나오는 길이. 모델이 없으면 설정의 대체 길이 */
export function naturalAssemblySeconds(model: ModelInfo | null, fullBuild = false, o: { fps?: number; frontYawDeg?: number | null; seed?: number; sideBuild?: boolean } = {}): number {
  if (!model || !model.instances.length) return C.auto.noModelSeconds;
  const fps = o.fps ?? DEFAULT_FPS;
  return guidedNaturalFrames({ model, fps, seed: o.seed ?? 0, idPrefix: 'scene-2-anim', endView: heroEndView(o.frontYawDeg), ...(fullBuild ? { fullBuild: true } : {}), ...(o.sideBuild !== undefined ? { sideBuild: o.sideBuild } : {}) }) / fps;
}
/** Auto의 조립 구간 (초): 자연 길이 ÷ 속도. 빠르게 해도 가장 짧은 길이 밑으로는 안 가고, 본편 한도를 넘겨 잘린 모델도 빠르게 하면 짧아진다 */
const pacedSeconds = (nat: number, cap: number, speed: number): number => (speed === 1 ? Math.min(nat, cap) : speed > 1 ? Math.max(Math.min(nat, cap, C.pace.minAssemblySeconds), Math.min(nat, cap) / speed) : Math.min(nat / speed, cap));
/** 본편 한도에서 Hook · Reveal을 뺀 조립 구간의 위쪽 (초) */
const assemblyCapSeconds = () => LENGTH_CUSTOM_MAX_SECONDS - C.seconds.hook - Math.max(C.seconds.reveal, ENDING_CONFIG.targetSeconds);
/** "설명서처럼"에서 부품이 서로 뚫지 않는 가장 짧은 조립 구간 (초) — 계획이 이미 아는 값(부품 수)으로만 낸다 */
export const asmSafeSeconds = (model: ModelInfo): number => model.instances.length / C.pace.maxPartsPerSecond;
/** 모델 객체마다 한 번만 (편집기가 그릴 때마다 읽는다) */
const naturalMemo = new WeakMap<ModelInfo, Map<string, number>>();
/** 조립 구간 seconds를 asmSafeSeconds까지 줄이는 배속을 슬라이더 칸에 내려 맞춘다. 1× 밑으로는 안 내려가고 ASM_PACE.max를 넘지 않는다 */
const paceLimit = (seconds: number, model: ModelInfo): number => Math.min(ASM_PACE.max, Math.max(ASM_PACE.default, Math.floor(seconds / asmSafeSeconds(model) / ASM_PACE.step) * ASM_PACE.step));
/** Manual의 빠른 쪽 끝: 사람이 정한 조립 장면 길이 안에서 (속도를 올리면 그 1/배속 동안 조립한다) */
export const asmHoldMaxSpeed = (model: ModelInfo | null, sceneSeconds: number): number => (model?.instances.length ? paceLimit(sceneSeconds, model) : ASM_PACE.max);
/**
 * Auto의 빠른 쪽 끝 ("설명서처럼"): 1× 조립 구간(자연 길이, 본편 한도까지) 기준.
 * 영웅 방위 · seed는 보지 않는다 (화면과 계획이 같은 값을 읽게)
 * 덩어리 붙이기의 옮기는 시간은 빼고 재요 — 옮기는 시간은 빨라지면 같이 줄어서 부품이 놓이는 빠르기를 정하지 않아요
 */
export function asmMaxSpeed(model: ModelInfo | null, o: { fps?: number; fullBuild?: boolean } = {}): number {
  if (!model?.instances.length) return ASM_PACE.max;
  const key = `${o.fps ?? DEFAULT_FPS}|${o.fullBuild === true}`; const memo = naturalMemo.get(model) ?? new Map<string, number>(); naturalMemo.set(model, memo);
  let nat = memo.get(key);
  if (nat === undefined) { nat = naturalAssemblySeconds(model, o.fullBuild === true, { ...(o.fps ? { fps: o.fps } : {}), sideBuild: false }); memo.set(key, nat); }
  return paceLimit(Math.min(nat, assemblyCapSeconds()), model);
}
/** speed는 Auto에만 건다 (Target은 사람이 정한 길이가 속도를 정한다) */
export function assemblyLengths(o: { fps: number; model: ModelInfo | null; length?: TemplateLength; frontYawDeg?: number | null; seed?: number; speed?: number }): AssemblyLengths {
  const nat = naturalAssemblySeconds(o.model, o.length?.fullBuild === true, o);
  // Auto: Hook · Reveal은 설정 초 그대로, 조립이 자연 길이를 가져간다. 구간의 가장 작은 비율(targetFloor)은 목표 길이에 맞출 때만 — Auto에 걸면 자연 길이가 긴 모델에서 Reveal이 수십 초가 된다.
  // 그 하한은 설정 초를 넘지 않는다 (긴 영상에서 14%가 Reveal을 수십 초로 늘리던 것).
  // 엔딩 카드가 붙는 본편 한도(LENGTH_CUSTOM_MAX_SECONDS)를 넘는 자연 길이는 조립 쪽만 줄인다
  const target = o.length?.mode === 'target'; const asked = o.length?.seconds;
  const revealS = Math.max(C.seconds.reveal, ENDING_CONFIG.targetSeconds);
  const floor = (share: number, seconds: number) => (target && asked ? Math.min(share, seconds / asked) : 0);
  const fit = target ? nat : pacedSeconds(nat, assemblyCapSeconds(), asmSpeedFrom(o.speed));
  const w = threeWay({ fps: o.fps, cfg: { hookS: C.seconds.hook, revealS: C.seconds.reveal, targetFloor: { hookShare: floor(C.targetFloor.hookShare, C.seconds.hook), revealShare: floor(C.targetFloor.revealShare, revealS) } }, naturalAssemblyS: fit, ...(o.length ? { length: o.length } : {}) });
  return { ...w, naturalAssemblyS: nat };
}

/** 시퀀스 모듈 하나를 조립 구간에 쓰는 엔진. 조립 구간의 길이는 위의 자연 길이(guided) */
export const sequenceEngine = (kind: SequenceKind): AssemblyEngine => (o) => {
  const { fps } = o; const full = o.length?.fullBuild === true;
  const asked = asmSpeedFrom(o.speed); const fixed = o.length?.mode === 'target';
  const lengths = assemblyLengths({ fps, model: o.model, seed: o.seed, frontYawDeg: o.frontYawDeg ?? null, speed: asked, ...(o.length ? { length: o.length } : {}) });
  // Manual(speedHold)의 빠른 쪽 끝은 장면 길이가 정한다
  const speed = kind === 'guided' && o.speedHold === true && asked > 1 ? Math.min(asked, asmHoldMaxSpeed(o.model, lengths.assemblyFrames / fps)) : asked;
  const end = heroEndView(o.frontYawDeg);
  const env = { environment: { background: ATPL_CONFIG.background, lighting: { ...ATPL_CONFIG.lighting } }, fov: ATPL_CONFIG.fov };
  const hook = hookScene({ id: 'scene-1', order: 0, startFrame: 0, frames: lengths.hookFrames, modelId: o.modelId, model: o.model, aspect: o.aspect, frontYawDeg: o.frontYawDeg ?? null, env, hook: C.hook, sweep: C.lightSweep.assembly, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  const startA = lengths.hookFrames;
  // 속도를 바꾼 길이도 사람이 정한 길이처럼 끝까지 채운다 (느리게 하면 1.5배 늘이기로도 남는 시간이 끝에 멈춘 그림이 된다)
  const build = (hold: boolean) => (o.model ? buildSequence(kind, { model: o.model, fps, frames: lengths.assemblyFrames, seed: o.seed, idPrefix: 'scene-2-anim', endView: end, ...(full ? { fullBuild: true } : {}), ...(lengths.compact ? { compact: true } : {}), ...(fixed || speed !== 1 ? { target: true } : {}), ...(hold ? { settings: { speed } } : {}) }) : null);
  const hold = o.speedHold === true && speed > 1;
  let seq = build(hold);
  if (hold && !seq?.tracks.length) seq = build(false); // 장면이 너무 짧으면 속도 없이 (조립이 사라지지 않게)
  const sequence = seq ?? emptySequence();
  let assembly = createScene({ id: 'scene-2', name: TPL_SCENE_NAMES.assembly, order: 1, startFrame: startA, durationFrames: lengths.assemblyFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: env.environment,
    cameraTrack: camOf(env.fov, 'orbit', { fill: C.camera.fill, elevationDeg: C.camera.elevationDeg, turnDeg: C.camera.turnDeg }), lightKeys: sweepOf(lengths.assemblyFrames, C.lightSweep.assembly, C.lightSweep.warmth), lens: dofClose('target', { aperture: ATPL_CONFIG.lens.aperture }) });
  if (sequence.tracks.length) assembly = withSequence(assembly, sequence, { kind, ...(speed !== ASM_PACE.default ? { settings: { speed } } : {}), endView: end });
  // 모델 정보가 없으면 부품 전체를 한 트랙으로 (Exploded Assembly · Dynamic Assembly와 같다)
  else assembly = { ...assembly, animationTracks: [createAnimationTrack({ id: 'scene-2-anim-1', kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceFit: C.fallbackFlight.distanceFit, easing: 'ease-out', seed: o.seed, targetIds: [], startFrame: 0, durationFrames: Math.max(1, Math.round(lengths.assemblyFrames * 0.85)) })] };
  const reveal = revealScene({ id: 'scene-3', order: 2, startFrame: startA + lengths.assemblyFrames, frames: lengths.revealFrames, modelId: o.modelId, env, reveal: { ...C.reveal }, sweep: C.lightSweep.reveal, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  return { scenes: [hook, assembly, reveal], lengths, sequence };
};

/** exploded: 기존 Exploded Assembly 엔진 그대로 (분해 거리 · 분해로 끝내기는 이 템플릿에서 내놓지 않는다 — 기본값) */
const explodedEngine: AssemblyEngine = (o) => {
  const r = explodedAssemblyScenes({ fps: o.fps, aspect: o.aspect, modelId: o.modelId, model: o.model, frontYawDeg: o.frontYawDeg ?? null, seed: o.seed, ...(o.length ? { length: o.length } : {}), ...(o.speed !== undefined ? { speed: asmSpeedFrom(o.speed) } : {}), ...(o.speedHold ? { speedHold: true } : {}) });
  return { scenes: r.scenes, lengths: r.lengths, sequence: r.sequence };
};

/**
 * 스타일 → 조립 엔진 (한 곳). 새 스타일은 ASM_STYLES(../media-assembly-config)에 값을 더하고 여기에 한 줄.
 */
export const ASSEMBLY_STYLE_ENGINES: Readonly<Record<AsmStyle, AssemblyEngine>> = {
  guided: sequenceEngine('guided'),
  exploded: explodedEngine,
};

/** 조립 템플릿의 장면들 (모르는 스타일은 기본). 글자는 templates.ts가 마지막 장면(엔딩 카드)에만 얹는다 */
export function buildAssemblyScenes(o: AssemblyBuild): AssemblyResult & { style: AsmStyle } {
  const style = o.style && Object.hasOwn(ASSEMBLY_STYLE_ENGINES, o.style) ? o.style : ASM_DEFAULT_STYLE;
  // 저장해 둔 속도가 이 모델의 빠른 쪽 끝을 넘으면 끝값으로 만든다 (화면의 슬라이더와 같은 값 — asmPaceView). 퍼져서 모이기는 2×에서도 관통이 늘지 않아 한도가 없다
  const speed = o.speed;
  const paced = style === 'guided' && !o.speedHold && speed !== undefined && speed > 1 ? { ...o, speed: Math.min(speed, asmMaxSpeed(o.model, { fps: o.fps, ...(o.length?.fullBuild ? { fullBuild: true } : {}) })) } : o;
  return { ...ASSEMBLY_STYLE_ENGINES[style](paced), style };
}

/** Make it yours에 조립 스타일 묶음을 보일지: **저장된** 템플릿이 이 템플릿이고 모델 장면이 있을 때만 (hasExaSection과 같은 규칙) */
export const hasAsmSection = (s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): boolean => s.templateSlug === ASM_SLUG && s.scenes.some((x) => x.kind === 'model');
/** 이 스냅샷에 단계(STEP)가 없어서 구조 순서로 쌓는지: 모델의 서로 다른 step 값이 2개 미만 (편집기에만 한 줄 알린다 — 영상에는 넣지 않는다) */
export const hasNoSteps = (model: ModelInfo | null | undefined): boolean => !!model && model.instances.length > 0 && orderParts(model).source !== 'build-step';

/** 이 조립 프로젝트에 저장된 조립 속도 (장면의 시퀀스 설정 speed — 없으면 1). 조립 템플릿이 아니면 1 */
export function asmSpeedOf(s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): number {
  if (s.templateSlug !== ASM_SLUG) return ASM_PACE.default;
  return asmSpeedFrom(s.scenes.find((x) => x.sequence?.settings?.speed !== undefined)?.sequence?.settings?.speed);
}
