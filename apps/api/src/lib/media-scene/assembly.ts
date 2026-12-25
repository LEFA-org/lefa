// "조립" 템플릿 (slug assembly — 조립 재설계 S2, 플래그 MEDIA_ASSEMBLY_V1): 장면은 시작(완성 모델의 한 컷) → 조립 → 완성 공개 셋. 조립 스타일(direction.motion.variant)이 조립 엔진을 고른다.
// 스타일 → 엔진 매핑은 이 파일의 ASSEMBLY_STYLE_ENGINES 한 곳이다:
//   guided(설명서처럼, 기본) → 사람 조립 규칙 모듈 guided (./assembly-sequence/guided). Auto 길이도 이 모듈의 자연 길이(guidedNaturalFrames)다.
//   exploded(퍼져서 모이기)   → 바닥에 펼쳐 두고 옆에서 조립하는 엔진 (./assembly-spread — 시퀀스 모듈 spread · AnimationTrack.start 'table')
// 순수 · 결정적. 숫자는 ../media-assembly-config (TBD).
import { ASM_CONFIG as C, ASM_DEFAULT_STYLE, ASM_PACE, ASM_SLUG, asmSpeedFrom, type AsmStyle } from '../media-assembly-config';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { ENDING_CONFIG } from '../media-direction-config';
import { lengthCustomMaxSecondsFor, maxTotalSecondsFor } from '../media-length-config';
import { buildSequence, emptySequence, guidedNaturalFrames, guidedPaceFrames, orderParts, sanitizeGroups, type AssemblyGroup, type AssemblySequence, type SequenceKind } from './assembly-sequence';
import { camOf, hookScene, revealScene, sweepOf, threeWay, TPL_SCENE_NAMES, type TemplateLength, type ThreeWay } from './assembly-template';
import { spreadEngine } from './assembly-spread';
import type { ModelInfo } from './evaluate';
import { dofClose } from './lens';
import { createAnimationTrack, createScene } from './ops';
import { heroEndView, withSequence } from './scene-sequence';
import { DEFAULT_FPS, type CameraShot, type MediaAspect, type ProjectSnapshot, type Scene } from './schema';

