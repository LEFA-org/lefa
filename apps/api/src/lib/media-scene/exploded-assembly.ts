// Exploded Assembly (slug exploded-assembly): 공간에 퍼져 있던 부품들이 시간차로 제자리에 결합하고, 카메라가 모델 둘레를 옮겨 다니다 마지막 묶음이 결합되며 완성이 드러난다. 장면 셋 — Hook(완성 모델의 특징 부분 매크로) · Assembly(Exploded 시퀀스) · Reveal(물러나며 완성 모델 3/4 공개 · 엔딩 카드).
// "분해로 끝내기"를 켜면 Reveal이 거꾸로 재생되는 Exploded 시퀀스가 된다: 완성 모델을 잠깐 보여 준 뒤 부품이 다시 흩어진다 (엔딩 카드가 그 위에 얹힌다).
// 순수 — 서버(처음 모습)와 웹(카드 · 템플릿 바꾸기)이 같이 쓴다. 조립 시퀀스는 ./assembly-sequence의 buildSequence('exploded') (독립 모듈) · 숫자는 ../media-exploded-assembly-config (TBD).
import { ASEQ_CONFIG } from '../media-assembly-sequence-config';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { EXA_CONFIG as C, EXA_DEFAULT_DISTANCE, type ExplodeLevel } from '../media-exploded-assembly-config';
import { buildSequence, emptySequence, orderParts, type AssemblySequence, type SequenceSettings } from './assembly-sequence';
import { clampSeconds, hookScene, revealScene, threeWay, TPL_SCENE_NAMES, type TemplateLength } from './assembly-template';
import type { ModelInfo } from './evaluate';
import { createAnimationTrack, createScene } from './ops';
import { camOf, sweepOf } from './assembly-template';
import { dofClose } from './lens';
import { heroEndView, withSequence } from './scene-sequence';
import { type MediaAspect, type ProjectSnapshot, type Scene } from './schema';

export const EXA_SCENE_NAMES = TPL_SCENE_NAMES;
/** Make it yours에 Exploded Assembly 묶음(분해 거리 · 분해로 끝내기)을 보일지: **저장된** 템플릿이 이 템플릿이고 모델 장면이 있을 때만 (hasCasSection과 같은 규칙) */
export const hasExaSection = (s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): boolean => s.templateSlug === 'exploded-assembly' && s.scenes.some((x) => x.kind === 'model');

/** 조립 구간의 자연 길이 (초): base + 묶음 수 × perGroup, [min, max]로 자른다. fullBuild면 모든 부품이 따로 나올 만큼 늘린다 */
export function naturalExplodedSeconds(model: ModelInfo | null, fullBuild = false): number {
  const A = C.auto; const T = ASEQ_CONFIG.timing;
  if (!model || !model.instances.length) return A.assemblyBase + A.perGroup * 3;
  const o = orderParts(model);
  // Exploded 모듈은 늘 층 순서(공간)로 모은다 (assembly-sequence/exploded) — 묶음 수도 공간 규칙
  const groups = Math.min(model.instances.length, T.spatialGroups);
  const auto = clampSeconds(A.assemblyBase + A.perGroup * groups, A.assemblyMin, A.assemblyMax);
  if (!fullBuild) return auto;
  const parts = o.units.reduce((n, u) => n + u.length, 0);
  return Math.max(auto, (parts * C.fullBuild.minPartSeconds) / 0.85);
}
export type ExplodedLengths = ReturnType<typeof threeWay> & { naturalAssemblyS: number };
/** speed = 조립 템플릿의 조립 속도: Auto에서 조립 구간 = 자연 길이 ÷ speed (Target은 그대로). Exploded Assembly 템플릿은 넘기지 않는다 */
export function explodedLengths(o: { fps: number; model: ModelInfo | null; length?: TemplateLength; endReverse?: boolean; speed?: number }): ExplodedLengths {
  const nat = naturalExplodedSeconds(o.model, o.length?.fullBuild === true);
  const w = threeWay({ fps: o.fps, cfg: { hookS: C.seconds.hook, revealS: o.endReverse ? C.seconds.reverseReveal : C.seconds.reveal, targetFloor: C.targetFloor }, naturalAssemblyS: o.speed && o.length?.mode !== 'target' ? nat / o.speed : nat, ...(o.length ? { length: o.length } : {}) });
  return { ...w, naturalAssemblyS: nat };
}

export type ExplodedAssemblyBuild = {
  fps: number; aspect: MediaAspect; modelId: string; model: ModelInfo | null; frontYawDeg?: number | null; seed: number;
  length?: TemplateLength;
  /** 사람이 고른 값 (없으면 기본) */
  explode?: ExplodeLevel; endReverse?: boolean;
  /** 조립 템플릿의 조립 속도 · Manual에서 장면 안에 걸기 (media-scene/assembly AssemblyBuild) */
  speed?: number; speedHold?: boolean;
};
export type ExplodedAssemblyResult = { scenes: Scene[]; sequence: AssemblySequence; lengths: ExplodedLengths; reveal: AssemblySequence | null };

