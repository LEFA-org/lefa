// Cinematic Assembly (slug cinematic-assembly): 부품이 하나씩 나타나 결합하는 조립 광고. 장면 셋 — Hook(완성 모델의 특징 부분 매크로) · Assembly(조립 시퀀스, 카메라가 조립 위치를 따라간다) · Reveal(물러나며 완성 모델 3/4 공개 · 엔딩 카드).
// 순수 — 서버(처음 모습)와 웹(카드 · 템플릿 바꾸기)이 같이 쓴다. 조립 시퀀스는 ./assembly-sequence/sequential (다른 시퀀스를 끼울 수 있는 독립 모듈), 숫자는 ../media-cinematic-assembly-config (TBD).
// 장면 안의 구도는 options.shots(camera-shots)로 그때그때 만든다 — 화면 비율을 바꿔도 맞춤이 따라가고, 사람이 카메라 키프레임을 만들면 키프레임이 이긴다 (예전 카메라 편집 경로 그대로).
import { CAS_CONFIG as C, CAS_SLUG, type CasCameraLevel, type CasSpotlightLevel } from '../media-cinematic-assembly-config';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../media-direction-config';
import { sequentialPlan, orderParts, type AssemblySequence } from './assembly-sequence/sequential';
import { cinematicSpots } from './cinematic';
import { focusOptions } from './director';
import type { ModelInfo } from './evaluate';
import { lightSweep } from './light-keys';
import { createAnimationTrack, createScene } from './ops';
import { DEFAULT_CAMERA_OPTIONS, SCENE_LIMITS, type ProjectSnapshot, minSceneFrames, secondsToFrames, type CameraPresetOptions, type FocusKey, type MediaAspect, type Scene } from './schema';
import { dofClose } from './lens';

/** 장면 이름 (영어 = 번역 키) */
export const CAS_SCENE_NAMES = { hook: 'Hook', assembly: 'Assembly', reveal: 'Reveal' } as const;
/** 길이 선택 (templates.ts TemplateBuildOptions.length와 같은 모양 — length-auto가 정의한 것) */
export type CasLength = { mode: 'auto' | 'target'; seconds?: number; fullBuild?: boolean };

export type CasLengths = { totalFrames: number; hookFrames: number; assemblyFrames: number; revealFrames: number; /** 자연스러운 길이보다 줄여 맞추는 중 (그룹 · 따로 나오는 부품 · 구도 수를 줄인다) */ compact: boolean; /** 조립 구간의 자연 길이(초) — auto가 쓰는 값 */ naturalAssemblyS: number };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** 조립 구간의 자연 길이 (초): base + 그룹 수 × perGroup (자동). 그룹 수는 조립 단위 수(순서가 정한다)와 상한 중 작은 쪽 */
export function naturalAssemblySeconds(model: ModelInfo | null, fullBuild = false): number {
  const A = C.auto;
  if (!model || !model.instances.length) return A.assemblyBase + A.perGroup * 3;
  const o = orderParts(model);
  const groups = Math.min(o.units.length, o.source === 'spatial' ? C.groups.spatialMax : C.groups.max);
  const auto = clamp(A.assemblyBase + A.perGroup * groups, A.assemblyMin, A.assemblyMax);
  if (!fullBuild) return auto;
  const parts = o.units.reduce((n, u) => n + u.length, 0);
  return Math.max(auto, (parts * C.beats.fullBuildMinPartSeconds) / 0.85);
}

/**
 * 세 구간의 길이 (프레임, 합 = totalFrames 정확히). auto = 모델이 정한 자연 길이 · target = 사람이 정한 초 (합이 그 초 ±0 프레임) · fullBuild = 모든 부품이 따로 나올 만큼(전체 상한까지).
 * 목표가 자연 길이보다 짧으면 Hook · Reveal은 같은 비율로 줄고(아래 끝 targetFloor · 장면 최소 길이) 나머지가 조립이 가져간다 — 단순 배속이 아니라 시퀀스가 compact로 그룹 · 구도 · 개별 부품을 줄인다
 */
/** Make it yours에 Cinematic Assembly 묶음(하이라이트 세기 · 카메라 거리)을 보일지: **저장된** 템플릿이 이 템플릿이고 모델 장면이 있을 때만. 옛 slug(instructions-promo)는 별칭으로 열리지만 저장된 장면은 그 템플릿의 것이 아니라서, 눌러도 장면을 통째로 다시 만들지 않게 묶음을 보이지 않는다 (옮기는 길은 템플릿 전환: 확인 · Undo) */
export const hasCasSection = (s: Pick<ProjectSnapshot, 'templateSlug' | 'scenes'>): boolean => s.templateSlug === CAS_SLUG && s.scenes.some((x) => x.kind === 'model');

