// Dynamic Assembly (slug dynamic-assembly): 한 영상에서 장면마다 다른 조립 시퀀스를 쓰는 조합. 장면 — Hook · 조립 구간 둘~셋(처음 · 가운데 · 마지막 큰 부품) · Reveal.
// 어떤 시퀀스를 쓸지는 모델의 모습(서브모델 · 조립 단계 · 층 · 부품 수)과 "지금 레지스트리에 있는 종류"로 자동으로 정한다 — 규칙은 ../media-dynamic-assembly-config의 데이터뿐이고, 새 시퀀스 모듈이 등록되면 prefer의 앞쪽부터 자동으로 쓰인다.
// 장면 사이 상태 이어받기: 앞 장면에서 놓인 부품은 아무 트랙 없이 제자리에 남고, 뒤 장면에서 놓일 부품은 unplaced 트랙이 가려 둔다 (그 장면에서는 보이지 않는다). 각 구간은 부품 범위(targetIds)를 가진 scoped 장면이라 편집기가 한 장면의 시퀀스만 바꿀 수 있다.
// 순수 · 결정적 (모델 · 길이 · seed가 같으면 같은 장면).
import { CAS_CONFIG } from '../media-cinematic-assembly-config';
import { DYA_CONFIG as C, type DynamicShape, type DynamicSlot, type DynamicWhen } from '../media-dynamic-assembly-config';
import { buildSequence, isSequenceKind, orderParts, type AssemblySequence } from './assembly-sequence';
import { split, type Part } from './assembly-sequence/sequential';
import { clampSeconds, hookScene, revealScene, threeWay, camOf, sweepOf, type TemplateLength } from './assembly-template';
import type { ModelInfo } from './evaluate';
import { dofClose } from './lens';
import { createAnimationTrack, createScene } from './ops';
import { heroEndView, withSequence } from './scene-sequence';
import { type MediaAspect, type ProjectSnapshot, type Scene } from './schema';

/** 모델의 모습 (선택 규칙이 읽는 것): 부품 수 · 서브모델 수 · 조립 단계 수(서로 다른 step 값) · 층 수(아래 면 높이를 정렬한 뭉치) */
export function modelShape(model: ModelInfo | null): DynamicShape {
  if (!model || !model.instances.length) return { parts: 0, submodels: 0, steps: 0, hasSteps: false, layers: 0 };
  const steps = new Set<number>(); const subs = new Set<number>(); const ys = new Set<number>();
  for (const i of model.instances) {
    if (typeof i.step === 'number') steps.add(i.step);
    if (typeof i.submodel === 'number') subs.add(i.submodel);
    if (i.transform && i.transform.length >= 15) ys.add(Math.round(i.transform[13]! / 3.2));
  }
  return { parts: model.instances.length, submodels: subs.size, steps: steps.size, hasSteps: steps.size >= 2, layers: ys.size };
}
const meets = (w: DynamicWhen | undefined, s: DynamicShape): boolean => !w
  || ((w.minParts === undefined || s.parts >= w.minParts) && (w.minSubmodels === undefined || s.submodels >= w.minSubmodels) && (w.maxSubmodels === undefined || s.submodels <= w.maxSubmodels)
    && (w.hasSteps === undefined || s.hasSteps === w.hasSteps) && (w.minSteps === undefined || s.steps >= w.minSteps) && (w.minLayers === undefined || s.layers >= w.minLayers));

export type DynamicPick = { slot: DynamicSlot['id']; kind: string };
/**
 * 구간마다 시퀀스 종류를 고른다: prefer를 앞에서부터 보고 (조건이 맞고 레지스트리에 있는) 첫 종류, 없으면 fallback(레지스트리에 없으면 sequential). has = 레지스트리 조회 (테스트가 없는 종류를 흉내 낼 수 있다).
 * 구간 수는 조립할 부품 수와 시간이 정한다 (activeSlots) — 여기서는 주어진 구간들만 고른다
 */
export function pickSequences(shape: DynamicShape, slots: readonly DynamicSlot[] = C.slots, has: (k: string) => boolean = isSequenceKind): DynamicPick[] {
  return slots.map((sl) => {
    const hit = sl.prefer.find((p) => meets(p.when, shape) && has(p.kind));
    return { slot: sl.id, kind: hit ? hit.kind : has(sl.fallback) ? sl.fallback : 'sequential' };
  });
}
/** 쓸 구간들 (config 순서): 부품이 적으면 dropOrder대로 뺀다. maxByTime = 시간으로 쓸 수 있는 구간 수 상한 */
export function activeSlots(parts: number, maxByTime = Infinity): DynamicSlot[] {
  let slots: DynamicSlot[] = [...C.slots];
  const drop = [...C.dropOrder];
  while (slots.length > 1 && (parts < slots.length * C.minPartsPerSlot || slots.length > maxByTime)) { const id = drop.shift(); if (!id) break; slots = slots.filter((s) => s.id !== id); }
  return slots;
}

