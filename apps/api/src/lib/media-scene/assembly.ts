// "조립" 템플릿 (slug assembly — 조립 재설계 S2, 플래그 MEDIA_ASSEMBLY_V1): 장면은 시작(완성 모델의 한 컷) → 조립 → 완성 공개 셋. 조립 스타일(direction.motion.variant)이 조립 엔진을 고른다.
// 스타일 → 엔진 매핑은 이 파일의 ASSEMBLY_STYLE_ENGINES 한 곳이다:
//   guided(설명서처럼, 기본) → 지금은 기존 순차(sequential) 시퀀스 모듈. S1이 사람 조립 규칙 모듈(guided)을 만들면 아래 한 줄(sequenceEngine('sequential') → sequenceEngine('guided'))만 바꾼다.
//   exploded(퍼져서 모이기)   → 기존 Exploded Assembly 장면 엔진 (./exploded-assembly — 그대로, 출력도 같다)
// 순수 · 결정적. 숫자는 ../media-assembly-config (TBD).
import { ASM_CONFIG as C, ASM_DEFAULT_STYLE, ASM_SLUG, type AsmStyle } from '../media-assembly-config';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { buildSequence, emptySequence, orderParts, type AssemblySequence, type SequenceKind } from './assembly-sequence';
import { camOf, clampSeconds, hookScene, revealScene, sweepOf, threeWay, TPL_SCENE_NAMES, type TemplateLength, type ThreeWay } from './assembly-template';
import { explodedAssemblyScenes } from './exploded-assembly';
import type { ModelInfo } from './evaluate';
import { dofClose } from './lens';
import { createAnimationTrack, createScene } from './ops';
import { heroEndView, withSequence } from './scene-sequence';
import { type MediaAspect, type ProjectSnapshot, type Scene } from './schema';

export const ASM_SCENE_NAMES = TPL_SCENE_NAMES;
export type AssemblyBuild = { fps: number; aspect: MediaAspect; modelId: string; model: ModelInfo | null; frontYawDeg?: number | null; seed: number; length?: TemplateLength; style?: AsmStyle };
export type AssemblyLengths = ThreeWay & { naturalAssemblyS: number };
export type AssemblyResult = {
  scenes: Scene[]; lengths: AssemblyLengths;
  /** 조립 구간의 시퀀스 (모델이 없으면 빈 시퀀스) — 템플릿이 "실제 순서가 아니에요" 알림(visual-only-assembly)을 낼지 본다 */
  sequence: AssemblySequence;
};
/** 스타일 하나의 조립 엔진: 같은 입력 → 같은 장면들 (순수 · 결정적) */
export type AssemblyEngine = (o: AssemblyBuild) => AssemblyResult;

// ── guided (지금: 기존 순차 모듈 연결 — 구조는 Exploded Assembly와 같다: Hook · 조립 · Reveal)
/** 조립 구간의 자연 길이 (초): base + 묶음 수 × perGroup, [min, max]. fullBuild면 모든 부품이 따로 나올 만큼 늘린다 */
export function naturalAssemblySeconds(model: ModelInfo | null, fullBuild = false): number {
  const A = C.auto;
  if (!model || !model.instances.length) return A.assemblyBase + A.perGroup * 3;
  const o = orderParts(model);
  const groups = Math.min(o.units.length, A.groupMax);
  const auto = clampSeconds(A.assemblyBase + A.perGroup * groups, A.assemblyMin, A.assemblyMax);
  if (!fullBuild) return auto;
  const parts = o.units.reduce((n, u) => n + u.length, 0);
  return Math.max(auto, (parts * C.fullBuild.minPartSeconds) / C.fullBuild.usableFrac);
}
export function assemblyLengths(o: { fps: number; model: ModelInfo | null; length?: TemplateLength }): AssemblyLengths {
  const nat = naturalAssemblySeconds(o.model, o.length?.fullBuild === true);
  const w = threeWay({ fps: o.fps, cfg: { hookS: C.seconds.hook, revealS: C.seconds.reveal, targetFloor: C.targetFloor }, naturalAssemblyS: nat, ...(o.length ? { length: o.length } : {}) });
  return { ...w, naturalAssemblyS: nat };
}