export function casLengths(o: { fps: number; model: ModelInfo | null; length?: CasLength }): CasLengths {
  const { fps } = o; const L = o.length; const full = L?.fullBuild === true;
  const nat = naturalAssemblySeconds(o.model, full);
  const hookS = C.seconds.hook, revealS = Math.max(C.seconds.reveal, ENDING_CONFIG.targetSeconds);
  const maxS = SCENE_LIMITS.maxTotalSeconds, minS = SCENE_LIMITS.minTotalSeconds;
  const naturalTotal = hookS + nat + revealS;
  const target = L?.mode === 'target' && typeof L.seconds === 'number' && Number.isFinite(L.seconds);
  const totalS = clamp(target ? L!.seconds! : naturalTotal, minS, maxS);
  const totalFrames = secondsToFrames(totalS, fps);
  const minF = Math.min(minSceneFrames(fps), Math.floor(totalFrames / 3));
  const scale = Math.min(1, totalS / naturalTotal);
  let hook = Math.max(minF, secondsToFrames(hookS * scale, fps), Math.round(C.targetFloor.hookShare * totalFrames));
  let reveal = Math.max(minF, secondsToFrames(revealS * scale, fps), Math.round(C.targetFloor.revealShare * totalFrames));
  if (target && totalS > naturalTotal) { // 목표가 더 길면 Hook · Reveal도 조금 늘어난다 (조립 구간이 모든 걸 가져가지 않게 — 늘어난 몫의 15%씩)
    const extra = totalFrames - secondsToFrames(naturalTotal, fps); hook += Math.round(extra * 0.1); reveal += Math.round(extra * 0.15);
  }
  let assembly = totalFrames - hook - reveal;
  if (assembly < minF) { assembly = minF; const over = hook + reveal + assembly - totalFrames; hook = Math.max(1, hook - Math.ceil(over / 2)); reveal = Math.max(1, totalFrames - assembly - hook); }
  return { totalFrames, hookFrames: hook, assemblyFrames: assembly, revealFrames: reveal, compact: target && assembly / fps < nat * 0.85, naturalAssemblyS: nat };
}

export type CinematicAssemblyBuild = {
  fps: number; aspect: MediaAspect; modelId: string; model: ModelInfo | null; frontYawDeg?: number | null; seed: number;
  length?: CasLength;
  /** 하이라이트 세기 · 카메라 거리 (direction.motion — 사람이 고른 값. 없으면 기본) */
  spotlight?: CasSpotlightLevel; camera?: CasCameraLevel;
};
export type CinematicAssemblyResult = { scenes: Scene[]; sequence: AssemblySequence; lengths: CasLengths };

