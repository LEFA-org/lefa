// 조립 템플릿 공용 부품 (Exploded Assembly · Dynamic Assembly): 길이 나누기 · Hook · Reveal 장면. 템플릿마다 설정(config)을 넘기고, 이 파일은 숫자를 들고 있지 않다.
// 순수 · 결정적. 조립 구간 자체는 각 템플릿이 조립 시퀀스 모듈(buildSequence)로 만든다.
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../media-direction-config';
import { cinematicSpots } from './cinematic';
import { focusOptions } from './director';
import type { ModelInfo } from './evaluate';
import { dofClose } from './lens';
import { lightSweep } from './light-keys';
import { createScene } from './ops';
import { DEFAULT_CAMERA_OPTIONS, SCENE_LIMITS, type CameraShot, minSceneFrames, secondsToFrames, type CameraPresetOptions, type MediaAspect, type Scene } from './schema';

export type TemplateLength = { mode: 'auto' | 'target'; seconds?: number; fullBuild?: boolean };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export type SplitConfig = { hookS: number; revealS: number; targetFloor: { hookShare: number; revealShare: number } };
export type ThreeWay = { totalFrames: number; hookFrames: number; assemblyFrames: number; revealFrames: number; /** 자연 길이보다 줄여 맞추는 중 */ compact: boolean };
/**
 * 전체 길이를 Hook · 조립 · Reveal 세 구간으로 (프레임, 합 = totalFrames 정확히). auto = 자연 길이(naturalAssemblyS가 정한다) · target = 사람이 정한 초 ±0프레임 · fullBuild는 naturalAssemblyS가 이미 반영한다.
 * 목표가 자연 길이보다 짧으면 Hook · Reveal은 같은 비율로 줄고(targetFloor · 장면 최소 길이) 나머지가 조립이 가져간다
 */
export function threeWay(o: { fps: number; cfg: SplitConfig; naturalAssemblyS: number; length?: TemplateLength; /** 영상 최대 길이 (초) — 조립 템플릿만 더 길다 (maxTotalSecondsFor). 없으면 SCENE_LIMITS.maxTotalSeconds */ maxSeconds?: number }): ThreeWay {
  const { fps, cfg } = o; const L = o.length; const nat = o.naturalAssemblyS;
  const hookS = cfg.hookS, revealS = Math.max(cfg.revealS, ENDING_CONFIG.targetSeconds);
  const maxS = o.maxSeconds ?? SCENE_LIMITS.maxTotalSeconds, minS = SCENE_LIMITS.minTotalSeconds;
  const naturalTotal = hookS + nat + revealS;
  const target = L?.mode === 'target' && typeof L.seconds === 'number' && Number.isFinite(L.seconds);
  const totalS = clamp(target ? L!.seconds! : naturalTotal, minS, maxS);
  const totalFrames = secondsToFrames(totalS, fps);
  const minF = Math.min(minSceneFrames(fps), Math.floor(totalFrames / 3));
  const scale = Math.min(1, totalS / naturalTotal);
  let hook = Math.max(minF, secondsToFrames(hookS * scale, fps), Math.round(cfg.targetFloor.hookShare * totalFrames));
  let reveal = Math.max(minF, secondsToFrames(revealS * scale, fps), Math.round(cfg.targetFloor.revealShare * totalFrames));
  if (target && totalS > naturalTotal) { const extra = totalFrames - secondsToFrames(naturalTotal, fps); hook += Math.round(extra * 0.1); reveal += Math.round(extra * 0.15); }
  let assembly = totalFrames - hook - reveal;
  if (assembly < minF) { assembly = minF; const over = hook + reveal + assembly - totalFrames; hook = Math.max(1, hook - Math.ceil(over / 2)); reveal = Math.max(1, totalFrames - assembly - hook); }
  return { totalFrames, hookFrames: hook, assemblyFrames: assembly, revealFrames: reveal, compact: target && assembly / fps < nat * 0.85 };
}
export const clampSeconds = clamp;

