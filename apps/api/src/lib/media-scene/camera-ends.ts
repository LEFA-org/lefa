// 카메라 시작 지점 · 끝 지점 (Template 편집기 장면 줄 아래 — 후크 · 등장 같은 3D 장면): 미리보기를 돌려 만든 자세를 장면의 시작 또는 끝으로 정한다.
// 새 저장 형식은 없다 — 카메라 키프레임 둘(장면 처음 · 끝, ease-in-out)로 굳힌다 (키프레임이 있으면 프리셋 · 경로 · 구도 · 따라가기보다 키프레임이 이기고, 미리보기와 내보내기가 같은 evaluate()로 그린다).
// 정하지 않은 쪽은 그 순간의 자동 자세를 키프레임으로 두고, options.ends는 "사람이 정한 쪽"만 표시한다. 순수 — 화면은 결과를 edit 한 번(되돌리기 한 단계)으로 넣는다.
// 장면 길이를 바꾸면 setSceneDuration이 키프레임을 같은 비율로 옮기고 (끝은 끝에), 조립 속도 · 덩어리를 바꿔도 다른 장면의 카메라는 그대로다.
import { CAMERA_VIEW_CONFIG } from '../media-direction-config';
import { cameraAt } from './camera';
import type { OrbitPending } from './camera-orbit';
import { restingPose } from './evaluate';
import { editableCameraKeyframes, MOTION_EDIT_CONFIG, type MotionResult } from './motion-edit';
import { updateScene, type OpResult } from './ops';
import { CAMERA_TARGET, type Bounds, type CameraPose, type CameraTrack, type Keyframe, type ProjectSnapshot, type Scene } from './schema';

export const CAMERA_END_SIDES = ['start', 'end'] as const;
export type CameraEndSide = (typeof CAMERA_END_SIDES)[number];

/** 이 장면에 시작 · 끝 지점을 둘 수 있나: 조립 트랙이 없는 3D 장면 (조립 장면의 카메라는 조립을 따라간다) */
export const cameraEndsEligible = (scene: Scene): boolean => scene.kind === 'model' && scene.durationFrames >= 2 && !scene.animationTracks.some((a) => a.kind === 'assemble');

/** 시작 · 끝 패널이 카메라를 맡는 장면: 조립 템플릿 프로젝트의 후크 · 등장. 여기서는 미리보기 끌기가 둘러보기만 하고(저장 안 함) 예전 카메라 도크를 열지 않는다. 다른 템플릿은 예전 도크 그대로 */
export const cameraEndsScene = (snapshot: Pick<ProjectSnapshot, 'scenes'>, scene: Scene): boolean =>
  cameraEndsEligible(scene) && snapshot.scenes.some((x) => x.sequence?.kind === 'guided' || x.sequence?.kind === 'spread');

/** 끌어서 둘러보기: 보는 점을 중심으로 돌고(az · el 도) · 거리(zoom ln) · 화면과 나란히 옮긴다(pan 화면 비율 — 모델이 손을 따라온다). aspect = 가로 ÷ 세로 */
export function orbitPose(pose: CameraPose, move: OrbitPending, aspect: number): CameraPose {
  const [tx, ty, tz] = pose.target; const off = [pose.position[0] - tx, pose.position[1] - ty, pose.position[2] - tz] as const;
  const r = Math.hypot(...off) || 1; const rad = Math.PI / 180; const H = CAMERA_VIEW_CONFIG.height;
  const az = Math.atan2(off[0], off[2]) + move.az * rad;
  const el0 = Math.asin(Math.max(-1, Math.min(1, off[1] / r))) / rad;
  // 높이는 도크와 같은 범위 — 이미 범위 밖인 자동 자세는 그 자리에서 튀지 않는다
  const el = Math.max(Math.min(H.min, el0), Math.min(Math.max(H.max, el0), el0 + move.el)) * rad;
  const d = r * Math.exp(move.zoom);
  const h = 2 * d * Math.tan((pose.fov * rad) / 2), w = h * aspect;
  const right = [Math.cos(az), 0, -Math.sin(az)] as const;
  const up = [-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)] as const;
  const target: CameraPose['target'] = [0, 1, 2].map((i) => pose.target[i]! - right[i]! * move.pan[0] * w + up[i]! * move.pan[1] * h) as CameraPose['target'];
  return { fov: pose.fov, target, position: [target[0] + d * Math.cos(el) * Math.sin(az), target[1] + d * Math.sin(el), target[2] + d * Math.cos(el) * Math.cos(az)] };
}

/** 그 쪽의 장면 로컬 프레임 */
export const cameraEndFrame = (scene: Pick<Scene, 'durationFrames'>, side: CameraEndSide): number => (side === 'start' ? 0 : scene.durationFrames - 1);