/** 조립 구간의 자연 길이 (초): base + 구간 수 × perSlot, [min, max]. fullBuild면 모든 부품이 따로 나올 만큼 늘린다 */
export function naturalDynamicSeconds(model: ModelInfo | null, fullBuild = false): number {
  const A = C.auto; const shape = modelShape(model); const k = activeSlots(shape.parts).length;
  const auto = clampSeconds(A.assemblyBase + A.perSlot * k, A.assemblyMin, A.assemblyMax);
  return fullBuild && shape.parts ? Math.max(auto, (shape.parts * C.fullBuild.minPartSeconds) / 0.85) : auto;
}
export type DynamicLengths = ReturnType<typeof threeWay> & { naturalAssemblyS: number };
export function dynamicLengths(o: { fps: number; model: ModelInfo | null; length?: TemplateLength }): DynamicLengths {
  const nat = naturalDynamicSeconds(o.model, o.length?.fullBuild === true);
  return { ...threeWay({ fps: o.fps, cfg: { hookS: C.seconds.hook, revealS: C.seconds.reveal, targetFloor: C.targetFloor }, naturalAssemblyS: nat, ...(o.length ? { length: o.length } : {}) }), naturalAssemblyS: nat };
}

/** 조립 순서의 단위들을 구간으로 나눈다: 마지막 구간(finale)은 순서의 끝 몇 개 부품, 나머지는 share 비율로 (단위는 쪼개지 않는다). 부품이 적어 구간이 하나면 전부 */
export function splitSegments(units: readonly Part[][], slots: readonly DynamicSlot[]): Part[][][] {
  const total = units.reduce((n, u) => n + u.length, 0);
  if (slots.length === 1 || units.length < slots.length) return [units.map((u) => u)];
  const last = slots[slots.length - 1]!.id === 'finale';
  let rest = units.map((u) => u); const out: Part[][][] = [];
  if (last) {
    const want = Math.max(C.finale.min, Math.min(C.finale.max, Math.round(total * C.finale.share))); const take: Part[][] = []; let n = 0;
    while (rest.length > slots.length - 1 && (!take.length || n < want)) { const u = rest.pop()!; take.unshift(u); n += u.length; }
    out.push(take);
  }
  const head = slots.slice(0, last ? -1 : undefined); const restTotal = rest.reduce((n, u) => n + u.length, 0); const wsum = head.reduce((n, s) => n + s.share, 0);
  const segs: Part[][][] = []; let at = 0; let acc = 0;
  head.forEach((sl, i) => {
    const goal = i === head.length - 1 ? Infinity : (restTotal * head.slice(0, i + 1).reduce((n, s) => n + s.share, 0)) / wsum; const seg: Part[][] = [];
    while (at < rest.length && (rest.length - at > head.length - 1 - i) && (!seg.length || acc + rest[at]!.length / 2 <= goal || i === head.length - 1)) { seg.push(rest[at]!); acc += rest[at]!.length; at++; }
    segs.push(seg);
  });
  return last ? [...segs, out[0]!] : segs;
}

export const DYA_SCENE_NAMES = { opening: 'Opening build', middle: 'Middle build', finale: 'Final part' } as const;
export type DynamicAssemblyBuild = { fps: number; aspect: MediaAspect; modelId: string; model: ModelInfo | null; frontYawDeg?: number | null; seed: number; length?: TemplateLength };
export type DynamicSegment = { slot: DynamicSlot['id']; kind: string; parts: number; sceneId: string };
export type DynamicAssemblyResult = { scenes: Scene[]; segments: DynamicSegment[]; lengths: DynamicLengths; sequences: AssemblySequence[]; shape: DynamicShape; compact: boolean };
/** Make it yours 묶음이 필요한지는 없다 — Dynamic은 모델이 구성을 정한다 (장면마다 시퀀스는 장면 속성에서 고른다) */
export const hasDyaTemplate = (s: Pick<ProjectSnapshot, 'templateSlug'>): boolean => s.templateSlug === 'dynamic-assembly';

