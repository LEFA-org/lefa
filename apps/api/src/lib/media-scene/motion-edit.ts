// 카메라 키프레임 (MLE02) · 모델 애니메이션 (MLE03) 편집. 순수 — 장면의 cameraTrack · animationTracks 새 값을 돌려주고, 편집기는 그것을 update-scene 한 번(되돌리기 한 단계)으로 넣는다.
// 키프레임 프레임 · 애니메이션 시간은 장면 로컬. 프리셋 경로(keyframes가 빈 것)를 손대면 그 자리에서 키프레임으로 굳힌 뒤 바꾼다 — 미리보기 · 내보내기가 같은 evaluate()로 그린다
import { DEFAULT_BOUNDS, STUD_MM, restingPose, sceneCameraKeys } from './evaluate';
import { add, boundsSphere, boxInView, cameraAt, clipPlanes, length, normalize, safeDistance, scale, smoothSample, sub, withSmoothTangents } from './camera';
import { createAnimationTrack, uniqueId, type OpError } from './ops';
import {
  ANIMATION_DIRECTIONS, CAMERA_TARGET, DEFAULT_CAMERA_OPTIONS, SUBMODEL_KEY, secondsToFrames, upsertKeyframe,
  type AnimationDirection, type AnimationKind, type AnimationTrack, type Bounds, type CameraPose, type CameraTrack, type Easing, type Keyframe, type MediaAspect, type ProjectSnapshot, type Scene, type Vec3,
} from './schema';

/** 편집기 기본값. TBD — 사람이 정하지 않은 임시값 */
export const MOTION_EDIT_CONFIG = {
  /** 새 모델 애니메이션의 길이 (초, 장면보다 길면 장면 길이) */
  newAnimationSeconds: 3,
  /** 시야각 편집 범위 (도) — 스키마의 카메라 옵션 범위 안 */
  fov: { min: 10, max: 100 },
  /** 강조할 때 나머지를 흐리게 하는 기본값 */
  dimOthers: 0.6,
} as const;

export type MotionResult<T> = { ok: true; value: T } | { ok: false; reason: OpError };
const fail = (reason: OpError): { ok: false; reason: OpError } => ({ ok: false, reason });
const findScene = (s: ProjectSnapshot, id: string) => s.scenes.find((x) => x.id === id) ?? null;
const clampInt = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));

// ── 카메라 ──
/** 손댈 수 있는 키프레임: 저장된 것, 없으면 프리셋 경로를 그 모델 상자로 굳힌 복사본 (프레임 순) */
export function editableCameraKeyframes(snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds | null): Keyframe[] {
  return sceneCameraKeys(snapshot, scene, bounds ?? DEFAULT_BOUNDS).map((k) => ({ ...k, value: clonePose(k.value as CameraPose) }));
}
const clonePose = (p: CameraPose): CameraPose => ({ position: [...p.position], target: [...p.target], fov: p.fov });

/** 장면 로컬 프레임의 카메라 자세 — evaluateScene과 같은 값 (키프레임이 하나도 없으면 같은 기본 자세) */
export function cameraPoseAt(snapshot: ProjectSnapshot, scene: Scene, localFrame: number, bounds: Bounds | null): CameraPose {
  const b = bounds ?? DEFAULT_BOUNDS;
  const f = clampInt(localFrame, 0, scene.durationFrames - 1);
  return cameraAt(sceneCameraKeys(snapshot, scene, b), f) ?? restingPose(snapshot, scene, b);
}

/** 그 프레임이 든 구간의 easing (앞 키프레임의 것). 첫 키프레임 앞이면 첫 것, 없으면 프리셋 옵션 */
export function segmentEasing(keys: Keyframe[], frame: number, fallback: Easing): Easing {
  let e: Easing | null = null;
  for (const k of keys) { if (k.frame <= frame) e = k.easing; else break; }
  return e ?? keys[0]?.easing ?? fallback;
}

const track = (scene: Scene, keyframes: Keyframe[]): CameraTrack => ({ ...scene.cameraTrack, keyframes });
/** 사람이 키프레임을 지우거나 옮기거나 고친 뒤: 프리셋의 매끈한 곡선(tan)이 있었으면 새 키프레임들로 기울기를 다시 낸다 — 곡선이 계속 매끈하다. 하나라도 tan이 없으면(easing을 고른 마디) 그대로 */
const retan = (keys: Keyframe[]): Keyframe[] => (keys.length > 1 && keys.every((k) => k.tan) ? withSmoothTangents(keys) : keys);