/** 사람이 정한 쪽 (표시가 있고 키프레임이 정확히 처음 · 끝 둘일 때만 — 키프레임을 따로 고쳤으면 둘 다 아니다) */
export function cameraEndsSet(scene: Scene): Record<CameraEndSide, boolean> {
  const k = scene.cameraTrack.keyframes; const e = scene.cameraTrack.options.ends;
  const managed = !!e && cameraEndsEligible(scene) && k.length === 2 && k[0]!.frame === 0 && k[1]!.frame === scene.durationFrames - 1;
  return { start: managed && !!e!.start, end: managed && !!e!.end };
}

/** 그 쪽의 정해진 자세 (정하지 않았으면 null) */
/** 둘 중 하나라도 사람이 정했나 (Quick의 카메라 도크는 이때 키프레임 잠금으로 보지 않는다 — 시작 · 끝을 정한 뒤에도 미리보기를 끌어 다시 정할 수 있게) */
export const cameraEndsAny = (scene: Scene): boolean => { const e = cameraEndsSet(scene); return e.start || e.end; };

export function cameraEndPose(scene: Scene, side: CameraEndSide): CameraPose | null {
  if (!cameraEndsSet(scene)[side]) return null;
  const k = scene.cameraTrack.keyframes[side === 'start' ? 0 : 1]!; const p = k.value as CameraPose;
  return { position: [...p.position], target: [...p.target], fov: p.fov };
}

const finite = (v: number[]) => v.every((n) => Number.isFinite(n));
const poseOk = (p: CameraPose) => finite(p.position) && finite(p.target) && p.fov >= MOTION_EDIT_CONFIG.fov.min && p.fov <= MOTION_EDIT_CONFIG.fov.max;

/**
 * 시작 또는 끝을 정한다 (pose) · 자동으로 되돌린다 (null). 둘 다 자동이면 키프레임을 비워 예전 그대로 (프리셋 · 경로 · 구도가 되살아난다).
 * 정하지 않은 쪽은 키프레임을 비웠을 때의 자동 자세로 — 지금 자동 값
 */
export function setCameraEnd(snapshot: ProjectSnapshot, sceneId: string, side: CameraEndSide, pose: CameraPose | null, bounds: Bounds | null): MotionResult<CameraTrack> {
  const sc = snapshot.scenes.find((x) => x.id === sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  if (!cameraEndsEligible(sc)) return { ok: false, reason: 'out-of-range' };
  if (pose && !poseOk(pose)) return { ok: false, reason: 'out-of-range' };
  const set = cameraEndsSet(sc); set[side] = pose !== null;
  // Quick의 카메라 경로(options.path — 미리보기를 끌어 돌린 자국)는 자세를 가져온 뒤 지운다: 키프레임이 이기니 쓸모가 없고, 남기면 "자동으로" 때 끌던 모습이 되살아난다
  const { ends: _ends, path: _path, ...options } = sc.cameraTrack.options; void _ends; void _path;
  if (!set.start && !set.end) return { ok: true, value: { ...sc.cameraTrack, options, keyframes: [] } };
  const bare: Scene = { ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, ends: undefined } as Scene['cameraTrack']['options'], keyframes: [] } };
  const auto = editableCameraKeyframes(snapshot, bare, bounds);
  const autoAt = (f: number): CameraPose => cameraAt(auto, f) ?? restingPose(snapshot, bare, bounds ?? { min: [0, 0, 0], max: [0, 0, 0] });
  const at = (s: CameraEndSide): CameraPose => (s === side && pose ? pose : (set[s] ? cameraEndPose(sc, s) : null) ?? autoAt(cameraEndFrame(sc, s)));
  const key = (s: CameraEndSide): Keyframe => ({ targetId: CAMERA_TARGET, property: 'pose', frame: cameraEndFrame(sc, s), value: at(s), easing: 'ease-in-out' });
  return { ok: true, value: { ...sc.cameraTrack, options: { ...options, ends: { ...(set.start ? { start: true as const } : {}), ...(set.end ? { end: true as const } : {}) } }, keyframes: [key('start'), key('end')] } };
}

/** 스냅샷 편집 한 번 (되돌리기 한 단계) */
export function setSceneCameraEnd(snapshot: ProjectSnapshot, sceneId: string, side: CameraEndSide, pose: CameraPose | null, bounds: Bounds | null): OpResult {
  const r = setCameraEnd(snapshot, sceneId, side, pose, bounds);
  return r.ok ? updateScene(snapshot, sceneId, { cameraTrack: r.value }) : { ok: false, reason: r.reason };
}
