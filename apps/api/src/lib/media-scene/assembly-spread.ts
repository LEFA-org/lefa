// "조립" 템플릿의 스타일 "퍼져서 모이기"(exploded) 엔진 (2026-12-24 재설계 — 플래그 MEDIA_ASSEMBLY_V1 안): 모든 부품을 모델 옆 바닥에 펼쳐 두고 하나씩 집어 옆에서 조립한다.
// 장면은 Hook(완성 모델의 한 컷) · 조립(시퀀스 모듈 spread) · Reveal 셋 — "설명서처럼"과 같은 틀이고 조립 구간만 다르다. 옛 Exploded Assembly 템플릿과 저장된 장면(start 'explode')은 그대로다.
// 길이: Auto = 이 모델의 자연 길이(spreadNaturalFrames) ÷ 조립 속도 · Target = 사람이 정한 길이 · Manual(speedHold) = 장면 안에서 속도만. 순수 · 결정적. 숫자는 ../media-assembly-config · ../media-assembly-spread-config (TBD).
import { ASM_CONFIG as C, ASM_PACE, ASM_SLUG, asmSpeedFrom } from '../media-assembly-config';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { ENDING_CONFIG } from '../media-direction-config';
import { lengthCustomMaxSecondsFor, maxTotalSecondsFor } from '../media-length-config';
import { slowScaleOf, type AssemblyBuild, type AssemblyEngine, type AssemblyLengths } from './assembly';
import { buildSequence, emptySequence, sanitizeGroups, spreadNaturalFrames, type AssemblyGroup } from './assembly-sequence';
import { camOf, hookScene, revealScene, sweepOf, threeWay, TPL_SCENE_NAMES } from './assembly-template';
import type { ModelInfo } from './evaluate';
import { dofClose } from './lens';
import { createAnimationTrack, createScene } from './ops';
import { heroEndView, withSequence } from './scene-sequence';
import { DEFAULT_FPS } from './schema';
import { SPREAD_CONFIG } from '../media-assembly-spread-config';

/** 조립 구간의 자연 길이 (초). 모델이 없으면 설정의 대체 길이 */
export const naturalSpreadSeconds = (model: ModelInfo | null, fps: number = DEFAULT_FPS, o: { groups?: AssemblyGroup[] } = {}): number => (model?.instances.length ? spreadNaturalFrames({ model, fps, ...(o.groups?.length ? { settings: { groups: o.groups } } : {}) }) / fps : C.auto.noModelSeconds);
const capSeconds = () => lengthCustomMaxSecondsFor(ASM_SLUG) - C.seconds.hook - Math.max(C.seconds.reveal, ENDING_CONFIG.targetSeconds);
/** Auto의 조립 구간 (초): 자연 길이 ÷ 속도 — 본편 한도 안에서, 빠르게 해도 가장 짧은 길이 밑으로는 안 간다 ("설명서처럼"의 pacedSeconds와 같은 규칙) */
const paced = (nat: number, cap: number, speed: number): number => (speed === 1 ? Math.min(nat, cap) : speed > 1 ? Math.max(Math.min(nat, cap, C.pace.minAssemblySeconds), Math.min(nat, cap) / speed) : Math.min(nat / speed, cap));

export function spreadLengths(o: Pick<AssemblyBuild, 'fps' | 'model' | 'length' | 'speed' | 'groups'>): AssemblyLengths {
  const groups = o.groups?.length ? { groups: o.groups } : {};
  const nat = naturalSpreadSeconds(o.model, o.fps, groups); const target = o.length?.mode === 'target'; const asked = o.length?.seconds;
  const revealS = Math.max(C.seconds.reveal, ENDING_CONFIG.targetSeconds);
  const floor = (share: number, seconds: number) => (target && asked ? Math.min(share, seconds / asked) : 0);
  const w = threeWay({ fps: o.fps, cfg: { hookS: C.seconds.hook, revealS: C.seconds.reveal, targetFloor: { hookShare: floor(C.targetFloor.hookShare, C.seconds.hook), revealShare: floor(C.targetFloor.revealShare, revealS) } }, naturalAssemblyS: target ? nat : paced(nat, capSeconds(), asmSpeedFrom(o.speed)), maxSeconds: maxTotalSecondsFor(ASM_SLUG), ...(o.length ? { length: o.length } : {}) });
  return { ...w, naturalAssemblyS: nat };
}