/** 재생 헤드에 키프레임 더하기: 그 순간의 자세 그대로 (그림이 바뀌지 않는다). 이미 있으면 그대로 */
export function addCameraKeyframe(snapshot: ProjectSnapshot, sceneId: string, localFrame: number, bounds: Bounds | null): MotionResult<CameraTrack> {
  const sc = findScene(snapshot, sceneId); if (!sc) return fail('not-found');
  if (sc.kind !== 'model') return fail('out-of-range');
  const f = clampInt(localFrame, 0, sc.durationFrames - 1);
  const keys = editableCameraKeyframes(snapshot, sc, bounds);
  if (keys.some((k) => k.frame === f)) return { ok: true, value: track(sc, keys) };
  const pose = cameraPoseAt(snapshot, sc, f, bounds);
  const k: Keyframe = { targetId: CAMERA_TARGET, property: 'pose', frame: f, value: pose, easing: segmentEasing(keys, f, sc.cameraTrack.options.easing) };
  // 매끈한 경로(기울기가 있는 키프레임)에 더하면 그 자리의 기울기도 담는다 — 곡선이 그대로
  const ia = keys.findIndex((x) => x.frame > f) - 1; const ka = keys[ia], kb = keys[ia + 1];
  if (ia >= 0 && ka?.tan && kb?.tan) k.tan = smoothSample(ka, kb, f).tan;
  return { ok: true, value: track(sc, upsertKeyframe(keys, k)) };
}

/** 키프레임 지우기 (index = 프레임 순). 마지막 하나는 지우지 않는다 — 지우면 프리셋 경로가 되살아나 그림이 갑자기 바뀐다 */
export function removeCameraKeyframe(snapshot: ProjectSnapshot, sceneId: string, index: number, bounds: Bounds | null): MotionResult<CameraTrack> {
  const sc = findScene(snapshot, sceneId); if (!sc) return fail('not-found');
  const keys = editableCameraKeyframes(snapshot, sc, bounds);
  if (!keys[index]) return fail('not-found');
  if (keys.length <= 1) return fail('too-short');
  return { ok: true, value: track(sc, retan(keys.filter((_, i) => i !== index))) };
}

/** 키프레임 옮기기: 이웃 키프레임을 넘지 않는다 (순서가 그대로 — 끄는 동안 같은 index를 계속 쓴다). 실제로 놓인 프레임도 돌려준다 */
export function moveCameraKeyframe(snapshot: ProjectSnapshot, sceneId: string, index: number, toFrame: number, bounds: Bounds | null): MotionResult<CameraTrack> & { frame?: number } {
  const sc = findScene(snapshot, sceneId); if (!sc) return fail('not-found');
  const keys = editableCameraKeyframes(snapshot, sc, bounds);
  const k = keys[index]; if (!k) return fail('not-found');
  const lo = index > 0 ? keys[index - 1]!.frame + 1 : 0;
  const hi = index < keys.length - 1 ? keys[index + 1]!.frame - 1 : sc.durationFrames - 1;
  const frame = clampInt(toFrame, lo, Math.max(lo, hi));
  const next = keys.map((x, i) => (i === index ? { ...x, frame } : x));
  return { ok: true, value: track(sc, retan(next)), frame };
}

/** 재생 헤드의 키프레임 고치기 (자세 일부 · easing). 그 자리에 키프레임이 없으면 지금 자세로 하나 만들고 고친다 */
export function setCameraKeyframe(
  snapshot: ProjectSnapshot, sceneId: string, localFrame: number, patch: { pose?: Partial<CameraPose>; easing?: Easing }, bounds: Bounds | null,
): MotionResult<CameraTrack> {
  const added = addCameraKeyframe(snapshot, sceneId, localFrame, bounds); if (!added.ok) return added;
  const sc = findScene(snapshot, sceneId)!;
  const f = clampInt(localFrame, 0, sc.durationFrames - 1);
  if (patch.pose?.fov !== undefined && !(patch.pose.fov >= MOTION_EDIT_CONFIG.fov.min && patch.pose.fov <= MOTION_EDIT_CONFIG.fov.max)) return fail('out-of-range');
  for (const v of [patch.pose?.position, patch.pose?.target]) if (v && !v.every((n) => Number.isFinite(n))) return fail('out-of-range');
  const keys = added.value.keyframes.map((k) => {
    if (k.frame !== f) return k;
    const pose = k.value as CameraPose;
    const { tan: _drop, ...rest } = k; // easing을 고르면 그 마디는 그 easing으로 (곡선 없이)
    return { ...(patch.easing ? rest : k), ...(patch.easing ? { easing: patch.easing } : {}), value: { position: [...(patch.pose?.position ?? pose.position)] as Vec3, target: [...(patch.pose?.target ?? pose.target)] as Vec3, fov: patch.pose?.fov ?? pose.fov } };
  });
  return { ok: true, value: track(sc, retan(keys)) };
}