/** 장면 이름 (영어 = 번역 키) */
export const TPL_SCENE_NAMES = { hook: 'Hook', assembly: 'Assembly', reveal: 'Reveal' } as const;

export type SceneEnv = { environment: Scene['environment']; fov: number };
/** 카메라 프리셋 한 줄 (조립 템플릿 공용 카메라 한 줄) */
export const camOf = (fov: number, preset: NonNullable<Scene['cameraTrack']['preset']>, c: Partial<CameraPresetOptions>): Scene['cameraTrack'] => ({ preset, options: { ...DEFAULT_CAMERA_OPTIONS, fov, fill: DIRECTION_CONFIG.fill.target, ...c }, keyframes: [] });
export const sweepOf = (frames: number, [from, to]: [number, number], warmth: number) => lightSweep(frames, { fromDeg: from, toDeg: to, intensity: ATPL_CONFIG.lighting.intensity, warmth, easing: 'ease-in-out' });

export type HookCfg = { fill: number; push: number; turnDeg: number; elevationDeg: number };
/** Hook: 완성 모델의 특징 부분에 바싹 (모델 정보가 없거나 후보가 없으면 전체 모델에 다가가는 dolly) */
export function hookScene(o: { id: string; order: number; startFrame: number; frames: number; modelId: string; model: ModelInfo | null; aspect: MediaAspect; frontYawDeg?: number | null; env: SceneEnv; hook: HookCfg; sweep: [number, number]; warmth: number; closeBoost?: number; aperture: number }): Scene {
  const spot = cinematicSpots(o.model, 1)[0];
  const cam = spot && o.model
    ? { preset: 'focus' as const, options: { ...focusOptions({ bounds: o.model.bounds }, spot, { camera: { motion: 'focus', yaw: 'spot', yawDeltaDeg: o.hook.turnDeg, push: o.hook.push, elevationDeg: o.hook.elevationDeg } }, o.aspect, o.frames, o.frontYawDeg ?? null), fov: o.env.fov, fill: Math.min(0.95, o.hook.fill * (o.closeBoost ?? 1)) }, keyframes: [] }
    : camOf(o.env.fov, 'dolly', { fill: o.hook.fill, push: o.hook.push * 2, elevationDeg: o.hook.elevationDeg, easing: 'ease-out' });
  return createScene({ id: o.id, name: TPL_SCENE_NAMES.hook, order: o.order, startFrame: o.startFrame, durationFrames: o.frames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: o.env.environment,
    cameraTrack: cam, lightKeys: sweepOf(o.frames, o.sweep, o.warmth), lens: dofClose('target', { aperture: o.aperture }) });
}

export type RevealCfg = { fill: number; elevationFrom: number; turnDeg: number };
/** Reveal: 물러나며 영웅 3/4로 (앞 조립의 마지막 구도가 같은 방위 · 높이에서 끝난다) */
export function revealScene(o: { /** 구도 계획 (카메라가 이 구도들을 잇는다 — 없으면 orbit) */ shots?: CameraShot[]; /** 렌즈 흐림을 쓰지 않는다 */ sharp?: boolean; id: string; order: number; startFrame: number; frames: number; modelId: string; env: SceneEnv; reveal: RevealCfg; sweep: [number, number]; warmth: number; aperture: number }): Scene {
  return createScene({ id: o.id, name: TPL_SCENE_NAMES.reveal, order: o.order, startFrame: o.startFrame, durationFrames: o.frames, kind: 'model', assetRefs: [o.modelId], mediaMotion: null, environment: o.env.environment,
    cameraTrack: camOf(o.env.fov, 'orbit', { fill: o.reveal.fill, elevationDeg: o.reveal.elevationFrom, turnDeg: o.reveal.turnDeg, yawOffsetDeg: 0, easing: 'ease-out', ...(o.shots?.length ? { shots: o.shots } : {}) }), lightKeys: sweepOf(o.frames, o.sweep, o.warmth), ...(o.sharp ? {} : { lens: dofClose('target', { aperture: o.aperture * 0.5 }) }) });
}