export const spreadEngine: AssemblyEngine = (o) => {
  const { fps } = o; const speed = asmSpeedFrom(o.speed); const fixed = o.length?.mode === 'target';
  const groups = sanitizeGroups(o.groups);
  const lengths = spreadLengths({ ...o, ...(groups ? { groups } : { groups: undefined }) }); const end = heroEndView(o.frontYawDeg);
  const env = { environment: { background: ATPL_CONFIG.background, lighting: { ...ATPL_CONFIG.lighting } }, fov: ATPL_CONFIG.fov };
  const hook = hookScene({ id: 'scene-1', order: 0, startFrame: 0, frames: lengths.hookFrames, modelId: o.modelId, model: o.model, aspect: o.aspect, frontYawDeg: o.frontYawDeg ?? null, env, hook: C.hook, sweep: C.lightSweep.assembly, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  const startA = lengths.hookFrames; const hold = o.speedHold === true && speed > 1;
  // 속도를 바꾼 길이도 사람이 정한 길이처럼 끝까지 채운다 (느리게 하면 간격을 늘린다). Manual에서 빠르게 = 장면 안에서 먼저 끝나고 완성 모습이 남는다
  const build = (held: boolean) => (o.model ? buildSequence('spread', { model: o.model, fps, frames: lengths.assemblyFrames, seed: o.seed, idPrefix: 'scene-2-anim', endView: end, aspect: o.aspect, ...(fixed || speed !== 1 ? { target: true } : {}), ...(!fixed && !o.speedHold && speed < 1 ? { timeScale: slowScaleOf(speed) } : {}), ...(held || groups ? { settings: { ...(held ? { speed } : {}), ...(groups ? { groups } : {}) } } : {}) }) : null);
  let seq = build(hold); if (hold && !seq?.tracks.length) seq = build(false);
  const sequence = seq ?? emptySequence();
  let assembly = createScene({ id: 'scene-2', name: TPL_SCENE_NAMES.assembly, order: 1, startFrame: startA, durationFrames: lengths.assemblyFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: env.environment,
    cameraTrack: camOf(env.fov, 'orbit', { fill: SPREAD_CONFIG.camera.fill, elevationDeg: SPREAD_CONFIG.camera.elevationDeg, turnDeg: 0 }), lightKeys: sweepOf(lengths.assemblyFrames, C.lightSweep.assembly, C.lightSweep.warmth), lens: dofClose('target', { aperture: ATPL_CONFIG.lens.aperture }) });
  if (sequence.tracks.length) assembly = withSequence(assembly, sequence, { kind: 'spread', ...(speed !== ASM_PACE.default || groups ? { settings: { ...(speed !== ASM_PACE.default ? { speed } : {}), ...(groups ? { groups } : {}) } } : {}), endView: end });
  // 모델 정보가 없으면 부품 전체를 한 트랙으로 ("설명서처럼"과 같다)
  else assembly = { ...assembly, animationTracks: [createAnimationTrack({ id: 'scene-2-anim-1', kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceFit: C.fallbackFlight.distanceFit, easing: 'ease-out', seed: o.seed, targetIds: [], startFrame: 0, durationFrames: Math.max(1, Math.round(lengths.assemblyFrames * 0.85)) })] };
  const reveal = revealScene({ id: 'scene-3', order: 2, startFrame: startA + lengths.assemblyFrames, frames: lengths.revealFrames, modelId: o.modelId, env, reveal: { ...C.reveal }, sweep: C.lightSweep.reveal, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  return { scenes: [hook, assembly, reveal], lengths, sequence };
};