/** 안전 프레이밍: 보는 방향은 그대로, 모델 가운데를 보고 경계구가 화면에 다 들어오는 거리로 */
export function fitPose(pose: CameraPose, bounds: Bounds | null, aspect: MediaAspect, margin = DEFAULT_CAMERA_OPTIONS.margin): CameraPose {
  const { center, radius } = boundsSphere(bounds ?? DEFAULT_BOUNDS);
  let dir = normalize(sub(pose.position, pose.target));
  if (length(dir) < 1e-9) dir = [0, 0, 1];
  return { position: add(center, scale(dir, safeDistance(radius, pose.fov, aspect, margin))), target: [...center], fov: pose.fov };
}

/** 모델 상자가 화면 안에 다 들어오는지 (경고용) */
export function poseFraming(pose: CameraPose, bounds: Bounds | null, aspect: MediaAspect): { inView: boolean; margin: number } {
  const b = bounds ?? DEFAULT_BOUNDS;
  return boxInView(pose, b, aspect, clipPlanes(pose, b).near);
}

/** 바라보는 점 고르기 (MLE02 "Target"): 모델 가운데 · 꼭대기 · 바닥 */
export const CAMERA_AIMS = ['centre', 'top', 'base'] as const;
export type CameraAim = (typeof CAMERA_AIMS)[number];
export function aimPoint(bounds: Bounds | null, aim: CameraAim): Vec3 {
  const b = bounds ?? DEFAULT_BOUNDS; const { center } = boundsSphere(b);
  return aim === 'centre' ? [...center] : [center[0], aim === 'top' ? b.max[1] : b.min[1], center[2]];
}
/** 지금 바라보는 점이 어느 것인지 (1 mm 안), 아니면 'custom' */
export function aimOf(target: Vec3, bounds: Bounds | null): CameraAim | 'custom' {
  return CAMERA_AIMS.find((a) => length(sub(aimPoint(bounds, a), target)) < 1) ?? 'custom';
}

/** 화면에 보이는 위치: 모델 가운데에서 스터드 단위 (소수 한 자리) */
export function positionInStuds(pose: CameraPose, bounds: Bounds | null): Vec3 {
  const c = boundsSphere(bounds ?? DEFAULT_BOUNDS).center;
  return sub(pose.position, c).map((v) => Math.round((v / STUD_MM) * 10) / 10) as Vec3;
}
/** "2.4, 1.1, 3.0" → 모델 공간 mm. 숫자 셋이 아니면 null */
export function parseStudPosition(text: string, bounds: Bounds | null): Vec3 | null {
  const parts = text.split(/[,\s]+/).filter(Boolean).map(Number);
  if (parts.length !== 3 || !parts.every((n) => Number.isFinite(n))) return null;
  return add(boundsSphere(bounds ?? DEFAULT_BOUNDS).center, scale(parts as Vec3, STUD_MM));
}

/** 앞 · 뒤 키프레임 (재생 헤드 기준, 장면 로컬). 없으면 null */
export function adjacentKeyframe(keys: Pick<Keyframe, 'frame'>[], frame: number, dir: -1 | 1): number | null {
  const fs = keys.map((k) => k.frame).sort((a, b) => a - b);
  if (dir < 0) { for (let i = fs.length - 1; i >= 0; i--) if (fs[i]! < frame) return fs[i]!; return null; }
  for (const f of fs) if (f > frame) return f;
  return null;
}

