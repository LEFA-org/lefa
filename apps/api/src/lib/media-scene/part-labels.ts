// 라벨의 선 (ML-102): 부품의 화면 위치와 상자에서 그 점까지의 선. 순수 · 잎 모듈 — evaluate()가 프레임마다 부르고, 미리보기(SVG)와 내보내기(캔버스)가 같은 점 · 같은 두께로 긋는다
import { add, cross, dot, length, normalize, sub } from './camera';
import { aspectRatio, type Box, type CameraPose, type MediaAspect, type Vec3 } from './schema';

/** 선 두께 · 끝 점 반지름 (짧은 변 1080 기준 px). TBD — 사람이 정하지 않은 임시값 */
export const LEADER_STYLE = { width: 3, dot: 7 } as const;

export type Point = { x: number; y: number };
export type Leader = { from: Point; to: Point };

/** 모델 공간의 점 → 출력 화면 (0..1, 왼쪽 위가 0). 카메라 뒤면 null. 뷰어(three PerspectiveCamera + lookAt, y 위)와 같은 투영 */
export function projectPoint(pose: CameraPose, aspect: MediaAspect, p: Vec3): Point | null {
  const f = normalize(sub(pose.target, pose.position));
  let r = cross(f, [0, 1, 0]); if (length(r) < 1e-6) r = [1, 0, 0]; r = normalize(r);
  const u = cross(r, f);
  const v = sub(p, pose.position); const z = dot(v, f);
  if (!(z > 1e-6)) return null;
  const tv = Math.tan((pose.fov * Math.PI) / 360), th = tv * aspectRatio(aspect);
  return { x: (dot(v, r) / z / th + 1) / 2, y: (1 - dot(v, u) / z / tv) / 2 };
}

/** 점들의 가운데를 화면에 (없으면 null) */
export function anchorOf(points: Vec3[], pose: CameraPose, aspect: MediaAspect): Point | null {
  if (!points.length) return null;
  const c = points.reduce((a, p) => add(a, p), [0, 0, 0] as Vec3).map((v) => v / points.length) as Vec3;
  return projectPoint(pose, aspect, c);
}

/** 상자 테두리에서 그 점에 가장 가까운 곳 → 점. 점이 화면 밖이거나 상자 안이면 null (선을 긋지 않는다) */
export function leaderLine(box: Box, anchor: Point | null): Leader | null {
  if (!anchor || anchor.x < 0 || anchor.x > 1 || anchor.y < 0 || anchor.y > 1) return null;
  const from = { x: Math.max(box.x, Math.min(box.x + box.w, anchor.x)), y: Math.max(box.y, Math.min(box.y + box.h, anchor.y)) };
  if (from.x === anchor.x && from.y === anchor.y) return null;
  return { from, to: { x: anchor.x, y: anchor.y } };
}

/** 선 두께 · 끝 점 (그리는 크기의 px) */
export function leaderPx(size: { width: number; height: number }): { width: number; dot: number } {
  const k = Math.min(size.width, size.height) / 1080;
  return { width: Math.max(1, LEADER_STYLE.width * k), dot: Math.max(2, LEADER_STYLE.dot * k) };
}
