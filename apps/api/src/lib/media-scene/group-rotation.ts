// 부품 묶음 회전 (ML-117): 고른 부품 묶음(서브모델 · 조립 단계 · 고른 부품)이 한 덩어리로 축을 따라 돈다 — 돌아가는 안테나 · 작은 턴테이블.
// 어댑터: 스키마에 'rotate' 종류가 아직 없어(schema.ts는 이번 웨이브 W2-3 몫) 지금 있는 AnimationTrack 칸에 담는다 —
//   kind = 'keyframes' + keyframes가 빈 것 = 묶음 회전, 각도 = spinDeg (-720..720), 축 = direction (above +Y · right +X · front +Z, below · left · back은 반대 방향).
//   키프레임이 있는 'keyframes' 트랙은 예전 그대로 키프레임 움직임이다.
// 스키마에 'rotate'가 생기면 groupRotationOf · groupRotationPatch 두 곳만 바꾸면 된다 (evaluate · 편집기 · 테스트는 이 함수들만 쓴다).
// 회전 중심 = 그 부품들 원점의 상자 가운데. 끝 프레임에서는 다른 애니메이션처럼 원래 자리 (360°면 이어진다)
// evaluate가 이 파일을 쓰므로 여기서는 evaluate · motion-edit를 부르지 않는다 (순환 import를 만들지 않게)
import type { OpError } from './ops';
import type { AnimationDirection, AnimationTrack, ProjectSnapshot, Vec3 } from './schema';

export const ROTATION_AXES = ['y', 'x', 'z'] as const;
export type RotationAxis = (typeof ROTATION_AXES)[number];
export type GroupRotation = { axis: RotationAxis; degrees: number };
/** 저장 칸(spinDeg)의 범위 — 스키마 검증과 같다 */
export const GROUP_ROTATION_MAX_DEG = 720;
export const GROUP_ROTATION_NAME = 'Rotate';
/** 새 회전의 기본: 위 축으로 한 바퀴 */
export const DEFAULT_GROUP_ROTATION: GroupRotation = { axis: 'y', degrees: 360 };

const AXIS_DIRECTION: Record<RotationAxis, AnimationDirection> = { y: 'above', x: 'right', z: 'front' };
const DIRECTION_AXIS: Record<AnimationDirection, [RotationAxis, 1 | -1]> = {
  above: ['y', 1], below: ['y', -1], right: ['x', 1], left: ['x', -1], front: ['z', 1], back: ['z', -1], outward: ['y', 1],
};
const UNIT: Record<RotationAxis, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** 이 트랙이 묶음 회전이면 축과 각도 (아니면 null) */
export function groupRotationOf(a: Pick<AnimationTrack, 'kind' | 'keyframes' | 'direction' | 'spinDeg'>): GroupRotation | null {
  if (a.kind !== 'keyframes' || a.keyframes.length) return null;
  const [axis, sign] = DIRECTION_AXIS[a.direction];
  return { axis, degrees: sign * a.spinDeg };
}

/** 회전 축 단위 벡터 (모델 공간, y 위) */
export const rotationAxisVector = (axis: RotationAxis): Vec3 => [...UNIT[axis]];

const clampDeg = (d: number) => Math.max(-GROUP_ROTATION_MAX_DEG, Math.min(GROUP_ROTATION_MAX_DEG, Math.round(d * 10) / 10));

/** 저장 칸 값 (kind · direction · spinDeg). keyframes는 비워야 회전이다 — setGroupRotation이 비운다 */
export function groupRotationPatch(r: GroupRotation): Pick<AnimationTrack, 'kind' | 'direction' | 'spinDeg'> {
  return { kind: 'keyframes', direction: AXIS_DIRECTION[r.axis], spinDeg: clampDeg(r.degrees) };
}

/**
 * 트랙을 묶음 회전으로 바꾸거나 축 · 각도를 고친다 (MotionResult — update-scene 한 번). 종류를 바꿀 때는 이름이 기본 이름이면 "Rotate"로.
 * 각도는 범위 안으로 붙잡는다. 잠긴 트랙 · 없는 트랙은 거절한다 (updateAnimation과 같은 이유)
 */
export function setGroupRotation(snapshot: ProjectSnapshot, sceneId: string, id: string, patch: Partial<GroupRotation>): { ok: true; value: AnimationTrack[] } | { ok: false; reason: OpError } {
  const sc = snapshot.scenes.find((x) => x.id === sceneId); const a = sc?.animationTracks.find((x) => x.id === id);
  if (!sc || !a) return { ok: false, reason: 'not-found' };
  if (a.locked) return { ok: false, reason: 'locked' };
  if (patch.degrees !== undefined && !Number.isFinite(patch.degrees)) return { ok: false, reason: 'out-of-range' };
  if (patch.axis !== undefined && !ROTATION_AXES.includes(patch.axis)) return { ok: false, reason: 'out-of-range' };
  const was = groupRotationOf(a);
  const next: AnimationTrack = {
    ...a, ...groupRotationPatch({ ...(was ?? DEFAULT_GROUP_ROTATION), ...patch }), keyframes: [],
    ...(!was && DEFAULT_NAMES.includes(a.name) ? { name: GROUP_ROTATION_NAME } : {}),
  };
  return { ok: true, value: sc.animationTracks.map((x) => (x === a ? next : x)) };
}

const DEFAULT_NAMES = ['Build up', 'Explode', 'Highlight', 'Motion', GROUP_ROTATION_NAME];
const KIND_NAMES: Record<'assemble' | 'explode' | 'highlight', string> = { assemble: 'Build up', explode: 'Explode', highlight: 'Highlight' };

/**
 * 회전에서 다른 종류로 돌아갈 때 함께 바꿀 것: 돌기(spinDeg)는 0 (조립 · 분해가 부품을 돌리지 않게), 이름이 "Rotate"면 그 종류의 기본 이름.
 * motion-edit animationKindPatch의 결과에 덧붙인다
 */
export function leaveGroupRotationPatch(a: AnimationTrack, kind: keyof typeof KIND_NAMES): Partial<AnimationTrack> {
  if (!groupRotationOf(a)) return {};
  return { spinDeg: 0, direction: kind === 'explode' ? 'outward' : 'above', ...(a.name === GROUP_ROTATION_NAME ? { name: KIND_NAMES[kind] } : {}) };
}