/** 시퀀스 모듈 하나를 조립 구간에 쓰는 엔진. S1: sequenceEngine('guided') */
export const sequenceEngine = (kind: SequenceKind): AssemblyEngine => (o) => {
  const { fps } = o; const full = o.length?.fullBuild === true;
  const lengths = assemblyLengths({ fps, model: o.model, ...(o.length ? { length: o.length } : {}) });
  const end = heroEndView(o.frontYawDeg);
  const env = { environment: { background: ATPL_CONFIG.background, lighting: { ...ATPL_CONFIG.lighting } }, fov: ATPL_CONFIG.fov };
  const hook = hookScene({ id: 'scene-1', order: 0, startFrame: 0, frames: lengths.hookFrames, modelId: o.modelId, model: o.model, aspect: o.aspect, frontYawDeg: o.frontYawDeg ?? null, env, hook: C.hook, sweep: C.lightSweep.assembly, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  const startA = lengths.hookFrames;
  const seq = o.model ? buildSequence(kind, { model: o.model, fps, frames: lengths.assemblyFrames, seed: o.seed, idPrefix: 'scene-2-anim', endView: end, ...(full ? { fullBuild: true } : {}), ...(lengths.compact ? { compact: true } : {}) }) : null;
  const sequence = seq ?? emptySequence();
  let assembly = createScene({ id: 'scene-2', name: TPL_SCENE_NAMES.assembly, order: 1, startFrame: startA, durationFrames: lengths.assemblyFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: env.environment,
    cameraTrack: camOf(env.fov, 'orbit', { fill: C.camera.fill, elevationDeg: C.camera.elevationDeg, turnDeg: C.camera.turnDeg }), lightKeys: sweepOf(lengths.assemblyFrames, C.lightSweep.assembly, C.lightSweep.warmth), lens: dofClose('target', { aperture: ATPL_CONFIG.lens.aperture }) });
  if (sequence.tracks.length) assembly = withSequence(assembly, sequence, { kind, endView: end });
  // 모델 정보가 없으면 부품 전체를 한 트랙으로 (Exploded Assembly · Dynamic Assembly와 같다)
  else assembly = { ...assembly, animationTracks: [createAnimationTrack({ id: 'scene-2-anim-1', kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceFit: C.fallbackFlight.distanceFit, easing: 'ease-out', seed: o.seed, targetIds: [], startFrame: 0, durationFrames: Math.max(1, Math.round(lengths.assemblyFrames * 0.85)) })] };
  const reveal = revealScene({ id: 'scene-3', order: 2, startFrame: startA + lengths.assemblyFrames, frames: lengths.revealFrames, modelId: o.modelId, env, reveal: { ...C.reveal }, sweep: C.lightSweep.reveal, warmth: C.lightSweep.warmth, aperture: ATPL_CONFIG.lens.aperture });
  return { scenes: [hook, assembly, reveal], lengths, sequence };
};

/** exploded: 기존 Exploded Assembly 엔진 그대로 (분해 거리 · 분해로 끝내기는 이 템플릿에서 내놓지 않는다 — 기본값) */
const explodedEngine: AssemblyEngine = (o) => {
  const r = explodedAssemblyScenes({ fps: o.fps, aspect: o.aspect, modelId: o.modelId, model: o.model, frontYawDeg: o.frontYawDeg ?? null, seed: o.seed, ...(o.length ? { length: o.length } : {}) });
  return { scenes: r.scenes, lengths: r.lengths, sequence: r.sequence };
};

/**
 * 스타일 → 조립 엔진 (한 곳). 새 스타일은 ASM_STYLES(../media-assembly-config)에 값을 더하고 여기에 한 줄.
 * S1(사람 조립 규칙): guided의 엔진을 sequenceEngine('guided')로 바꾼다 (SEQUENCE_MODULES에 guided 모듈을 등록한 뒤)
 */
export const ASSEMBLY_STYLE_ENGINES: Readonly<Record<AsmStyle, AssemblyEngine>> = {
  guided: sequenceEngine('sequential'),
  exploded: explodedEngine,
};

/** 조립 템플릿의 장면들 (모르는 스타일은 기본). 글자는 templates.ts가 마지막 장면(엔딩 카드)에만 얹는다 */
export function buildAssemblyScenes(o: AssemblyBuild): AssemblyResult & { style: AsmStyle } {
  const style = o.style && Object.hasOwn(ASSEMBLY_STYLE_ENGINES, o.style) ? o.style : ASM_DEFAULT_STYLE;
  return { ...ASSEMBLY_STYLE_ENGINES[style](o), style };
}

/** Make it yours에 조립 스타일 묶음을 보일지: **저장된** 템플릿이 이 템플릿이고 모델 장면이 있을 때만 (hasExaSection과 같은 규칙) */
export const hasAsmSection = (s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): boolean => s.templateSlug === ASM_SLUG && s.scenes.some((x) => x.kind === 'model');
/** 이 스냅샷에 단계(STEP)가 없어서 구조 순서로 쌓는지: 모델의 서로 다른 step 값이 2개 미만 (편집기에만 한 줄 알린다 — 영상에는 넣지 않는다) */
export const hasNoSteps = (model: ModelInfo | null | undefined): boolean => !!model && model.instances.length > 0 && orderParts(model).source !== 'build-step';
