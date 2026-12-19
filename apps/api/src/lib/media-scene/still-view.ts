// 이미지 모드의 시점 (3D 소스): 카메라 고도(각도 칩)와 모델 크기(fill) — 장면의 cameraTrack.options만 고친다. 새 필드 없음.
// 순수 — 웹 편집기 · 미리보기 · 내보내기는 같은 evaluate()를 쓰므로 한쪽만 바뀌지 않는다. 숫자는 모두 ../media-image-camera-config (TBD)
import { IMAGE_CAMERA_CONFIG } from '../media-image-camera-config';
import { secondsToFrames, type ProjectSnapshot, type Scene } from './schema';
import { STILL_SECONDS } from './still';

const C = IMAGE_CAMERA_CONFIG;
export type StillAngleId = (typeof C.angles)[number]['id'];
export const STILL_ANGLES = C.angles;
export const DEFAULT_STILL_ANGLE: StillAngleId = C.defaultAngle;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const angle = (id: StillAngleId) => C.angles.find((a) => a.id === id)!;
export const stillAngleElevation = (id: StillAngleId): number => angle(id).elevationDeg;

/** 시점을 고칠 수 있는 장면: 이미지 길이의 한 장면짜리 프로젝트의 3D 모델 장면. 아니면 null (사진 이미지 · 영상) */
export function stillModelScene(s: ProjectSnapshot): Scene | null {
  const sc = s.scenes[0];
  return s.scenes.length === 1 && sc && sc.kind === 'model' && s.durationFrames === secondsToFrames(STILL_SECONDS, s.fps) ? sc : null;
}

/** 지금 시점: 고도(도) · 채우는 비율(0..1, 없으면 처음 값). 시점을 고칠 수 없는 프로젝트면 null */
export function stillViewOf(s: ProjectSnapshot): { elevationDeg: number; fill: number } | null {
  const sc = stillModelScene(s); if (!sc) return null;
  const o = sc.cameraTrack.options;
  return { elevationDeg: pinnedElevation(sc) ?? o.elevationDeg, fill: o.fill ?? C.fill.initial };
}

/**
 * 촬영에서 가져온 장면(D30 rebuild)은 카메라가 자세 키프레임 하나로 고정돼 있다 — 그 자세의 고도(도). 키프레임이 없거나 자세가 아니면 null (프리셋이 정한 options.elevationDeg를 쓴다)
 */
function pinnedElevation(sc: Scene): number | null {
  const k = sc.cameraTrack.keyframes.find((x) => x.property === 'pose');
  if (!k) return null;
  const p = k.value as { position: readonly number[]; target: readonly number[] };
  const dx = p.position[0]! - p.target[0]!, dy = p.position[1]! - p.target[1]!, dz = p.position[2]! - p.target[2]!;
  const d = Math.hypot(dx, dy, dz);
  return d < 1e-9 ? null : (Math.asin(Math.max(-1, Math.min(1, dy / d))) * 180) / Math.PI;
}

/** 고도에 가장 가까운 각도 칩 (직접 고친 값이어도 칩 하나는 선택돼 보인다). 같은 거리면 앞(아래쪽) 칩 */
export function nearestStillAngle(elevationDeg: number): StillAngleId {
  let best: (typeof C.angles)[number] = C.angles[0]; for (const a of C.angles) if (Math.abs(a.elevationDeg - elevationDeg) < Math.abs(best.elevationDeg - elevationDeg)) best = a;
  return best.id;
}

/** 채우는 비율(0..1)을 슬라이더 퍼센트(범위 안, 단계에 맞춘 정수)로 */
export const stillFillPercent = (fill: number): number => clampPct(Math.round((fill * 100) / C.fill.stepPct) * C.fill.stepPct);
/** 슬라이더 퍼센트(숫자가 아니거나 범위 밖이어도 안으로)를 채우는 비율(0..1, 소수 둘째 자리)로 */
export const stillFillFromPercent = (pct: number): number => (Number.isFinite(pct) ? Math.round(clampPct(pct)) / 100 : C.fill.initial);
const clampPct = (pct: number) => clamp(pct, C.fill.minPct, C.fill.maxPct);

/**
 * 시점을 바꾼다 (이미지의 3D 장면만): 고도(도, 스키마 범위 안으로) · fill(범위 안으로). 주지 않은 것은 그대로.
 * 이미지 3D 장면이 아니거나 바뀔 것이 없으면 같은 스냅샷을 돌려준다 (편집 기록에 빈 단계가 생기지 않는다)
 */
export function setStillView(s: ProjectSnapshot, v: { elevationDeg?: number; fill?: number }): ProjectSnapshot {
  const sc = stillModelScene(s); if (!sc) return s;
  const pinned = sc.cameraTrack.keyframes.length > 0; // 촬영에서 가져온 고정 자세: 시점을 고치면 그 자세를 풀고 각도 칩 · 크기로 돌아간다 (그때의 고도에서 시작)
  const o = pinned ? { ...sc.cameraTrack.options, elevationDeg: pinnedElevation(sc) ?? sc.cameraTrack.options.elevationDeg, turnDeg: 0 } : sc.cameraTrack.options;
  const elevationDeg = v.elevationDeg !== undefined && Number.isFinite(v.elevationDeg) ? clamp(v.elevationDeg, -89, 89) : o.elevationDeg;
  const fill = v.fill !== undefined && Number.isFinite(v.fill) ? Math.round(clamp(v.fill, C.fill.minPct / 100, C.fill.maxPct / 100) * 100) / 100 : o.fill;
  if (!pinned && elevationDeg === o.elevationDeg && fill === o.fill) return s;
  if (pinned && v.elevationDeg === undefined && v.fill === undefined) return s;
  const next: Scene = { ...sc, cameraTrack: { preset: pinned ? 'orbit' : sc.cameraTrack.preset, keyframes: pinned ? [] : sc.cameraTrack.keyframes, options: { ...o, elevationDeg, ...(fill !== undefined ? { fill } : { fill: C.fill.initial }) } } };
  return { ...s, scenes: [next] };
}