/** 장면들 (첫 장면 시작 0, 마지막 장면 끝 = totalFrames). 글자는 templates.ts가 마지막 장면(엔딩 카드)에만 얹는다 */
export function cinematicAssemblyScenes(o: CinematicAssemblyBuild): CinematicAssemblyResult {
  const { fps } = o; const lengths = casLengths({ fps, model: o.model, ...(o.length ? { length: o.length } : {}) });
  const heroYaw = (o.frontYawDeg ?? 0) + DIRECTION_CONFIG.heroOffsetDeg;
  const environment: Scene['environment'] = { background: C.background, lighting: { ...C.lighting } };
  const cam = (preset: NonNullable<Scene['cameraTrack']['preset']>, c: Partial<CameraPresetOptions>): Scene['cameraTrack'] => ({ preset, options: { ...DEFAULT_CAMERA_OPTIONS, fov: C.fov, fill: DIRECTION_CONFIG.fill.target, ...c }, keyframes: [] });
  const closeBoost = o.camera === 'close' ? C.camera.closeFillBoost : 1;
  const sweep = (frames: number, [from, to]: [number, number]) => lightSweep(frames, { fromDeg: from, toDeg: to, intensity: C.lighting.intensity, warmth: C.lightSweep.warmth, easing: 'ease-in-out' });

  // ── Hook: 완성 모델의 특징 부분에 바싹 (모델 정보가 없거나 후보가 없으면 전체 모델에 다가가는 dolly)
  const spot = cinematicSpots(o.model, 1)[0];
  const hookCam = spot && o.model
    ? { preset: 'focus' as const, options: { ...focusOptions({ bounds: o.model.bounds }, spot, { camera: { motion: 'focus', yaw: 'spot', yawDeltaDeg: C.hook.turnDeg, push: C.hook.push, elevationDeg: C.hook.elevationDeg } }, o.aspect, lengths.hookFrames, o.frontYawDeg ?? null), fov: C.fov, fill: Math.min(0.95, C.hook.fill * closeBoost) }, keyframes: [] }
    : cam('dolly', { fill: C.hook.fill, push: C.hook.push * 2, elevationDeg: C.hook.elevationDeg, easing: 'ease-out' });
  const hook = createScene({ id: 'scene-1', name: CAS_SCENE_NAMES.hook, order: 0, startFrame: 0, durationFrames: lengths.hookFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment,
    cameraTrack: hookCam, lightKeys: sweep(lengths.hookFrames, C.lightSweep.assembly), lens: dofClose('target', { aperture: C.lens.aperture }) });

  // ── Assembly: 조립 시퀀스 (모델 정보가 없으면 부품 전체를 한 트랙으로 — 카메라는 프리셋)
  const startA = lengths.hookFrames;
  const seq = o.model
    ? sequentialPlan({ model: o.model, fps, frames: lengths.assemblyFrames, seed: o.seed, idPrefix: 'scene-2-anim', fullBuild: o.length?.fullBuild === true, compact: lengths.compact, ...(o.spotlight ? { spotlight: o.spotlight } : {}), closeCamera: o.camera === 'close',
      endView: { yawDeg: heroYaw, elevationDeg: C.reveal.elevationFrom, fill: C.reveal.pullFill } })
    : null;
  const sequence: AssemblySequence = seq ?? { tracks: [], shots: [], groups: [], beats: [], source: 'spatial', compositions: 0, featureCount: 0, individualParts: 0, lastArrival: 0, parts: 0 };
  const tracks = sequence.tracks.length ? sequence.tracks : [createAnimationTrack({ id: 'scene-2-anim-1', kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceFit: C.flight.burst.distanceFit, easing: 'ease-out', curve: C.flight.burst.curve, seed: o.seed, targetIds: [], startFrame: 0, durationFrames: Math.max(1, Math.round(lengths.assemblyFrames * 0.85)) })];
  const focus: FocusKey[] = [];
  if (sequence.shots.length) {
    const step = Math.max(1, Math.ceil(sequence.shots.length / 12));
    sequence.shots.forEach((s, i) => { if (i % step === 0 && (!focus.length || s.frame > focus[focus.length - 1]!.frame)) focus.push({ frame: s.frame, at: [0, 1, 2].map((k) => (s.box.min[k]! + s.box.max[k]!) / 2) as [number, number, number], easing: 'ease-in-out' }); });
  }
  const assemblyCam = sequence.shots.length
    ? cam('orbit', { fill: C.camera.fill.wide, elevationDeg: C.camera.elevationDeg.wide, shots: sequence.shots })
    : cam('orbit', { fill: C.camera.fill.wide, elevationDeg: C.camera.elevationDeg.wide, turnDeg: 40 });
  const assembly = createScene({ id: 'scene-2', name: CAS_SCENE_NAMES.assembly, order: 1, startFrame: startA, durationFrames: lengths.assemblyFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment,
    cameraTrack: assemblyCam, animationTracks: tracks, lightKeys: sweep(lengths.assemblyFrames, C.lightSweep.assembly), lens: focus.length ? { dof: { aperture: C.lens.aperture, focus } } : dofClose('target', { aperture: C.lens.aperture }) });

  // ── Reveal: 물러나며 영웅 3/4로 (조립의 마지막 구도가 같은 방위 · 높이에서 끝난다)
  const reveal = createScene({ id: 'scene-3', name: CAS_SCENE_NAMES.reveal, order: 2, startFrame: startA + lengths.assemblyFrames, durationFrames: lengths.revealFrames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment,
    cameraTrack: cam('orbit', { fill: C.reveal.fill, elevationDeg: C.reveal.elevationFrom, turnDeg: C.reveal.turnDeg, yawOffsetDeg: 0, easing: 'ease-out' }), lightKeys: sweep(lengths.revealFrames, C.lightSweep.reveal), lens: dofClose('target', { aperture: C.lens.aperture * 0.5 }) });
  return { scenes: [hook, assembly, reveal], sequence, lengths };
}