/** 분해 거리 · Full Build에서 모듈에 걸 설정 (기본은 걸지 않는다 — 모듈의 기본 동작) */
export function explodedSettings(o: { explode?: ExplodeLevel; fullBuild?: boolean }): SequenceSettings {
  const level = o.explode ?? EXA_DEFAULT_DISTANCE;
  return { ...(level !== EXA_DEFAULT_DISTANCE ? { distance: C.distance[level] } : {}), ...(o.fullBuild ? { stagger: C.fullBuild.stagger } : {}) };
}

/** 장면들 (첫 장면 시작 0, 마지막 장면 끝 = totalFrames). 글자는 templates.ts가 마지막 장면(엔딩 카드)에만 얹는다 */
export function explodedAssemblyScenes(o: ExplodedAssemblyBuild): ExplodedAssemblyResult {
  const { fps } = o; const full = o.length?.fullBuild === true; const endReverse = o.endReverse === true && !!o.model;
  const speed = o.speed ?? 1;
  const lengths = explodedLengths({ fps, model: o.model, ...(o.length ? { length: o.length } : {}), endReverse, speed });
  const end = heroEndView(o.frontYawDeg);
  const env = { environment: { background: ATPL_CONFIG.background, lighting: { ...ATPL_CONFIG.lighting } }, fov: ATPL_CONFIG.fov };
  const settings = explodedSettings({ ...(o.explode ? { explode: o.explode } : {}), fullBuild: full });
  const hook = hookScene({ id: 'scene-1', order: 0, startFrame: 0, frames: lengths.hookFrames, modelId: o.modelId, model: o.model, aspect: o.aspect, frontYawDeg: o.frontYawDeg ?? null, env, hook: C.hook, sweep: C.lightSweep.assembly, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  // ── Assembly
  const startA = lengths.hookFrames;
  const seq = o.model ? buildSequence('exploded', { model: o.model, fps, frames: lengths.assemblyFrames, seed: o.seed, idPrefix: 'scene-2-anim', endView: end, ...(full ? { fullBuild: true } : {}), ...(lengths.compact ? { compact: true } : {}), ...(Object.keys(settings).length || (o.speedHold && speed > 1) ? { settings: { ...settings, ...(o.speedHold && speed > 1 ? { speed } : {}) } } : {}) }) : null;
  const sequence = seq ?? emptySequence();
  let assembly = createScene({ id: 'scene-2', name: TPL_SCENE_NAMES.assembly, order: 1, startFrame: startA, durationFrames: lengths.assemblyFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: env.environment,
    cameraTrack: camOf(env.fov, 'orbit', { fill: ASEQ_CONFIG.camera.explodedFill, elevationDeg: ASEQ_CONFIG.camera.elevationDeg, turnDeg: 40 }), lightKeys: sweepOf(lengths.assemblyFrames, C.lightSweep.assembly, C.lightSweep.warmth), lens: dofClose('target', { aperture: ATPL_CONFIG.lens.aperture }) });
  const saved: SequenceSettings = { ...settings, ...(speed !== 1 ? { speed } : {}) };
  if (sequence.tracks.length) assembly = withSequence(assembly, sequence, { kind: 'exploded', ...(Object.keys(saved).length ? { settings: saved } : {}), endView: end });
  else assembly = { ...assembly, animationTracks: [createAnimationTrack({ id: 'scene-2-anim-1', kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceFit: 0.16, easing: 'ease-out', seed: o.seed, targetIds: [], startFrame: 0, durationFrames: Math.max(1, Math.round(lengths.assemblyFrames * 0.85)) })] };
  // ── Reveal: 물러나며 영웅 3/4 · "분해로 끝내기"면 완성 모델을 잠깐 보여 준 뒤 다시 흩어진다 (Exploded를 거꾸로 — 마지막 구도는 분해 상태 전체)
  const startR = startA + lengths.assemblyFrames;
  let reveal = revealScene({ id: 'scene-3', order: 2, startFrame: startR, frames: lengths.revealFrames, modelId: o.modelId, env, reveal: C.reveal, sweep: C.lightSweep.reveal, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  let revealSeq: AssemblySequence | null = null;
  if (endReverse && o.model) {
    const rs: SequenceSettings = { ...settings, reverse: true };
    revealSeq = buildSequence('exploded', { model: o.model, fps, frames: lengths.revealFrames, seed: o.seed, idPrefix: 'scene-3-anim', endView: end, ...(Object.keys(rs).length ? { settings: rs } : {}) });
    if (revealSeq.tracks.length) reveal = withSequence({ ...reveal, cameraTrack: camOf(env.fov, 'orbit', { fill: ASEQ_CONFIG.camera.explodedFill, elevationDeg: end.elevationDeg, turnDeg: 0 }) }, revealSeq, { kind: 'exploded', settings: rs, endView: end });
    else revealSeq = null;
  }
  return { scenes: [hook, assembly, reveal], sequence, lengths, reveal: revealSeq };
}
