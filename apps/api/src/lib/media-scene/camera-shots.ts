// 구도 계획(options.shots)을 카메라 키프레임으로 (Cinematic Assembly). 순수 — evaluate의 sceneCameraKeyframes가 부른다 (프리셋 카메라처럼 장면 · 모델 상자 · 화면 비율에서 그때그때 만든다 — 비율을 바꿔도 맞춤이 따라간다).
// 구도마다 두 자세: 도착(arrive — 구도의 첫 프레임, 맞출 상자를 fill만큼 채운다)과 떠남(leave — 다음 구도로 옮겨 가기 시작하기 직전, 같은 구도에서 driftDeg만큼 천천히 돌았다).
// 두 자세 사이는 천천히 흐르고, 떠남 → 다음 구도의 도착은 travelFrames 동안 부드럽게 옮겨 간다 (단조 3차 곡선 — 속도가 이어진다). 카메라는 늘 모델 상자 밖이다 (안이면 바깥으로 물러난다).
import { add, fitToBox, scale, sub, viewDir, withSmoothTangents, type CameraFraming } from './camera';
import { safeZoneRect } from './text';
import { CAS_CONFIG } from '../media-cinematic-assembly-config';
import { CAMERA_TARGET, type Bounds, type CameraPose, type CameraShot, type Keyframe, type MediaAspect } from './schema';

/** 카메라가 모델 상자 안(틈 gap 포함)인가 */
export const insideBounds = (p: readonly number[], b: Bounds, gap: number): boolean => p.every((v, k) => v > b.min[k]! - gap && v < b.max[k]! + gap);

/** 상자 밖으로: 바라보는 점은 그대로 두고 카메라를 바깥(바라보는 점 → 카메라 방향)으로 밀어 낸다. 이미 밖이면 그대로 */
export function pushOutside(pose: CameraPose, model: Bounds, gap: number): CameraPose {
  let p = pose; const out = sub(pose.position, pose.target);
  for (let i = 0; i < 24 && insideBounds(p.position, model, gap); i++) p = { ...p, position: add(p.target, scale(out, 1.12 ** (i + 1))) };
  return p;
}

const poseOf = (shot: CameraShot, yawDeg: number, model: Bounds, aspect: MediaAspect, fov: number, framing: CameraFraming, gap: number): CameraPose => {
  const fit = fitToBox(shot.box, viewDir(yawDeg, shot.elevationDeg), fov, aspect, { fill: shot.fill, region: framing.region ?? safeZoneRect(aspect), ...(framing.reference ? { reference: framing.reference } : {}) });
  return pushOutside(fit.pose, model, gap);
};

/** 구도 계획 → 자세 키프레임 (장면 로컬 프레임, 프레임이 엄격히 늘어난다). 구도가 없으면 빈 목록 */
export function shotKeyframes(shots: readonly CameraShot[], model: Bounds, aspect: MediaAspect, durationFrames: number, fov: number, framing: CameraFraming = {}, gap: number = CAS_CONFIG.camera.insideGapMm): Keyframe[] {
  if (!shots.length) return [];
  const last = Math.max(0, durationFrames - 1);
  const keys: Keyframe[] = [];
  const push = (frame: number, pose: CameraPose) => { const f = Math.max(0, Math.min(last, Math.round(frame))); if (keys.length && f <= keys[keys.length - 1]!.frame) return; keys.push({ targetId: CAMERA_TARGET, property: 'pose', frame: f, value: pose, easing: 'linear' }); };
  shots.forEach((s, i) => {
    const next = shots[i + 1];
    // 첫 구도는 앞 장면의 자리로 맞춘다 (framing.start) — 앞 장면의 끝 자세와 같은 자세에서 시작한다
    const first = i === 0 && framing.start ? { ...framing, region: framing.start.region, ...(framing.start.reference ? { reference: framing.start.reference } : { reference: null }) } : framing;
    push(s.frame, poseOf(s, s.yawDeg, model, aspect, fov, first, gap));
    const leave = next ? next.frame - Math.max(1, s.travelFrames ?? 0) : last;
    if (leave > s.frame) push(leave, poseOf(s, s.yawDeg + (s.driftDeg ?? 0), model, aspect, fov, first, gap)); // 머무는 동안(떠남)도 같은 자리
  });
  return keys.length > 2 ? withSmoothTangents(keys) : keys;
}

/** 이 구도들이 카메라를 모델 상자 안으로 들이는지 · 길이 (테스트 · 점검용) — 표본 프레임마다 카메라가 모델 밖인 가장 작은 틈(mm, 음수면 안) */
export function shotClearance(keys: readonly Keyframe[], model: Bounds): number {
  let worst = Infinity;
  const gap = (p: readonly number[]) => Math.max(...p.map((v, a) => Math.max(model.min[a]! - v, v - model.max[a]!))); // 상자 밖까지의 거리 (안이면 음수: 가장 가까운 면까지)
  const pos = (k: Keyframe) => (k.value as CameraPose).position;
  keys.forEach((k, i) => {
    worst = Math.min(worst, gap(pos(k)));
    // 키프레임 사이를 옮겨 가는 동안도: 직선 보간 점 3개 (실제 곡선과 다를 수 있어 근사다)
    const n = keys[i + 1]; if (!n) return;
    for (const t of [0.25, 0.5, 0.75]) worst = Math.min(worst, gap(pos(k).map((v, a) => v + (pos(n)[a]! - v) * t)));
  });
  return worst;
}
