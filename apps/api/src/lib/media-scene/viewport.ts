// 편집기 미리보기의 뷰포트 도구 (D4 MLE01 · ML-007 · ML-016 · R-02): Orbit/Move로 옮긴 카메라 · Fit · 부품 하나 강조를 장면 값으로 바꾸고,
// 미리보기 머리표("Keyframe 2 of 3 · 0:08.5" · "Assemble · 62% placed")와 미리보기 해상도 낮추기를 정한다. 순수 — 편집기는 결과를 update-scene 한 번(되돌리기 한 단계)으로 넣는다
import { LENS_CONFIG } from '../media-lens-config';
import { DEFAULT_BOUNDS, sceneCameraKeys, trackProgress, type FrameState, type ModelState, type SceneFrame } from './evaluate';
import type { LightRig } from './lighting';
import { addAnimation, cameraPoseAt, fitPose, setCameraKeyframe, updateAnimation, type MotionResult } from './motion-edit';
import { partEffectOf } from './part-effects';
import type { AnimationTrack, Bounds, CameraPose, CameraTrack, ProjectSnapshot } from './schema';

export const VIEWPORT_CONFIG = {
  /** 이보다 느리게 그려지면 (재생 중 한 프레임 간격의 가운데 값, ms) 미리보기를 반 해상도로 — 20 fps 아래 */
  slowFrameMs: 50,
  /** 판단에 쓰는 간격 수 (재생 1초 남짓) */
  samples: 24,
  /** 반 해상도: 화면 픽셀의 이만큼으로 그린다 */
  halfScale: 0.5,
} as const;

/**
 * 한 장면 프레임 → 뷰어에 넘길 것 (뷰어 showSceneFrame과 같은 모양): 카메라와 보이는 거리 · 빛 · 부품 상태 · 강조.
 * 편집기 미리보기 · 내보내기가 모두 이것을 거친다 — 둘이 다른 값을 넘길 길이 없다. 3D가 아닌 장면은 null
 */
export type ViewerFrame = {
  camera: CameraPose & { near: number; far: number; /** 바닥에 펼친 자리가 있는 장면에서만: 뷰어의 거리 한도(모델 크기 기준)를 이 프레임에는 걸지 않는다 */ wide?: true };
  lights: LightRig | null;
  instances: ModelState['instances'] | null;
  highlight: ModelState['highlight'];
  /** 렌즈 효과 (S11 — 피사계 심도 · 속도 블러): 이 프레임에 켜질 것이 있을 때만 (없으면 키가 없다 — 예전 모양 그대로). 셰이더에 넘길 값은 설정(media-lens-config)에서 채운다 */
  lens?: ViewerLens;
};
/** 뷰어(packages/viewer lens.ts LensView)에 넘기는 값: 장면이 정한 것(초점 깊이 · 조리개 · 세기 · 앞 자세) + 설정의 크기 · 표본 수. 반경은 짧은 변 비율 */
export type ViewerLens = {
  dof?: { focusDistance: number; aperture: number; maxRadiusFrac: number; inFocusFrac: number; rampFrac: number; taps: number };
  motionBlur?: { strength: number; shutter: number; maxRadiusFrac: number; taps: number; prev: { position: [number, number, number]; target: [number, number, number]; fov: number } };
};
/** CameraState.lens → 뷰어 값. 켜진 것이 없으면 undefined */
export function viewerLensOf(l: NonNullable<SceneFrame['camera']>['lens']): ViewerLens | undefined {
  if (!l || (!l.dof && !l.motionBlur)) return undefined;
  const D = LENS_CONFIG.dof, M = LENS_CONFIG.motionBlur;
  return {
    ...(l.dof ? { dof: { focusDistance: l.dof.focusDistance, aperture: l.dof.aperture, maxRadiusFrac: D.maxRadiusFrac, inFocusFrac: D.inFocusFrac, rampFrac: D.rampFrac, taps: D.taps } } : {}),
    ...(l.motionBlur ? { motionBlur: { strength: l.motionBlur.strength, shutter: M.shutter, maxRadiusFrac: M.maxRadiusFrac, taps: M.taps, prev: { position: [...l.motionBlur.prev.position], target: [...l.motionBlur.prev.target], fov: l.motionBlur.prev.fov } } } : {}),
  };
}
export function sceneFrameView(f: SceneFrame): ViewerFrame | null {
  if (f.kind !== 'model' || !f.camera) return null;
  const c = f.camera; const lens = viewerLensOf(c.lens);
  return {
    camera: { position: [...c.position], target: [...c.target], fov: c.fov, near: c.near, far: c.far, ...(c.wide ? { wide: true as const } : {}) },
    lights: f.lights, instances: f.model?.instances ?? null, highlight: f.model?.highlight ?? null,
    ...(lens ? { lens } : {}),
  };
}