// ── 모델 애니메이션 ──
export const MODEL_ANIMATION_KINDS = ['assemble', 'explode', 'highlight'] as const satisfies readonly AnimationKind[];
export type ModelAnimationKind = (typeof MODEL_ANIMATION_KINDS)[number];
const DEFAULT_NAME: Record<AnimationKind, string> = { assemble: 'Build up', explode: 'Explode', highlight: 'Highlight', keyframes: 'Motion' };

/** 새 애니메이션: 재생 헤드에서 시작 (끝이 넘치면 앞으로 당긴다). targetIds는 강조할 부품 (강조는 비면 아무것도 안 한다) */
export function addAnimation(snapshot: ProjectSnapshot, sceneId: string, kind: ModelAnimationKind, localFrame: number, targetIds: string[] = []): MotionResult<AnimationTrack[]> & { id?: string } {
  const sc = findScene(snapshot, sceneId); if (!sc) return fail('not-found');
  if (sc.kind !== 'model') return fail('out-of-range');
  const len = Math.max(1, Math.min(sc.durationFrames, secondsToFrames(MOTION_EDIT_CONFIG.newAnimationSeconds, snapshot.fps)));
  const start = clampInt(localFrame, 0, sc.durationFrames - len);
  const id = uniqueId(snapshot, 'anim');
  const a = createAnimationTrack({ id, kind, startFrame: start, durationFrames: len, targetIds, dimOthers: MOTION_EDIT_CONFIG.dimOthers });
  return { ok: true, value: [...sc.animationTracks, a], id };
}

type AnimPatch = Partial<Omit<AnimationTrack, 'id' | 'keyframes'>>;
/** 고치기. 시간은 장면 안에 들어와야 한다 (넘으면 거절 — 스키마의 animation-range). 잠긴 것은 locked만 풀 수 있다 */
export function updateAnimation(snapshot: ProjectSnapshot, sceneId: string, id: string, patch: AnimPatch): MotionResult<AnimationTrack[]> {
  const sc = findScene(snapshot, sceneId); if (!sc) return fail('not-found');
  const a = sc.animationTracks.find((x) => x.id === id); if (!a) return fail('not-found');
  if (a.locked && patch.locked !== false) return fail('locked');
  const next: AnimationTrack = { ...a, ...patch };
  // 방향을 고치면 맞춤 방향(directionVec)은 빠진다 — 남으면 evaluate가 그것을 먼저 읽어 화면의 방향 선택이 안 먹는다
  if (patch.direction !== undefined && patch.directionVec === undefined) delete next.directionVec;
  // 사람이 거리를 정하면 그 거리 그대로 (템플릿이 둔 "모델 크기까지" 줄이기는 뺀다 — 화면의 숫자와 같게)
  if (patch.distanceStuds !== undefined && patch.distanceStuds !== a.distanceStuds) { delete next.distanceFit; delete next.reach; }
  // 사람이 이징을 고르면 그 이징이 이긴다 (템플릿 · Feel이 둔 curve는 easing보다 앞서므로 빼지 않으면 화면의 이징이 안 먹는다)
  if (patch.easing !== undefined && patch.curve === undefined) delete next.curve;
  if (!Number.isInteger(next.startFrame) || !Number.isInteger(next.durationFrames) || next.startFrame < 0 || next.durationFrames < 1) return fail('out-of-range');
  if (next.startFrame + next.durationFrames > sc.durationFrames) return fail('out-of-range');
  if (!Number.isFinite(next.distanceStuds) || next.distanceStuds < 0 || next.distanceStuds > 1000) return fail('out-of-range');
  if (!Number.isInteger(next.seed) || !(next.dimOthers >= 0 && next.dimOthers <= 1)) return fail('out-of-range');
  return { ok: true, value: sc.animationTracks.map((x) => (x === a ? next : x)) };
}

/** 옮기기: 장면 안으로 붙잡는다 (끄는 동안 쓴다) */
export function moveAnimation(snapshot: ProjectSnapshot, sceneId: string, id: string, startFrame: number): MotionResult<AnimationTrack[]> {
  const sc = findScene(snapshot, sceneId); const a = sc?.animationTracks.find((x) => x.id === id);
  if (!sc || !a) return fail('not-found');
  return updateAnimation(snapshot, sceneId, id, { startFrame: clampInt(startFrame, 0, sc.durationFrames - a.durationFrames) });
}

