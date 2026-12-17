// 빛이 카메라를 따라 도는 정도 (렌더 기초): 빛은 카메라 기준 (lighting.ts)이라 카메라가 모델을 돌아도 늘 같은 쪽이 밝았다.
// 영웅 각도(heroAzimuth)에서 카메라가 벗어난 만큼 빛을 반대로 되돌려 월드에 가깝게 고정한다 — 모델이 돌 때 면의 명암이 변한다.
// 영웅 각도에서는 이동이 0이라 예전과 같고, 영웅에서 많이 벗어나면(뒤쪽 · 옆) 빛이 그만큼만 남아 면이 새까매지지 않는다 (freeDeg까지는 완전 고정, 그 뒤는 maxDeg로 눌러 붙는다).
// 순수 · 의존 없음 (lighting.ts와 camera.ts가 모두 읽는다 — 둘이 서로를 부르지 않게)
import { DIRECTION_CONFIG } from '../media-direction-config';

/** -180..180으로 */
const wrap = (deg: number) => { const d = ((((deg + 180) % 360) + 360) % 360) - 180; return d === -180 ? 180 : d; };

/** 카메라의 방위각 (viewDir 방향 — 모델 → 카메라, 도). 수평 성분이 없으면(곧게 내려다봄) null */
export function cameraAzimuth(position: readonly number[], target: readonly number[]): number | null {
  const x = position[0]! - target[0]!, z = position[2]! - target[2]!;
  return Math.hypot(x, z) < 1e-6 ? null : (Math.atan2(x, z) * 180) / Math.PI;
}

/** 카메라 방위각 camAzDeg일 때 빛 방향(카메라 기준)에 더하는 각 (도): 영웅 각도로 향한 만큼, 한도 안에서 */
export function lightShiftDeg(camAzDeg: number | null, heroDeg: number | null | undefined): number {
  if (camAzDeg === null || heroDeg === null || heroDeg === undefined || !Number.isFinite(camAzDeg) || !Number.isFinite(heroDeg)) return 0;
  const { freeDeg, maxDeg } = DIRECTION_CONFIG.lightFollow;
  const d = wrap(heroDeg - camAzDeg); const a = Math.abs(d);
  const s = a <= freeDeg ? a : freeDeg + (maxDeg - freeDeg) * Math.tanh((a - freeDeg) / Math.max(1e-6, maxDeg - freeDeg));
  return Math.sign(d) * s;
}