export function dynamicAssemblyScenes(o: DynamicAssemblyBuild): DynamicAssemblyResult {
  const { fps } = o; const full = o.length?.fullBuild === true; const shape = modelShape(o.model);
  const lengths = dynamicLengths({ fps, model: o.model, ...(o.length ? { length: o.length } : {}) });
  const env = { environment: { background: CAS_CONFIG.background, lighting: { ...CAS_CONFIG.lighting } }, fov: CAS_CONFIG.fov };
  const hero = heroEndView(o.frontYawDeg);
  // 구간 수: 부품 수 · 시간(구간마다 minSeconds)으로 정한다
  const asmS = lengths.assemblyFrames / fps;
  let slots = activeSlots(shape.parts); while (slots.length > 1 && slots.reduce((n, s) => n + s.minSeconds, 0) > asmS) slots = activeSlots(shape.parts, slots.length - 1);
  const hook = hookScene({ id: 'scene-1', order: 0, startFrame: 0, frames: lengths.hookFrames, modelId: o.modelId, model: o.model, aspect: o.aspect, frontYawDeg: o.frontYawDeg ?? null, env, hook: C.hook, sweep: C.lightSweep.assembly, warmth: C.lightSweep.warmth, aperture: CAS_CONFIG.lens.aperture });
  const scenes: Scene[] = [hook]; const segments: DynamicSegment[] = []; const sequences: AssemblySequence[] = [];
  let at = lengths.hookFrames;
  const model = o.model;
  if (!model || !shape.parts) {
    // 모델 정보가 없으면 부품 전체를 한 트랙으로 (Cinematic Assembly와 같다)
    const s = createScene({ id: 'scene-2', name: 'Assembly', order: 1, startFrame: at, durationFrames: lengths.assemblyFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: env.environment,
      cameraTrack: camOf(env.fov, 'orbit', { fill: C.camera.fill, elevationDeg: CAS_CONFIG.camera.elevationDeg.wide, turnDeg: 40 }), lightKeys: sweepOf(lengths.assemblyFrames, C.lightSweep.assembly, C.lightSweep.warmth), lens: dofClose('target', { aperture: CAS_CONFIG.lens.aperture }),
      animationTracks: [createAnimationTrack({ id: 'scene-2-anim-1', kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceFit: 0.16, easing: 'ease-out', seed: o.seed, targetIds: [], startFrame: 0, durationFrames: Math.max(1, Math.round(lengths.assemblyFrames * 0.85)) })] });
    scenes.push(s); at += lengths.assemblyFrames;
  } else {
    const ordered = orderParts(model); const segs = splitSegments(ordered.units, slots); if (segs.length < slots.length) slots = segs.length === 1 ? [slots[slots.length - 1]!] : slots.slice(0, segs.length);
    const picks = pickSequences(shape, slots);
    const k = segs.length; const weights = segs.map((s, i) => Math.max(1, s.reduce((n, u) => n + u.length, 0)) ** 0.55 * slots[i]!.share);
    const lens = split(lengths.assemblyFrames, weights, Math.max(minF(fps), Math.min(...slots.map((s) => Math.round(s.minSeconds * fps)), Math.floor(lengths.assemblyFrames / k))));
    const idsOf = (seg: Part[][]) => seg.flatMap((u) => u.map((p) => p.inst.id));
    const after: string[][] = segs.map((_, i) => segs.slice(i + 1).flatMap(idsOf));
    segs.forEach((seg, i) => {
      const sl = slots[i]!; const kind = k === 1 ? picks[0]!.kind : picks[i]!.kind; const ids = idsOf(seg); const sceneId = `scene-${i + 2}`; const dur = lens[i]!;
      const settings = k === 1 ? {} : { ...(sl.settings ?? {}) };
      const yaw = hero.yawDeg + (k - 1 - i) * C.camera.yawStepDeg * (i % 2 ? 1 : -1); const endView = { yawDeg: yaw, elevationDeg: hero.elevationDeg, fill: i === k - 1 ? hero.fill : C.camera.fill };
      const seq = buildSequence(kind as never, { model, fps, frames: dur, seed: o.seed, idPrefix: `${sceneId}-anim`, endView, ...(full ? { fullBuild: true } : {}), ...(lengths.compact ? { compact: true } : {}), ...(Object.keys(settings).length ? { settings } : {}), ...(k > 1 ? { targetIds: ids } : {}) });
      sequences.push(seq);
      const hidden = after[i]!.length ? [createAnimationTrack({ id: `${sceneId}-wait`, kind: 'assemble', name: 'Not placed yet', order: 'build-step', unit: 'part', direction: 'above', easing: 'ease-out', seed: o.seed, targetIds: after[i]!, startFrame: 0, durationFrames: 1, unplaced: true })] : [];
      let sc = createScene({ id: sceneId, name: k === 1 ? 'Assembly' : DYA_SCENE_NAMES[sl.id], order: i + 1, startFrame: at, durationFrames: dur, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: env.environment,
        cameraTrack: camOf(env.fov, 'orbit', { fill: C.camera.fill, elevationDeg: CAS_CONFIG.camera.elevationDeg.wide, turnDeg: 40 }), lightKeys: sweepOf(dur, C.lightSweep.assembly, C.lightSweep.warmth), lens: dofClose('target', { aperture: CAS_CONFIG.lens.aperture }), animationTracks: hidden });
      if (seq.tracks.length) sc = withSequence(sc, seq, { kind, ...(Object.keys(settings).length ? { settings } : {}), ...(k > 1 ? { scoped: true as const } : {}), endView });
      scenes.push(sc); segments.push({ slot: sl.id, kind, parts: ids.length, sceneId }); at += dur;
    });
  }
  scenes.push(revealScene({ id: `scene-${scenes.length + 1}`, order: scenes.length, startFrame: at, frames: lengths.revealFrames, modelId: o.modelId, env, reveal: C.reveal, sweep: C.lightSweep.reveal, warmth: C.lightSweep.warmth, aperture: CAS_CONFIG.lens.aperture }));
  return { scenes, segments, lengths, sequences, shape, compact: lengths.compact };
}
const minF = (fps: number) => Math.max(1, Math.round(0.5 * fps));