/** 앞 · 뒤 끝 끌기 (frame = 장면 로컬 경계). 한 프레임보다 짧아지지 않고 장면을 넘지 않는다 */
export function trimAnimation(snapshot: ProjectSnapshot, sceneId: string, id: string, edge: 'start' | 'end', frame: number): MotionResult<AnimationTrack[]> {
  const sc = findScene(snapshot, sceneId); const a = sc?.animationTracks.find((x) => x.id === id);
  if (!sc || !a) return fail('not-found');
  const end = a.startFrame + a.durationFrames;
  if (edge === 'start') { const s = clampInt(frame, 0, end - 1); return updateAnimation(snapshot, sceneId, id, { startFrame: s, durationFrames: end - s }); }
  const e = clampInt(frame, a.startFrame + 1, sc.durationFrames);
  return updateAnimation(snapshot, sceneId, id, { durationFrames: e - a.startFrame });
}

export function removeAnimation(snapshot: ProjectSnapshot, sceneId: string, id: string): MotionResult<AnimationTrack[]> {
  const sc = findScene(snapshot, sceneId); const a = sc?.animationTracks.find((x) => x.id === id);
  if (!sc || !a) return fail('not-found');
  if (a.locked) return fail('locked');
  return { ok: true, value: sc.animationTracks.filter((x) => x !== a) };
}

/**
 * 종류 바꾸기 (MLE03 Type): 이름이 기본 이름이면 새 종류의 이름으로, 방향은 그 종류의 기본(분해 = 바깥, 조립 = 위)으로.
 * 강조로 바꾸는데 대상이 없으면 highlightTargets를 넣는다 (모델 전체 강조는 아무것도 흐리지 않는다)
 */
export function animationKindPatch(a: AnimationTrack, kind: ModelAnimationKind, highlightTargets: string[] = []): AnimPatch {
  const patch: AnimPatch = { kind };
  if (a.name === DEFAULT_NAME[a.kind]) patch.name = DEFAULT_NAME[kind];
  if (kind === 'explode' && a.kind !== 'explode') patch.direction = 'outward';
  // 서브모델 단위 조립의 기본은 바깥쪽 (템플릿 — evaluate assemblyMotionOf) — 분해에서 돌아와도 그대로
  if (kind === 'assemble' && a.direction === 'outward' && a.unit !== 'submodel') patch.direction = 'above';
  if (kind === 'highlight' && !a.targetIds.length && highlightTargets.length) patch.targetIds = highlightTargets;
  return patch;
}

/**
 * 서브모델 하나의 방향 (계획 항목 10 — 조립 · 분해): direction을 주면 그 서브모델만 그쪽에서, null이면 덮어쓰기를 지워 트랙 방향을 따른다.
 * 트랙 방향과 같은 값도 그대로 적어 둔다 (나중에 트랙 방향을 바꿔도 그 서브모델은 남는다). 덮어쓰기가 다 지워지면 필드를 뺀다 (예전 스냅샷과 같은 모양)
 */
export function setSubmodelDirection(snapshot: ProjectSnapshot, sceneId: string, id: string, submodel: number, direction: AnimationDirection | null): MotionResult<AnimationTrack[]> {
  const sc = findScene(snapshot, sceneId); const a = sc?.animationTracks.find((x) => x.id === id);
  if (!sc || !a) return fail('not-found');
  if (a.locked) return fail('locked');
  if (a.kind !== 'assemble' && a.kind !== 'explode') return fail('out-of-range');
  const key = `submodel:${submodel}`;
  if (!SUBMODEL_KEY.test(key) || (direction !== null && !ANIMATION_DIRECTIONS.includes(direction))) return fail('out-of-range');
  const rest = Object.fromEntries(Object.entries(a.directions ?? {}).filter(([k]) => k !== key)) as Record<string, AnimationDirection>;
  const directions = direction ? { ...rest, [key]: direction } : rest;
  const next: AnimationTrack = { ...a, directions };
  if (direction) delete next.directionVec; // 서브모델 방향을 고르면 맞춤 방향은 빠진다 (directionVec가 directions보다 앞서 읽힌다)
  if (!Object.keys(directions).length) delete next.directions;
  return { ok: true, value: sc.animationTracks.map((x) => (x === a ? next : x)) };
}

/** 조립 단계 수 (부품의 step 값 중 서로 다른 것) — "19 steps found" */
export function buildStepCount(instances: { step?: number | null }[]): number {
  return new Set(instances.map((i) => i.step).filter((s): s is number => typeof s === 'number')).size;
}