/** 손으로 옮긴 카메라 (Orbit · Move · 휠): 재생 헤드에 그 자세의 키프레임 (프리셋 경로면 그 자리에서 굳힌다) */
export function viewportCameraEdit(snapshot: ProjectSnapshot, sceneId: string, localFrame: number, pose: CameraPose, bounds: Bounds | null): MotionResult<CameraTrack> {
  const ok = (v: number[]) => v.length === 3 && v.every((n) => Number.isFinite(n));
  if (!ok(pose.position) || !ok(pose.target)) return { ok: false, reason: 'out-of-range' };
  const round = (v: number[]) => v.map((n) => Math.round(n * 1000) / 1000) as CameraPose['position'];
  return setCameraKeyframe(snapshot, sceneId, localFrame, { pose: { position: round(pose.position), target: round(pose.target), fov: pose.fov } }, bounds);
}

/** Fit: 재생 헤드의 키프레임을 모델 전체가 들어오게 (보는 방향은 그대로 — Camera 패널 "Fit model"과 같다) */
export function fitCameraAtPlayhead(snapshot: ProjectSnapshot, sceneId: string, localFrame: number, bounds: Bounds | null): MotionResult<CameraTrack> {
  const sc = snapshot.scenes.find((x) => x.id === sceneId);
  if (!sc) return { ok: false, reason: 'not-found' };
  if (sc.kind !== 'model') return { ok: false, reason: 'out-of-range' };
  const pose = cameraPoseAt(snapshot, sc, localFrame, bounds);
  return setCameraKeyframe(snapshot, sceneId, localFrame, { pose: fitPose(pose, bounds, snapshot.aspect, sc.cameraTrack.options.margin) }, bounds);
}

/**
 * 미리보기에서 고른 부품 하나를 강조 (ML-016): 강조 애니메이션을 고른 채면 그 대상을 이 부품으로 바꾸고,
 * 아니면 재생 헤드에서 시작하는 강조 애니메이션을 새로 만든다. id = 바꾸거나 만든 애니메이션
 */
export function highlightPart(snapshot: ProjectSnapshot, sceneId: string, localFrame: number, partId: string, selectedAnimationId: string | null): MotionResult<AnimationTrack[]> & { id?: string; added?: boolean } {
  const sc = snapshot.scenes.find((x) => x.id === sceneId);
  if (!sc) return { ok: false, reason: 'not-found' };
  const chosen = selectedAnimationId ? sc.animationTracks.find((a) => a.id === selectedAnimationId && a.kind === 'highlight') : null;
  if (chosen) { const r = updateAnimation(snapshot, sceneId, chosen.id, { targetIds: [partId] }); return r.ok ? { ...r, id: chosen.id, added: false } : r; }
  const r = addAnimation(snapshot, sceneId, 'highlight', localFrame, [partId]);
  return r.ok ? { ...r, added: true } : r;
}

/** 미리보기 머리표: 재생 헤드가 카메라 키프레임 위면 그것, 아니면 지금 도는 모델 애니메이션 (조립은 놓인 비율) */
export type PreviewBadge =
  | { kind: 'keyframe'; index: number; count: number; frame: number }
  | { kind: 'assemble'; placed: number }
  | { kind: 'explode' }
  | { kind: 'highlight'; parts: number }
  /** 숨기기 · X-ray (ML-102): 이 프레임에 숨은 · 비치는 부품 수 */
  | { kind: 'hide' | 'xray'; parts: number };
export function previewBadge(snapshot: ProjectSnapshot, fs: FrameState, bounds: Bounds | null): PreviewBadge | null {
  const sc = snapshot.scenes.find((x) => x.id === fs.sceneId);
  if (!sc || sc.kind !== 'model' || fs.transition) return null;
  const keys = sceneCameraKeys(snapshot, sc, bounds ?? DEFAULT_BOUNDS);
  const at = keys.findIndex((k) => k.frame === fs.localFrame);
  if (at >= 0) return { kind: 'keyframe', index: at + 1, count: keys.length, frame: sc.startFrame + keys[at]!.frame };
  const running = sc.animationTracks.find((a) => { const p = trackProgress(a, fs.localFrame); return p >= 0 && p < 1; });
  if (!running) return null;
  if (running.kind === 'assemble' && fs.model?.assembled != null) return { kind: 'assemble', placed: Math.floor(fs.model.assembled * 100) };
  if (running.kind === 'explode') return { kind: 'explode' };
  if (running.kind === 'highlight' && fs.model?.highlight) return { kind: 'highlight', parts: fs.model.highlight.ids.length };
  const effect = partEffectOf(running);
  if (effect && fs.model) {
    const states = Object.values(fs.model.instances);
    return { kind: effect, parts: states.filter((x) => (effect === 'hide' ? !x.visible : x.visible && x.opacity !== undefined && x.opacity < 1)).length };
  }
  return null;
}

/** 재생 중 프레임 간격(ms)이 느리면 true — 미리보기를 반 해상도로 낮춘다 (자동). 표본이 모자라면 아직 모른다 */
export function previewTooSlow(intervalsMs: readonly number[]): boolean {
  if (intervalsMs.length < VIEWPORT_CONFIG.samples) return false;
  const s = [...intervalsMs.slice(-VIEWPORT_CONFIG.samples)].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]! > VIEWPORT_CONFIG.slowFrameMs;
}
