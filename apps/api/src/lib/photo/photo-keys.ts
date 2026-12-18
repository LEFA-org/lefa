// 촬영 화면의 키보드 조작 (IA 4절 구도 조작): 방향키 = 회전, Shift+방향키 = 이동, + / − = 줌. 순수 — 뷰어에 포커스가 있을 때만 화면이 부른다 (입력 칸 편집 중에는 부르지 않는다).
import type { Vec3 } from '../media-scene/schema';
import { PHOTO_UI_CONFIG } from './photo-ui-config';

export type KeyMove = { kind: 'orbit'; azDeg: number; elDeg: number } | { kind: 'pan'; right: number; up: number } | { kind: 'zoom'; factor: number };

/** 눌린 키 → 구도 움직임 (모르는 키는 null). Ctrl · Meta · Alt가 눌렸으면 브라우저 단축키이므로 null */
export function keyToMove(e: { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): KeyMove | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const K = PHOTO_UI_CONFIG.keys;
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key as 'ArrowLeft'];
  if (dir) return e.shiftKey ? { kind: 'pan', right: dir[0]!, up: dir[1]! } : { kind: 'orbit', azDeg: -dir[0]! * K.orbitStepDeg, elDeg: dir[1]! * K.orbitStepDeg };
  if (e.key === '+' || e.key === '=') return { kind: 'zoom', factor: K.zoomIn };
  if (e.key === '-' || e.key === '_') return { kind: 'zoom', factor: K.zoomOut };
  return null;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);

/** 보는 점을 중심으로 돌린 새 카메라 자리: azDeg는 위(y) 축 둘레, elDeg는 올려 보는 각 (바닥 · 천장 바로 위아래는 넘지 않는다) */
export function orbitBy(position: Vec3, target: Vec3, azDeg: number, elDeg: number): Vec3 {
  const v = sub(position, target); const r = len(v); if (r < 1e-9) return position;
  const az = Math.atan2(v[0], v[2]) + (azDeg * Math.PI) / 180;
  const limit = (89 * Math.PI) / 180;
  const el = Math.max(-limit, Math.min(limit, Math.asin(Math.max(-1, Math.min(1, v[1] / r))) + (elDeg * Math.PI) / 180));
  return add(target, [r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az)]);
}

/** 카메라 오른쪽 · 위 방향으로 평행 이동 (보는 점과 카메라가 함께): right · up은 -1..1, 한 걸음 = 보는 점까지 거리 × panStepFrac */
export function panBy(position: Vec3, target: Vec3, right: number, up: number): { position: Vec3; target: Vec3 } {
  const v = sub(position, target); const r = len(v); if (r < 1e-9) return { position, target };
  const f: Vec3 = [-v[0] / r, -v[1] / r, -v[2] / r];
  // 오른쪽 = 앞 × 위(y). 똑바로 위 · 아래를 보면 +x
  let rx: Vec3 = [-f[2], 0, f[0]]; const rl = len(rx); rx = rl < 1e-6 ? [1, 0, 0] : [rx[0] / rl, 0, rx[2] / rl];
  const ux: Vec3 = [rx[1] * f[2] - rx[2] * f[1], rx[2] * f[0] - rx[0] * f[2], rx[0] * f[1] - rx[1] * f[0]];
  // 카메라 위 = 오른쪽 × 앞 의 반대 부호를 맞춘다 (위쪽이 +y 쪽이 되게)
  const upv: Vec3 = ux[1] >= 0 ? ux : [-ux[0], -ux[1], -ux[2]];
  const step = r * PHOTO_UI_CONFIG.keys.panStepFrac;
  const d: Vec3 = [rx[0] * right * step + upv[0] * up * step, rx[1] * right * step + upv[1] * up * step, rx[2] * right * step + upv[2] * up * step];
  return { position: add(position, d), target: add(target, d) };
}

/** 인쇄(프린트) 부품의 이름인가 — 변환기가 인쇄를 내보내지 못해 단색으로 나온다 (브릭 표현 구역의 노트) */
export const isPrintedPart = (designation: string): boolean => PHOTO_UI_CONFIG.printedPartPattern.test(designation);