export const ASM_SCENE_NAMES = TPL_SCENE_NAMES;
export type AssemblyBuild = {
  fps: number; aspect: MediaAspect; modelId: string; model: ModelInfo | null; frontYawDeg?: number | null; seed: number; length?: TemplateLength; style?: AsmStyle;
  /** 조립 속도 (ASM_PACE — 없으면 1). Auto는 조립 구간을 나누고, Target은 저장만 한다 */
  speed?: number;
  /** 사람이 길이를 손으로 정한(Manual) 프로젝트를 다시 만드는 중: 속도는 조립 장면 안에 건다 (조립이 먼저 끝나고 완성 모습이 남는다) */
  speedHold?: boolean;
  /** 사용자가 정한 조립 덩어리 (assembly-sequence/groups — 없으면 자동 순서). 장면의 시퀀스 설정 groups에 남는다 */
  groups?: AssemblyGroup[];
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
export function naturalAssemblySeconds(model: ModelInfo | null, fullBuild = false, o: { fps?: number; frontYawDeg?: number | null; seed?: number; sideBuild?: boolean; /** 사용자 덩어리 — 그 순서 · 속도 · 고정 각도로 조립하는 길이 */ groups?: AssemblyGroup[] } = {}): number {
  if (!model || !model.instances.length) return C.auto.noModelSeconds;
  const fps = o.fps ?? DEFAULT_FPS;
  return guidedNaturalFrames({ model, fps, seed: o.seed ?? 0, idPrefix: 'scene-2-anim', endView: heroEndView(o.frontYawDeg), ...(fullBuild ? { fullBuild: true } : {}), ...(o.sideBuild !== undefined ? { sideBuild: o.sideBuild } : {}), ...(o.groups?.length ? { settings: { groups: o.groups } } : {}) }) / fps;
}
/** 느리게(1 미만) 고른 속도의 시간 배율 (그 밖에는 1) */
export const slowScaleOf = (speed: number): number => (speed < 1 ? 1 / speed : 1);
/** Auto의 조립 구간 (초): 자연 길이 ÷ 속도. 빠르게 해도 가장 짧은 길이 밑으로는 안 가고, 본편 한도를 넘겨 잘린 모델도 빠르게 하면 짧아진다 */
const pacedSeconds = (nat: number, cap: number, speed: number): number => (speed === 1 ? Math.min(nat, cap) : speed > 1 ? Math.max(Math.min(nat, cap, C.pace.minAssemblySeconds), Math.min(nat, cap) / speed) : Math.min(nat / speed, cap));
/** 본편 한도에서 Hook · Reveal을 뺀 조립 구간의 위쪽 (초) */
export const assemblyCapSeconds = () => lengthCustomMaxSecondsFor(ASM_SLUG) - C.seconds.hook - Math.max(C.seconds.reveal, ENDING_CONFIG.targetSeconds);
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
 * 면마다 하나씩 놓느라 더 쓰는 시간도 빼고 재요 (guidedPaceFrames) — 면이 있는 모델의 빠른 쪽 끝이 면 때문에 더 빨라지지 않아요
 */
export function asmMaxSpeed(model: ModelInfo | null, o: { fps?: number; fullBuild?: boolean } = {}): number {
  if (!model?.instances.length) return ASM_PACE.max;
  const key = `${o.fps ?? DEFAULT_FPS}|${o.fullBuild === true}`; const memo = naturalMemo.get(model) ?? new Map<string, number>(); naturalMemo.set(model, memo);
  let nat = memo.get(key);
  if (nat === undefined) { const fps = o.fps ?? DEFAULT_FPS; nat = guidedPaceFrames({ model, fps, seed: 0, idPrefix: 'scene-2-anim', endView: heroEndView(undefined), ...(o.fullBuild ? { fullBuild: true } : {}), sideBuild: false }) / fps; memo.set(key, nat); }
  return paceLimit(Math.min(nat, assemblyCapSeconds()), model);
}
/** speed는 Auto에만 건다 (Target은 사람이 정한 길이가 속도를 정한다) */
export function assemblyLengths(o: { fps: number; model: ModelInfo | null; length?: TemplateLength; frontYawDeg?: number | null; seed?: number; speed?: number; groups?: AssemblyGroup[] }): AssemblyLengths {
  const { speed: _speed, ...plain } = o; void _speed; const nat = naturalAssemblySeconds(o.model, o.length?.fullBuild === true, plain);
  // Auto: Hook · Reveal은 설정 초 그대로, 조립이 자연 길이를 가져간다. 구간의 가장 작은 비율(targetFloor)은 목표 길이에 맞출 때만 — Auto에 걸면 자연 길이가 긴 모델에서 Reveal이 수십 초가 된다.
  // 그 하한은 설정 초를 넘지 않는다 (긴 영상에서 14%가 Reveal을 수십 초로 늘리던 것).
  // 엔딩 카드가 붙는 본편 한도(LENGTH_CUSTOM_MAX_SECONDS)를 넘는 자연 길이는 조립 쪽만 줄인다
  const target = o.length?.mode === 'target'; const asked = o.length?.seconds;
  const revealS = Math.max(C.seconds.reveal, ENDING_CONFIG.targetSeconds);
  const floor = (share: number, seconds: number) => (target && asked ? Math.min(share, seconds / asked) : 0);
  // 느리게(1 미만)도 조립 = 자연 길이 ÷ 속도 (본편 한도까지). 그 안에서 간격과 비행이 함께 느려지고(SequenceInput.timeScale) 남는 시간은 간격이 가져간다
  const fit = target ? nat : pacedSeconds(nat, assemblyCapSeconds(), asmSpeedFrom(o.speed));
  const w = threeWay({ fps: o.fps, cfg: { hookS: C.seconds.hook, revealS: C.seconds.reveal, targetFloor: { hookShare: floor(C.targetFloor.hookShare, C.seconds.hook), revealShare: floor(C.targetFloor.revealShare, revealS) } }, naturalAssemblyS: fit, maxSeconds: maxTotalSecondsFor(ASM_SLUG), ...(o.length ? { length: o.length } : {}) });
  return { ...w, naturalAssemblyS: nat };
}

/**
 * "설명서처럼"의 Reveal 구도: 조립의 마지막 구도(완성 모델 전체 · 영웅 방위)와 같은 자세에서 시작해 holdSeconds 머문 뒤 settleSeconds 동안 글자를 피한 완성 자리로 앉고, 남은 시간은 driftDeg만큼만 아주 천천히 돈다.
 * 첫 구도의 모델 자리는 evaluate가 앞 장면에서 읽는다 (CameraFraming.start). 조립 구도가 없거나 장면이 너무 짧으면 null (예전 orbit Reveal)
 */
export function guidedEndShots(assemblyShots: readonly CameraShot[] | undefined, revealFrames: number, fps: number): CameraShot[] | null {
  const E = C.guidedEnd; const end = assemblyShots?.at(-1);
  if (!end || revealFrames < E.minFrames) return null;
  const hold = Math.max(1, Math.min(Math.round(E.holdSeconds * fps), Math.floor(revealFrames * E.holdShare)));
  const settle = Math.max(1, Math.min(Math.round(E.settleSeconds * fps), Math.floor(revealFrames * E.settleShare)));
  if (hold + settle >= revealFrames - 1) return null;
  const yaw = ((((end.yawDeg + (end.driftDeg ?? 0)) + 180) % 360) + 360) % 360 - 180; // 조립의 끝 구도와 360° 차이는 같은 자세 — 값은 한 바퀴 안으로
  const box = { min: [...end.box.min] as CameraShot['box']['min'], max: [...end.box.max] as CameraShot['box']['max'] };
  return [
    { frame: 0, box, yawDeg: yaw, elevationDeg: end.elevationDeg, fill: end.fill, driftDeg: 0, travelFrames: settle },
    { frame: hold + settle, box, yawDeg: yaw, elevationDeg: C.reveal.elevationFrom, fill: C.reveal.fill, driftDeg: E.driftDeg, travelFrames: 1 },
  ];
}

/** 시퀀스 모듈 하나를 조립 구간에 쓰는 엔진. 조립 구간의 길이는 위의 자연 길이(guided) */
export const sequenceEngine = (kind: SequenceKind): AssemblyEngine => (o) => {
  const { fps } = o; const full = o.length?.fullBuild === true;
  const asked = asmSpeedFrom(o.speed); const fixed = o.length?.mode === 'target';
  const groups = sanitizeGroups(o.groups);
  const lengths = assemblyLengths({ fps, model: o.model, seed: o.seed, frontYawDeg: o.frontYawDeg ?? null, speed: asked, ...(o.length ? { length: o.length } : {}), ...(groups ? { groups } : {}) });
  // Manual(speedHold)의 빠른 쪽 끝은 장면 길이가 정한다
  const speed = kind === 'guided' && o.speedHold === true && asked > 1 ? Math.min(asked, asmHoldMaxSpeed(o.model, lengths.assemblyFrames / fps)) : asked;
  const end = heroEndView(o.frontYawDeg);
  const env = { environment: { background: ATPL_CONFIG.background, lighting: { ...ATPL_CONFIG.lighting } }, fov: ATPL_CONFIG.fov };
  const hook = hookScene({ id: 'scene-1', order: 0, startFrame: 0, frames: lengths.hookFrames, modelId: o.modelId, model: o.model, aspect: o.aspect, frontYawDeg: o.frontYawDeg ?? null, env, hook: C.hook, sweep: C.lightSweep.assembly, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  const startA = lengths.hookFrames;
  // 속도를 바꾼 길이도 사람이 정한 길이처럼 끝까지 채운다 (느리게 하면 1.5배 늘이기로도 남는 시간이 끝에 멈춘 그림이 된다)
  const build = (hold: boolean) => (o.model ? buildSequence(kind, { model: o.model, fps, frames: lengths.assemblyFrames, seed: o.seed, idPrefix: 'scene-2-anim', endView: end, ...(full ? { fullBuild: true } : {}), ...(lengths.compact ? { compact: true } : {}), ...(fixed || speed !== 1 ? { target: true } : {}), ...(!fixed && !o.speedHold && speed < 1 && kind === 'guided' ? { timeScale: slowScaleOf(speed) } : {}), ...(hold || groups ? { settings: { ...(hold ? { speed } : {}), ...(groups ? { groups } : {}) } } : {}) }) : null);
  const hold = o.speedHold === true && speed > 1;
  let seq = build(hold);
  if (hold && !seq?.tracks.length) seq = build(false); // 장면이 너무 짧으면 속도 없이 (조립이 사라지지 않게)
  const sequence = seq ?? emptySequence();
  let assembly = createScene({ id: 'scene-2', name: TPL_SCENE_NAMES.assembly, order: 1, startFrame: startA, durationFrames: lengths.assemblyFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: env.environment,
    cameraTrack: camOf(env.fov, 'orbit', { fill: C.camera.fill, elevationDeg: C.camera.elevationDeg, turnDeg: C.camera.turnDeg }), lightKeys: sweepOf(lengths.assemblyFrames, C.lightSweep.assembly, C.lightSweep.warmth), lens: dofClose('target', { aperture: ATPL_CONFIG.lens.aperture }) });
  if (sequence.tracks.length) assembly = withSequence(assembly, sequence, { kind, ...(speed !== ASM_PACE.default || groups ? { settings: { ...(speed !== ASM_PACE.default ? { speed } : {}), ...(groups ? { groups } : {}) } } : {}), endView: end });
  // 모델 정보가 없으면 부품 전체를 한 트랙으로 (Exploded Assembly · Dynamic Assembly와 같다)
  else assembly = { ...assembly, animationTracks: [createAnimationTrack({ id: 'scene-2-anim-1', kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceFit: C.fallbackFlight.distanceFit, easing: 'ease-out', seed: o.seed, targetIds: [], startFrame: 0, durationFrames: Math.max(1, Math.round(lengths.assemblyFrames * 0.85)) })] };
  // 설명서처럼: Reveal은 새로 '등장'하지 않고 조립이 끝난 자세에서 이어져 완성 모델 자리로 부드럽게 앉는다 (guidedEndShots). 그 밖의 스타일은 예전 Reveal 그대로
  const endShots = kind === 'guided' ? guidedEndShots(sequence.shots, lengths.revealFrames, fps) : null;
  const reveal = revealScene({ id: 'scene-3', order: 2, startFrame: startA + lengths.assemblyFrames, frames: lengths.revealFrames, modelId: o.modelId, env, reveal: { ...C.reveal }, sweep: C.lightSweep.reveal, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture, ...(endShots ? { shots: endShots, sharp: true } : {}) });
  return { scenes: [hook, assembly, reveal], lengths, sequence };
};

/**
 * 스타일 → 조립 엔진 (한 곳). 새 스타일은 ASM_STYLES(../media-assembly-config)에 값을 더하고 여기에 한 줄.
 */
export const ASSEMBLY_STYLE_ENGINES: Readonly<Record<AsmStyle, AssemblyEngine>> = {
  guided: sequenceEngine('guided'),
  exploded: spreadEngine, // 퍼져서 모이기 (2026-12-24 재설계): 바닥에 펼쳐 두고 옆에서 조립 (./assembly-spread). 옛 Exploded Assembly 템플릿 · 저장된 장면은 그대로
};

/** 조립 템플릿의 장면들 (모르는 스타일은 기본). 글자는 templates.ts가 마지막 장면(엔딩 카드)에만 얹는다 */
export function buildAssemblyScenes(o: AssemblyBuild): AssemblyResult & { style: AsmStyle } {
  const style = o.style && Object.hasOwn(ASSEMBLY_STYLE_ENGINES, o.style) ? o.style : ASM_DEFAULT_STYLE;
  // 저장해 둔 속도가 이 모델의 빠른 쪽 끝을 넘으면 끝값으로 만든다 (화면의 슬라이더와 같은 값 — asmPaceView). 퍼져서 모이기는 길을 부품마다 따로 확인해 한도가 없다
  const speed = o.speed;
  const paced = style === 'guided' && !o.speedHold && speed !== undefined && speed > 1 ? { ...o, speed: Math.min(speed, asmMaxSpeed(o.model, { fps: o.fps, ...(o.length?.fullBuild ? { fullBuild: true } : {}) })) } : o;
  return { ...ASSEMBLY_STYLE_ENGINES[style](paced), style };
}

/** Make it yours에 조립 스타일 묶음을 보일지: **저장된** 템플릿이 이 템플릿이고 모델 장면이 있을 때만 (hasExaSection과 같은 규칙) */
export const hasAsmSection = (s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): boolean => s.templateSlug === ASM_SLUG && s.scenes.some((x) => x.kind === 'model');
/** 이 스냅샷에 단계(STEP)가 없어서 구조 순서로 쌓는지: 모델의 서로 다른 step 값이 2개 미만 (편집기에만 한 줄 알린다 — 영상에는 넣지 않는다) */
export const hasNoSteps = (model: ModelInfo | null | undefined): boolean => !!model && model.instances.length > 0 && orderParts(model).source !== 'build-step';

/** 이 조립 프로젝트에 저장된 조립 덩어리 (장면의 시퀀스 설정 groups — 없으면 null: 자동 순서). 조립 템플릿이 아니면 null */
export function asmGroupsOf(s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): AssemblyGroup[] | null {
  if (s.templateSlug !== ASM_SLUG) return null;
  return s.scenes.find((x) => x.sequence?.settings?.groups?.length)?.sequence?.settings?.groups ?? null;
}
/**
 * 조립을 떠나 있는 동안 기억해 둘 사용자의 덩어리 · 속도 (direction.asmKeep): 지금 조립이면 장면에 저장된 것, 아니면 이미 기억해 둔 것. 정한 게 없으면 undefined.
 * 모델 투어 등으로 바꿨다가 조립으로 돌아오면 저장해 둔 덩어리 · 속도가 그대로 적용된다 (덩어리 고르기 화면을 다시 띄우지 않는다)
 */
export function asmKeepOf(s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes' | 'direction'>): { groups?: AssemblyGroup[]; speed?: number } | undefined {
  const now = s.templateSlug === ASM_SLUG;
  const groups = now ? asmGroupsOf(s) : sanitizeGroups(s.direction?.asmKeep?.groups) ?? null;
  const speed = now ? asmSpeedOf(s) : asmSpeedFrom(s.direction?.asmKeep?.speed);
  const out = { ...(groups ? { groups } : {}), ...(speed !== ASM_PACE.default ? { speed } : {}) };
  return Object.keys(out).length ? out : undefined;
}
/** 템플릿을 바꾼 결과(next)의 direction.asmKeep을 정한다: 조립이 되면 지우고(장면이 가진다), 아니면 바꾸기 전(prev)에 기억할 것을 둔다 */
export function withAsmKeep(prev: Pick<ProjectSnapshot, 'templateSlug' | 'scenes' | 'direction'>, next: ProjectSnapshot): ProjectSnapshot {
  const keep = next.templateSlug === ASM_SLUG ? undefined : asmKeepOf(prev);
  if (!keep && !next.direction?.asmKeep) return next;
  const { asmKeep: _k, ...dir } = next.direction ?? { frontYawDeg: null }; void _k;
  if (!next.direction && !keep) return next;
  return { ...next, direction: { ...dir, ...(keep ? { asmKeep: keep } : {}) } };
}
/** 이 조립 프로젝트에 저장된 조립 속도 (장면의 시퀀스 설정 speed — 없으면 1). 조립 템플릿이 아니면 1 */
export function asmSpeedOf(s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): number {
  if (s.templateSlug !== ASM_SLUG) return ASM_PACE.default;
  return asmSpeedFrom(s.scenes.find((x) => x.sequence?.settings?.speed !== undefined)?.sequence?.settings?.speed);
}
