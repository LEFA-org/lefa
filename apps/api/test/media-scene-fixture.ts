// Media Lab v2 장면 코어 테스트의 공용 모델 · 난수 (DB 없음)
import type { Bounds, ModelInfo } from '../src/lib/media-scene';

/** 4 × 3 × 4 격자의 브릭 (mm, y 위). 층마다 build step, 앞 · 뒤 반쪽이 서브모델 */
export function gridModel(o: { steps?: boolean; offset?: [number, number, number] } = {}): ModelInfo {
  const [ox, oy, oz] = o.offset ?? [0, 0, 0];
  const instances: ModelInfo['instances'] = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) {
    const t = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ox + x * 16 - 24, oy + y * 9.6, oz + z * 16 - 24, 1];
    instances.push({ id: `${y}${x}${z}`, step: o.steps === false ? null : y + 1, submodel: z < 2 ? 1 : 2, transform: t });
  }
  const bounds: Bounds = { min: [ox - 32, oy, oz - 32], max: [ox + 32, oy + 28.8, oz + 32] };
  return { bounds, instances };
}

/** 테스트용 결정적 난수 */
export function rng(seed: number) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
